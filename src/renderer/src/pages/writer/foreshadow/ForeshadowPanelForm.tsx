/**
 * 伏笔右栏单条编辑表单：自 `ForeshadowPanel.tsx` 拆出（AGENTS §3）。
 * 按 `row.id + draftResetKey` 重建，内部持草稿；手动保存 + 脏态上报。
 * 表单字段、锚点块、保存条与确认框结构 / 类名 / 交互与原实现一致。
 */
import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { deriveForeshadowStatus } from '../../../../../shared/foreshadowStatus'
import { sliceSelectedText } from '../../../../../shared/foreshadowAnchorText'
import { FormField, Input, Button, useToast } from '../../../components/ui'
import SaveBar from '../SaveBar'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog'
import type { ChapterRow, VolumeRow } from '../chapters/chapterTree'
import type { OutlineItemRow } from '../outline/outlineTree'
import ForeshadowAnchorBlock from './ForeshadowAnchorBlock'
import ForeshadowDescriptionField from './ForeshadowDescriptionField'
import { AbandonAction, RemoveAnchorAction } from './ForeshadowPanelActions'
import {
  buildForeshadowPatch,
  createForeshadowDraft,
  resolveForeshadowAnchor,
  resolveForeshadowAnchor2,
  resolveForeshadowRecoverAnchor,
  type ForeshadowClearAnchorOutcome,
  type ForeshadowDraft,
  type ForeshadowRow,
  type ForeshadowUpdatePatch
} from './foreshadowTree'

interface ForeshadowPanelFormProps {
  row: ForeshadowRow
  /** 归属书 id（描述富文本的实体高亮按书匹配）。 */
  bookId: string
  chapters: readonly ChapterRow[]
  volumes: readonly VolumeRow[]
  outlineItems: readonly OutlineItemRow[]
  onUpdate: (id: number, patch: ForeshadowUpdatePatch) => Promise<boolean>
  onClearBodyAnchor: (id: number) => Promise<ForeshadowClearAnchorOutcome>
  onClearOutlineAnchor: (id: number) => Promise<ForeshadowClearAnchorOutcome>
  onClearRecoverAnchor: (id: number) => Promise<boolean>
  onSetAbandoned: (id: number, abandoned: boolean) => Promise<'ok' | 'recovered' | 'failed'>
  onDirtyChange: (dirty: boolean) => void
  saveRef: RefObject<(() => void | Promise<boolean>) | null>
}

/** 可移除的锚点槽位（正文埋点 / 大纲埋点 / 回收位置）。 */
type RemoveTarget = 'body' | 'anchor2' | 'recover'

/** 移除确认框文案（显式映射，避免动态模板键绕过 i18n 类型校验）。 */
const REMOVE_DIALOG_KEYS = {
  body: {
    title: 'dialog.removeBody.title',
    message: 'dialog.removeBody.message',
    confirm: 'dialog.removeBody.confirm'
  },
  anchor2: {
    title: 'dialog.removeAnchor2.title',
    message: 'dialog.removeAnchor2.message',
    confirm: 'dialog.removeAnchor2.confirm'
  },
  recover: {
    title: 'dialog.removeRecover.title',
    message: 'dialog.removeRecover.message',
    confirm: 'dialog.removeRecover.confirm'
  }
} as const

/** 单条编辑表单（按 `row.id + draftResetKey` 重建，内部持草稿；手动保存 + 脏态上报）。 */
export default function ForeshadowPanelForm({
  row,
  bookId,
  chapters,
  volumes,
  outlineItems,
  onUpdate,
  onClearBodyAnchor,
  onClearOutlineAnchor,
  onClearRecoverAnchor,
  onSetAbandoned,
  onDirtyChange,
  saveRef
}: ForeshadowPanelFormProps) {
  const { t } = useTranslation('foreshadow')
  const fieldId = useId()

  const [draft, setDraft] = useState<ForeshadowDraft>(() => createForeshadowDraft(row))
  // 富文本编辑器的初始正文只在挂载时读取一次（外层按 `row.id + draftResetKey` 重建即回退草稿）。
  const [initialDescriptionJson] = useState<string | null>(() => draft.descriptionJson)
  const [saving, setSaving] = useState(false)
  const [abandoning, setAbandoning] = useState(false)
  /** 非 null = 对应锚点槽位的「移除」二次确认打开。 */
  const [removeTarget, setRemoveTarget] = useState<RemoveTarget | null>(null)
  const [removing, setRemoving] = useState(false)
  const { show: showToast, node: toastNode } = useToast()

  /** 只读派生状态：回收点优先 → 废弃标记 → 埋点 → 建设中（不可手动编辑）。 */
  const displayStatus = useMemo(() => deriveForeshadowStatus(row), [row])
  /** 已回收：两个埋点槽位的「移除」禁用（须先移除回收位置，服务端同样拒绝）。 */
  const removeLocked = row.recoverAnchorKind !== 'none'

  const patch = useMemo(() => buildForeshadowPatch(row, draft), [row, draft])
  const changed = Object.keys(patch).length > 0
  const titleEmpty = draft.title.trim() === ''

  // 手动保存：仅落变更字段；无改动为空操作（与按钮禁用态同口径）。
  // 失败时脏态保留、按钮可再次点击重试；提示口径与剧情 / 设定档案一致（不在表单内弹 toast）。
  const saveNow = useCallback((): void | Promise<boolean> => {
    if (!changed) return undefined
    if (titleEmpty) return Promise.resolve(false)
    setSaving(true)
    return Promise.resolve(onUpdate(row.id, patch))
      .catch(() => false)
      .finally(() => setSaving(false))
  }, [changed, titleEmpty, onUpdate, row.id, patch])

  // 上报脏态 + 注册保存入口。⚠️ 卸载时不注销 `saveRef`（见文件头）。
  useEffect(() => {
    onDirtyChange(changed)
    saveRef.current = saveNow
  }, [changed, onDirtyChange, saveNow, saveRef])

  const plantResolution = useMemo(
    () => resolveForeshadowAnchor(row, chapters, volumes, outlineItems),
    [row, chapters, volumes, outlineItems]
  )
  // 大纲埋点仅在已使用大纲槽位时解析 / 渲染（`none` → 不占右栏空间）。
  const plant2Resolution = useMemo(
    () =>
      row.outlineKind === 'none'
        ? null
        : resolveForeshadowAnchor2(row, chapters, volumes, outlineItems),
    [row, chapters, volumes, outlineItems]
  )
  const recoverResolution = useMemo(
    () => resolveForeshadowRecoverAnchor(row, chapters, volumes, outlineItems),
    [row, chapters, volumes, outlineItems]
  )

  /**
   * 移除锚点槽位：正文埋点 / 大纲埋点 / 回收位置共用同一流程。
   * 落库成功后由 bundle 广播标记刷新，正文 / 大纲标记随之消失，状态按派生重算；
   * 提示沿用通用的保存成功 / 失败口径。
   */
  const removeAnchor = useCallback(async (): Promise<void> => {
    if (removeTarget === null) return
    setRemoving(true)
    const target = removeTarget
    const result: ForeshadowClearAnchorOutcome =
      target === 'body'
        ? await onClearBodyAnchor(row.id)
        : target === 'anchor2'
          ? await onClearOutlineAnchor(row.id)
          : (await onClearRecoverAnchor(row.id))
            ? 'ok'
            : 'failed'
    setRemoving(false)
    setRemoveTarget(null)
    // 已回收被服务端拒绝（理论上已被禁用挡住）：提示先移除回收位置。
    showToast(
      result === 'ok'
        ? t('toast.updateSuccess')
        : result === 'recovered'
          ? t('detail.removeRecoveredHint')
          : t('toast.clearAnchorFailed')
    )
  }, [
    onClearBodyAnchor,
    onClearOutlineAnchor,
    onClearRecoverAnchor,
    removeTarget,
    row.id,
    showToast,
    t
  ])

  /** 废弃 toggle：可撤销，故**不弹**二次确认（误点再点一次即恢复）。 */
  const toggleAbandoned = useCallback(async (): Promise<void> => {
    const abandoned = displayStatus === 'abandoned'
    setAbandoning(true)
    const result = await onSetAbandoned(row.id, !abandoned)
    setAbandoning(false)
    if (result === 'ok') {
      showToast(abandoned ? t('toast.restoreSuccess') : t('toast.abandonSuccess'))
    } else if (result === 'recovered') {
      showToast(t('detail.abandonRecoveredHint'))
    } else {
      showToast(t('toast.updateFailed'))
    }
  }, [displayStatus, onSetAbandoned, row.id, showToast, t])

  // 回收备注：移除回收位置后不再展示（「未回收」块挂旧备注会误导）。
  const recoverNote =
    recoverResolution.state === 'unanchored'
      ? undefined
      : { label: t('detail.recoverNote'), value: row.recoveryNote }

  // 三个锚点块的引用块只显示**选中文字**（快照整段供失效判定 / 存活匹配，不在此展示）；
  // 区间缺失 / 越界时切片函数回退整段，避免显示空白。
  const bodySelectedText = sliceSelectedText(row.bodyQuote, row.bodyCharStart, row.bodyCharEnd)
  const outlineSelectedText = sliceSelectedText(
    row.outlineQuote,
    row.outlineCharStart,
    row.outlineCharEnd
  )
  const recoverSelectedText = sliceSelectedText(
    row.recoverQuote,
    row.recoverCharStart,
    row.recoverCharEnd
  )

  const dialogKeys = removeTarget === null ? null : REMOVE_DIALOG_KEYS[removeTarget]

  return (
    <div className="foreshadow-panel">
      <div className="foreshadow-panel__scroll">
        {/* 名称块：字段块外观由 `wf-edit-block` 提供，`on-soft` 让输入框换
            --control-on-soft 底，避免与块同色（见 form.css / surface.css）。 */}
        <FormField
          className="wf-edit-block on-soft foreshadow-fields__name"
          htmlFor={`${fieldId}-title`}
          error={titleEmpty ? t('field.nameRequired') : undefined}
        >
          <Input
            id={`${fieldId}-title`}
            aria-label={t('field.name')}
            required
            value={draft.title}
            placeholder={t('field.namePlaceholder')}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setDraft((prev) => ({ ...prev, title: event.target.value }))}
          />
        </FormField>

        {/* 描述块是滚动区内唯一伸缩项：吃掉右栏剩余高度，内容超高时字段内部滚动。 */}
        <FormField className="wf-edit-block on-soft foreshadow-fields__desc">
          <ForeshadowDescriptionField
            bookId={bookId}
            initialJson={initialDescriptionJson}
            placeholder={t('field.descriptionPlaceholder')}
            ariaLabel={t('field.description')}
            fill
            hoverCard
            onChange={(value) => setDraft((prev) => ({ ...prev, descriptionJson: value.json }))}
          />
        </FormField>

        {/* 正文埋点：已埋设才提供「移除」（未锚定无可移除内容）。 */}
        <ForeshadowAnchorBlock
          label={t('detail.plant')}
          resolution={plantResolution}
          selectedText={bodySelectedText}
          emptyText={t('detail.plantEmpty')}
          action={
            row.bodyKind === 'none' ? undefined : (
              <RemoveAnchorAction
                label={t('detail.remove')}
                disabled={removeLocked}
                hint={t('detail.removeRecoveredHint')}
                onClick={() => setRemoveTarget('body')}
              />
            )
          }
        />

        {/* 大纲埋点：仅在已使用大纲槽位时渲染（与中栏卡同口径，不占空块）。
            移除属破坏性操作，走通用 ConfirmDialog 二次确认后再清空 `outline_*`。 */}
        {plant2Resolution === null ? null : (
          <ForeshadowAnchorBlock
            label={t('detail.plant2')}
            resolution={plant2Resolution}
            selectedText={outlineSelectedText}
            emptyText={t('detail.plantEmpty')}
            action={
              <RemoveAnchorAction
                label={t('detail.remove')}
                disabled={removeLocked}
                hint={t('detail.removeRecoveredHint')}
                onClick={() => setRemoveTarget('anchor2')}
              />
            }
          />
        )}

        {/* 回收位置：未回收（`recoverAnchorKind === 'none'`）不显示「移除」。 */}
        <ForeshadowAnchorBlock
          label={t('detail.recover')}
          resolution={recoverResolution}
          selectedText={recoverSelectedText}
          emptyText={t('detail.recoverEmpty')}
          note={recoverNote}
          action={
            row.recoverAnchorKind === 'none' ? undefined : (
              <Button variant="ghost" size="sm" onClick={() => setRemoveTarget('recover')}>
                {t('detail.remove')}
              </Button>
            )
          }
        />
      </div>

      <SaveBar
        className="foreshadow-save-bar"
        dirty={changed && !titleEmpty}
        saving={saving}
        onSave={saveNow}
        leading={
          <AbandonAction
            abandoned={displayStatus === 'abandoned'}
            /** 回收优先：已回收的伏笔不可废弃（服务端同样拒绝）。 */
            disabled={displayStatus === 'recovered'}
            busy={abandoning}
            hint={t('detail.abandonRecoveredHint')}
            abandonLabel={t('detail.abandon')}
            restoreLabel={t('detail.restore')}
            onToggle={() => {
              void toggleAbandoned()
            }}
          />
        }
      />

      {dialogKeys === null ? null : (
        <ConfirmDialog
          open
          title={t(dialogKeys.title)}
          message={t(dialogKeys.message)}
          confirmText={t(dialogKeys.confirm)}
          confirming={removing}
          onConfirm={() => {
            void removeAnchor()
          }}
          onClose={() => {
            if (!removing) setRemoveTarget(null)
          }}
        />
      )}

      {toastNode}
    </div>
  )
}
