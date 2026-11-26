/**
 * 世界观关系大图命名空间（`worldMap`）：三态、筛选 / 搜索、画布 / 图例、节点与右栏详情。
 *
 * 只承载四类图（世界观 / 势力 / 人物 / 物品）的界面文案；关系类型名仍走
 * `dossier` ns 的 `useRelationLabels`，不在本 ns 复制一份。
 * key 为真源；en 须保持全等（`satisfies ZhCNResources` 约束）。
 */
const worldMap = {
  loading: '正在加载关系图…',
  empty: '还没有可展示的设定关系',
  emptyDesc: '在世界观、势力、人物或物品之间建立关系后，这里会自动生成关系图。',

  canvasLabel: '世界观关系图画布',
  nodeDegree: '{{count}} 条关系',
  unlinkedTitle: '未连线节点',

  groupHierarchy: '层级',
  groupBelonging: '归属',
  groupCharacter: '人物',
  groupOther: '其他',

  edgeSuperior: '上级',
  edgeSubordinate: '下级',
  edgePeer: '平级',
  edgeBelonging: '属于',
  edgeOther: '自定义关系',

  clusterWorldview: '世界观',
  clusterFaction: '势力',
  clusterUnassigned: '未归属',

  typeWorldview: '世界观',
  typeFaction: '势力',
  typeCharacter: '人物',
  typeItem: '物品',

  unnamed: '未命名',
  none: '未填写',

  filterTitle: '筛选',
  filterTypes: '实体类型',
  filterGroups: '关系分组',
  showLinkedOnly: '仅显示已连线',
  showUnlinked: '显示未连线节点',

  searchPlaceholder: '搜索名称、别名或子类',
  searchResults: '搜索结果',
  searchEmpty: '没有匹配的节点',

  legendTitle: '图例',
  legendEdges: '关系边',
  legendTypes: '实体类型',
  legendHierarchy: '层级 · 实线 + 箭头',
  legendBelonging: '归属 · 虚线 + 箭头',
  legendCharacter: '人物 · 实线',
  legendOther: '其他 · 点线',
  legendSiblingHint:
    '人物组里可判长幼的兄弟姐妹画单向箭头；无法判断时长幼标签按起点性别显示「兄弟 / 姐妹」，不画箭头。',

  detailsEmpty: '选择一个节点',
  detailsHint: '搜索或点击画布节点，查看完整设定与分组关系。',
  detailsType: '类型',
  detailsSubtype: '子类',
  detailsAliases: '别名',
  detailsTags: '标签',
  detailsDegree: '关联数',
  detailsBasics: '基本信息',
  detailsCategoryFields: '分类专属字段',
  detailsBody: '正文',
  detailsLoading: '正在加载详情…',
  detailsLoadFailed: '详情加载失败',
  detailsRetry: '重试',
  detailsMissing: '条目已不存在',
  detailsBirthTimeline: '{{timeline}} · {{year}}',
  detailsRelations: '关系',
  detailsNoRelations: '该节点暂无关系',
  detailsReadonly: '详情数据来自设定库，此处只读展示。',

  zoomLabel: '画布缩放',
  zoomIn: '放大',
  zoomOut: '缩小',
  fit: '适应画布',
  zoomPercent: '{{percent}}%'
}

/** 世界观关系大图资源结构类型（供 en 同名文件 `satisfies` 约束）。 */
export type ZhCNWorldMapResources = typeof worldMap

export default worldMap
