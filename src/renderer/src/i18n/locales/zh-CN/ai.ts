/**
 * AI 文案命名空间（`ai`）：设置页 AI 配置分区，以及后续右栏 AI 对话面板。
 *
 * 约定：
 * - 错误码文案与主进程 `AiErrorCode` 的 15 个值一一对应（`error.*`），供设置页与
 *   对话面板共用；渲染层以静态映射取用，不做字符串拼接 key。
 * - 服务商展示名（DeepSeek / opencode）为品牌标识，保持原文。
 */
const ai = {
  section: {
    title: 'AI 助手'
  },
  assistant: {
    enabled: {
      label: '启用 AI 助手',
      description: '关闭后写作页右栏的「AI」页签隐藏；配置与会话历史保留，重新开启即恢复'
    }
  },
  provider: {
    label: '服务商',
    description: '选择提供模型服务的平台',
    deepseek: 'DeepSeek',
    opencode: 'OpenCode Go',
    opencodeHint: 'OpenCode Go 使用 OpenAI 兼容接口',
    modelHint: '模型在写作页右栏选择'
  },
  baseUrl: {
    label: 'Base URL',
    description: '接口地址，需包含版本路径',
    placeholder: 'https://api.deepseek.com/v1',
    placeholderOpencode: 'https://opencode.ai/inference/go',
    hint: '可填中转站；留空恢复默认'
  },
  catalog: {
    label: '模型目录',
    description: '识别模型上下文窗口；离线用内置基线',
    refresh: '刷新模型目录',
    loading: '正在刷新模型目录…',
    summary: '已收录 {{count}} 个模型',
    updatedAt: '更新于 {{time}}',
    stale: '目录已过期，建议刷新',
    idle: '尚未获取目录，将使用内置基线',
    failed: '刷新模型目录失败：{{message}}'
  },
  compression: {
    enabled: {
      label: '启用自动压缩',
      description: '发送前窗口达 80% 压缩较早对话；关闭后仍省略但不生成摘要'
    },
    window: {
      label: '自定义上下文窗口',
      description: '目录外模型手填窗口（1024–1000 万），保存即生效',
      modelPlaceholder: '模型 ID',
      tokensPlaceholder: 'tokens',
      save: '保存',
      remove: '删除',
      empty: '尚未自定义任何模型窗口',
      modelRequired: '请先填写模型 ID',
      invalidTokens: '窗口需为 1024–10000000 之间的整数',
      saveFailed: '保存失败，请重试'
    }
  },
  apiKey: {
    label: 'API Key',
    description: '密钥经系统安全存储加密后保存在本地',
    placeholder: '输入 API Key',
    placeholderSaved: '已保存 {{masked}}，输入新密钥以替换',
    saved: '已保存：{{masked}}',
    save: '保存',
    clear: '清除',
    encryptionUnavailable: '当前环境不支持安全存储，无法保存密钥',
    opencodeHint: '需使用 OpenCode Console 生成的 oc_sk_ 开头的 Personal API Key',
    savedToast: 'API Key 已保存',
    clearedToast: 'API Key 已清除',
    saveFailed: 'API Key 操作失败，请重试'
  },
  test: {
    label: '测试连接',
    description: '拉取模型列表验证配置，不发送任何正文',
    button: '测试',
    testing: '正在测试…',
    success: '连接成功',
    failed: '连接失败：{{message}}',
    latency: '延迟 {{latency}} ms'
  },
  error: {
    network: '网络错误，请检查网络连接或 Base URL',
    timeout: '请求超时，请稍后重试',
    auth: '鉴权失败，请检查 API Key',
    rate_limit: '请求过于频繁，请稍后重试',
    invalid_request: '请求参数有误，请检查 Base URL 与模型 ID',
    upstream: '服务商返回错误，请稍后重试',
    invalid_response: '模型返回的内容无法解析，请重试',
    aborted: '请求已取消',
    unknown: '未知错误，请稍后重试',
    plan_restricted: '当前档位不支持该模型，请更换模型或升级档位',
    session_missing: '会话标识缺失，请重新打开对话后重试',
    auth_missing: '尚未配置 API Key',
    auth_invalid: 'API Key 无效或已过期，请重新填写',
    forbidden: '无权访问该模型（地区限制或账号权限不足），请更换模型或检查账号权限',
    insufficient_quota: '账户余额不足，请充值后重试'
  },
  message: {
    /** 上游报错中断的结构化标记（随消息 `status` 展示，不进正文）。 */
    interrupted: '此回复因错误中断',
    /** 跨章会话中，来自其它章消息的来源提示（这类消息不可回插正文）。 */
    otherChapter: '此回复来自 {{place}}，不能回插本章正文',
    /** 来源章已不在当前书章节列表中（软删除 / 回收站）时的占位位置串。 */
    deletedChapter: '已删除的章节',
    /** 跨章来源提示的跳转按钮 aria-label / title。 */
    openChapterAria: '跳转到「{{place}}」',
    /** 气泡内长文本（选中预览）展开 / 收起。 */
    expand: '展开',
    collapse: '收起',
    /** 历史气泡上的上下文快照：携带类型 + 字数（悬停看前段片段）。 */
    contextFull: '携带全章',
    contextSelection: '携带选区',
    contextChars: '{{count}} 字',
    /** 上下文压缩分隔行（不是气泡，不进正文）。 */
    compacted: '已压缩前 {{rounds}} 轮对话',
    /** 摘要生成失败 / 后续再超限时的纯截断说明。 */
    truncated: '摘要暂不可用，已省略较早的 {{rounds}} 轮对话'
  },
  panel: {
    model: {
      label: '模型',
      aria: '切换模型（会被记住，下次打开沿用）',
      loading: '正在获取模型列表…',
      empty: '未获取到模型，将使用默认模型',
      refresh: '刷新',
      refreshAria: '刷新模型列表',
      failed: '获取模型失败：{{message}}',
      saveFailed: '模型切换保存失败，请重试'
    },
    action: {
      label: '功能',
      polish: '润色',
      continue: '续写',
      rewrite: '重写本段',
      translate: '翻译',
      chat: '自由对话'
    },
    carry: {
      full: '携带全文',
      selection: '携带选中文本',
      fullLabel: '整章正文',
      selectionLabel: '选中文本',
      fullCount: '全文 {{chars}} 字',
      selectionCount: '已选 {{chars}} 字',
      selectionEmpty: '未选中正文',
      none: '未携带上下文'
    },
    context: {
      label: '上下文',
      summary: '{{used}} / {{limit}}（{{percent}}）',
      percent: '{{ratio}}%',
      unknownModel: '未知模型 · 按 {{tokens}} 估算',
      providerReported: '由服务商提供',
      matchedFrom: '匹配自 {{id}}',
      calibrated: '已按最近一次真实用量校准',
      nearLimit: '接近上限',
      overLimit: '已超上限',
      compressing: '正在整理上下文…',
      overBudget: '本期对话过长：约 {{used}} / {{limit}}（上下文窗口）',
      overBudgetHint: '建议换用窗口更大的模型、手动填写模型窗口，或减少携带的正文。'
    },
    builtin: {
      toggle: '携带内置提示词',
      expand: '展开',
      collapse: '收起',
      baseHint: '未设分类，使用通用写作约束'
    },
    composer: {
      placeholder: '输入你的要求，Enter 发送，Shift+Enter 换行'
    },
    stop: '停止',
    sessions: {
      title: '会话',
      current: '当前会话',
      draft: '新对话',
      untitled: '会话 {{id}}',
      selectAria: '当前会话',
      actions: '会话操作',
      openCount: '会话（{{count}}）',
      new: '新建',
      rename: '重命名',
      renameTitle: '重命名会话',
      renameLabel: '会话名称',
      renameFailed: '重命名失败，请重试',
      save: '保存',
      cancel: '取消',
      close: '关闭',
      delete: '删除',
      deleteTitle: '删除会话',
      deleteConfirm: '确定删除「{{title}}」吗？该会话的全部消息将一并删除，且无法恢复。',
      deleteFailed: '删除会话失败，请重试',
      busyHint: '生成中无法切换或管理会话，请先停止生成。',
      loading: '正在载入会话…',
      loadFailed: '会话列表加载失败，请重试',
      empty: '该章还没有会话，点「新建」开始一段新对话。'
    },
    empty: {
      noChapter: '请先选择一个章节',
      chat: '还没有对话，输入内容或勾选上下文后发送'
    },
    chat: {
      send: '发送'
    },
    proofread: {
      entry: '校对',
      entryAria: '校对本章正文',
      title: '本章校对',
      back: '返回对话',
      strength: {
        label: '校对强度',
        conservative: '保守',
        fluent: '通顺',
        conservativeHint: '只报错别字、标点与明显语病，不改动可改可不改的表达',
        fluentHint: '允许调整语序与搭配，但不改变原文信息'
      },
      summary: '共 {{segments}} 段 · {{chars}} 字 · 分 {{requests}} 次请求',
      start: '开始校对',
      stop: '停止',
      rerun: '重新校对',
      progress: {
        text: '已完成 {{completed}} / {{total}} 段，失败 {{failed}} 段',
        failed: '失败 {{count}} 段',
        label: '校对进度',
        retry: '重试失败段'
      },
      filter: {
        label: '筛选校对结果',
        all: '全部',
        typo: '错别字',
        punctuation: '标点',
        grammar: '语病',
        wording: '通顺',
        unapplicable: '无法应用'
      },
      select: {
        all: '全选可应用',
        none: '全不选',
        count: '已选 {{selected}} / {{total}} 条'
      },
      apply: {
        action: '应用勾选（{{count}}）',
        applied: '已应用 {{count}} 条修改',
        partial: '已应用 {{count}} 条，另有 {{stale}} 条失效',
        stale: '{{count}} 条已失效',
        allStale: '全部条目已失效，建议重新校对',
        none: '没有可应用的勾选条目',
        readonly: '章节已定稿，无法应用修改',
        changed: '正文或章节已改动，请重新校对',
        failed: '应用失败，请重试'
      },
      issue: {
        paragraph: '第 {{index}} 段',
        toggleAria: '选择「{{original}}」这条修改',
        deleted: '删除',
        locate: '定位',
        locateFailed: '未能在正文中定位该条目',
        expand: '展开',
        collapse: '收起',
        invalid: '无法定位',
        ambiguous: '多处出现',
        overlap: '与其它条目重叠',
        type: {
          typo: '错别字',
          punctuation: '标点',
          grammar: '语病',
          wording: '通顺',
          other: '其他'
        },
        severity: {
          high: '高',
          medium: '中',
          low: '低'
        }
      },
      state: {
        preparing: '正在读取本章正文…',
        noChapter: '请先选择一个章节',
        loading: '正文载入中，请稍候',
        readonly: '当前正文只读，无法校对',
        done: '本章已定稿，无法校对',
        emptyChapter: '本章还没有正文，无法校对',
        noKey: '尚未配置 API Key，请先在设置中填写',
        configError: 'AI 配置不可用，请检查 API Key 与服务商设置',
        chatBusy: '对话正在生成，请先停止后再校对',
        recheck: '重新检查',
        emptyResults: '未发现需要修改的问题',
        failedAll: '所有分段都校对失败，请重试失败段',
        filterEmpty: '当前筛选下没有条目',
        cancelled: '校对已停止，已完成的结果保留'
      },
      confirmLong: {
        title: '校对较长章节',
        message:
          '本章共 {{chars}} 字、{{segments}} 段，将分 {{requests}} 次请求，预计需要 1–3 分钟；校对期间可随时停止。',
        confirm: '继续校对',
        cancel: '取消'
      }
    },
    apply: {
      replace: '替换选中',
      insert: '插入到选中之后',
      insertAtEnd: '插入到全文末尾',
      replaced: '已替换选中正文',
      inserted: '已插入到选中之后',
      insertedAtEnd: '已插入到全文末尾',
      noSelection: '请先选中要替换的正文',
      staleSelection: '正文已改动，请重新选择',
      failed: '写入正文失败：章节可能已定稿（只读），或编辑器不可用'
    }
  }
}

export default ai
