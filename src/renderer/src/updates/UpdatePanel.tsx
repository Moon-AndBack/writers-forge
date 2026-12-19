import { useTranslation } from 'react-i18next'
import Markdown from 'react-markdown'
import type { Components, Options } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  UPDATE_RELEASES_URL,
  type UpdateErrorCode,
  type UpdateStatus
} from '../../../shared/update'
import { Button, Progress } from '../components/ui'
import { useConfirm } from '../components/ui/useConfirm'
import { formatBytes } from '../lib/formatBytes'
import { useUpdateState } from './useUpdateState'
import '../styles/components/update.css'

export type UpdatePanelVariant = 'full' | 'compact'

export interface UpdatePanelProps {
  /** `full` 用于设置页，展示发布说明与进度详情；`compact` 用于帮助弹窗，单行状态 + 动作。 */
  variant?: UpdatePanelVariant
  /** 附加类名（调用方只做布局定位，不覆盖视觉）。 */
  className?: string
}

/** 状态 → 文案键（显式白名单，避免动态拼键绕过 i18n 类型校验）。 */
type StatusTextKey =
  | 'status.idle'
  | 'status.checking'
  | 'status.available'
  | 'status.skipped'
  | 'status.downloading'
  | 'status.downloaded'
  | 'status.upToDate'
  | 'status.error'
  | 'status.unsupported'

const STATUS_TEXT_KEYS: Record<UpdateStatus, StatusTextKey> = {
  idle: 'status.idle',
  checking: 'status.checking',
  available: 'status.available',
  skipped: 'status.skipped',
  downloading: 'status.downloading',
  downloaded: 'status.downloaded',
  'up-to-date': 'status.upToDate',
  error: 'status.error',
  unsupported: 'status.unsupported'
}

/** 状态说明 → 文案键（与状态文案分开，error / unsupported 有独立说明）。 */
type DescriptionTextKey =
  | 'description.idle'
  | 'description.checking'
  | 'description.available'
  | 'description.skipped'
  | 'description.downloading'
  | 'description.downloaded'
  | 'description.upToDate'
  | 'description.unsupported'

const DESCRIPTION_TEXT_KEYS: Record<Exclude<UpdateStatus, 'error'>, DescriptionTextKey> = {
  idle: 'description.idle',
  checking: 'description.checking',
  available: 'description.available',
  skipped: 'description.skipped',
  downloading: 'description.downloading',
  downloaded: 'description.downloaded',
  'up-to-date': 'description.upToDate',
  unsupported: 'description.unsupported'
}

/** 错误码 → 文案键（只展示归一化错误码，不透出主进程原始异常文本）。 */
type ErrorTextKey =
  | 'errors.network'
  | 'errors.http'
  | 'errors.notFound'
  | 'errors.checksum'
  | 'errors.signature'
  | 'errors.disk'
  | 'errors.unknown'

const ERROR_TEXT_KEYS: Record<UpdateErrorCode, ErrorTextKey> = {
  network: 'errors.network',
  http: 'errors.http',
  'not-found': 'errors.notFound',
  checksum: 'errors.checksum',
  signature: 'errors.signature',
  disk: 'errors.disk',
  unknown: 'errors.unknown'
}

/** 仅放行 http(s) 外链；其它协议 / 相对地址返回 null，由渲染层降级为普通文本。 */
function safeHttpUrl(href: string | undefined): string | null {
  if (href === undefined) return null
  try {
    const url = new URL(href)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

/**
 * 发布说明 Markdown 覆写：链接只允许 http(s) 且在外部浏览器打开，图片不加载远程资源。
 * 元素样式见 `styles/components/update.css`；对象置于模块层保持引用稳定。
 */
const NOTES_COMPONENTS: Components = {
  a: ({ children, href }) => {
    const url = safeHttpUrl(href)
    if (url === null) return <span>{children}</span>
    return (
      <a href={url} target="_blank" rel="noreferrer">
        {children}
      </a>
    )
  },
  img: () => null
}

/** remark 插件列表：模块层常量，避免每次渲染重建数组触发重复解析。 */
const NOTES_REMARK_PLUGINS: Options['remarkPlugins'] = [remarkGfm]

/**
 * 应用内更新面板（完整 / 紧凑两态共用同一状态机）。
 *
 * - 状态文案严格对应 `src/shared/update.ts` 的 `UpdateStatus`；
 * - 错误只显示 `errorCode` 对应文案，不展示原始错误；
 * - 发布页链接以 `<a target="_blank">` 打开，主进程 `setWindowOpenHandler`
 *   会拒绝应用内新窗并交给系统浏览器；
 * - 重启安装走 `ConfirmDialog` 二次确认，避免误触丢失未保存内容。
 */
export function UpdatePanel({ variant = 'full', className }: UpdatePanelProps) {
  const { t } = useTranslation('update')
  const { state, check, download, install, skip, clearSkip } = useUpdateState()
  const confirm = useConfirm()

  const isCompact = variant === 'compact'
  const displayVersion = state.availableVersion ?? state.skippedVersion ?? '—'
  const statusText = t(STATUS_TEXT_KEYS[state.status], { version: displayVersion })
  const progress =
    state.status === 'downloading' || state.status === 'downloaded' ? state.progress : null
  const descriptionKey = state.status === 'error' ? null : DESCRIPTION_TEXT_KEYS[state.status]
  const classes = ['update-panel', `update-panel--${variant}`, className].filter(Boolean).join(' ')

  const handleInstall = (): void => {
    confirm.request(
      {
        title: t('installConfirm.title'),
        message: t('installConfirm.message'),
        confirmText: t('installConfirm.action'),
        tone: 'default'
      },
      () => install()
    )
  }

  const releaseLink = (
    <a
      className="wf-btn wf-btn--ghost update-panel__release"
      href={UPDATE_RELEASES_URL}
      target="_blank"
      rel="noreferrer"
    >
      {t('actions.releasePage')}
    </a>
  )

  const actions = (() => {
    switch (state.status) {
      case 'idle':
        return (
          <>
            <Button variant="primary" onClick={() => void check()}>
              {t('actions.check')}
            </Button>
            {releaseLink}
          </>
        )
      case 'checking':
        return (
          <Button variant="primary" loading onClick={() => void check()}>
            {t('actions.checking')}
          </Button>
        )
      case 'available':
        return (
          <>
            <Button variant="primary" onClick={() => void download()}>
              {t('actions.download')}
            </Button>
            <Button variant="secondary" onClick={() => void skip(displayVersion)}>
              {t('actions.skip')}
            </Button>
            {releaseLink}
          </>
        )
      case 'skipped':
        return (
          <>
            <Button variant="primary" onClick={() => void clearSkip()}>
              {t('actions.clearSkip')}
            </Button>
            <Button variant="secondary" onClick={() => void check()}>
              {t('actions.check')}
            </Button>
            {releaseLink}
          </>
        )
      case 'downloading':
        return (
          <Button variant="primary" loading>
            {t('actions.downloading')}
          </Button>
        )
      case 'downloaded':
        return (
          <>
            <Button variant="primary" onClick={handleInstall}>
              {t('actions.install')}
            </Button>
            {releaseLink}
          </>
        )
      case 'up-to-date':
        return (
          <>
            <Button variant="secondary" onClick={() => void check()}>
              {t('actions.check')}
            </Button>
            {releaseLink}
          </>
        )
      case 'error':
        return (
          <>
            <Button variant="primary" onClick={() => void check()}>
              {t('actions.retry')}
            </Button>
            {releaseLink}
          </>
        )
      case 'unsupported':
        return releaseLink
      default:
        return null
    }
  })()

  return (
    <div className={classes} data-status={state.status}>
      <div className="update-panel__head">
        <span className="update-panel__status" role="status">
          {statusText}
        </span>
        {!isCompact && state.availableVersion !== null ? (
          <span className="update-panel__version">v{state.availableVersion}</span>
        ) : null}
      </div>

      {descriptionKey === null ? (
        <p className="update-panel__error" role="alert">
          {t(ERROR_TEXT_KEYS[state.errorCode ?? 'unknown'])}
        </p>
      ) : (
        <p className="update-panel__desc">{t(descriptionKey)}</p>
      )}

      {progress !== null ? (
        <div className="update-panel__progress">
          <Progress value={progress.percent} max={100} label={t('progress.label')} />
          <div className="update-panel__progress-meta">
            <span>
              {t('progress.detail', {
                percent: Math.round(progress.percent),
                transferred: formatBytes(progress.transferred),
                total: progress.total > 0 ? formatBytes(progress.total) : '—'
              })}
            </span>
            <span>{t('progress.speed', { speed: formatBytes(progress.bytesPerSecond) })}</span>
          </div>
        </div>
      ) : null}

      {!isCompact && state.releaseNotes !== null && state.releaseNotes.trim() !== '' ? (
        <div className="update-panel__notes" tabIndex={0} aria-label={t('notes.label')}>
          <Markdown remarkPlugins={NOTES_REMARK_PLUGINS} components={NOTES_COMPONENTS} skipHtml>
            {state.releaseNotes}
          </Markdown>
        </div>
      ) : null}

      <div className="update-panel__actions">{actions}</div>
      {confirm.node}
    </div>
  )
}

export default UpdatePanel
