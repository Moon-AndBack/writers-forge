import type { BookRefRow } from '../../../../../../preload/types/worldEntity'
import { deriveHierarchy, isOrgEntity, type ParentEdge } from './hierarchy'
import { collectMembers, collectPeers } from './members'
import type {
  OrgChartConflict,
  OrgChartConflictKind,
  OrgChartNode,
  OrgChartResult,
  OrgEntityRow
} from './types'

/** 冲突展示顺序：方向冲突 → 环 → 多父，同类按首个实体 id / 行 id 稳定排序。 */
const CONFLICT_ORDER: Record<OrgChartConflictKind, number> = {
  direction: 0,
  cycle: 1,
  'multi-parent': 2
}

/** 冲突排序（纯展示用，保证同输入下输出顺序稳定）。 */
function compareConflicts(left: OrgChartConflict, right: OrgChartConflict): number {
  const kind = CONFLICT_ORDER[left.kind] - CONFLICT_ORDER[right.kind]
  if (kind !== 0) return kind
  const entity = (left.entityIds[0] ?? 0) - (right.entityIds[0] ?? 0)
  if (entity !== 0) return entity
  return (left.refIds[0] ?? 0) - (right.refIds[0] ?? 0)
}

/** 推导组织架构（纯函数）。 */
export function buildOrgChart(
  entities: readonly OrgEntityRow[],
  refs: readonly BookRefRow[]
): OrgChartResult {
  const entityById = new Map<number, OrgEntityRow>()
  const orgIds = new Set<number>()
  for (const entity of entities) {
    entityById.set(entity.id, entity)
    if (isOrgEntity(entity)) orgIds.add(entity.id)
  }

  const hierarchy = deriveHierarchy(refs, orgIds)

  const members = collectMembers(refs, entityById)
  const peers = collectPeers(refs, orgIds)

  const node = (id: number, parentEdge?: ParentEdge): OrgChartNode => {
    const info = entityById.get(id)
    return {
      id,
      entityType: 'faction',
      name: info?.name ?? '',
      subType: info?.subType ?? '',
      presetKey: info?.presetKey ?? '',
      aliases: [...(info?.aliases ?? [])],
      members: members.get(id) ?? [],
      children: (hierarchy.childEdges.get(id) ?? []).map((edge) => node(edge.childId, edge)),
      ...(parentEdge === undefined
        ? {}
        : {
            hierarchyEdge: {
              refId: parentEdge.refId,
              sourceCode: parentEdge.sourceCode,
              sourceFromId: parentEdge.sourceFromId
            }
          }),
      extraParentIds: (hierarchy.extra.get(id) ?? []).map((edge) => edge.parentId),
      peers: peers.get(id) ?? []
    }
  }

  const rootOrder = (id: number): number => {
    const children = hierarchy.childEdges.get(id)
    return children && children.length > 0 ? children[0].sortOrder : Number.POSITIVE_INFINITY
  }

  // 无主父即根：无上级势力（含无下级、只有平级者）全部进主树，不再产出孤儿。
  const roots: OrgChartNode[] = []
  for (const id of [...orgIds].sort((left, right) => left - right)) {
    if (hierarchy.primary.has(id)) continue
    roots.push(node(id))
  }
  roots.sort((left, right) => rootOrder(left.id) - rootOrder(right.id) || left.id - right.id)

  const conflicts = [...hierarchy.conflicts].sort(compareConflicts)

  return { roots, orphans: [], conflicts }
}
