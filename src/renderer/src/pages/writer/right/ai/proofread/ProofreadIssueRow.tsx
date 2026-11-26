import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Checkbox } from '../../../../../components/ui'
import type {
  ProofreadIssue,
  ProofreadIssueStatus,
  ProofreadIssueType,
  ProofreadSeverity
} from './types'

const TYPE_KEYS = {
  typo: 'panel.proofread.issue.type.typo',
  punctuation: 'panel.proofread.issue.type.punctuation',
  grammar: 'panel.proofread.issue.type.grammar',
  wording: 'panel.proofread.issue.type.wording',
  other: 'panel.proofread.issue.type.other'
} as const satisfies Record<ProofreadIssueType, string>

const SEVERITY_KEYS = {
  high: 'panel.proofread.issue.severity.high',
  medium: 'panel.proofread.issue.severity.medium',
  low: 'panel.proofread.issue.severity.low'
} as const satisfies Record<ProofreadSeverity, string>

const STATUS_KEYS = {
  invalid: 'panel.proofread.issue.invalid',
  ambiguous: 'panel.proofread.issue.ambiguous',
  overlap: 'panel.proofread.issue.overlap'
} as const satisfies Record<Exclude<ProofreadIssueStatus, 'ok'>, string>

export interface ProofreadIssueRowProps {
  issue: ProofreadIssue
  selected: boolean
  onToggle: (id: string) => void
  onLocate: (issue: ProofreadIssue) => void
}

/**
 * 单条校对建议：段落号 · 类型 · 严重度 / 原文 → 建议 / 理由 / 定位。
 *
 * 失效（invalid / ambiguous / overlap）置灰且不可勾选；长文本默认两行截断，
 * 可展开。整行文案均走 `t()`，样式见 `styles/writer-ai-proofread.css`。
 */
export function ProofreadIssueRow({ issue, selected, onToggle, onLocate }: ProofreadIssueRowProps) {
  const { t } = useTranslation('ai')
  const [expanded, setExpanded] = useState(false)
  const applicable = issue.status === 'ok'
  const statusKey = issue.status === 'ok' ? null : STATUS_KEYS[issue.status]
  const needsExpand = issue.original.length + issue.replacement.length > 60
  const text = `${issue.original} → ${issue.replacement === '' ? t('panel.proofread.issue.deleted') : issue.replacement}`

  return (
    <div className={`proofread-row${applicable ? '' : ' is-disabled'}`}>
      <Checkbox
        className="proofread-row__check"
        size="sm"
        checked={selected}
        disabled={!applicable}
        aria-label={t('panel.proofread.issue.toggleAria', { original: issue.original })}
        onChange={() => onToggle(issue.id)}
      />

      <div className="proofread-row__body">
        <div className="proofread-row__meta">
          <span>{t('panel.proofread.issue.paragraph', { index: issue.paragraphIndex + 1 })}</span>
          <span aria-hidden="true">·</span>
          <span>{t(TYPE_KEYS[issue.type])}</span>
          <span aria-hidden="true">·</span>
          <span>{t(SEVERITY_KEYS[issue.severity])}</span>
          {statusKey === null ? null : (
            <span className="proofread-row__status">{t(statusKey)}</span>
          )}
        </div>

        <button
          type="button"
          className={`proofread-row__text${expanded ? ' is-expanded' : ''}`}
          title={text}
          disabled={!applicable}
          onClick={() => onLocate(issue)}
        >
          <span className="proofread-row__original">{issue.original}</span>
          <span className="proofread-row__arrow" aria-hidden="true">
            →
          </span>
          <span className="proofread-row__replacement">
            {issue.replacement === '' ? t('panel.proofread.issue.deleted') : issue.replacement}
          </span>
        </button>

        {issue.reason === '' ? null : <div className="proofread-row__reason">{issue.reason}</div>}

        {needsExpand ? (
          <Button
            className="proofread-row__expand"
            size="sm"
            variant="ghost"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {t(expanded ? 'panel.proofread.issue.collapse' : 'panel.proofread.issue.expand')}
          </Button>
        ) : null}
      </div>

      <Button
        className="proofread-row__locate"
        size="sm"
        variant="ghost"
        disabled={!applicable}
        onClick={() => onLocate(issue)}
      >
        {t('panel.proofread.issue.locate')}
      </Button>
    </div>
  )
}

export default ProofreadIssueRow
