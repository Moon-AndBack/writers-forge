import { useCallback, useState } from 'react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@renderer/lib/cn'
import { Button, Checkbox, Modal } from '../../../components/ui'
import ConfirmDialog from '../../../components/ui/ConfirmDialog'
import type {
  WorldPowerMainType,
  WorldPowerPlugin,
  WorldPowerStructure,
  WorldPowerValidationIssue
} from '../../../../../shared/powerSystem'
import { WORLD_POWER_MAIN_TYPES, WORLD_POWER_PLUGINS } from '../../../../../shared/powerSystem'
import PowerStructurePreview from './PowerStructurePreview'
import PowerStructureRealmEditor from './PowerStructureRealmEditor'
import {
  createPowerStructureDraft,
  isUniqueSlotAllowed,
  toWorldPowerStructureInput,
  type PowerRealmDraft,
  type PowerStructureDraft
} from './powerStructureDraft'

export interface PowerStructureDialogProps {
  /** 境界体系实体 id。 */
  entityId: number
  /** 实体名称（插入正文的说明标题）。 */
  entityName: string
  /** 打开时的结构快照（未配置为 `configured: false` 的空结构）。 */
  structure: WorldPowerStructure
  /** 保存成功（带回写入后的完整结构）。 */
  onSaved: (structure: WorldPowerStructure) => void
  /** 关闭（取消 / 遮罩 / Esc / 关闭按钮）。 */
  onClose: () => void
}

const STEP_COUNT = 3

/**
 * 境界体系结构编辑弹窗（Modal + Window xl，三步）：
 *
 * 1. 主大类（6 选 1）+ 附加机制（7 项多选）；
 * 2. 境界列表（名称 / 类型 / 父境 / 顺序 / 突破条件 / 代价 / 唯一名额，可增删 / 缩进 / 重排）；
 * 3. 预览：推导骨架 + 自动生成说明，可把说明显式插入正文草稿。
 *
 * 保存为整体替换，走 `worldPower:saveStructure`；校验失败按 `realmIndex` 回到列表行内提示，
 * 不弹异常。关闭前有未保存修改时二次确认。
 */
export default function PowerStructureDialog({
  entityId,
  entityName,
  structure,
  onSaved,
  onClose
}: PowerStructureDialogProps): ReactElement {
  const { t } = useTranslation('powerSystem')
  const { t: tCommon } = useTranslation('common')
  const [draft, setDraft] = useState<PowerStructureDraft>(() =>
    createPowerStructureDraft(structure)
  )
  const [step, setStep] = useState(0)
  const [issues, setIssues] = useState<WorldPowerValidationIssue[]>([])
  const [saveError, setSaveError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [touched, setTouched] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const uniqueAllowed = isUniqueSlotAllowed(draft.mainType, draft.plugins)

  const applyDraft = useCallback(
    (updater: (previous: PowerStructureDraft) => PowerStructureDraft): void => {
      setDraft(updater)
      setTouched(true)
      setIssues([])
      setSaveError(false)
    },
    []
  )

  const changeMainType = (mainType: WorldPowerMainType): void => {
    applyDraft((previous) => {
      const next: PowerStructureDraft = { ...previous, mainType }
      return isUniqueSlotAllowed(mainType, previous.plugins)
        ? next
        : {
            ...next,
            realms: previous.realms.map((realm) =>
              realm.uniqueSlot ? { ...realm, uniqueSlot: false } : realm
            )
          }
    })
  }

  const togglePlugin = (plugin: WorldPowerPlugin): void => {
    applyDraft((previous) => {
      const plugins = previous.plugins.includes(plugin)
        ? previous.plugins.filter((item) => item !== plugin)
        : [...previous.plugins, plugin]
      const next: PowerStructureDraft = { ...previous, plugins }
      return isUniqueSlotAllowed(previous.mainType, plugins)
        ? next
        : {
            ...next,
            realms: previous.realms.map((realm) =>
              realm.uniqueSlot ? { ...realm, uniqueSlot: false } : realm
            )
          }
    })
  }

  const changeRealms = useCallback(
    (realms: PowerRealmDraft[]): void => {
      applyDraft((previous) => ({ ...previous, realms }))
    },
    [applyDraft]
  )

  const handleClose = (): void => {
    if (saving) return
    if (touched) setConfirmDiscard(true)
    else onClose()
  }

  const handleNext = (): void => {
    if (step === 0 && draft.mainType === '') {
      setIssues([{ code: 'mainTypeInvalid' }])
      return
    }
    setStep((current) => Math.min(STEP_COUNT - 1, current + 1))
  }

  const handleBack = (): void => {
    setStep((current) => Math.max(0, current - 1))
  }

  const handleSave = async (): Promise<void> => {
    const input = toWorldPowerStructureInput(draft)
    if (input === null) {
      setStep(0)
      setIssues([{ code: 'mainTypeInvalid' }])
      return
    }
    const api = window.api?.worldPower
    if (!api) {
      setSaveError(true)
      return
    }

    setSaving(true)
    setSaveError(false)
    setIssues([])
    try {
      const result = await api.saveStructure(entityId, input)
      if (result.ok && result.structure !== null) {
        setSaving(false)
        onSaved(result.structure)
        onClose()
        return
      }
      setIssues(result.issues)
      if (result.issues.length === 0) setSaveError(true)
      if (result.issues.some((issue) => issue.realmIndex !== undefined)) setStep(1)
    } catch {
      setSaveError(true)
    } finally {
      setSaving(false)
    }
  }

  const stepLabels = [t('dialog.steps.main'), t('dialog.steps.realms'), t('dialog.steps.preview')]
  const globalIssues = issues.filter((issue) => issue.realmIndex === undefined)
  const saveDisabled = saving

  return (
    <>
      <Modal
        open
        onClose={handleClose}
        title={t('dialog.title')}
        size="xl"
        ariaLabel={t('dialog.title')}
        footer={
          <>
            <Button variant="secondary" onClick={handleClose} disabled={saving}>
              {tCommon('cancel')}
            </Button>
            <div className="ps-footer__actions">
              {step > 0 ? (
                <Button variant="secondary" onClick={handleBack} disabled={saving}>
                  {t('dialog.back')}
                </Button>
              ) : null}
              {step < STEP_COUNT - 1 ? (
                <Button
                  variant="primary"
                  onClick={handleNext}
                  disabled={saving || (step === 0 && draft.mainType === '')}
                >
                  {t('dialog.next')}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  loading={saving}
                  disabled={saveDisabled}
                  onClick={() => {
                    void handleSave()
                  }}
                >
                  {t('dialog.save')}
                </Button>
              )}
            </div>
          </>
        }
      >
        <div className="ps-dialog">
          <ol className="ps-steps">
            {stepLabels.map((label, index) => (
              <li
                key={label}
                className={cn('ps-steps__item', index === step && 'is-active')}
                aria-current={index === step ? 'step' : undefined}
              >
                {t('dialog.stepOf', { index: index + 1, title: label })}
              </li>
            ))}
          </ol>

          {globalIssues.length > 0 ? (
            <div className="ps-issues" role="alert">
              <p className="ps-issues__title">{t('dialog.validationTitle')}</p>
              <ul className="ps-issues__list">
                {Array.from(
                  new Set(globalIssues.map((issue) => t(`issue.${issue.code}` as never)))
                ).map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {saveError ? (
            <p className="ps-issues" role="alert">
              {t('dialog.saveFailed')}
            </p>
          ) : null}

          {step === 0 ? (
            <div className="ps-main-step">
              <section className="ps-main-step__section">
                <div className="ps-section__intro">
                  <h3 className="ps-section__title">{t('dialog.mainTitle')}</h3>
                  <p className="ps-section__hint">{t('dialog.mainHint')}</p>
                </div>
                <div className="ps-main-grid">
                  {WORLD_POWER_MAIN_TYPES.map((mainType) => {
                    const selected = draft.mainType === mainType
                    return (
                      <button
                        key={mainType}
                        type="button"
                        className={cn('ps-main-card', selected && 'is-selected')}
                        aria-pressed={selected}
                        onClick={() => changeMainType(mainType)}
                      >
                        <span className="ps-main-card__name">
                          {t(`mainType.${mainType}.name` as never)}
                        </span>
                        <span className="ps-main-card__desc">
                          {t(`mainType.${mainType}.desc` as never)}
                        </span>
                      </button>
                    )
                  })}
                </div>
                {draft.mainType === '' ? (
                  <p className="ps-note is-warn" role="status">
                    {t('dialog.mainRequired')}
                  </p>
                ) : null}
              </section>

              <section className="ps-main-step__section">
                <div className="ps-section__intro">
                  <h3 className="ps-section__title">{t('dialog.pluginsTitle')}</h3>
                  <p className="ps-section__hint">{t('dialog.pluginsHint')}</p>
                </div>
                <div className="ps-plugin-grid">
                  {WORLD_POWER_PLUGINS.map((plugin) => {
                    const checked = draft.plugins.includes(plugin)
                    return (
                      <Checkbox
                        key={plugin}
                        className={cn('ps-plugin', checked && 'is-checked')}
                        checked={checked}
                        onChange={() => togglePlugin(plugin)}
                        label={
                          <span className="ps-plugin__text">
                            <span className="ps-plugin__name">
                              {t(`plugin.${plugin}.name` as never)}
                            </span>
                            <span className="ps-plugin__desc">
                              {t(`plugin.${plugin}.desc` as never)}
                            </span>
                          </span>
                        }
                      />
                    )
                  })}
                </div>
              </section>
            </div>
          ) : null}

          {step === 1 ? (
            <PowerStructureRealmEditor
              realms={draft.realms}
              uniqueAllowed={uniqueAllowed}
              issues={issues}
              onChange={changeRealms}
            />
          ) : null}

          {step === 2 ? <PowerStructurePreview draft={draft} entityName={entityName} /> : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDiscard}
        title={t('dialog.discardTitle')}
        message={t('dialog.discardMessage')}
        confirmText={t('dialog.discardConfirm')}
        cancelText={tCommon('cancel')}
        tone="default"
        onConfirm={() => {
          setConfirmDiscard(false)
          onClose()
        }}
        onClose={() => setConfirmDiscard(false)}
      />
    </>
  )
}
