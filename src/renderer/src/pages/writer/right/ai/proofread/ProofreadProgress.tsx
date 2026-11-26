import { useTranslation } from 'react-i18next'
import { Badge, Progress } from '../../../../../components/ui'
import type { ProofreadProgress as ProofreadProgressValue } from './types'

export interface ProofreadProgressProps {
  progress: ProofreadProgressValue
}

/**
 * 校对进度：已完成 / 总数 / 失败数 + 进度条。
 *
 * 只在准备 / 运行中由 `ProofreadView` 渲染，结束后隐藏；失败段重试由结果区的
 * 精简提示承担。失败段只记录错误码，不阻断其它段。
 */
export function ProofreadProgress({ progress }: ProofreadProgressProps) {
  const { t } = useTranslation('ai')

  return (
    <div className="proofread-progress pane-region">
      <div className="proofread-progress__head">
        <span className="proofread-progress__text">
          {t('panel.proofread.progress.text', {
            completed: progress.completed,
            total: progress.total,
            failed: progress.failed
          })}
        </span>
        {progress.failed > 0 ? (
          <Badge tone="warn" className="proofread-progress__badge">
            {t('panel.proofread.progress.failed', { count: progress.failed })}
          </Badge>
        ) : null}
      </div>

      <Progress
        value={progress.completed}
        max={progress.total}
        tone={progress.failed > 0 ? 'warn' : 'brand'}
        size="sm"
        label={t('panel.proofread.progress.label')}
      />
    </div>
  )
}

export default ProofreadProgress
