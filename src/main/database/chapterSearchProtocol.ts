import type { ChapterSearchInput, ChapterSearchPage } from './chapterSearchTypes'

/**
 * 章节搜索 worker 协议（主进程 ↔ `worker_threads` 共用；不依赖 Electron / preload 类型）。
 *
 * - `search`：按 `requestId` 请求一次搜索；`generation` 为 cache 失效代数（随请求下发，
 *   与 worker 当前代数不一致时按 `invalidated` 取消，由客户端用最新代数重试）；
 * - `cancel`：按 `requestId` 请求取消（worker 在批次间检查并回滚只读事务）；
 * - `invalidate`：数据写路径递增代数并通知 worker 清空缓存（同时中止旧代数在途扫描）；
 * - 响应：`result` / `cancelled` / `error` 均回带 `requestId`（与发送时 `generation`）。
 */

/** worker 启动参数（`workerData`）。 */
export interface ChapterSearchWorkerData {
  dbPath: string
  generation: number
}

/** 搜索请求。 */
export interface ChapterSearchRequestMessage {
  type: 'search'
  requestId: number
  bookId: string
  input: ChapterSearchInput
  generation: number
}

/** 取消请求（按请求 id）。 */
export interface ChapterSearchCancelMessage {
  type: 'cancel'
  requestId: number
}

/** 缓存失效通知（单调递增代数）。 */
export interface ChapterSearchInvalidateMessage {
  type: 'invalidate'
  generation: number
}

/** 主进程 → worker 消息。 */
export type ChapterSearchWorkerRequest =
  ChapterSearchRequestMessage | ChapterSearchCancelMessage | ChapterSearchInvalidateMessage

/** 取消原因：用户/调用方取消，或失效代数变更导致结果过期。 */
export type ChapterSearchCancelReason = 'cancelled' | 'invalidated'

/** 搜索成功响应（`page` 与主进程既有 `ChapterSearchPage` 完全同构）。 */
export interface ChapterSearchResultMessage {
  type: 'result'
  requestId: number
  generation: number
  page: ChapterSearchPage
}

/** 搜索取消响应（含空页与 `cancelled: true`）。 */
export interface ChapterSearchCancelledMessage {
  type: 'cancelled'
  requestId: number
  generation: number
  reason: ChapterSearchCancelReason
  page: ChapterSearchPage
}

/** 搜索错误响应（客户端收到后由门面回退同步扫描）。 */
export interface ChapterSearchErrorMessage {
  type: 'error'
  requestId: number
  generation: number
  message: string
}

/** worker → 主进程消息。 */
export type ChapterSearchWorkerResponse =
  ChapterSearchResultMessage | ChapterSearchCancelledMessage | ChapterSearchErrorMessage
