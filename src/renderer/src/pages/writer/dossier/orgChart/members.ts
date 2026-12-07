import type { BookRefRow } from '../../../../../../preload/types/worldEntity'
import { isOrgEntity } from './hierarchy'
import type { OrgChartMember, OrgEntityRow } from './types'

/** 成员候选：同一角色可能由多条 `belongs_to` 指向同一组织，需去重。 */
interface MemberCandidate {
  member: OrgChartMember
  sortOrder: number
  refId: number
}

/** 成员去重优先级：正向存储优先，其次 `sort_order, id` 最小。 */
function isBetterMember(next: MemberCandidate, current: MemberCandidate): boolean {
  const nextReversed = next.member.reversed === true ? 1 : 0
  const currentReversed = current.member.reversed === true ? 1 : 0
  if (nextReversed !== currentReversed) return nextReversed < currentReversed
  if (next.sortOrder !== current.sortOrder) return next.sortOrder < current.sortOrder
  return next.refId < current.refId
}

/**
 * `belongs_to` 成员：只看两端类型（一端组织、一端角色），不看存储方向；
 * 组织 → 角色视为反向存储，标 `reversed: true`。
 */
export function collectMembers(
  refs: readonly BookRefRow[],
  entityById: ReadonlyMap<number, OrgEntityRow>
): Map<number, OrgChartMember[]> {
  const byOrg = new Map<number, Map<number, MemberCandidate>>()
  for (const ref of refs) {
    if (ref.semanticCode !== 'belongs_to') continue
    const from = entityById.get(ref.fromId)
    const to = entityById.get(ref.toId)
    if (!from || !to || from.id === to.id) continue

    let org: OrgEntityRow
    let character: OrgEntityRow
    let reversed: boolean
    if (isOrgEntity(from) && to.entityType === 'character') {
      org = from
      character = to
      reversed = true
    } else if (from.entityType === 'character' && isOrgEntity(to)) {
      org = to
      character = from
      reversed = false
    } else {
      continue
    }

    let bucket = byOrg.get(org.id)
    if (!bucket) {
      bucket = new Map()
      byOrg.set(org.id, bucket)
    }
    const candidate: MemberCandidate = {
      member: {
        id: character.id,
        name: character.name,
        subType: character.subType,
        presetKey: character.presetKey,
        ...(reversed ? { reversed: true } : {})
      },
      sortOrder: ref.sortOrder,
      refId: ref.id
    }
    const existing = bucket.get(character.id)
    if (!existing || isBetterMember(candidate, existing)) bucket.set(character.id, candidate)
  }

  const result = new Map<number, OrgChartMember[]>()
  for (const [orgId, bucket] of byOrg) {
    result.set(
      orgId,
      [...bucket.values()]
        .sort((left, right) => left.sortOrder - right.sortOrder || left.refId - right.refId)
        .map((entry) => entry.member)
    )
  }
  return result
}

/** 平级候选：同一条 `peer` 双向落到两端，按 `sort_order, id` 保留最优。 */
function addPeer(
  target: Map<number, Map<number, { sortOrder: number; refId: number }>>,
  entityId: number,
  peerId: number,
  ref: BookRefRow
): void {
  let bucket = target.get(entityId)
  if (!bucket) {
    bucket = new Map()
    target.set(entityId, bucket)
  }
  const existing = bucket.get(peerId)
  if (
    !existing ||
    ref.sortOrder < existing.sortOrder ||
    (ref.sortOrder === existing.sortOrder && ref.id < existing.refId)
  ) {
    bucket.set(peerId, { sortOrder: ref.sortOrder, refId: ref.id })
  }
}

/** `peer` 只做平级展示，不参与父子推导。 */
export function collectPeers(
  refs: readonly BookRefRow[],
  orgIds: ReadonlySet<number>
): Map<number, number[]> {
  const candidates = new Map<number, Map<number, { sortOrder: number; refId: number }>>()
  for (const ref of refs) {
    if (ref.semanticCode !== 'peer') continue
    if (!orgIds.has(ref.fromId) || !orgIds.has(ref.toId) || ref.fromId === ref.toId) continue
    addPeer(candidates, ref.fromId, ref.toId, ref)
    addPeer(candidates, ref.toId, ref.fromId, ref)
  }

  const result = new Map<number, number[]>()
  for (const [entityId, bucket] of candidates) {
    result.set(
      entityId,
      [...bucket.entries()]
        .sort(
          (left, right) => left[1].sortOrder - right[1].sortOrder || left[1].refId - right[1].refId
        )
        .map(([peerId]) => peerId)
    )
  }
  return result
}
