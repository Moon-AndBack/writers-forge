import { useCallback, useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../../components/EmptyState'
import { LoadErrorState } from '../../../components/LoadErrorState'
import { Button, useToast } from '../../../components/ui'
import type { WorldPowerStructure } from '../../../../../shared/powerSystem'
import { invalidateEntityDetail } from '../entities/entityDetailCache'
import PowerStructureDialog from './PowerStructureDialog'

export interface PowerSystemSummaryProps {
  /** 境界体系实体 id（结构按实体读取 / 整体替换）。 */
  entityId: number
  /** 实体名称（插入正文时的说明标题）。 */
  entityName: string
}

/** 一次结构读取的结果（带实体 / 重试标记，派生 loading 时无需在 effect 内同步 setState）。 */
interface SummaryLoadState {
  entityId: number
  token: number
  status: 'ready' | 'error'
  structure: WorldPowerStructure | null
}

/**
 * 境界体系右栏上卡：只读体系摘要 + 结构编辑入口。
 *
 * 摘要按需读取 `worldPower:getStructure`（不并入 `worldEntity:get`）：
 * - 已配置：主大类、附加机制数、境界数、前 3 境；
 * - 未配置：空态「尚未配置体系结构」+「开始配置」；
 * - 读取失败：`LoadErrorState`（保留重试，不冒充空态）。
 *
 * 保存走 `worldPower:saveStructure`，成功后用返回结构就地刷新摘要，并失效实体悬停卡缓存。
 * 境界内部父子关系只在弹窗内推导，不写 `world_refs`。
 */
export default function PowerSystemSummary({
  entityId,
  entityName
}: PowerSystemSummaryProps): ReactElement {
  const { t } = useTranslation('powerSystem')
  const { t: tCommon } = useTranslation('common')
  const { show: showToast, node: toastNode } = useToast()
  const [result, setResult] = useState<SummaryLoadState | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [dialogOpen, setDialogOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    const token = reloadToken
    const api = window.api?.worldPower
    if (!api) {
      // 微任务里落错误态：避免在 effect 体内同步 setState（react-hooks/set-state-in-effect）。
      void Promise.resolve().then(() => {
        if (cancelled) return
        setResult({ entityId, token, status: 'error', structure: null })
      })
      return () => {
        cancelled = true
      }
    }
    void api
      .getStructure(entityId)
      .then((next) => {
        if (cancelled) return
        setResult({ entityId, token, status: 'ready', structure: next })
      })
      .catch(() => {
        if (cancelled) return
        setResult({ entityId, token, status: 'error', structure: null })
      })
    return () => {
      cancelled = true
    }
  }, [entityId, reloadToken])

  const handleSaved = useCallback(
    (next: WorldPowerStructure): void => {
      setResult({ entityId, token: reloadToken, status: 'ready', structure: next })
      invalidateEntityDetail(entityId)
      showToast(t('dialog.saved'))
    },
    [entityId, reloadToken, t, showToast]
  )

  const current =
    result !== null && result.entityId === entityId && result.token === reloadToken ? result : null
  const loading = current === null
  const failed = current?.status === 'error'
  const structure = current?.status === 'ready' ? current.structure : null
  const configured = structure !== null && structure.configured
  const mainTypeName =
    structure !== null && structure.mainType !== ''
      ? t(`mainType.${structure.mainType}.name` as never)
      : t('summary.unknownMainType')
  const topRealms = structure?.realms.slice(0, 3) ?? []

  return (
    <>
      <div className="ps-summary">
        <div className="ps-summary__head">
          <h3 className="ps-summary__title">{t('summary.title')}</h3>
          {!loading && !failed && structure !== null ? (
            <Button
              variant={configured ? 'secondary' : 'primary'}
              size="sm"
              onClick={() => setDialogOpen(true)}
            >
              {configured ? t('summary.edit') : t('summary.start')}
            </Button>
          ) : null}
        </div>

        {loading ? (
          <p className="ps-summary__loading">{tCommon('loading')}</p>
        ) : failed ? (
          <LoadErrorState compact onRetry={() => setReloadToken((value) => value + 1)} />
        ) : !configured ? (
          <EmptyState
            compact
            title={t('summary.emptyTitle')}
            description={t('summary.emptyDesc')}
          />
        ) : (
          <div className="ps-summary__body">
            <div className="ps-summary__row">
              <span className="ps-summary__label">{t('summary.mainTypeLabel')}</span>
              <span className="ps-summary__value">{mainTypeName}</span>
            </div>

            <div className="ps-summary__stats">
              <span className="ps-summary__stat">
                {t('summary.pluginCount', { count: structure.plugins.length })}
              </span>
              <span className="ps-summary__stat">
                {t('summary.realmCount', { count: structure.realms.length })}
              </span>
            </div>

            <div className="ps-summary__realms">
              <span className="ps-summary__label">{t('summary.topRealms')}</span>
              {topRealms.length > 0 ? (
                <ol className="ps-summary__realm-list">
                  {topRealms.map((realm, index) => (
                    <li key={realm.id} className="ps-summary__realm">
                      <span className="ps-summary__realm-index">{index + 1}.</span>
                      <span className="ps-summary__realm-name">{realm.name}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="ps-summary__empty-realms">{t('summary.noRealms')}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {dialogOpen && structure !== null ? (
        <PowerStructureDialog
          entityId={entityId}
          entityName={entityName}
          structure={structure}
          onSaved={handleSaved}
          onClose={() => setDialogOpen(false)}
        />
      ) : null}
      {toastNode}
    </>
  )
}
