/**
 * 机翻占位 · 待校
 * 本文件英文译文由机器翻译生成，尚未人工校对；如见生硬 / 歧义，以 zh-CN 为准。
 */
import type { ZhCNResources } from '../zh-CN'

const help = {
  title: 'Help',
  subtitle: 'Shortcuts and version information',
  close: 'Close',
  closeAria: 'Close help',
  sections: {
    shortcuts: 'Keyboard shortcuts',
    guide: 'User guide',
    about: 'About'
  },
  guide: {
    description: 'Open the built-in guide to walk through each feature with steps and examples.',
    open: 'Open the user guide',
    restore: 'Restore the user guide',
    restoring: 'Restoring…',
    loading: 'Loading…',
    restoreFailed: 'Failed to restore the user guide. Please try again.'
  },
  shortcuts: {
    columns: {
      action: 'Action',
      keys: 'Shortcut'
    },
    groups: {
      global: 'Global',
      editor: 'Editor',
      lists: 'Lists and inputs'
    },
    global: {
      save: 'Save the current module',
      saveKeys: '{{mod}} + S',
      search: 'Find in the current module (Chapters / Outline)',
      searchKeys: '{{mod}} + F',
      switchModule: 'Switch to module 1–9',
      switchModuleKeys: '{{mod}} + 1…9',
      worldMap: 'Open / close the world map',
      worldMapKeys: '{{mod}} + Shift + G',
      closeOverlay: 'Close a dialog or overlay',
      closeOverlayKeys: 'Esc'
    },
    editor: {
      bold: 'Bold',
      boldKeys: '{{mod}} + B',
      italic: 'Italic',
      italicKeys: '{{mod}} + I',
      underline: 'Underline',
      underlineKeys: '{{mod}} + U',
      strike: 'Strikethrough',
      strikeKeys: '{{mod}} + Shift + S',
      inlineCode: 'Inline code',
      inlineCodeKeys: '{{mod}} + E',
      undo: 'Undo',
      undoKeys: '{{mod}} + Z',
      redo: 'Redo',
      redoKeys: '{{mod}} + Shift + Z / {{mod}} + Y'
    },
    lists: {
      activate: 'Open the selected list row',
      activateKeys: 'Enter / Space',
      confirm: 'Confirm input or rename',
      confirmKeys: 'Enter',
      cancel: 'Cancel input or rename',
      cancelKeys: 'Esc',
      move: 'Move between options',
      moveKeys: '↑ / ↓',
      focusMove: 'Move focus between controls',
      focusMoveKeys: 'Tab / Shift + Tab',
      aiSend: 'Send / new line in the AI composer',
      aiSendKeys: 'Enter / Shift + Enter'
    }
  },
  about: {
    appName: "Writer's Forge",
    versionLabel: 'Version',
    techLabel: 'Tech stack',
    techStack: 'Electron · React · SQLite',
    copyright: "© {{year}} Writer's Forge"
  }
} satisfies ZhCNResources['help']

export default help
