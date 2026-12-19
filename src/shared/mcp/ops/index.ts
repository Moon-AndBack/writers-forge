/**
 * MCP 桥接协议操作聚合：合并各业务域的参数表与 op 名白名单。
 *
 * 新增工具时只需修改对应域文件（如 `./chapters.ts`），此处聚合自动生效，
 * 无需改动 `bridgeProtocol.ts` 或本文件的聚合代码。
 */
import { BOOKS_READ_OPS, BOOKS_WRITE_OPS } from './books'
import type { BooksReadOpParamsMap, BooksWriteOpParamsMap } from './books'
import { CLEAN_WORDS_READ_OPS, CLEAN_WORDS_WRITE_OPS } from './cleanWords'
import type { CleanWordsReadOpParamsMap, CleanWordsWriteOpParamsMap } from './cleanWords'
import { CHAPTERS_READ_OPS, CHAPTERS_WRITE_OPS } from './chapters'
import type { ChaptersReadOpParamsMap, ChaptersWriteOpParamsMap } from './chapters'
import { OUTLINE_READ_OPS, OUTLINE_WRITE_OPS } from './outline'
import type { OutlineReadOpParamsMap, OutlineWriteOpParamsMap } from './outline'
import { PLOT_READ_OPS, PLOT_WRITE_OPS } from './plot'
import type { PlotReadOpParamsMap, PlotWriteOpParamsMap } from './plot'
import { THREADS_READ_OPS, THREADS_WRITE_OPS } from './threads'
import type { ThreadsReadOpParamsMap, ThreadsWriteOpParamsMap } from './threads'
import { WORLD_READ_OPS, WORLD_WRITE_OPS } from './world'
import type { WorldReadOpParamsMap, WorldWriteOpParamsMap } from './world'

export type { BridgeWorldEntityType } from './world'

/** 全部只读操作参数表（各业务域合并）。 */
export type BridgeReadOpParamsMap = BooksReadOpParamsMap &
  ChaptersReadOpParamsMap &
  OutlineReadOpParamsMap &
  PlotReadOpParamsMap &
  WorldReadOpParamsMap &
  ThreadsReadOpParamsMap &
  CleanWordsReadOpParamsMap

/** 全部只读操作名联合。 */
export type BridgeReadOp = keyof BridgeReadOpParamsMap

/** 全部只读操作名白名单（运行时校验）。 */
export const BRIDGE_READ_OPS = [
  ...BOOKS_READ_OPS,
  ...CHAPTERS_READ_OPS,
  ...OUTLINE_READ_OPS,
  ...PLOT_READ_OPS,
  ...WORLD_READ_OPS,
  ...THREADS_READ_OPS,
  ...CLEAN_WORDS_READ_OPS
] as const satisfies readonly BridgeReadOp[]

/** 全部写操作参数表（各业务域合并）。 */
export type BridgeWriteOpParamsMap = BooksWriteOpParamsMap &
  ChaptersWriteOpParamsMap &
  OutlineWriteOpParamsMap &
  PlotWriteOpParamsMap &
  WorldWriteOpParamsMap &
  ThreadsWriteOpParamsMap &
  CleanWordsWriteOpParamsMap

/** 全部写操作名联合。 */
export type BridgeWriteOp = keyof BridgeWriteOpParamsMap

/** 全部写操作名白名单（运行时校验；是否执行由主进程 MCP 服务总开关与写操作确认开关控制）。 */
export const BRIDGE_WRITE_OPS = [
  ...BOOKS_WRITE_OPS,
  ...CHAPTERS_WRITE_OPS,
  ...OUTLINE_WRITE_OPS,
  ...PLOT_WRITE_OPS,
  ...WORLD_WRITE_OPS,
  ...THREADS_WRITE_OPS,
  ...CLEAN_WORDS_WRITE_OPS
] as const satisfies readonly BridgeWriteOp[]

/** 编译期完备性检查：params map 的每个 key 都必须出现在 op 白名单数组中。 */
type EnsureAllOpsListed<All extends string, Listed extends string> = [
  Exclude<All, Listed>
] extends [never]
  ? true
  : never

/** 编译期完备性检查结果（不匹配时类型变为 never，下方常量赋值触发类型错误）。 */
export const BRIDGE_OPS_COMPLETE: {
  read: EnsureAllOpsListed<BridgeReadOp, (typeof BRIDGE_READ_OPS)[number]>
  write: EnsureAllOpsListed<BridgeWriteOp, (typeof BRIDGE_WRITE_OPS)[number]>
} = { read: true, write: true }
