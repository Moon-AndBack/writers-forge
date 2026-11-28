/**
 * 设定档案五域命名空间（`dossier`）：世界观 / 角色 / 势力 / 境界体系 / 物品功法五模块共享的
 * 界面文案（卡片网格、新建弹窗、右栏详情编辑）。
 *
 * 域名词（世界观 / 角色 / …）取自 `module` 命名空间（键即模块 id），
 * 本 ns 文案以 `{{module}}` 插值复用（如 `t('createAction', { module })`），
 * 避免为五域各写一套平行文案。
 *
 * 不译项：卡片标题 / 简介 / 正文、关系对端名与关系说明、体系类型名称
 * 与自定义属性名值均为**用户数据**，不在此列。
 */
const dossier = {
  gridAria: '{{module}}卡片列表',
  unnamed: '未命名',
  /** 历史未分类数据（`subtype_id = NULL`）的占位文案；不提供回选入口。 */
  subTypeUncategorized: '未分类',
  /** 类别必填提示（新建 / 编辑弹窗共用）。 */
  subTypeRequired: '请选择类别',
  emptyTitle: '还没有{{module}}',
  emptyDesc: '点标题栏左上角的加号新建第一条',
  /**
   * 设定档案筛选（标题栏筛选行：五域非编辑态显示，点进右栏正文后让位给格式工具栏）：
   * 条件按模块分桶、切模块各自保留；搜索只模糊匹配实体名称与别名（不含正文）。
   */
  filter: {
    /** 列表项：全部。 */
    all: '全部',
    /** 分类下拉首项：不过滤分类。 */
    allSubtypes: '全部分类',
    subtypeAria: '按分类筛选',
    searchPlaceholder: '搜索实体名称或别名',
    searchAria: '搜索实体名称或别名',
    /** 搜索框右侧按钮：提交关键词并切到该模块（aria-label / title）。 */
    search: '搜索',
    emptyTitle: '无匹配结果',
    emptyDesc: '换个关键词或子类再试',
    /** 搜索结果计数（浮层内只报数，不列条目）；0 条时用 `noMatch`。 */
    matchCount: '匹配 {{count}} 项',
    noMatch: '无匹配',
    /** 浮层所属模块不是当前活动模块：关键词要切过去才生效。 */
    applyOnSwitch: '切换到「{{module}}」后生效'
  },
  createAction: '新建{{module}}',
  createDialog: {
    title: '新建{{module}}',
    nameLabel: '名称',
    namePlaceholder: '输入名称',
    subTypeLabel: '子类',
    subTypePlaceholder: '选择或新增子类',
    addSubType: '新增分类',
    addSubTypePlaceholder: '输入新分类名',
    deleteSubType: '删除分类',
    deleteSubTypeTitle: '删除分类',
    deleteSubTypeMessage: '确定删除自定义分类「{{name}}」？该分类下仍有条目时将无法删除。',
    /** 预设分类删除被拒（数据层 `notCustom`）。 */
    deleteSubTypeDisabled: '预设分类不可删除',
    /** 分类下仍有条目删除被拒（数据层 `inUse`），`count` 为未删除条目数。 */
    deleteSubTypeInUse: '该分类下仍有 {{count}} 个条目，无法删除',
    /** 其余失败（含未预期异常）。 */
    deleteSubTypeFailed: '删除分类失败，请重试',
    /** 编辑弹窗内：正在编辑的条目所属分类不可删。 */
    deleteSubTypeLockedEditHint: '正在编辑的条目属于该分类，请先把条目改到其他分类再删除'
  },
  cardEmptyDesc: '暂无简介',
  /** 卡片「首次登场」位置行（仅匹配章节正文）。 */
  firstAppearance: '首次登场',
  /** 卡片「最后登场」位置行（与首次同章时不单独显示）。 */
  lastAppearance: '最后登场',
  /** 实体尚未在章节正文中出现（弱化色）。 */
  firstAppearanceNone: '尚未登场',
  /** 最后登场空态文案（从未登场时与首次共用一行）。 */
  lastAppearanceNone: '尚未登场',
  editAction: '编辑',
  /** 卡片「关联关系」按钮（aria-label / title）。 */
  relationsAction: '关联关系',
  editDialog: {
    title: '编辑{{module}}',
    nameLabel: '名称',
    namePlaceholder: '输入名称',
    subTypeLabel: '类别',
    aliasesLabel: '别名',
    aliasesPlaceholder: '输入别名',
    addAlias: '添加别名'
  },
  /** 角色基本信息（`world_character.gender`）：新建 / 编辑弹窗共用。 */
  characterProfile: {
    genderLabel: '性别',
    genderUnset: '未设定',
    genderMale: '男',
    genderFemale: '女',
    genderCustom: '自定义',
    genderCustomLabel: '自定义性别',
    genderCustomPlaceholder: '输入性别'
  },
  /** 关联关系独立弹窗（标题 + 分区标题）。 */
  relationsDialog: {
    title: '关联关系'
  },
  /** 势力组织架构视图（势力模块中栏的「卡片 / 架构」切换）。 */
  orgChart: {
    viewLabel: '设定视图',
    viewCards: '卡片',
    viewTree: '架构',
    canvasLabel: '势力组织架构画布',
    zoomLabel: '画布缩放',
    zoomIn: '放大',
    zoomOut: '缩小',
    fit: '适应画布',
    zoomPercent: '{{percent}}%',
    memberCount: '{{count}} 人',
    collapse: '收起 {{count}} 个下级',
    expand: '展开 {{count}} 个下级',
    reversed: '关系方向与预期相反',
    emptyTitle: '还没有可展示的层级',
    emptyDesc: '在势力的「关联关系」中添加「上级 / 下级」后，这里会自动拼出组织架构',
    unlinkedTitle: '未连线势力',
    unlinkedHint: '没有层级、归属或平级关系的势力，点击可查看详情',
    legendPeer: '平级 · 虚线',
    edgeSuperior: '上级',
    edgeSubordinate: '下级',
    edgeBelonging: '属于',
    edgePeer: '平级',
    orphans: '未接入层级',
    orphanHint: '没有上级、也没有下级的势力',
    conflicts: {
      title: '数据问题（{{count}}）',
      hint: '以下势力间层级关系存在冲突，已按可渲染方向处理，不阻断展示；可在「关联关系」中修正。',
      direction: '方向冲突',
      cycle: '环',
      line: '{{kind}}：{{names}}',
      multiParentLine: '多父：{{child}}（副父 {{parents}}）',
      refs: '关系 #{{ids}}'
    }
  },
  /** 角色人物关系图（角色模块中栏的「卡片 / 关系图」切换）。 */
  characterGraph: {
    viewLabel: '角色视图',
    viewCards: '卡片',
    viewGraph: '关系图',
    canvasLabel: '人物关系图画布',
    zoomLabel: '画布缩放',
    zoomIn: '放大',
    zoomOut: '缩小',
    fit: '适应画布',
    zoomPercent: '{{percent}}%',
    hint: '拖动节点调整位置，滚轮或右下角控件缩放；箭头表示有向关系（含可判长幼的兄弟姐妹），无箭头实线表示对称关系；无法判断长幼的兄弟姐妹按起点性别显示兄弟 / 姐妹，不画箭头',
    counts: '{{characters}} 位角色 · {{relations}} 条关系',
    relationCount: '{{count}} 条关系',
    typeLabel: '角色',
    unlinkedTitle: '未连线角色',
    unlinkedHint: '还没有人物关系的角色，点击可查看详情',
    resetLayout: '重新布局',
    emptyNoRelationsTitle: '还没有人物关系',
    emptyNoRelationsDesc:
      '切回卡片视图，在角色卡片的「关联关系」中添加人物关系后，这里会自动生成关系图',
    duplicateWarning: '有 {{count}} 对角色存在多条关系，图中只显示其中一条',
    legend: {
      arrow: '箭头 = 有向关系（含可判长幼的兄弟姐妹）',
      line: '无箭头实线 = 对称关系（兄弟姐妹未定长幼时也是）',
      groups: '关系分组计数'
    },
    group: {
      kin: '亲缘',
      mentorship: '师承',
      rank: '上下级',
      friendly: '友好',
      hostile: '敌对',
      other: '其他'
    }
  },
  dialog: {
    /** 右栏有未保存改动时切换条目：两态确认（保存并切换 / 不保存）。 */
    unsavedSwitch: {
      title: '有未保存的改动',
      message: '当前条目的改动尚未保存。点「保存」先落库再继续，点「不保存」放弃这些改动直接继续。',
      discard: '不保存'
    }
  },
  detail: {
    emptyTitle: '未选中{{module}}',
    emptyDesc: '在左侧点选一张卡片，即可查看详情',
    emptyValue: '暂无',
    /** 右栏上段无子类字段时的空态（角色 / 未分类条目）。 */
    noSubtypeFields: '暂无可填写的子类专属字段',
    nameLabel: '名称',
    namePlaceholder: '输入名称',
    subTypeLabel: '子类',
    subTypePlaceholder: '选择或新增子类',
    gradeLabel: '品阶',
    gradePlaceholder: '如：上品',
    rankLabel: '档位',
    rankPlaceholder: '如：3',
    /** 角色出生年（仅角色右栏；按时间线独立，数值为带符号整数）。 */
    characterAge: {
      title: '出生年',
      timeline: '时间线',
      birthYearLabel: '出生年',
      birthYearPlaceholder: '如：111 或 -20',
      birthYear: '出生年：{{year}}',
      unsetHint: '每条时间线独立记录出生年；填好出生年后，点底部「保存」落库。',
      incompleteHint: '出生年尚未填写或输入非法：输入尚未生效；该时间线已有出生年会保留到填好。',
      birthYearInvalid: '出生年需为整数',
      clearAnchor: '清除此时间线出生年'
    },
    /** 境界体系唯一专属字段（`world_power_system.kind`）。 */
    powerKindLabel: '体系类型',
    powerKindPlaceholder: '如：线性 / 多途径 / 果位',
    aliasesLabel: '别名',
    aliasesPlaceholder: '输入别名',
    addAlias: '添加别名',
    bodyPlaceholder: '填写详细设定…',
    tagsLabel: '标签',
    tagsPlaceholder: '回车或逗号添加标签',
    relationsEmpty: '暂无关系',
    addRelation: '添加关系',
    relation: {
      moduleLabel: '模块',
      modulePlaceholder: '选择模块',
      categoryLabel: '类别',
      categoryPlaceholder: '选择类别',
      categoryAll: '全部',
      targetLabel: '具体项目',
      targetSearchPlaceholder: '输入名称或别名搜索具体项目',
      alreadyRelated: '已关联',
      typeLabel: '关系类型',
      typePlaceholder: '选择关系类型',
      /**
       * 关系类型名（下拉选项 / 类型名兜底）。键即 `semantic_code`（与 `module` ns 的模块 id 同口径，
       * 直接用码本身作键，不做驼峰转换）。
       */
      typeName: {
        superior: '上级',
        subordinate: '下级',
        peer: '平级',
        belongs_to: '属于',
        parent_of: '父母',
        child_of: '子女',
        mentor_of: '师父',
        apprentice_of: '徒弟',
        leader_of: '上司',
        reports_to: '下属',
        sibling_of: '兄弟姐妹',
        spouse_of: '配偶',
        friend_of: '朋友',
        ally_of: '盟友',
        fellow_disciple_of: '同门',
        enemy_of: '敌人',
        rival_of: '对手',
        lover_of: '恋人'
      },
      /**
       * 对端身份标签：直接描述**对端**的身份（不以「我」为中心），与对端名拼成
       * 「标签 对端名」。`out` = 当前条目是 `from`，`in` = 当前条目是 `to`；`peer` 不建 key
       * （无前缀，只显示对端名）。`belongs_to` 同样不建 key：归属关系一律只显示对端名，
       * 不留「属于 / 所属」前缀（类型名仍取上面的 `typeName.belongs_to`）。
       *
       * 人物对称码（兄弟姐妹 / 配偶 / 朋友 / 盟友 / 同门 / 敌人 / 对手 / 恋人）只建 `out`
       * key，`inLabels` 回退 `outLabels`，出 / 入边显示同一标签；有向码 6 个 `out` / `in`
       * 各建 key，标签随方向对调（如 `parent_of`：出「子女」、入「父母」）。
       */
      peerLabel: {
        out: {
          superior: '下级',
          subordinate: '上级',
          parent_of: '子女',
          child_of: '父母',
          mentor_of: '徒弟',
          apprentice_of: '师父',
          leader_of: '下属',
          reports_to: '上司',
          sibling_of: '兄弟姐妹',
          spouse_of: '配偶',
          friend_of: '朋友',
          ally_of: '盟友',
          fellow_disciple_of: '同门',
          enemy_of: '敌人',
          rival_of: '对手',
          lover_of: '恋人'
        },
        in: {
          superior: '上级',
          subordinate: '下级',
          parent_of: '父母',
          child_of: '子女',
          mentor_of: '师父',
          apprentice_of: '徒弟',
          leader_of: '上司',
          reports_to: '下属'
        }
      },
      /**
       * 亲缘称谓（父母 / 子女按对端性别；兄弟姐妹按双方共同时间线的出生年比较长幼）。
       *
       * - 父母 / 子女：`father` / `mother` / `son` / `daughter`；
       * - 兄弟姐妹：可比长幼时用 `elderBrother` / `youngerBrother` / `elderSister` /
       *   `youngerSister`，无法比较（无共同时间线 / 结论冲突 / 缺出生年）时按性别回退
       *   `brother` / `sister`，缺性别回退 `sibling`；
       * - 亲缘边标签：有向边（父母 / 子女）与可判长幼的兄弟姐妹都由 `relationKin` 直接取
       *   起点称谓（`父亲` / `哥哥` 等），不再拼模板；`edgeDirected` / `edgeSymmetric`
       *   模板暂无调用，保留待扩展。
       */
      kin: {
        father: '父亲',
        mother: '母亲',
        son: '儿子',
        daughter: '女儿',
        elderBrother: '哥哥',
        youngerBrother: '弟弟',
        elderSister: '姐姐',
        youngerSister: '妹妹',
        brother: '兄弟',
        sister: '姐妹',
        sibling: '兄弟姐妹',
        edgeDirected: '{{from}} → {{to}}',
        edgeSymmetric: '{{elder}} ↔ {{younger}}'
      },
      /** 关系按「当前条目 → 对端」记录时的层级方向提示（新增关系类型下拉下方）。 */
      hierarchyHint:
        '选「上级」表示当前条目是对端的上级（对端卡片会显示「上级 当前条目名」，本条目卡片显示「下级 对端名」）。',
      /** 角色 → 物品时提示自动反向存储。 */
      reverseHint: '将记录为：物品属于角色',
      custom: '自定义关系',
      noteLabel: '备注',
      notePlaceholder: '备注（可选）',
      edit: '编辑关系',
      collapse: '收起编辑',
      incomingTitle: '被引用',
      incomingEmpty: '暂无被引用关系',
      /** 「被引用」区说明：关系由对方发起，可改可删，但关联对象只读。 */
      incomingHint: '这些关系由对方条目发起：可改类型 / 备注，或删除；关联对象只读。',
      /** 入边类型下拉提示：语义码仍读「对方 → 当前条目」。 */
      incomingTypeHint:
        '类型按「对方 → 当前条目」记录：选「上级」即对方是当前条目的上级，胶囊显示「上级 对方名」；人物关系按同一口径读作「父母 对方名」「子女 对方名」等；选「属于」即对方属于当前条目，胶囊只显示对方名（归属关系不带「属于 / 所属」前缀）。',
      /** 删除关系二次确认（出边 / 入边共用，`name` 为对端名称）。 */
      removeMessage: '确定删除与「{{name}}」的这条关系？删除后不可恢复。',
      /** 胶囊删除按钮的无障碍标签（`name` 为对端名称）。 */
      removePill: '移除与「{{name}}」的关系'
    },
    removeRelation: '删除关系',
    delete: '删除',
    deleteTitle: '删除{{module}}',
    deleteMessage: '确定删除「{{name}}」？其别名、标签与关系将一并移除，此操作不可恢复。',
    worldviewFields: {
      era: '时代/纪元',
      scale: '规模',
      population: '人口',
      epoch: '纪元名',
      coordinates: '坐标',
      climate: '气候',
      area: '面积',
      terrain: '地形',
      language: '语言',
      customs: '习俗',
      religion: '宗教',
      art: '艺术',
      lifespan: '寿命',
      body_size: '体型',
      reproduction: '繁衍',
      habits: '习性',
      currency: '货币',
      tax_rate: '税率',
      trade_routes: '贸易路线',
      resources: '资源',
      physics: '物理法则',
      magic: '魔法法则',
      taboo: '禁忌',
      boundary: '边界'
    },
    itemFields: {
      attack: '攻击力',
      durability: '耐久',
      weight: '重量',
      material: '材质',
      tier: '品阶',
      practice: '修炼方式',
      cost: '消耗',
      requirement: '修炼条件',
      effect: '药效',
      side_effect: '副作用',
      difficulty: '炼制难度',
      shelf_life: '保质期',
      talent_type: '天赋类型',
      awaken_condition: '觉醒条件',
      growth: '成长性',
      limitation: '限制',
      defense: '防御力',
      slot: '部位',
      set_bonus: '套装',
      usage: '用途',
      grade_label: '品级',
      origin: '产地',
      reserve: '储量'
    },
    factionFields: {
      gate: '山门',
      disciples: '弟子数',
      heritage: '功法传承',
      precepts: '戒律',
      patriarch: '族长',
      family_rules: '家规',
      bloodline: '血脉',
      ancestral_teaching: '祖训',
      territory: '疆域',
      law: '律法',
      army: '军队',
      capital: '都城',
      business: '经营范围',
      funds: '资金',
      branches: '分号',
      reputation: '信誉',
      form: '组织形式',
      members: '成员数',
      goal: '目标',
      freedom: '自由度',
      doctrine: '教义',
      ritual: '仪式',
      taboo: '禁忌',
      sphere: '势力范围'
    },
    customFields: {
      title: '自定义字段',
      empty: '还没有自定义字段，点击下方按钮添加',
      hint: '最多 64 条，字段名 64 字符内，字段值 2000 字符内；点右栏底部「保存」落库',
      key: '字段名',
      keyPlaceholder: '如：品阶',
      value: '字段值',
      valuePlaceholder: '如：上品',
      add: '添加字段',
      remove: '删除字段'
    }
  }
}

export default dossier
