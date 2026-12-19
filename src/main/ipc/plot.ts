import { handleTrusted } from './trustedSender'
import { logger } from '../logger'
import {
  createPlotLine,
  createPlotScene,
  deletePlotLine,
  deletePlotScene,
  ensurePlotLineBackfill,
  getPlotSceneContent,
  listPlotLines,
  listPlotScenes,
  renamePlotLine,
  updatePlotLine,
  updatePlotScene
} from '../database/plot'
import {
  MAX_TITLE_CHARS,
  isBookId,
  isNonEmptyString,
  isOptionalString,
  isPositiveInt,
  sanitizeLineOptions,
  sanitizeLinePatch,
  sanitizeSceneInput,
  sanitizeScenePatch
} from '../validation/plotInput'
import { createSanitizedIpcError } from './sanitizedError'

/** 剧情域日志 scope。 */
const log = logger.scope('plot')

/** 写操作包装：执行数据库写并统一记录成功（debug）/ 失败（error）；失败抛脱敏异常。 */
function runWrite<T>(channel: string, context: Record<string, unknown>, fn: () => T): T {
  try {
    const result = fn()
    log.debug(`${channel} 完成`, context)
    return result
  } catch (error) {
    log.error(`${channel} 失败`, { ...context, error })
    throw createSanitizedIpcError()
  }
}

/**
 * 剧情域 IPC：通道前缀 `plot:`。剧情线 → 场景节点两级结构，不复用章节 / 大纲表。
 * 入参消毒规则抽取至 `validation/plotInput.ts`（IPC 与 MCP 共用），本层保持既有宽松 / 归一行为。
 *
 * 通道 → 入参 / 出参（非法入参一律回退安全默认，不抛异常；写操作失败经 `runWrite` 记录 error 日志并抛 `createSanitizedIpcError()` 脱敏错误）：
 * - plot:listLines   (bookId: string)                              → PlotLineRow[]（未删除）
 * - plot:listScenes  (bookId: string)                              → PlotSceneRow[]（未删除）
 * - plot:getSceneContent (sceneId: number)                         → PlotSceneContentRow | null（未删场景正文）
 * - plot:createLine  (bookId: string, name?: string, options?: { lineType?, lineColor? })
 *                                                                   → PlotLineRow | null（缺名 → 空串，展示层 i18n 兜底；类型 / 颜色非法 → 默认）
 * - plot:renameLine  (id: number, name: string)                   → PlotLineRow | null（name 须非空；兼容保留）
 * - plot:updateLine  (id: number, patch?: { name?, lineType?, lineColor? })
 *                                                                   → PlotLineRow | null（类型 / 颜色非法 → 默认）
 * - plot:deleteLine  (id: number)                                 → boolean（软删除，级联软删其下场景）
 * - plot:createScene (bookId: string, lineId: number, input?)     → PlotSceneRow | null
 * - plot:updateScene (id: number, patch?)                         → PlotSceneRow | null
 *   （场景时间 `timeYear` 为带符号整数：负 = 纪前 / 0 = 元年 / 正 = 纪后；null = 未定年）
 * - plot:deleteScene (id: number)                                 → boolean（软删除）
 *
 * 注：本模块不含 reorder / move（节点交互仅 CRUD，不做拖拽）。
 * 类型 / 颜色更新二选一已定：**新增 `plot:updateLine`**（`plot:renameLine` 兼容保留）。
 *
 * 场景正文（与大纲正文同口径）：`createScene` / `updateScene` 入参可带 `descriptionJson`
 * （整条块级 Tiptap JSON，`null` / 空串 = 空正文；非空须为合法 JSON，否则整包拒绝）；
 * 数据层据此派生纯文本摘要写入 `description`，两列恒同步；仅传纯文本 `description`
 * 时由数据层包成合法富文本文档（老接口 / 教学种子兼容）。
 */
export function registerPlotIpc(): void {
  handleTrusted('plot:listLines', (_event, bookId: unknown) => {
    if (!isBookId(bookId)) return []
    // 懒回填：旧线缺类型 / 颜色 / 时间线归属时回填默认（按书一次性，settings 守卫 + 进程内标记）。
    try {
      ensurePlotLineBackfill(bookId)
    } catch (error) {
      log.error('plot:listLines 回填失败', { bookId, error })
    }
    return listPlotLines(bookId)
  })

  handleTrusted('plot:listScenes', (_event, bookId: unknown) => {
    if (!isBookId(bookId)) return []
    return listPlotScenes(bookId)
  })

  handleTrusted('plot:getSceneContent', (_event, sceneId: unknown) => {
    if (!isPositiveInt(sceneId)) return null
    return getPlotSceneContent(sceneId)
  })

  handleTrusted('plot:createLine', (_event, bookId: unknown, name: unknown, options: unknown) => {
    if (!isBookId(bookId)) return null
    if (name !== undefined && !isOptionalString(name, MAX_TITLE_CHARS)) return null
    const lineOptions = sanitizeLineOptions(options)
    if (lineOptions === undefined) return null
    return runWrite('plot:createLine', { bookId }, () =>
      createPlotLine(
        bookId,
        (name as string | null | undefined) ?? undefined,
        lineOptions ?? undefined
      )
    )
  })

  handleTrusted('plot:renameLine', (_event, id: unknown, name: unknown) => {
    if (!isPositiveInt(id) || !isNonEmptyString(name, MAX_TITLE_CHARS)) return null
    return runWrite('plot:renameLine', { id }, () => renamePlotLine(id, name))
  })

  handleTrusted('plot:updateLine', (_event, id: unknown, patch: unknown) => {
    if (!isPositiveInt(id)) return null
    const linePatch = sanitizeLinePatch(patch)
    if (linePatch === undefined) return null
    return runWrite('plot:updateLine', { id }, () => updatePlotLine(id, linePatch ?? {}))
  })

  handleTrusted('plot:deleteLine', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('plot:deleteLine', { id }, () => deletePlotLine(id))
  })

  handleTrusted('plot:createScene', (_event, bookId: unknown, lineId: unknown, input: unknown) => {
    if (!isBookId(bookId) || !isPositiveInt(lineId)) {
      log.warn('plot:createScene 非法入参回 null', {
        bookIdType: typeof bookId,
        lineIdType: typeof lineId,
        lineId
      })
      return null
    }
    const sceneInput = sanitizeSceneInput(input)
    if (sceneInput === undefined) {
      log.warn('plot:createScene 场景入参消毒失败回 null', {
        bookId,
        lineId,
        inputType: typeof input
      })
      return null
    }
    return runWrite('plot:createScene', { bookId, lineId }, () =>
      createPlotScene(bookId, lineId, sceneInput ?? undefined)
    )
  })

  handleTrusted('plot:updateScene', (_event, id: unknown, patch: unknown) => {
    if (!isPositiveInt(id)) return null
    const scenePatch = sanitizeScenePatch(patch)
    if (scenePatch === undefined) return null
    return runWrite('plot:updateScene', { id }, () => updatePlotScene(id, scenePatch ?? {}))
  })

  handleTrusted('plot:deleteScene', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('plot:deleteScene', { id }, () => deletePlotScene(id))
  })
}
