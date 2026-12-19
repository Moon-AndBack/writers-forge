import {
  createPlotScene,
  deletePlotScene,
  getPlotSceneContent,
  listPlotLines,
  updatePlotScene
} from '../../../database/plot'
import { setPlotSceneEntities } from '../../../database/plotSceneEntities'
import {
  MAX_SCENE_DESCRIPTION_CHARS,
  SCENE_ENTITY_MAX,
  isStrictOptionalContentJson,
  sanitizeSceneEntityRows,
  sanitizeSceneInput,
  sanitizeScenePatch
} from '../../../validation/plotInput'
import type { PlotWriteOp } from '../../../../shared/mcp/ops/plot'
import { BridgeOpError } from '../../errors'
import { requireBookExists, requireBookId, requireParams, requirePositiveInt } from '../shared'
import type { OpHandler } from '../types'

/** plot 场景写操作子集。 */
export type PlotSceneWriteOp = Extract<
  PlotWriteOp,
  'create_plot_scene' | 'update_plot_scene' | 'delete_plot_scene' | 'set_plot_scene_entities'
>

const SCENE_FIELDS = [
  'timeText',
  'timeYear',
  'timeDesc',
  'title',
  'description',
  'descriptionJson'
] as const

/** 校验富文本正文 JSON 的严格口径（非法 JSON / 非块级文档节点均拒绝）。 */
function assertStrictContentJson(value: unknown): void {
  if (!isStrictOptionalContentJson(value)) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 descriptionJson 须为合法块级富文本 JSON 串（不超过 ${MAX_SCENE_DESCRIPTION_CHARS} 字符）或 null`
    )
  }
}

/** 校验场景是否存在且未软删（不存在 / 已删统一 NOT_FOUND）。 */
function requireLivePlotScene(sceneId: number): void {
  if (!getPlotSceneContent(sceneId)) {
    throw new BridgeOpError('NOT_FOUND', '剧情场景不存在或已删除')
  }
}

function opCreatePlotScene(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const lineId = requirePositiveInt(raw.lineId, 'lineId')
  assertStrictContentJson(raw.descriptionJson)

  const candidate: Record<string, unknown> = {}
  for (const field of SCENE_FIELDS) {
    if (raw[field] !== undefined) candidate[field] = raw[field]
  }
  const input = sanitizeSceneInput(candidate)
  if (input === undefined) throw new BridgeOpError('INVALID_PARAMS', '创建场景参数非法')

  requireBookExists(bookId)
  if (!listPlotLines(bookId).some((line) => line.id === lineId)) {
    throw new BridgeOpError('NOT_FOUND', '剧情线不存在或不属于该书')
  }
  return createPlotScene(bookId, lineId, input)
}

function opUpdatePlotScene(params: unknown): unknown {
  const raw = requireParams(params)
  const sceneId = requirePositiveInt(raw.sceneId, 'sceneId')

  const candidate: Record<string, unknown> = {}
  for (const field of SCENE_FIELDS) {
    if (raw[field] !== undefined) candidate[field] = raw[field]
  }
  if (Object.keys(candidate).length === 0) {
    throw new BridgeOpError('INVALID_PARAMS', '至少提供一项要更新的字段')
  }
  assertStrictContentJson(raw.descriptionJson)

  const patch = sanitizeScenePatch(candidate)
  if (patch === undefined || patch === null) {
    throw new BridgeOpError('INVALID_PARAMS', '更新场景参数非法')
  }
  requireLivePlotScene(sceneId)
  const updated = updatePlotScene(sceneId, patch)
  if (!updated) throw new BridgeOpError('NOT_FOUND', '剧情场景不存在或已删除')
  return updated
}

function opDeletePlotScene(params: unknown): unknown {
  const sceneId = requirePositiveInt(requireParams(params).sceneId, 'sceneId')
  const ok = deletePlotScene(sceneId)
  if (!ok) throw new BridgeOpError('NOT_FOUND', '剧情场景不存在或已删除')
  return { ok: true }
}

function parseEntityRows(value: unknown): NonNullable<ReturnType<typeof sanitizeSceneEntityRows>> {
  if (!Array.isArray(value) || value.length > SCENE_ENTITY_MAX) {
    throw new BridgeOpError('INVALID_PARAMS', `参数 rows 须为数组且最多 ${SCENE_ENTITY_MAX} 条`)
  }
  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new BridgeOpError('INVALID_PARAMS', '参数 rows 项须为对象')
    }
    const record = item as Record<string, unknown>
    if (
      typeof record.entityId !== 'number' ||
      !Number.isInteger(record.entityId) ||
      record.entityId <= 0
    ) {
      throw new BridgeOpError('INVALID_PARAMS', '参数 rows[].entityId 须为正整数')
    }
    if (record.role !== undefined && typeof record.role !== 'string') {
      throw new BridgeOpError('INVALID_PARAMS', '参数 rows[].role 须为字符串')
    }
    if (
      record.sortOrder !== undefined &&
      (typeof record.sortOrder !== 'number' ||
        !Number.isInteger(record.sortOrder) ||
        record.sortOrder < 0)
    ) {
      throw new BridgeOpError('INVALID_PARAMS', '参数 rows[].sortOrder 须为非负整数')
    }
  }
  const rows = sanitizeSceneEntityRows(value)
  if (rows === undefined) throw new BridgeOpError('INVALID_PARAMS', '关联设定参数非法')
  return rows
}

function opSetPlotSceneEntities(params: unknown): unknown {
  const raw = requireParams(params)
  const sceneId = requirePositiveInt(raw.sceneId, 'sceneId')
  const rows = parseEntityRows(raw.rows)
  requireLivePlotScene(sceneId)
  const result = setPlotSceneEntities(sceneId, rows)
  if (result === null) throw new BridgeOpError('NOT_FOUND', '剧情场景不存在或已删除')
  return result
}

/** plot 场景写操作处理表。 */
export const PLOT_SCENE_WRITE_HANDLERS: Record<PlotSceneWriteOp, OpHandler> = {
  create_plot_scene: opCreatePlotScene,
  update_plot_scene: opUpdatePlotScene,
  delete_plot_scene: opDeletePlotScene,
  set_plot_scene_entities: opSetPlotSceneEntities
}
