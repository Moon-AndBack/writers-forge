/**
 * 设置页文案命名空间（`settings`）：各设置分组（基础偏好 / 外观与主题 /
 * 本地备份 / 云备份 / MCP）文案。消费者统一 `useTranslation('settings')`
 * 后以同 ns 点分路径取用（如 `t('general.title')`）。
 *
 * 命名说明：主题模式组用 `themeMode`（而非 `theme`）以免与独立 `theme` ns 混淆——
 * 主题档位展示名仍由 `theme` ns 提供（见 themes.ts 的 labelKey）。
 */
const settings = {
  general: {
    title: '基础偏好'
  },
  nav: {
    aria: '设置分区导航',
    mcp: 'MCP'
  },
  penName: {
    label: '笔名',
    description: '用于书籍卡作者署名',
    placeholder: '未署名',
    tooLong: '笔名最多 {{max}} 个字',
    blank: '笔名不能只包含空白'
  },
  locale: {
    label: '界面语言',
    zhCN: '简体中文',
    en: 'English'
  },
  autoSave: {
    label: '自动保存',
    description:
      '仅作用于章节与大纲正文：停止输入后自动落库；关闭后需手动保存，切换章节或关窗时仍会统一保存。'
  },
  defaultView: {
    label: '默认打开视图',
    description: '启动时默认显示的页面；选章节 / 大纲会打开最近编辑的书并进入对应视图。',
    bookshelf: '书架',
    chapter: '章节编辑',
    outline: '大纲视图'
  },
  mcpEnable: {
    label: '启用 MCP 服务',
    description:
      '允许本机 MCP 客户端连接应用，默认关闭。开启后提供只读与写入工具（写操作是否弹确认框由下方开关控制）；关闭会立即断开现有连接并清理桥接文件，再次开启即时恢复。',
    enableFailed: '开启 MCP 服务失败，请稍后重试。',
    disableFailed: '关闭 MCP 服务失败，请稍后重试。',
    loadFailed: '读取 MCP 服务状态失败。'
  },
  mcpConfirm: {
    label: 'MCP 写操作确认',
    description:
      '仅 MCP 服务开启时可用。开启时，MCP 客户端每次执行写操作前都会弹出确认对话框；关闭后写操作直接执行（仍需 MCP 服务已开启）。'
  },
  appearance: {
    title: '外观与主题'
  },
  themeMode: {
    label: '主题模式',
    description: '跟随系统或指定明暗 / 预设主题'
  },
  paperLines: {
    label: '稿纸横线',
    description: '章节与大纲编辑区每行显示虚线，右栏不显示'
  },
  data: {
    title: '本地备份',
    create: {
      label: '立即备份',
      description: '创建一份本地整库快照',
      action: '立即备份',
      successToast: '备份已创建：{{name}}'
    },
    backups: {
      title: '备份列表',
      count: '共 {{count}} 份',
      loading: '正在读取本地备份…',
      empty: '还没有本地备份',
      restoreFile: '从文件恢复…',
      restoreFileHint: '选择任意 .db 文件恢复整库',
      restoreAria: '恢复备份「{{name}}」',
      renameAria: '重命名备份「{{name}}」',
      renamePlaceholder: '备份名称',
      deleteAria: '删除备份「{{name}}」',
      deleteConfirmTitle: '删除备份',
      deleteConfirmMessage: '确定删除备份「{{name}}」？此操作不可恢复。',
      delete: '删除',
      deletedToast: '已删除备份「{{name}}」',
      kindManual: '手动备份',
      kindPreRestore: '恢复前安全副本'
    },
    export: {
      label: '导出',
      description: '导出整库数据库文件（.db）',
      action: '导出数据库文件',
      successToast: '数据库文件已导出'
    },
    location: {
      label: '数据目录',
      description: '备份与应用数据存放在本机',
      action: '打开备份文件夹',
      successToast: '已打开备份文件夹'
    },
    restore: {
      title: '恢复备份',
      confirm: '覆盖并恢复',
      confirmCover: '将用备份「{{name}}」覆盖当前全部数据。',
      confirmCoverFile: '将用所选备份文件覆盖当前全部数据。',
      confirmSafeCopy: '恢复前会自动创建一份安全副本，当前数据可回退。',
      confirmRestart: '恢复成功后应用会自动重启。',
      confirmFlush: '未保存的编辑会先尝试保存。',
      restarting: '正在恢复并重启…',
      successToast: '恢复完成，应用即将重启'
    },
    error: {
      backup_in_progress: '已有备份或恢复任务正在进行，请稍后再试。',
      snapshot_failed: '生成数据库快照失败，请重试。',
      invalid_file: '所选文件不是有效的备份文件。',
      corrupt: '备份文件已损坏，无法恢复。',
      copy_failed: '复制备份文件失败，请检查磁盘空间与权限。',
      safe_copy_failed: '创建恢复前安全副本失败，已中止恢复。',
      restore_failed: '恢复失败，当前数据未被替换。',
      invalid_name: '备份文件夹名不合法。',
      not_found: '备份不存在，可能已被移动或删除。',
      list_failed: '读取备份列表失败。',
      delete_failed: '删除备份失败，请重试。',
      export_failed: '导出数据库文件失败。',
      open_failed: '打开备份文件夹失败。',
      canceled: '操作已取消。',
      conflict: '已存在同名备份，请换一个名称。',
      rename_failed: '重命名备份失败，请重试。'
    }
  },
  reset: {
    label: '重置为默认',
    confirmTitle: '重置为默认',
    confirmMessage:
      '将把界面语言、自动保存、默认打开视图、主题模式与稿纸横线五项恢复默认值：语言会重新按系统语言解析，窗口材质（亚克力 / 云母）不在此次重置范围内。不会删除书籍、章节、大纲、实体或备份文件，也不会退出 AI 与 OneDrive 登录。默认打开视图在下次启动时生效。',
    confirmAction: '重置',
    doneToast: '已重置为默认设置'
  }
}

export default settings
