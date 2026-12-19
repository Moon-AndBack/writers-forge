/**
 * MCP 桥接协议 · threads 域（伏笔 + 灵感）操作参数表（只读 / 写入）。
 *
 * 新增本域操作时只改本文件：参数表与 op 名数组同步维护，
 * `src/shared/mcp/ops/index.ts` 会自动聚合进桥接协议。
 */

/** 伏笔正文埋点（章节）锚点入参结构（与主进程 `ForeshadowBodyAnchor` 同构）。 */
export interface ForeshadowBodyAnchorParam {
  kind: 'chapter'
  chapterId: number
  paragraphIdx?: number | null
  quote?: string
  charStart?: number | null
  charEnd?: number | null
}

/** 伏笔大纲埋点 / 回收点（大纲条目）锚点入参结构。 */
export interface ForeshadowOutlineAnchorParam {
  kind: 'outline'
  outlineItemId: number
  paragraphIdx?: number | null
  quote?: string
  charStart?: number | null
  charEnd?: number | null
}

/** 空锚点（清空对应槽位）。 */
export interface ForeshadowNoAnchorParam {
  kind: 'none'
}

/** 伏笔锚点三态联合（埋点 / 回收点通用）。 */
export type ForeshadowAnchorParam =
  ForeshadowBodyAnchorParam | ForeshadowOutlineAnchorParam | ForeshadowNoAnchorParam

/** 正文埋点槽更新值：仅 chapter / none / null。 */
export type ForeshadowBodyAnchorSlotParam =
  ForeshadowBodyAnchorParam | ForeshadowNoAnchorParam | null

/** 大纲埋点槽更新值：仅 outline / none / null。 */
export type ForeshadowOutlineAnchorSlotParam =
  ForeshadowOutlineAnchorParam | ForeshadowNoAnchorParam | null

/** threads 域只读操作参数表。 */
export interface ThreadsReadOpParamsMap {
  list_foreshadows: { bookId: string }
  list_inspirations: { bookId: string; tag?: string }
  get_foreshadow: { id: number }
  list_foreshadows_by_anchor: {
    chapterId?: number
    outlineItemId?: number
    role?: 'anchor' | 'recover'
  }
  list_inspiration_tags: { bookId: string }
}

/** threads 域只读操作名联合。 */
export type ThreadsReadOp = keyof ThreadsReadOpParamsMap

/** threads 域只读操作名白名单。 */
export const THREADS_READ_OPS = [
  'list_foreshadows',
  'list_inspirations',
  'get_foreshadow',
  'list_foreshadows_by_anchor',
  'list_inspiration_tags'
] as const satisfies readonly ThreadsReadOp[]

/** threads 域写操作参数表。 */
export interface ThreadsWriteOpParamsMap {
  create_foreshadow: {
    bookId: string
    title: string
    description?: string
    descriptionJson?: string
    status?: 'planted' | 'abandoned'
    anchor?: ForeshadowBodyAnchorParam
    anchor2?: ForeshadowOutlineAnchorParam
  }
  create_inspiration: {
    bookId: string
    title?: string
    content?: string
    contentJson?: string
    tags?: string[]
  }
  update_foreshadow: {
    id: number
    title?: string
    description?: string
    descriptionJson?: string
    recoveryNote?: string
    anchor?: ForeshadowBodyAnchorSlotParam
    anchor2?: ForeshadowOutlineAnchorSlotParam
    recoverAnchor?: ForeshadowAnchorParam | null
  }
  attach_foreshadow_anchor: {
    id: number
    anchor: ForeshadowBodyAnchorParam | ForeshadowOutlineAnchorParam
  }
  clear_foreshadow_anchor: { id: number; slot: 'body' | 'outline' | 'recover' }
  set_foreshadow_abandoned: { id: number; abandoned: boolean }
  delete_foreshadow: { id: number }
  update_inspiration: {
    id: number
    title?: string
    content?: string
    contentJson?: string
    tags?: string[]
  }
  delete_inspiration: { id: number }
}

/** threads 域写操作名联合。 */
export type ThreadsWriteOp = keyof ThreadsWriteOpParamsMap

/** threads 域写操作名白名单。 */
export const THREADS_WRITE_OPS = [
  'create_foreshadow',
  'create_inspiration',
  'update_foreshadow',
  'attach_foreshadow_anchor',
  'clear_foreshadow_anchor',
  'set_foreshadow_abandoned',
  'delete_foreshadow',
  'update_inspiration',
  'delete_inspiration'
] as const satisfies readonly ThreadsWriteOp[]
