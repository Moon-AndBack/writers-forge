/// <reference types="electron-vite/node" />
import type { Worker } from 'node:worker_threads'
import createChapterSearchWorker from './chapterSearchWorker?nodeWorker'
import { createEmptySearchPage, normalizeSearchOffsetLimit } from './chapterSearchCore'
import type { ChapterSearchInput, ChapterSearchPage } from './chapterSearchTypes'
import type {
  ChapterSearchWorkerData,
  ChapterSearchWorkerRequest,
  ChapterSearchWorkerResponse
} from './chapterSearchProtocol'

/**
 * 章节搜索 worker 客户端（主进程侧生命周期 / 请求匹配 / 取消 / 失效 / 失败回退）。
 *
 * - 懒启动 `?nodeWorker`，数据库路径由调用方传入（不导入 `getDb()`，避免与 `database/index.ts`
 *   循环依赖）；worker 异常退出后清空实例，下一次请求自动重启；
 * - 按 `requestId` 匹配响应；支持 `AbortSignal` 取消与失效代数通知；
 * - 失败（启动 / 运行错误 / worker 退出）统一 reject，由 `chapterSearch.ts` 门面回退同步扫描；
 *   `shutdownChapterSearchWorker()` 终止 worker 并等待退出，供关库 / 恢复 / 退出前调用。
 */

/** 失效后自动重试上限（超过由门面回退同步扫描）。 */
const MAX_INVALIDATED_RETRIES = 2

interface PendingRequest {
  requestId: number
  worker: Worker
  emptyPage: ChapterSearchPage
  resolve: (response: ChapterSearchWorkerResponse) => void
  reject: (error: Error) => void
  cleanup: () => void
}

let worker: Worker | null = null
let workerDbPath: string | null = null
let generation = 0
let nextRequestId = 1
let shuttingDown = false
const pending = new Map<number, PendingRequest>()

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

function settlePendingForWorker(target: Worker, settle: (entry: PendingRequest) => void): void {
  for (const [requestId, entry] of pending) {
    if (entry.worker !== target) continue
    pending.delete(requestId)
    entry.cleanup()
    settle(entry)
  }
}

function failWorker(target: Worker, error: Error): void {
  if (worker === target) {
    worker = null
    workerDbPath = null
  }
  settlePendingForWorker(target, (entry) => entry.reject(error))
}

function handleWorkerMessage(target: Worker, message: ChapterSearchWorkerResponse): void {
  if (!message || typeof message !== 'object' || typeof message.requestId !== 'number') return
  const entry = pending.get(message.requestId)
  if (!entry || entry.worker !== target) return
  pending.delete(message.requestId)
  entry.cleanup()
  entry.resolve(message)
}

function spawnWorker(dbPath: string): Worker {
  const instance = createChapterSearchWorker({
    workerData: { dbPath, generation } satisfies ChapterSearchWorkerData
  })
  instance.on('message', (message: ChapterSearchWorkerResponse) =>
    handleWorkerMessage(instance, message)
  )
  instance.on('error', (error) => failWorker(instance, toError(error)))
  instance.on('exit', (code) =>
    failWorker(instance, new Error(`章节搜索 worker 已退出（code=${code}）`))
  )
  return instance
}

function ensureWorker(dbPath: string): Worker {
  if (shuttingDown) throw new Error('章节搜索 worker 正在停止')
  if (worker && workerDbPath === dbPath) return worker
  if (worker) {
    const previous = worker
    worker = null
    workerDbPath = null
    settlePendingForWorker(previous, (entry) =>
      entry.reject(new Error('章节搜索 worker 已切换数据库'))
    )
    void previous.terminate().catch(() => undefined)
  }
  const instance = spawnWorker(dbPath)
  worker = instance
  workerDbPath = dbPath
  return instance
}

function sendCancel(instance: Worker, requestId: number): void {
  try {
    const message: ChapterSearchWorkerRequest = { type: 'cancel', requestId }
    instance.postMessage(message)
  } catch {
    // worker 已失活；下一次请求按需重启。
  }
}

/** 数据写路径失效通知：递增代数并通知 worker 清空缓存 / 中止旧代数扫描（worker 未启动仅记代数）。 */
export function invalidateChapterSearchWorkerCache(): void {
  generation += 1
  const current = worker
  if (!current) return
  try {
    const message: ChapterSearchWorkerRequest = { type: 'invalidate', generation }
    current.postMessage(message)
  } catch (error) {
    failWorker(current, toError(error))
  }
}

function requestOnce(
  dbPath: string,
  bookId: string,
  input: ChapterSearchInput,
  signal: AbortSignal | undefined,
  emptyPage: ChapterSearchPage
): Promise<ChapterSearchWorkerResponse> {
  return new Promise<ChapterSearchWorkerResponse>((resolve, reject) => {
    let instance: Worker
    try {
      instance = ensureWorker(dbPath)
    } catch (error) {
      reject(toError(error))
      return
    }
    const requestId = nextRequestId
    nextRequestId += 1
    const requestGeneration = generation
    const entry: PendingRequest = {
      requestId,
      worker: instance,
      emptyPage,
      resolve,
      reject,
      cleanup: () => undefined
    }
    const onAbort = (): void => {
      const pendingEntry = pending.get(requestId)
      if (!pendingEntry) return
      pending.delete(requestId)
      pendingEntry.cleanup()
      sendCancel(instance, requestId)
      resolve({
        type: 'cancelled',
        requestId,
        generation: requestGeneration,
        reason: 'cancelled',
        page: createEmptySearchPage(emptyPage.offset, emptyPage.limit, true)
      })
    }
    entry.cleanup = () => {
      signal?.removeEventListener('abort', onAbort)
    }
    pending.set(requestId, entry)
    if (signal) {
      if (signal.aborted) {
        onAbort()
        return
      }
      signal.addEventListener('abort', onAbort, { once: true })
    }
    try {
      const request: ChapterSearchWorkerRequest = {
        type: 'search',
        requestId,
        bookId,
        input,
        generation: requestGeneration
      }
      instance.postMessage(request)
    } catch (error) {
      const pendingEntry = pending.get(requestId)
      if (pendingEntry) {
        pending.delete(requestId)
        pendingEntry.cleanup()
        reject(toError(error))
      }
    }
  })
}

/**
 * 经 worker 执行一次搜索（返回一页命中）；worker 不可用时 reject，由门面回退同步扫描。
 * `signal` 取消时立即以 `cancelled: true` 空页 resolve，并向 worker 发送 cancel。
 */
export async function searchChaptersInWorker(
  dbPath: string,
  bookId: string,
  input: ChapterSearchInput,
  signal?: AbortSignal
): Promise<ChapterSearchPage> {
  const { offset, limit } = normalizeSearchOffsetLimit(input)
  const emptyPage = createEmptySearchPage(offset, limit)
  for (let attempt = 0; attempt <= MAX_INVALIDATED_RETRIES; attempt += 1) {
    if (signal?.aborted) return createEmptySearchPage(offset, limit, true)
    const response = await requestOnce(dbPath, bookId, input, signal, emptyPage)
    if (response.type === 'result') {
      if (response.generation === generation) return response.page
      continue
    }
    if (response.type === 'cancelled') {
      if (signal?.aborted) return createEmptySearchPage(offset, limit, true)
      if (response.reason === 'invalidated') {
        if (attempt < MAX_INVALIDATED_RETRIES) continue
        throw new Error('章节搜索 worker 结果持续失效')
      }
      return { ...response.page, cancelled: true }
    }
    throw new Error(response.message)
  }
  throw new Error('章节搜索 worker 结果持续失效')
}

/** 停止 worker 并等待退出（关库 / 恢复库 / 应用退出前调用）。幂等。 */
export async function shutdownChapterSearchWorker(): Promise<void> {
  const current = worker
  worker = null
  workerDbPath = null
  if (!current) return
  shuttingDown = true
  try {
    settlePendingForWorker(current, (entry) => {
      entry.resolve({
        type: 'cancelled',
        requestId: entry.requestId,
        generation,
        reason: 'cancelled',
        page: createEmptySearchPage(entry.emptyPage.offset, entry.emptyPage.limit, true)
      })
    })
    await new Promise<void>((resolve) => {
      let finished = false
      const finish = (): void => {
        if (finished) return
        finished = true
        resolve()
      }
      current.once('exit', finish)
      try {
        void current.terminate().then(finish, finish)
      } catch {
        finish()
      }
    })
  } finally {
    shuttingDown = false
  }
}
