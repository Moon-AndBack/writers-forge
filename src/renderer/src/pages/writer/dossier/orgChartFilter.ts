/**
 * 组织架构视图的筛选裁剪（纯函数，无 React / IPC 依赖）。
 *
 * 架构视图先按全量关系 `buildOrgChart`，再按命中的势力 id 裁剪：
 * - 节点自身命中，或任一后代命中 → 保留（未命中的上级仅作祖先上下文）；
 * - 自身与全部后代都未命中 → 剪掉整条分支；
 * - `orphans` 没有下级，只保留自身命中项；
 * - 命中的根即使下级全被剪掉仍保留；
 * - `conflicts` 反映全书关系问题，原样保留，不随筛选隐藏。
 *
 * 未变化的子树沿用原节点引用，避免无谓重渲染。
 */
import type { OrgChartNode, OrgChartResult } from './orgChart'

/** 递归裁剪单个节点；自身命中或有命中后代时返回保留节点，否则返回 null。 */
function pruneNode(node: OrgChartNode, matchedIds: ReadonlySet<number>): OrgChartNode | null {
  let changed = false
  const children: OrgChartNode[] = []
  for (const child of node.children) {
    const kept = pruneNode(child, matchedIds)
    if (kept === null) {
      changed = true
      continue
    }
    if (kept !== child) changed = true
    children.push(kept)
  }

  if (!matchedIds.has(node.id) && children.length === 0) return null
  return changed ? { ...node, children } : node
}

/** 按命中势力 id 裁剪全量组织架构；`conflicts` 不参与筛选。 */
export function filterOrgChart(
  result: OrgChartResult,
  matchedIds: ReadonlySet<number>
): OrgChartResult {
  const roots: OrgChartNode[] = []
  for (const root of result.roots) {
    const kept = pruneNode(root, matchedIds)
    if (kept !== null) roots.push(kept)
  }

  return {
    roots,
    orphans: result.orphans.filter((node) => matchedIds.has(node.id)),
    conflicts: result.conflicts
  }
}
