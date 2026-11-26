/**
 * 机翻占位 · 待校
 * 世界观关系大图命名空间（`worldMap`）英文译文由机器翻译生成，尚未人工校对；如见生硬 / 歧义，以 zh-CN 为准。
 * key 须与 zh-CN 的 worldMap.ts 全等：由本文件 `satisfies ZhCNResources['worldMap']` 与 en/index.ts 的聚合 `satisfies` 双重约束，缺 key / 多 key 会在 typecheck 报错。
 */
import type { ZhCNResources } from '../zh-CN'

const worldMap = {
  loading: 'Loading relation map…',
  empty: 'No world relations to show yet',
  emptyDesc:
    'Create relations between worldviews, factions, characters, or items and the map will appear here.',

  canvasLabel: 'World relation map canvas',
  nodeDegree: '{{count}} relations',
  unlinkedTitle: 'Unlinked nodes',

  groupHierarchy: 'Hierarchy',
  groupBelonging: 'Belonging',
  groupCharacter: 'Character',
  groupOther: 'Other',

  edgeSuperior: 'Superior',
  edgeSubordinate: 'Subordinate',
  edgePeer: 'Peer',
  edgeBelonging: 'Belongs to',
  edgeOther: 'Custom relation',

  clusterWorldview: 'Worldview',
  clusterFaction: 'Faction',
  clusterUnassigned: 'Unassigned',

  typeWorldview: 'Worldview',
  typeFaction: 'Faction',
  typeCharacter: 'Character',
  typeItem: 'Item',

  unnamed: 'Unnamed',
  none: 'Not set',

  filterTitle: 'Filters',
  filterTypes: 'Entity types',
  filterGroups: 'Relation groups',
  showLinkedOnly: 'Linked only',
  showUnlinked: 'Show unlinked nodes',

  searchPlaceholder: 'Search name, alias, or subtype',
  searchResults: 'Search results',
  searchEmpty: 'No matching nodes',

  legendTitle: 'Legend',
  legendEdges: 'Relation edges',
  legendTypes: 'Entity types',
  legendHierarchy: 'Hierarchy · solid + arrow',
  legendBelonging: 'Belonging · dashed + arrow',
  legendCharacter: 'Character · solid',
  legendOther: 'Other · dotted',
  legendSiblingHint:
    'Known sibling seniority adds a one-way arrow; otherwise the label reads brother / sister from the source and no arrow is drawn.',

  detailsEmpty: 'Select a node',
  detailsHint: 'Search or click a canvas node to see its full profile and grouped relations.',
  detailsType: 'Type',
  detailsSubtype: 'Subtype',
  detailsAliases: 'Aliases',
  detailsTags: 'Tags',
  detailsDegree: 'Relations',
  detailsBasics: 'Basics',
  detailsCategoryFields: 'Subtype fields',
  detailsBody: 'Body',
  detailsLoading: 'Loading details…',
  detailsLoadFailed: 'Failed to load details',
  detailsRetry: 'Retry',
  detailsMissing: 'This entry no longer exists',
  detailsBirthTimeline: '{{timeline}} · {{year}}',
  detailsRelations: 'Relations',
  detailsNoRelations: 'This node has no relations yet',
  detailsReadonly: 'Details come from the world library and are read-only here.',

  zoomLabel: 'Canvas zoom',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit to canvas',
  zoomPercent: '{{percent}}%'
} satisfies ZhCNResources['worldMap']

export default worldMap
