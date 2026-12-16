import { parentPort, workerData } from 'node:worker_threads'
import Database from 'better-sqlite3'
import {
  accumulateHits,
  buildSearchPage,
  createEmptySearchPage,
  createScanAccumulator,
  normalizeSearchOffsetLimit
} from './chapterSearchCore'
import {
  MAX_CACHE_ENTRIES,
  type ChapterSearchInput,
  type ChapterSearchPage,
  type ChapterSearchScope,
  type ScanResult,
  type ScanRow
} from './chapterSearchTypes'
import type {
  ChapterSearchCancelReason,
  ChapterSearchWorkerData,
  ChapterSearchWorkerRequest,
  ChapterSearchWorkerResponse
} from './chapterSearchProtocol'

/**
 * 章节搜索 worker 入口（只读扫描 + worker 内缓存）。
 *
 * - 以 `new Database(dbPath, { readonly: true, fileMustExist: true })` 独立打开只读连接，
 *   不设置 `journal_mode`、不跑迁移 / 种子、不写库；
 * - 每次扫描用显式只读事务（`BEGIN DEFERRED` … `COMMIT` / `ROLLBACK`）保证跨批次快照一致；
 * - 按章 / 按段批次读取，批间 `setImmediate` 让出并检查取消 / 失效标志；
 * - 命中计算复用 `chapterSearchCore.ts` 纯函数（不重叠、UTF-16 偏移、`MAX_RESULTS` 截断口径一致）；
 * - 缓存 key 含 `generation` + `bookId/scope/currentChapterId/query`，并以 `PRAGMA data_version`
 *   作外部提交兜底；仅回传当前页（不把整份命中传回主进程）。
 */

/** 单批读取的段落行数（批间让出事件循环）。 */
const PARAGRAPH_BATCH_SIZE = 200

interface ChapterSearchWorkerCacheEntry {
  generation: number
  dataVersion: number
  result: ScanResult
}

interface SearchTask {
  requestId: number
  bookId: string
  input: ChapterSearchInput
  generation: number
  cancelled: boolean
  done: boolean
}

type AbortReason = ChapterSearchCancelReason
type ScanOutcome =
  { kind: 'ok'; result: ScanResult } | { kind: 'cancelled' } | { kind: 'invalidated' }

const port = parentPort
if (!port) throw new Error('章节搜索 worker 未运行在 worker 线程中')
const rawData = workerData as Partial<ChapterSearchWorkerData> | null
if (!rawData || typeof rawData.dbPath !== 'string' || rawData.dbPath === '') {
  throw new Error('章节搜索 worker 缺少数据库路径')
}

const dbPath = rawData.dbPath
let generation = typeof rawData.generation === 'number' ? rawData.generation : 0
const db = new Database(dbPath, { readonly: true, fileMustExist: true })
const cache = new Map<string, ChapterSearchWorkerCacheEntry>()
const pending = new Map<number, SearchTask>()
const queue: SearchTask[] = []
let draining = false

function readDataVersion(): number {
  try {
    const value = db.pragma('data_version', { simple: true })
    return typeof value === 'number' ? value : Number(value) || 0
  } catch {
    return -1
  }
}

let lastDataVersion = readDataVersion()

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
}

function cacheKey(
  gen: number,
  bookId: string,
  scope: ChapterSearchScope,
  currentChapterId: number | null,
  query: string
): string {
  return `${gen}\u0000${bookId}\u0000${scope}\u0000${currentChapterId ?? ''}\u0000${query}`
}

function send(response: ChapterSearchWorkerResponse): void {
  const target = port
  if (!target) return
  try {
    target.postMessage(response)
  } catch {
    // worker 已断开，响应丢弃。
  }
}

function abortReason(task: SearchTask): AbortReason | null {
  if (task.cancelled) return 'cancelled'
  if (task.generation !== generation) return 'invalidated'
  return null
}

function finishTask(task: SearchTask): void {
  task.done = true
  if (pending.get(task.requestId) === task) pending.delete(task.requestId)
}

function respondCancelled(task: SearchTask, reason: AbortReason): void {
  if (task.done) return
  const { offset, limit } = normalizeSearchOffsetLimit(task.input)
  send({
    type: 'cancelled',
    requestId: task.requestId,
    generation,
    reason,
    page: createEmptySearchPage(offset, limit, true)
  })
  finishTask(task)
}

function respondPage(task: SearchTask, page: ChapterSearchPage): void {
  if (task.done) return
  send({ type: 'result', requestId: task.requestId, generation, page })
  finishTask(task)
}

/** 在显式只读事务中完成一次快照扫描；取消 / 失效时回滚事务并返回原因。 */
async function scanInTransaction(task: SearchTask): Promise<ScanOutcome> {
  let inTransaction = false
  try {
    db.exec('BEGIN DEFERRED')
    inTransaction = true
    const outcome = await scanSnapshot(task)
    if (outcome.kind !== 'ok') {
      db.exec('ROLLBACK')
      inTransaction = false
      return outcome
    }
    const reason = abortReason(task)
    if (reason !== null) {
      db.exec('ROLLBACK')
      inTransaction = false
      return { kind: reason }
    }
    db.exec('COMMIT')
    inTransaction = false
    return outcome
  } catch (error) {
    if (inTransaction) {
      try {
        db.exec('ROLLBACK')
      } catch {
        // 回滚失败由外层返回错误响应。
      }
    }
    throw error
  }
}

async function scanSnapshot(task: SearchTask): Promise<ScanOutcome> {
  const input = task.input
  const query = input.query
  const accumulator = createScanAccumulator()
  const paragraphStmt = db.prepare(
    `SELECT p.idx AS paragraphIdx, p.text AS text
     FROM paragraphs p
     WHERE p.chapter_id = ? AND p.idx > ? AND instr(p.text, ?) > 0
     ORDER BY p.idx ASC
     LIMIT ?`
  )

  const scanChapter = async (
    chapterId: number,
    chapterTitle: string
  ): Promise<ScanOutcome | null> => {
    let lastIdx = -1
    while (true) {
      const before = abortReason(task)
      if (before !== null) return { kind: before }
      const raw = paragraphStmt.all(chapterId, lastIdx, query, PARAGRAPH_BATCH_SIZE) as Array<{
        paragraphIdx: number
        text: string
      }>
      if (raw.length === 0) break
      const rows: ScanRow[] = raw.map((row) => ({
        chapterId,
        chapterTitle,
        paragraphIdx: row.paragraphIdx,
        text: row.text
      }))
      accumulateHits(accumulator, rows, query)
      lastIdx = raw[raw.length - 1].paragraphIdx
      await yieldToEventLoop()
      const after = abortReason(task)
      if (after !== null) return { kind: after }
      if (raw.length < PARAGRAPH_BATCH_SIZE) break
    }
    return null
  }

  if (input.scope === 'chapter') {
    const chapter = db
      .prepare(
        'SELECT id, title FROM chapters WHERE id = ? AND book_id = ? AND deleted_at IS NULL LIMIT 1'
      )
      .get(input.currentChapterId, task.bookId) as { id: number; title: string } | undefined
    if (!chapter) return { kind: 'ok', result: { hits: [], total: 0, truncated: false } }
    const failed = await scanChapter(chapter.id, chapter.title)
    if (failed !== null) return failed
  } else {
    const chapters = db
      .prepare(
        `SELECT id, title FROM chapters
         WHERE book_id = ? AND deleted_at IS NULL ORDER BY sort_order, id`
      )
      .all(task.bookId) as Array<{ id: number; title: string }>
    for (const chapter of chapters) {
      const before = abortReason(task)
      if (before !== null) return { kind: before }
      const failed = await scanChapter(chapter.id, chapter.title)
      if (failed !== null) return failed
      await yieldToEventLoop()
      const after = abortReason(task)
      if (after !== null) return { kind: after }
    }
  }
  return {
    kind: 'ok',
    result: { hits: accumulator.hits, total: accumulator.total, truncated: accumulator.truncated }
  }
}

async function processTask(task: SearchTask): Promise<void> {
  try {
    const initial = abortReason(task)
    if (initial !== null) {
      respondCancelled(task, initial)
      return
    }
    const input = task.input
    const { offset, limit } = normalizeSearchOffsetLimit(input)
    if (
      task.bookId === '' ||
      input.query === '' ||
      (input.scope === 'chapter' && !input.currentChapterId)
    ) {
      respondPage(task, createEmptySearchPage(offset, limit))
      return
    }
    const dataVersion = readDataVersion()
    if (dataVersion !== lastDataVersion) {
      lastDataVersion = dataVersion
      cache.clear()
    }
    const key = cacheKey(generation, task.bookId, input.scope, input.currentChapterId, input.query)
    const cached = cache.get(key)
    if (cached && cached.generation === generation && cached.dataVersion === dataVersion) {
      cache.delete(key)
      cache.set(key, cached)
      respondPage(task, buildSearchPage(cached.result, offset, limit))
      return
    }
    const outcome = await scanInTransaction(task)
    if (outcome.kind !== 'ok') {
      respondCancelled(task, outcome.kind)
      return
    }
    const after = abortReason(task)
    if (after !== null) {
      respondCancelled(task, after)
      return
    }
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value
      if (oldest !== undefined) cache.delete(oldest)
    }
    cache.set(key, { generation, dataVersion, result: outcome.result })
    respondPage(task, buildSearchPage(outcome.result, offset, limit))
  } catch (error) {
    if (task.done) return
    send({
      type: 'error',
      requestId: task.requestId,
      generation,
      message: error instanceof Error ? error.message : String(error)
    })
    finishTask(task)
  }
}

async function drainQueue(): Promise<void> {
  if (draining) return
  draining = true
  try {
    while (queue.length > 0) {
      const task = queue.shift()
      if (!task || task.done) continue
      await processTask(task)
    }
  } finally {
    draining = false
    if (queue.length > 0) void drainQueue()
  }
}

port.on('message', (message: ChapterSearchWorkerRequest) => {
  if (!message || typeof message !== 'object') return
  if (message.type === 'invalidate') {
    if (typeof message.generation === 'number' && message.generation > generation) {
      generation = message.generation
      cache.clear()
    }
    return
  }
  if (message.type === 'cancel') {
    if (typeof message.requestId !== 'number') return
    const task = pending.get(message.requestId)
    if (task) task.cancelled = true
    return
  }
  if (message.type === 'search') {
    if (
      typeof message.requestId !== 'number' ||
      typeof message.bookId !== 'string' ||
      !message.input ||
      typeof message.input.query !== 'string'
    ) {
      return
    }
    const task: SearchTask = {
      requestId: message.requestId,
      bookId: message.bookId,
      input: message.input,
      generation: typeof message.generation === 'number' ? message.generation : generation,
      cancelled: false,
      done: false
    }
    pending.set(task.requestId, task)
    queue.push(task)
    void drainQueue()
  }
})
