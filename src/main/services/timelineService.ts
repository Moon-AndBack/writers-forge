import { randomBytes } from 'node:crypto'
import { listPlotLines } from '../database/plot'
import { getSetting, setSetting } from '../database/settings'
import { ensureTimelineList, serializeTimelineList, type TimelineEntry } from '../database/timeline'
import { MAX_TIMELINE_LIST_CHARS, timelineActiveKey, timelineListKey } from '../../shared/timeline'

/**
 * 时间线读写服务（MCP `list_timelines` / 时间线写工具专用）。
 *
 * - 读取 / 写入均以磁盘最新 settings 为准（经 `ensureTimelineList` 保证列表非空且
 *   active 合法；列表缺失时按既有默认时间线语义物化 settings，与渲染层兜底一致）；
 * - 写回整份列表时**保留其它条目全部字段**（含 `originName` / `description` /
 *   `descriptionJson`），解析保真由 `database/timeline.ts` 的 `parseTimelineList` 承担；
 * - 写前校验序列化后的列表字符数不超过 settings 值上限（2 MiB），超限返回
 *   `limit_exceeded` 由调用方映射为 `INVALID_PARAMS`；
 * - `create` / `delete` 先写列表再写 active：active 写失败时尽力把列表回滚到原值后抛错；
 * - 删除规则与渲染层 `useTimelineWorkspace.removeTimeline` 一致：至少保留一条，
 *   仍被未删剧情线引用时拒绝。
 */

/** 列表读取结果（字段与 `TimelineEntry` 原样保真）。 */
export interface TimelineListState {
  timelines: TimelineEntry[]
  activeId: string
}

export type CreateTimelineResult =
  { ok: true; timeline: TimelineEntry; activeId: string } | { ok: false; reason: 'limit_exceeded' }

export interface UpdateTimelinePatch {
  name?: string
  originName?: string
  description?: string
  descriptionJson?: string
}

export type UpdateTimelineResult =
  { ok: true; timeline: TimelineEntry } | { ok: false; reason: 'not_found' | 'limit_exceeded' }

export type SelectTimelineResult =
  { ok: true; activeId: string } | { ok: false; reason: 'not_found' }

export type DeleteTimelineResult =
  | { ok: true; activeId: string }
  | {
      ok: false
      reason: 'not_found' | 'last' | 'referenced' | 'limit_exceeded'
    }

/** 读取磁盘最新列表并按既有语义补齐默认项 / 校正 active 指向。 */
function readLatestState(bookId: string): {
  list: TimelineEntry[]
  activeId: string
  listKey: string
  activeKey: string
} {
  const state = ensureTimelineList(bookId)
  return {
    list: state.list,
    activeId: state.activeId,
    listKey: timelineListKey(bookId),
    activeKey: timelineActiveKey(bookId)
  }
}

/** 序列化列表并校验 settings 值上限；超限返回 null。 */
function serializeWithinLimit(list: TimelineEntry[]): string | null {
  const serialized = serializeTimelineList(list)
  return serialized.length > MAX_TIMELINE_LIST_CHARS ? null : serialized
}

/** 生成不与现有条目冲突的时间线 id（沿用渲染层 `tl_` 前缀，附加随机后缀防同毫秒冲突）。 */
function generateTimelineId(existingIds: ReadonlySet<string>): string {
  for (;;) {
    const id = `tl_${Date.now()}_${randomBytes(4).toString('hex')}`
    if (!existingIds.has(id)) return id
  }
}

/** 尽力回滚列表 settings 到写入前原值（回滚失败忽略，避免覆盖原始异常）。 */
function rollbackListSetting(
  listKey: string,
  rawBefore: string | null,
  fallbackList: TimelineEntry[]
): void {
  try {
    setSetting(listKey, rawBefore ?? serializeTimelineList(fallbackList))
  } catch {
    // 忽略回滚二次失败：原始写入异常继续上抛，由桥接层映射 INTERNAL_ERROR。
  }
}

/** 只读：列出某书时间线列表与当前选中 id（缺失时按既定默认语义物化）。 */
export function listTimelineState(bookId: string): TimelineListState {
  const state = ensureTimelineList(bookId)
  return { timelines: state.list, activeId: state.activeId }
}

/** 新建时间线并自动选中（先写列表、再写 active；active 失败回滚列表并抛错）。 */
export function createTimeline(
  bookId: string,
  input: { name: string; description: string; descriptionJson: string }
): CreateTimelineResult {
  const { list, listKey, activeKey } = readLatestState(bookId)
  const existingIds = new Set(list.map((entry) => entry.id))
  const id = generateTimelineId(existingIds)
  const entry: TimelineEntry = {
    id,
    name: input.name,
    origin: '',
    originName: '',
    description: input.description,
    descriptionJson: input.descriptionJson
  }
  const nextList = [...list, entry]
  const serialized = serializeWithinLimit(nextList)
  if (serialized === null) return { ok: false, reason: 'limit_exceeded' }

  const rawBefore = getSetting(listKey)
  setSetting(listKey, serialized)
  try {
    setSetting(activeKey, id)
  } catch (error) {
    rollbackListSetting(listKey, rawBefore, list)
    throw error
  }
  return { ok: true, timeline: entry, activeId: id }
}

/** 更新时间线（名称 / 起点标题 / 描述双字段）；仅覆盖补丁提供的字段，其余字段原样保留。 */
export function updateTimeline(
  bookId: string,
  timelineId: string,
  patch: UpdateTimelinePatch
): UpdateTimelineResult {
  const { list, listKey } = readLatestState(bookId)
  const index = list.findIndex((entry) => entry.id === timelineId)
  if (index === -1) return { ok: false, reason: 'not_found' }

  const current = list[index]
  const updated: TimelineEntry = {
    ...current,
    ...(patch.name === undefined ? {} : { name: patch.name }),
    ...(patch.originName === undefined ? {} : { originName: patch.originName }),
    ...(patch.description === undefined ? {} : { description: patch.description }),
    ...(patch.descriptionJson === undefined ? {} : { descriptionJson: patch.descriptionJson })
  }
  const nextList = list.slice()
  nextList[index] = updated
  const serialized = serializeWithinLimit(nextList)
  if (serialized === null) return { ok: false, reason: 'limit_exceeded' }
  setSetting(listKey, serialized)
  return { ok: true, timeline: updated }
}

/** 切换当前选中时间线（仅写 active 键；目标须存在于该书时间线列表）。 */
export function selectTimeline(bookId: string, timelineId: string): SelectTimelineResult {
  const { list, activeKey } = readLatestState(bookId)
  if (!list.some((entry) => entry.id === timelineId)) {
    return { ok: false, reason: 'not_found' }
  }
  setSetting(activeKey, timelineId)
  return { ok: true, activeId: timelineId }
}

/** 删除时间线：至少保留一条、拒绝仍有未删剧情线引用；删当前选中项时切换 active。 */
export function deleteTimeline(bookId: string, timelineId: string): DeleteTimelineResult {
  const { list, activeId, listKey, activeKey } = readLatestState(bookId)
  if (!list.some((entry) => entry.id === timelineId)) {
    return { ok: false, reason: 'not_found' }
  }
  if (list.length <= 1) return { ok: false, reason: 'last' }
  if (listPlotLines(bookId).some((line) => line.timelineId === timelineId)) {
    return { ok: false, reason: 'referenced' }
  }

  const nextList = list.filter((entry) => entry.id !== timelineId)
  const nextActive = nextList.some((entry) => entry.id === activeId) ? activeId : nextList[0].id
  const serialized = serializeWithinLimit(nextList)
  if (serialized === null) return { ok: false, reason: 'limit_exceeded' }

  const rawListBefore = getSetting(listKey)
  const rawActiveBefore = getSetting(activeKey)
  setSetting(listKey, serialized)
  if (nextActive !== activeId) {
    try {
      setSetting(activeKey, nextActive)
    } catch (error) {
      rollbackListSetting(listKey, rawListBefore, list)
      rollbackActiveSetting(activeKey, rawActiveBefore)
      throw error
    }
  }
  return { ok: true, activeId: nextActive }
}

/** 删除切换 active 失败时同步回滚 active 原值（尽力而为）。 */
function rollbackActiveSetting(activeKey: string, rawBefore: string | null): void {
  if (rawBefore === null) return
  try {
    setSetting(activeKey, rawBefore)
  } catch {
    // 忽略回滚二次失败。
  }
}
