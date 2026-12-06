import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { GUIDE_BOOK_ID } from '../../../../shared/guideBook'
import { Button, Modal } from '../ui'
import '../../styles/components/help-dialog.css'

export interface HelpDialogProps {
  /** 是否打开。关闭时 `Modal` 负责退场动画与延迟卸载。 */
  open: boolean
  /** 关闭回调（底栏「关闭」/ 标题区 × / 遮罩 / Esc）。 */
  onClose: () => void
  /** 首启引导未完成：教学书入口禁用（此时路由会重定向回欢迎页）。 */
  guideLocked?: boolean
}

/** 快捷键分组配置：键名保持字面量，交由 i18next 的类型增强校验。 */
const SHORTCUT_GROUPS = [
  {
    id: 'global',
    label: 'shortcuts.groups.global',
    items: [
      { action: 'shortcuts.global.save', keys: 'shortcuts.global.saveKeys' },
      { action: 'shortcuts.global.search', keys: 'shortcuts.global.searchKeys' },
      { action: 'shortcuts.global.switchModule', keys: 'shortcuts.global.switchModuleKeys' },
      { action: 'shortcuts.global.worldMap', keys: 'shortcuts.global.worldMapKeys' },
      { action: 'shortcuts.global.closeOverlay', keys: 'shortcuts.global.closeOverlayKeys' }
    ]
  },
  {
    id: 'editor',
    label: 'shortcuts.groups.editor',
    items: [
      { action: 'shortcuts.editor.bold', keys: 'shortcuts.editor.boldKeys' },
      { action: 'shortcuts.editor.italic', keys: 'shortcuts.editor.italicKeys' },
      { action: 'shortcuts.editor.underline', keys: 'shortcuts.editor.underlineKeys' },
      { action: 'shortcuts.editor.strike', keys: 'shortcuts.editor.strikeKeys' },
      { action: 'shortcuts.editor.inlineCode', keys: 'shortcuts.editor.inlineCodeKeys' },
      { action: 'shortcuts.editor.undo', keys: 'shortcuts.editor.undoKeys' },
      { action: 'shortcuts.editor.redo', keys: 'shortcuts.editor.redoKeys' }
    ]
  },
  {
    id: 'lists',
    label: 'shortcuts.groups.lists',
    items: [
      { action: 'shortcuts.lists.activate', keys: 'shortcuts.lists.activateKeys' },
      { action: 'shortcuts.lists.confirm', keys: 'shortcuts.lists.confirmKeys' },
      { action: 'shortcuts.lists.cancel', keys: 'shortcuts.lists.cancelKeys' },
      { action: 'shortcuts.lists.move', keys: 'shortcuts.lists.moveKeys' },
      { action: 'shortcuts.lists.focusMove', keys: 'shortcuts.lists.focusMoveKeys' },
      { action: 'shortcuts.lists.aiSend', keys: 'shortcuts.lists.aiSendKeys' }
    ]
  }
] as const

type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number]

/**
 * 双栏配置：左栏「全局 + 列表与输入框」（11 条），右栏「编辑器」（7 条）；
 * 列表与输入框合并承载焦点移动 / AI 输入两条，保持快捷键表按交互域分组。
 */
const SHORTCUT_COLUMNS: ReadonlyArray<{ id: string; groups: readonly ShortcutGroup[] }> = [
  { id: 'global-lists', groups: [SHORTCUT_GROUPS[0], SHORTCUT_GROUPS[2]] },
  { id: 'editor', groups: [SHORTCUT_GROUPS[1]] }
]

/**
 * 平台修饰键：macOS 显示 `⌘`，其余显示 `Ctrl`。
 * 只读 `navigator`（不新增 IPC）；Electron 渲染进程一定有值，SSR 兜底按非 mac。
 */
function detectModifier(): string {
  if (typeof navigator === 'undefined') return 'Ctrl'
  const platform = navigator.platform ?? ''
  const userAgent = navigator.userAgent ?? ''
  return /mac/i.test(platform) || /mac os x/i.test(userAgent) ? '⌘' : 'Ctrl'
}

const MODIFIER = detectModifier()

/**
 * 版本号：挂载时取一次 `window.api.app.getVersion()`；失败或空值降级为「—」，
 * 不阻塞其余内容（初始值即降级值，读取失败时界面无空白跳变）。
 */
function useAppVersion(): string {
  const [version, setVersion] = useState('—')

  useEffect(() => {
    let cancelled = false
    // 可选链兜底：preload 缺失 / 非 Electron 预览时不让整个帮助弹窗崩溃。
    Promise.resolve(window.api?.app?.getVersion?.())
      .then((value) => {
        if (cancelled) return
        setVersion(typeof value === 'string' && value.trim() !== '' ? value : '—')
      })
      .catch(() => {
        if (!cancelled) setVersion('—')
      })
    return () => {
      cancelled = true
    }
  }, [])

  return version
}

/** 教学书状态：是否存在 / 首次读取中。 */
interface GuideBookState {
  exists: boolean
  loading: boolean
}

/**
 * 读取教学书是否存在（帮助打开时刷新一次）。
 * 只读 `books:list`，不新增专用 IPC；读取失败按「不存在」处理，展示恢复入口。
 */
function useGuideBook(open: boolean): GuideBookState {
  const [state, setState] = useState<GuideBookState>({ exists: false, loading: true })

  useEffect(() => {
    if (!open) return undefined
    const books = window.api?.books
    if (!books) {
      // 微任务写入，避免 effect 内同步 setState（react-hooks/set-state-in-effect）。
      void Promise.resolve().then(() => setState({ exists: false, loading: false }))
      return undefined
    }
    let cancelled = false
    books
      .list()
      .then((rows) => {
        if (!cancelled) {
          setState({ exists: rows.some((row) => row.id === GUIDE_BOOK_ID), loading: false })
        }
      })
      .catch(() => {
        if (!cancelled) setState({ exists: false, loading: false })
      })
    return () => {
      cancelled = true
    }
  }, [open])

  return state
}

/**
 * 单栏快捷键表：列头 + 若干分组 tbody。表头 / 分组 / 键位沿用既有类名，
 * 文案仍走 `help` 命名空间；左右两栏共用本组件，避免复制表格结构。
 */
function ShortcutTable({ groups }: { groups: readonly ShortcutGroup[] }) {
  const { t } = useTranslation('help')

  return (
    <table className="help-shortcuts">
      <thead>
        <tr>
          <th scope="col">{t('shortcuts.columns.action')}</th>
          <th scope="col">{t('shortcuts.columns.keys')}</th>
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody key={group.id}>
          <tr>
            <th className="help-shortcuts__group" scope="rowgroup" colSpan={2}>
              {t(group.label)}
            </th>
          </tr>
          {group.items.map((item) => (
            <tr key={item.action}>
              <td className="help-shortcuts__action">{t(item.action)}</td>
              <td className="help-shortcuts__keys">
                <kbd className="help-shortcuts__key">{t(item.keys, { mod: MODIFIER })}</kbd>
              </td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  )
}

/**
 * 帮助弹窗（标题栏「帮助」入口）：xl 880px，快捷键分组左右两栏、
 * 关于信息横向排列。外壳复用 `Modal` + `Window`，关闭由底栏主按钮、
 * 标题区 ×、遮罩与 Esc 共同承担；`help` 命名空间承载全部文案。
 */
export default function HelpDialog({ open, onClose, guideLocked = false }: HelpDialogProps) {
  const { t } = useTranslation('help')
  const navigate = useNavigate()
  const version = useAppVersion()
  const guide = useGuideBook(open)
  const [restoringGuide, setRestoringGuide] = useState(false)
  const [guideRestoreFailed, setGuideRestoreFailed] = useState(false)
  const idBase = useId()
  const currentYear = new Date().getFullYear()

  const canRestoreGuide = typeof window.api?.books?.restoreGuide === 'function'
  const guideDisabled =
    guideLocked || guide.loading || restoringGuide || (!guide.exists && !canRestoreGuide)

  const openGuideRoute = (): void => {
    onClose()
    navigate(`/write/${encodeURIComponent(GUIDE_BOOK_ID)}`)
  }

  /** 教学书入口：已存在则关闭帮助并打开；缺失则先幂等恢复，再打开。 */
  const handleGuide = (): void => {
    if (guideDisabled) return
    if (guide.exists) {
      openGuideRoute()
      return
    }
    const restoreGuide = window.api?.books?.restoreGuide
    if (!restoreGuide) return
    setRestoringGuide(true)
    setGuideRestoreFailed(false)
    void restoreGuide()
      .then(() => openGuideRoute())
      .catch(() => setGuideRestoreFailed(true))
      .finally(() => setRestoringGuide(false))
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={
        <span className="help-dialog__heading">
          <span className="help-dialog__title">{t('title')}</span>
          <span className="help-dialog__subtitle">{t('subtitle')}</span>
        </span>
      }
      ariaLabel={t('title')}
      closeLabel={t('closeAria')}
      footer={
        <Button variant="primary" className="help-dialog__footer-btn" onClick={onClose}>
          {t('close')}
        </Button>
      }
    >
      <div className="help-dialog">
        <section className="help-section" aria-labelledby={`${idBase}-shortcuts`}>
          <h2 className="help-section__title" id={`${idBase}-shortcuts`}>
            {t('sections.shortcuts')}
          </h2>
          <div className="help-shortcuts-grid" role="group" aria-labelledby={`${idBase}-shortcuts`}>
            {SHORTCUT_COLUMNS.map((column) => (
              <ShortcutTable key={column.id} groups={column.groups} />
            ))}
          </div>
        </section>

        <section className="help-section" aria-labelledby={`${idBase}-guide`}>
          <h2 className="help-section__title" id={`${idBase}-guide`}>
            {t('sections.guide')}
          </h2>
          <div className="help-guide">
            <p className="help-guide__desc">{t('guide.description')}</p>
            <Button
              variant="secondary"
              disabled={guideDisabled}
              loading={restoringGuide}
              onClick={handleGuide}
            >
              {restoringGuide
                ? t('guide.restoring')
                : guide.loading
                  ? t('guide.loading')
                  : guide.exists
                    ? t('guide.open')
                    : t('guide.restore')}
            </Button>
          </div>
          {guideRestoreFailed ? (
            <p className="help-guide__error" role="alert">
              {t('guide.restoreFailed')}
            </p>
          ) : null}
        </section>

        <section className="help-section" aria-labelledby={`${idBase}-about`}>
          <h2 className="help-section__title" id={`${idBase}-about`}>
            {t('sections.about')}
          </h2>
          <div className="help-about">
            <p className="help-about__name">{t('about.appName')}</p>
            <dl className="help-about__meta">
              <div className="help-about__row">
                <dt>{t('about.versionLabel')}</dt>
                <dd>{version}</dd>
              </div>
              <div className="help-about__row">
                <dt>{t('about.techLabel')}</dt>
                <dd>{t('about.techStack')}</dd>
              </div>
            </dl>
            <p className="help-about__copyright">{t('about.copyright', { year: currentYear })}</p>
          </div>
        </section>
      </div>
    </Modal>
  )
}
