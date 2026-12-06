/**
 * 境界体系命名空间（`powerSystem`）：右栏体系结构摘要、三步编辑弹窗、预览说明与校验提示。
 *
 * 主大类 / 附加机制 / 境界类型按 `src/shared/powerSystem.ts` 的枚举键映射文案；
 * 数据层只存枚举值，不存中文。说明区文案由渲染层经 `t()` 实时拼装，不落库。
 */
const powerSystem = {
  summary: {
    title: '体系结构',
    mainTypeLabel: '主大类',
    unknownMainType: '未识别',
    pluginCount: '附加机制 {{count}} 项',
    realmCount: '境界 {{count}} 境',
    topRealms: '前 3 境',
    noRealms: '尚未添加境界',
    emptyTitle: '尚未配置体系结构',
    emptyDesc: '选一个主大类，补上附加机制与境界列表，保存后生成体系结构',
    start: '开始配置',
    edit: '编辑体系结构'
  },
  mainType: {
    linear: {
      name: '等级直升',
      desc: '一条主序列逐级向上，境界之间是连续等级'
    },
    qualitative: {
      name: '大境质变',
      desc: '主序列按大境分段，跨段是质变，段内还可细分小境'
    },
    branch: {
      name: '路线分支',
      desc: '主序列在中途分出多条路线，分支各自继续延伸'
    },
    quota: {
      name: '名额果位',
      desc: '境界是有限名额或果位，同一位置只容一人'
    },
    trigger: {
      name: '条件顿悟',
      desc: '主序列之外，满足条件才能跃迁或顿悟'
    },
    multitrack: {
      name: '多轨并行',
      desc: '同一体系并行多条修行轨道，每条轨道有独立的境界序列'
    }
  },
  plugin: {
    resource_cost: {
      name: '资源消耗',
      desc: '晋升要付出灵石 / 材料 / 心力等代价，可逐条写进境界的「代价」'
    },
    unique_quota: {
      name: '唯一名额',
      desc: '境界是独占名额，同一位置只容一人，逐行勾选「唯一名额」'
    },
    condition_gate: {
      name: '条件门槛',
      desc: '晋升有硬性前置，例如血脉 / 身份 / 信物'
    },
    devour_fusion: {
      name: '吞噬融合',
      desc: '可以通过吞噬其它存在或融合材料来推进境界'
    },
    random_task: {
      name: '随机任务',
      desc: '晋升需要完成随机事件或试炼'
    },
    cycle_reset: {
      name: '周期重置',
      desc: '境界会随周期回落 / 重来，需要重新积累'
    },
    multitrack_extra: {
      name: '多轨扩展',
      desc: '允许同一体系维护多条并行轨道'
    }
  },
  realmType: {
    sequence: '主序列',
    branch: '分支',
    quota: '果位',
    parallel: '并行轨道'
  },
  dialog: {
    title: '体系结构',
    stepOf: '{{index}} · {{title}}',
    steps: {
      main: '主大类与机制',
      realms: '境界列表',
      preview: '预览与说明'
    },
    mainTitle: '主大类（单选）',
    mainHint: '主大类决定体系整体形态；改选不会清空已填写的境界列表。',
    mainRequired: '请先选择一个主大类',
    pluginsTitle: '附加机制（可多选）',
    pluginsHint: '附加机制叠加在主大类之上，用来补充资源、门槛、任务等规则。',
    realmsTitle: '境界列表',
    realmsHint: '每行一个境界；新行默认接在最后一行之下，可用缩进 / 减少缩进调整层级。',
    addRealm: '添加境界',
    realmsEmptyTitle: '还没有境界',
    realmsEmptyDesc: '点「添加境界」新增第一境',
    unnamedRealm: '未命名境界',
    realmTools: '境界操作',
    nameLabel: '名称',
    namePlaceholder: '例如：青云境',
    typeLabel: '类型',
    parentLabel: '父境',
    parentRoot: '无（根）',
    orderLabel: '顺序',
    requirementsLabel: '突破条件',
    requirementsPlaceholder: '例如：集齐三枚灵印',
    costLabel: '代价',
    costPlaceholder: '例如：消耗百年寿元',
    uniqueSlotLabel: '唯一名额',
    uniqueSlotDisabled: '当前主大类与附加机制不允许唯一名额',
    indent: '缩进（挂到上一行之下）',
    outdent: '减少缩进（上移一级）',
    moveUp: '上移',
    moveDown: '下移',
    deleteRealm: '删除境界',
    save: '保存体系结构',
    back: '上一步',
    next: '下一步',
    previewTitle: '推导骨架',
    previewHint: '父子关系由父境、顺序与境界类型实时推导，不写入关联关系。',
    previewEmptyTitle: '暂无可推导的境界',
    previewEmptyDesc: '回到上一步添加境界后再看骨架',
    previewRoot: '根',
    childOf: '父境：{{parent}}',
    descriptionTitle: '自动生成说明',
    descriptionMainType: '主大类：{{name}}',
    descriptionPlugins: '附加机制：{{plugins}}',
    descriptionPluginsNone: '无',
    descriptionRealms:
      '境界共 {{count}} 境：根 {{roots}}、分支 {{branches}}、果位 {{quotas}}、并行轨道 {{parallels}}；唯一名额 {{uniqueSlots}}，最大层级 {{maxDepth}}。',
    depthLabel: '层级分布',
    depthLine: '层级分布：{{distribution}}',
    depthItem: '第 {{depth}} 层 {{count}} 境',
    listSeparator: '、',
    insert: '插入正文',
    inserted: '说明已插入正文草稿',
    insertUnavailable: '正文编辑器未就绪，无法插入',
    insertHeading: '{{name}} · 境界体系',
    insertSkeletonTitle: '推导骨架',
    insertRoot: '{{name}}（根 · {{type}}）',
    insertChild: '{{parent}} → {{name}}（{{type}}）',
    saveFailed: '保存失败，请重试',
    saved: '体系结构已保存',
    validationTitle: '请先修正以下问题',
    discardTitle: '放弃体系结构修改？',
    discardMessage: '当前修改尚未保存，关闭后不会保留。',
    discardConfirm: '放弃修改'
  },
  issue: {
    inputInvalid: '提交内容不完整，请检查后重试',
    mainTypeInvalid: '请选择主大类',
    pluginInvalid: '附加机制不合法',
    pluginDuplicate: '附加机制重复',
    realmsInvalid: '境界列表格式不正确',
    tooManyRealms: '境界数量超过 500 行',
    realmNameEmpty: '境界名称不能为空',
    realmNameTooLong: '境界名称超过 120 字',
    realmNameDuplicate: '同一体系内境界名称不能重复',
    realmTypeInvalid: '境界类型不合法',
    sortOrderInvalid: '顺序必须是非负整数',
    parentIndexInvalid: '父境选择不合法',
    parentCycle: '父境关系不能成环',
    requirementsTooLong: '突破条件超过 2000 字',
    costTooLong: '代价超过 1000 字',
    uniqueSlotInvalid: '当前配置不允许唯一名额',
    uniqueSlotConflict: '同一父境下同一顺序只能有一个唯一名额',
    entityNotFound: '条目不存在或已删除',
    entityTypeMismatch: '该条目不是境界体系'
  }
}

export default powerSystem
