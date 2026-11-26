import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Modal, Segmented, Select } from '../../../../../components/ui'
import { EmptyState } from '../../../../../components/EmptyState'
import { ProofreadIssueRow } from './ProofreadIssueRow'
import { ProofreadProgress } from './ProofreadProgress'
import type { ProofreadController } from './useProofread'
import type { ProofreadBlockReason, ProofreadIssueType, ProofreadStrength } from './types'

type Filter = 'all' | ProofreadIssueType | 'unapplicable'

const BLOCK_KEYS = {
  noChapter: 'panel.proofread.state.noChapter',
  loading: 'panel.proofread.state.loading',
  readonly: 'panel.proofread.state.readonly',
  done: 'panel.proofread.state.done',
  emptyChapter: 'panel.proofread.state.emptyChapter',
  noKey: 'panel.proofread.state.noKey',
  configError: 'panel.proofread.state.configError',
  chatBusy: 'panel.proofread.state.chatBusy'
} as const satisfies Record<ProofreadBlockReason, string>

export interface ProofreadViewProps {
  controller: ProofreadController
  onBack: () => void
}

/**
 * 章节校对视图（右栏 AI 面板内独立视图）。
 *
 * 结构：首行软底条（返回 / 强度 / 开始·停止·重跑）→ 提示软底条 → 进度
 * （仅准备 / 运行中）→ 失败重试行 → 结果软底卡（筛选 / 全选工具条固定在
 * 卡内顶部，下方逐条建议在卡内滚动）→ 底部应用。长章确认走 `Modal size="sm"`。
 * 状态与请求逻辑在 `useProofread`（挂载于 `AiPanel`，跨视图保留结果）。
 */
export function ProofreadView({ controller, onBack }: ProofreadViewProps) {
  const { t } = useTranslation('ai')
  const [filter, setFilter] = useState<Filter>('all')

  const {
    status,
    blockReason,
    plan,
    strength,
    setStrength,
    issues,
    progress,
    failures,
    selected,
    selectedCount,
    notice,
    stopped,
    confirmOpen,
    start,
    stop,
    retryFailed,
    rerun,
    recheck,
    applySelected,
    locate,
    toggleIssue,
    selectAllApplicable,
    clearSelection,
    confirmStart,
    cancelConfirm
  } = controller

  const applicable = issues.filter((issue) => issue.status === 'ok')

  const filtered = issues.filter((issue) => {
    if (filter === 'all') return true
    if (filter === 'unapplicable') return issue.status !== 'ok'
    return issue.type === filter
  })

  const running = status === 'running'
  const busy = running || status === 'applying'
  const filterOptions = [
    { value: 'all', label: t('panel.proofread.filter.all') },
    { value: 'typo', label: t('panel.proofread.filter.typo') },
    { value: 'punctuation', label: t('panel.proofread.filter.punctuation') },
    { value: 'grammar', label: t('panel.proofread.filter.grammar') },
    { value: 'wording', label: t('panel.proofread.filter.wording') },
    { value: 'unapplicable', label: t('panel.proofread.filter.unapplicable') }
  ]

  return (
    <div className="rp-panel proofread-panel">
      <div className="proofread-head pane-region rp-card">
        <Button
          className="proofread-back wf-btn--on-soft"
          size="sm"
          variant="secondary"
          iconOnly
          aria-label={t('panel.proofread.back')}
          title={t('panel.proofread.back')}
          onClick={onBack}
        >
          <BackIcon />
        </Button>
        <Segmented
          className="proofread-strength"
          size="sm"
          aria-label={t('panel.proofread.strength.label')}
          value={strength}
          options={[
            {
              value: 'conservative',
              label: t('panel.proofread.strength.conservative'),
              disabled: busy
            },
            {
              value: 'fluent',
              label: t('panel.proofread.strength.fluent'),
              disabled: busy
            }
          ]}
          onChange={(value) => setStrength(value as ProofreadStrength)}
        />
        <div className="proofread-actions">
          {running ? (
            <Button size="sm" variant="danger" onClick={stop}>
              {t('panel.proofread.stop')}
            </Button>
          ) : status === 'review' ? (
            <Button
              className="wf-btn--on-soft"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={rerun}
            >
              {t('panel.proofread.rerun')}
            </Button>
          ) : status === 'ready' ? (
            <Button size="sm" variant="primary" onClick={start}>
              {t('panel.proofread.start')}
            </Button>
          ) : null}
        </div>
      </div>

      {progress !== null && (status === 'preparing' || status === 'running') ? (
        <ProofreadProgress progress={progress} />
      ) : null}

      {status === 'review' && failures.length > 0 ? (
        <div className="proofread-failures">
          <span>{t('panel.proofread.progress.failed', { count: failures.length })}</span>
          <Button size="sm" variant="secondary" onClick={retryFailed}>
            {t('panel.proofread.progress.retry')}
          </Button>
        </div>
      ) : null}

      {stopped ? (
        <div className="proofread-notice pane-region">{t('panel.proofread.state.cancelled')}</div>
      ) : null}
      {notice === null || status !== 'review' ? null : (
        <div className="proofread-notice pane-region">{notice}</div>
      )}

      {issues.length === 0 ? (
        status === 'preparing' || status === 'idle' ? (
          <EmptyState
            compact
            className="proofread-empty"
            title={t('panel.proofread.state.preparing')}
          />
        ) : status === 'blocked' && blockReason !== null ? (
          <EmptyState
            compact
            className="proofread-empty"
            role="alert"
            title={t(BLOCK_KEYS[blockReason])}
            description={
              blockReason === 'noKey' || blockReason === 'configError' ? (
                <Button className="wf-btn--on-soft" size="sm" variant="secondary" onClick={recheck}>
                  {t('panel.proofread.state.recheck')}
                </Button>
              ) : undefined
            }
          />
        ) : status === 'review' ? (
          <EmptyState
            compact
            className="proofread-empty"
            title={t(
              failures.length > 0
                ? 'panel.proofread.state.failedAll'
                : 'panel.proofread.state.emptyResults'
            )}
          />
        ) : null
      ) : (
        <>
          <div className="proofread-results pane-region rp-card on-soft">
            <div className="proofread-toolbar">
              <Select
                className="proofread-filter"
                size="sm"
                value={filter}
                options={filterOptions}
                ariaLabel={t('panel.proofread.filter.label')}
                onChange={(value) => setFilter(value as Filter)}
              />
              <Button
                className="wf-btn--on-soft"
                size="sm"
                variant="secondary"
                disabled={applicable.length === 0}
                onClick={selectAllApplicable}
              >
                {t('panel.proofread.select.all')}
              </Button>
              <Button
                className="wf-btn--on-soft"
                size="sm"
                variant="secondary"
                disabled={selectedCount === 0}
                onClick={clearSelection}
              >
                {t('panel.proofread.select.none')}
              </Button>
            </div>

            <div className="proofread-list">
              {filtered.length === 0 ? (
                <div className="rp-list-empty">{t('panel.proofread.state.filterEmpty')}</div>
              ) : (
                filtered.map((issue) => (
                  <ProofreadIssueRow
                    key={issue.id}
                    issue={issue}
                    selected={selected.has(issue.id)}
                    onToggle={toggleIssue}
                    onLocate={locate}
                  />
                ))
              )}
            </div>
          </div>

          <div className="proofread-footer">
            <span className="proofread-footer__count">
              {t('panel.proofread.select.count', {
                selected: selectedCount,
                total: applicable.length
              })}
            </span>
            <Button
              size="sm"
              variant="primary"
              loading={status === 'applying'}
              disabled={selectedCount === 0 || status !== 'review'}
              onClick={applySelected}
            >
              {t('panel.proofread.apply.action', { count: selectedCount })}
            </Button>
          </div>
        </>
      )}

      <Modal
        open={confirmOpen}
        onClose={cancelConfirm}
        title={t('panel.proofread.confirmLong.title')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={cancelConfirm}>
              {t('panel.proofread.confirmLong.cancel')}
            </Button>
            <Button variant="primary" onClick={confirmStart}>
              {t('panel.proofread.confirmLong.confirm')}
            </Button>
          </>
        }
      >
        <p className="proofread-confirm">
          {t('panel.proofread.confirmLong.message', {
            chars: plan?.totalChars ?? 0,
            segments: plan?.paragraphCount ?? 0,
            requests: plan?.segments.length ?? 0
          })}
        </p>
      </Modal>
    </div>
  )
}

function BackIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  )
}

export default ProofreadView
