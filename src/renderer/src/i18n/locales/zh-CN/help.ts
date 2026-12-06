/**
 * 帮助对话框命名空间（`help`）：标题栏「帮助」弹窗的标题 / 副标题、快捷键表
 * 与关于信息。
 *
 * 取用约定：消费者 `useTranslation('help')` 后以同 ns 点分路径取用
 * （如 `t('sections.shortcuts')`）；快捷键组合经 `{{mod}}` 插值传入
 * （Windows / Linux 传 `Ctrl`，macOS 传 `⌘`），版权年份经 `{{year}}` 传入。
 *
 * 不译项：应用名「Writer's Forge」与技术栈名（Electron / React / SQLite）保持原文。
 */
const help = {
  title: '帮助',
  subtitle: '快捷键与版本信息',
  close: '关闭',
  closeAria: '关闭帮助',
  sections: {
    shortcuts: '键盘快捷键',
    guide: '使用指南',
    about: '关于'
  },
  guide: {
    description: '打开内置教学书，按功能分区查看操作步骤与示例。',
    open: '打开使用指南',
    restore: '恢复使用指南',
    restoring: '正在恢复…',
    loading: '正在读取…',
    restoreFailed: '恢复使用指南失败，请重试。'
  },
  shortcuts: {
    columns: {
      action: '操作',
      keys: '快捷键'
    },
    groups: {
      global: '全局',
      editor: '编辑器',
      lists: '列表与输入框'
    },
    global: {
      save: '保存当前模块',
      saveKeys: '{{mod}} + S',
      search: '在当前模块中查找（章节 / 大纲）',
      searchKeys: '{{mod}} + F',
      switchModule: '切换到第 1–9 个模块',
      switchModuleKeys: '{{mod}} + 1…9',
      worldMap: '打开 / 关闭关系大图',
      worldMapKeys: '{{mod}} + Shift + G',
      closeOverlay: '关闭弹窗或浮层',
      closeOverlayKeys: 'Esc'
    },
    editor: {
      bold: '加粗',
      boldKeys: '{{mod}} + B',
      italic: '斜体',
      italicKeys: '{{mod}} + I',
      underline: '下划线',
      underlineKeys: '{{mod}} + U',
      strike: '删除线',
      strikeKeys: '{{mod}} + Shift + S',
      inlineCode: '行内代码',
      inlineCodeKeys: '{{mod}} + E',
      undo: '撤销',
      undoKeys: '{{mod}} + Z',
      redo: '重做',
      redoKeys: '{{mod}} + Shift + Z / {{mod}} + Y'
    },
    lists: {
      activate: '打开选中的列表行',
      activateKeys: 'Enter / Space',
      confirm: '确认输入或重命名',
      confirmKeys: 'Enter',
      cancel: '取消输入或重命名',
      cancelKeys: 'Esc',
      move: '在选项中上下移动',
      moveKeys: '↑ / ↓',
      focusMove: '在控件间移动焦点',
      focusMoveKeys: 'Tab / Shift + Tab',
      aiSend: 'AI 输入框中发送 / 换行',
      aiSendKeys: 'Enter / Shift + Enter'
    }
  },
  about: {
    appName: "Writer's Forge",
    versionLabel: '版本',
    techLabel: '技术栈',
    techStack: 'Electron · React · SQLite',
    copyright: "© {{year}} Writer's Forge"
  }
}

export default help
