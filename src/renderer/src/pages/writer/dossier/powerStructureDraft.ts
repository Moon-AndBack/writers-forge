/**
 * 境界体系编辑草稿（渲染层纯逻辑，不落库）：
 * - `WorldPowerStructure` → 本地草稿（父境用稳定 key 表达，保存时再转回提交数组下标）；
 * - 增删 / 重排 / 缩进 / 父境选择等纯函数；
 * - 树序推导（按父境 + `sortOrder`），供境界列表缩进提示与预览骨架共用。
 *
 * 数据口径与 `src/shared/powerSystem.ts` 一致：父境只存在于结构内部，
 * 不写 `world_refs`；`WorldPowerRealmInput.parentIndex` 始终是本次提交数组下标。
 */
import type {
  WorldPowerMainType,
  WorldPowerPlugin,
  WorldPowerRealmType,
  WorldPowerStructure,
  WorldPowerStructureInput
} from '../../../../../shared/powerSystem'

/** 编辑中的境界行：`key` 只在渲染层稳定，`parentKey` 指向同一草稿内的行。 */
export interface PowerRealmDraft {
  key: string
  name: string
  realmType: WorldPowerRealmType
  parentKey: string | null
  sortOrder: number
  requirements: string
  cost: string
  uniqueSlot: boolean
}

/** 编辑中的体系结构草稿（`mainType = ''` 表示尚未选择）。 */
export interface PowerStructureDraft {
  mainType: WorldPowerMainType | ''
  plugins: WorldPowerPlugin[]
  realms: PowerRealmDraft[]
}

/** 推导树的单行（`depth = 0` 为根）。 */
export interface PowerRealmTreeEntry {
  row: PowerRealmDraft
  depth: number
}

let realmKeySeed = 0

function createRealmKey(): string {
  realmKeySeed += 1
  return `power-realm-${String(realmKeySeed)}`
}

/** 库内结构 → 草稿（父境 id 先映射成行 key，避免把数据库 id 带进界面状态）。 */
export function createPowerStructureDraft(
  structure: WorldPowerStructure | null
): PowerStructureDraft {
  if (structure === null) {
    return { mainType: '', plugins: [], realms: [] }
  }

  const keyById = new Map<number, string>()
  const rows = structure.realms.map((realm) => {
    const key = createRealmKey()
    keyById.set(realm.id, key)
    return { realm, key }
  })

  return {
    mainType: structure.mainType,
    plugins: [...structure.plugins],
    realms: rows.map(({ realm, key }) => ({
      key,
      name: realm.name,
      realmType: realm.realmType,
      parentKey: realm.parentRealmId === null ? null : (keyById.get(realm.parentRealmId) ?? null),
      sortOrder: realm.sortOrder,
      requirements: realm.requirements,
      cost: realm.cost,
      uniqueSlot: realm.uniqueSlot
    }))
  }
}

/** 是否允许勾选「唯一名额」：主大类名额果位，或附加机制唯一名额。 */
export function isUniqueSlotAllowed(
  mainType: WorldPowerMainType | '',
  plugins: readonly WorldPowerPlugin[]
): boolean {
  return mainType === 'quota' || plugins.includes('unique_quota')
}

/** 同一父境下的下一个顺序（默认按现有兄弟数量追加）。 */
export function nextSiblingOrder(
  realms: readonly PowerRealmDraft[],
  parentKey: string | null,
  excludeKey?: string
): number {
  let count = 0
  for (const realm of realms) {
    if (realm.key === excludeKey) continue
    if (realm.parentKey === parentKey) count += 1
  }
  return count
}

/** 收集某行的全部后代 key（父境下拉排除自身与后代，避免成环）。 */
export function collectDescendantKeys(
  realms: readonly PowerRealmDraft[],
  key: string
): Set<string> {
  const childrenByParent = new Map<string, PowerRealmDraft[]>()
  for (const realm of realms) {
    if (realm.parentKey === null) continue
    const siblings = childrenByParent.get(realm.parentKey) ?? []
    siblings.push(realm)
    childrenByParent.set(realm.parentKey, siblings)
  }

  const result = new Set<string>()
  const stack = [...(childrenByParent.get(key) ?? [])]
  while (stack.length > 0) {
    const current = stack.pop()
    if (!current || result.has(current.key)) continue
    result.add(current.key)
    stack.push(...(childrenByParent.get(current.key) ?? []))
  }
  return result
}

/**
 * 按父境 + 顺序推导树序（返回扁平列表与层级）。
 *
 * 环上的行（脏草稿 / 外部数据）不会被递归丢弃：遍历结束后按原数组顺序补为根，
 * 保证编辑界面始终能看到全部行。
 */
export function buildRealmTree(realms: readonly PowerRealmDraft[]): PowerRealmTreeEntry[] {
  const indexByKey = new Map(realms.map((realm, index) => [realm.key, index]))
  const childrenByParent = new Map<string | null, PowerRealmDraft[]>()
  for (const realm of realms) {
    const parentKey =
      realm.parentKey !== null && indexByKey.has(realm.parentKey) ? realm.parentKey : null
    const siblings = childrenByParent.get(parentKey) ?? []
    siblings.push(realm)
    childrenByParent.set(parentKey, siblings)
  }
  const orderOf = (realm: PowerRealmDraft): number => indexByKey.get(realm.key) ?? 0
  for (const siblings of childrenByParent.values()) {
    siblings.sort((a, b) => a.sortOrder - b.sortOrder || orderOf(a) - orderOf(b))
  }

  const result: PowerRealmTreeEntry[] = []
  const visited = new Set<string>()
  const walk = (realm: PowerRealmDraft, depth: number): void => {
    if (visited.has(realm.key)) return
    visited.add(realm.key)
    result.push({ row: realm, depth })
    for (const child of childrenByParent.get(realm.key) ?? []) walk(child, depth + 1)
  }

  for (const root of childrenByParent.get(null) ?? []) walk(root, 0)
  for (const realm of realms) {
    if (!visited.has(realm.key)) walk(realm, 0)
  }
  return result
}

/** 追加一行：默认挂到当前最后一行之下；空列表时为根。 */
export function appendRealm(realms: readonly PowerRealmDraft[]): PowerRealmDraft[] {
  const last = realms[realms.length - 1]
  const parentKey = last?.key ?? null
  return [
    ...realms,
    {
      key: createRealmKey(),
      name: '',
      realmType: 'sequence',
      parentKey,
      sortOrder: nextSiblingOrder(realms, parentKey),
      requirements: '',
      cost: '',
      uniqueSlot: false
    }
  ]
}

/** 删除一行：其子行上移一级，挂到被删行的父境下。 */
export function removeRealmAt(
  realms: readonly PowerRealmDraft[],
  index: number
): PowerRealmDraft[] {
  const removed = realms[index]
  if (!removed) return [...realms]
  const remaining = realms.filter((_, rowIndex) => rowIndex !== index)
  let nextOrder = nextSiblingOrder(remaining, removed.parentKey)
  return remaining.map((realm) => {
    if (realm.parentKey !== removed.key) return realm
    const updated = { ...realm, parentKey: removed.parentKey, sortOrder: nextOrder }
    nextOrder += 1
    return updated
  })
}

/** 上移 / 下移一行，并交换两行的顺序值，保持列表顺序与落库顺序一致。 */
export function moveRealm(
  realms: readonly PowerRealmDraft[],
  index: number,
  direction: -1 | 1
): PowerRealmDraft[] {
  const target = index + direction
  if (index < 0 || target < 0 || target >= realms.length) return [...realms]
  const current = realms[index]
  const sibling = realms[target]
  if (!current || !sibling) return [...realms]
  // 不跨越父子边界：上移不能越过自己的父境，下移不能越过自己的后代。
  if (sibling.key === current.parentKey) return [...realms]
  if (collectDescendantKeys(realms, current.key).has(sibling.key)) return [...realms]
  const next = [...realms]
  next[index] = { ...sibling, sortOrder: current.sortOrder }
  next[target] = { ...current, sortOrder: sibling.sortOrder }
  return next
}

/** 缩进：挂到上一行之下；上一行若已是自己的后代则拒绝（避免成环）。 */
export function indentRealm(realms: readonly PowerRealmDraft[], index: number): PowerRealmDraft[] {
  if (index <= 0) return [...realms]
  const current = realms[index]
  const previous = realms[index - 1]
  if (!current || !previous) return [...realms]
  if (collectDescendantKeys(realms, current.key).has(previous.key)) return [...realms]
  return realms.map((realm) =>
    realm.key === current.key
      ? {
          ...realm,
          parentKey: previous.key,
          sortOrder: nextSiblingOrder(realms, previous.key, current.key)
        }
      : realm
  )
}

/** 减少缩进：挂到当前父境的父境下；已是根则不变。 */
export function outdentRealm(realms: readonly PowerRealmDraft[], index: number): PowerRealmDraft[] {
  const current = realms[index]
  if (!current || current.parentKey === null) return [...realms]
  const parent = realms.find((realm) => realm.key === current.parentKey)
  const nextParentKey = parent?.parentKey ?? null
  return realms.map((realm) =>
    realm.key === current.key
      ? {
          ...realm,
          parentKey: nextParentKey,
          sortOrder: nextSiblingOrder(realms, nextParentKey, current.key)
        }
      : realm
  )
}

/**
 * 草稿 → 保存入参（`parentKey` 转成本次提交数组下标）。
 * 主大类尚未选择时返回 `null`，调用方不得提交。
 */
export function toWorldPowerStructureInput(
  draft: PowerStructureDraft
): WorldPowerStructureInput | null {
  if (draft.mainType === '') return null
  const indexByKey = new Map(draft.realms.map((realm, index) => [realm.key, index]))
  return {
    mainType: draft.mainType,
    plugins: [...draft.plugins],
    realms: draft.realms.map((realm, index) => {
      const parentIndex =
        realm.parentKey === null ? null : (indexByKey.get(realm.parentKey) ?? null)
      return {
        name: realm.name,
        sortOrder: realm.sortOrder,
        realmType: realm.realmType,
        parentIndex: parentIndex === index ? null : parentIndex,
        requirements: realm.requirements,
        cost: realm.cost,
        uniqueSlot: realm.uniqueSlot
      }
    })
  }
}
