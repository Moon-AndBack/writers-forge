import {
  getWorldEntity,
  type CreateWorldEntityInput,
  type UpdateWorldEntityPatch,
  type WorldEntitySubtypeRef
} from '../database/worldEntities'
import { resolveDefaultSubtypeId, resolveEntitySubtype } from '../database/worldSubtypes'
import { validateSubtypeFields } from '../ipc/worldSubtypeFields'
import { parseCreateInput, parseUpdatePatch } from '../validation/worldEntityInput'

/**
 * 统一设定库写入校验编排（IPC 与 MCP 共用）：
 * 字段级解析 → 默认子类补全 → 子类归属校验 → 子类字段白名单复核。
 *
 * 仅负责校验并返回可写入数据层的入参（不执行写库）；失败返回 null，
 * 由调用方按各自契约处理（IPC 回 null，MCP 映射 INVALID_PARAMS）。
 */

/** 校验并组装创建实体入参；任一步不通过返回 null。 */
export function prepareCreateWorldEntity(input: unknown): CreateWorldEntityInput | null {
  const parsed = parseCreateInput(input)
  if (!parsed) return null
  // 类别必填：世界观 / 角色 / 物品 / 势力必须由界面显式选择；境界体系不显示选择器，
  // 缺省时自动补默认预设分类（"境界体系"），任何类型都不接受 null。
  if (parsed.subtypeId === undefined || parsed.subtypeId === null) {
    const fallbackId = resolveDefaultSubtypeId(parsed.bookId, parsed.entityType)
    if (fallbackId !== null) parsed.subtypeId = fallbackId
  }
  // 子类校验：分类必须存在、未软删，且 book_id / entity_type 与实体一致（不满足返回 null）。
  const subtype = resolveEntitySubtype(parsed.bookId, parsed.entityType, parsed.subtypeId ?? null)
  if (!subtype) return null
  if (!validateSubtypeFields(parsed.entityType, subtype, parsed)) return null
  return parsed
}

/** 校验并复核更新补丁的生效子类与字段白名单；实体不存在 / 字段非法返回 null。 */
export function prepareUpdateWorldEntity(
  id: number,
  patch: unknown
): UpdateWorldEntityPatch | null {
  const parsed = parseUpdatePatch(patch)
  if (!parsed) return null
  // 子类字段需按「实体类型 + 生效子类（补丁新子类优先）」复核白名单：
  // 世界观五类 / 物品功法六类 / 势力六类 / 自定义（world_custom 动态键值）。
  const hasSubtypeFields =
    parsed.worldviewFields !== undefined ||
    parsed.itemFields !== undefined ||
    parsed.factionFields !== undefined ||
    parsed.customFields !== undefined
  const existing = getWorldEntity(id)
  if (!existing) return null
  let effectiveSubtype: WorldEntitySubtypeRef = {
    subtypeId: existing.subtypeId,
    presetKey: existing.presetKey
  }
  if (parsed.subtypeId !== undefined) {
    // 显式传 null（清空类别）一律非法；指定分类时必须存在、未软删且归属本书 / 本类型。
    const resolved = resolveEntitySubtype(existing.bookId, existing.entityType, parsed.subtypeId)
    if (!resolved) return null
    effectiveSubtype = resolved
  } else if (existing.subtypeId === null) {
    // 历史未分类数据：境界体系在任意更新时自动补默认预设分类；
    // 其他类型保持原样（历史数据仍可编辑，界面要求用户显式选择类别）。
    const fallbackId = resolveDefaultSubtypeId(existing.bookId, existing.entityType)
    const resolved =
      fallbackId === null
        ? null
        : resolveEntitySubtype(existing.bookId, existing.entityType, fallbackId)
    if (fallbackId !== null && resolved) {
      parsed.subtypeId = fallbackId
      effectiveSubtype = resolved
    }
  }
  if (hasSubtypeFields && !validateSubtypeFields(existing.entityType, effectiveSubtype, parsed)) {
    return null
  }
  return parsed
}
