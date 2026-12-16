import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { formatChapterPlace } from '../../../../../shared/place'
import type { ForeshadowLabelResolver } from '../../../components/editor/useForeshadowMarks'
import { volumeNameLabel, type ChapterRow, type VolumeRow } from '../chapters/chapterTree'
import { useChapterLabels } from '../chapters/useChapterLabels'
import {
  outlineItemLabel,
  type OutlineEditorTarget,
  type OutlineItemRow,
  type OutlineSelection
} from '../outline/outlineTree'
import type { OutlineVolumeContentRef } from '../outline/useOutlineVolumes'

export interface EditorPaneDerivedInput {
  chapter: ChapterRow | null
  chapters: ChapterRow[]
  volumes?: VolumeRow[]
  outlineSelection?: OutlineSelection | null
  outlineVolumes?: VolumeRow[]
  outlineVolumeRows?: OutlineVolumeContentRef[]
  outlineItems?: OutlineItemRow[]
}

export interface EditorPaneDerived {
  /** 伏笔正文标记的位置名解析（章节 / 大纲条目）。 */
  resolveForeshadowTargetLabel: ForeshadowLabelResolver
  /** 大纲编辑目标解析（卷 / 分组 / 条目 → `OutlineEditorTarget`）。 */
  outlineTarget: OutlineEditorTarget | null
  /** 伏笔创建弹窗「关联」章节展示串。 */
  foreshadowChapterContext: string
  /** 伏笔创建弹窗「关联」大纲展示串。 */
  foreshadowOutlineContext: string
}

/**
 * EditorPane 的中栏派生状态：大纲编辑目标、伏笔标记位置名解析、伏笔关联上下文。
 * 原逻辑自 `EditorPane.tsx` 原样搬迁，依赖与缓存语义保持不变。
 */
export function useEditorPaneDerived({
  chapter,
  chapters,
  volumes = [],
  outlineSelection,
  outlineVolumes,
  outlineVolumeRows,
  outlineItems
}: EditorPaneDerivedInput): EditorPaneDerived {
  // 大纲条目的空名兜底（与 `OutlineEditor` 编辑头同口径）。
  const { t: tOutline } = useTranslation('outline')
  const { t: tForeshadow } = useTranslation('foreshadow')
  const labels = useChapterLabels()

  /**
   * 伏笔正文标记的**位置名解析**（埋设 / 回收悬停文案里「在哪一章 / 哪个条目」）：
   * 章节 → `formatChapterPlace`（「卷X 卷名 · 第X章 章名」，与伏笔列表卡 / 右栏同口径；
   * 所属卷缺失时退化为「第X章 章名」）；大纲条目 → `anchor.outline` + 条目名。
   * 目标行已不存在（已删）→ 空串，标记层按「未知位置」兜底。
   * 只有本层同时持有 chapters / volumes / outlineItems，故解析集中在此、经 props 下传，
   * 标记层（`useForeshadowMarks`）不依赖任何具体数据源。
   */
  const resolveForeshadowTargetLabel = useCallback<ForeshadowLabelResolver>(
    (target) => {
      if (target.kind === 'chapter') {
        const row = chapters.find((item) => item.id === target.id)
        if (!row) return ''
        const volume = volumes.find((item) => item.id === row.volumeId) ?? null
        return formatChapterPlace(volume, row, labels)
      }
      const item = outlineItems?.find((row) => row.id === target.id)
      if (!item) return ''
      return tForeshadow('anchor.outline', {
        name: outlineItemLabel(item, tOutline('unnamedChapter'))
      })
    },
    [chapters, volumes, outlineItems, labels, tForeshadow, tOutline]
  )
  // 编辑目标解析：由 `OutlineSelection` 查行派生（未选中 / 目标已删除 / 卷缺失 → null）。
  const outlineTarget = useMemo<OutlineEditorTarget | null>(() => {
    if (!outlineSelection || !outlineVolumes) return null
    if (outlineSelection.kind === 'volume') {
      const volume = outlineVolumes.find((row) => row.id === outlineSelection.id)
      if (!volume || volume.kind !== 'normal' || volume.deletedAt !== null) return null
      // 正文档的正文载体 = 其卷纲行（`scope='volume'`）；分组容器同走卷纲行（见下 group 分支）。
      const ref = outlineVolumeRows?.find((row) => row.volumeId === volume.id)
      return {
        kind: 'volume',
        id: volume.id,
        contentId: ref?.id ?? null,
        title: volumeNameLabel(volume),
        prefix: labels.volumePrefixLabel(volume),
        // 「最后编辑」时间源 = 卷纲载体行（正文保存随之刷新）；无卷纲行 → null。
        updatedAt: ref?.updatedAt ?? null
      }
    }
    if (outlineSelection.kind === 'group') {
      const group = outlineVolumes.find((row) => row.id === outlineSelection.id)
      if (!group || group.kind !== 'group' || group.deletedAt !== null) return null
      // 分组容器同样承载卷纲正文：正文载体 = 其卷纲行（`scope='volume'`，与正文卷同逻辑）；
      // 分组无「卷X」编号前缀（`kind !== 'normal'` → prefix 恒空）。
      const ref = outlineVolumeRows?.find((row) => row.volumeId === group.id)
      return {
        kind: 'group',
        id: group.id,
        contentId: ref?.id ?? null,
        title: group.title,
        prefix: '',
        updatedAt: ref?.updatedAt ?? null
      }
    }
    // 条目：编辑头只显示条目标题（不显示所属卷编号前缀）；大纲条目为纯自定义名。
    const item = outlineItems?.find((row) => row.id === outlineSelection.id)
    if (!item) return null
    return {
      kind: 'entry',
      id: item.id,
      contentId: item.id,
      title: item.title,
      prefix: '',
      // 条目「最后编辑」时间源 = 条目行自身 `updated_at`。
      updatedAt: item.updatedAt
    }
  }, [outlineSelection, outlineVolumes, outlineVolumeRows, outlineItems, labels])

  /* ---------- 伏笔创建弹窗「关联」展示串 ----------
     章节：卷在前、章在后（章名含「第X章 · 名」编号口径）；
     大纲：卷纲 / 分组行只有自身名；条目行 = 所属卷 / 分组名 + 条目名；
     无上下文（目标缺失）→ 空串（弹窗展示「未关联」）。 */
  const foreshadowChapterContext = useMemo(() => {
    if (!chapter) return ''
    const volume = volumes.find((row) => row.id === chapter.volumeId)
    return volume
      ? `${labels.volumeLabel(volume)} · ${labels.chapterLabel(chapter)}`
      : labels.chapterLabel(chapter)
  }, [chapter, volumes, labels])

  const foreshadowOutlineContext = useMemo(() => {
    if (!outlineSelection || !outlineVolumes) return ''
    if (outlineSelection.kind === 'volume') {
      const volume = outlineVolumes.find(
        (row) => row.id === outlineSelection.id && row.kind === 'normal'
      )
      return volume ? labels.volumeLabel(volume) : ''
    }
    if (outlineSelection.kind === 'group') {
      const group = outlineVolumes.find(
        (row) => row.id === outlineSelection.id && row.kind === 'group'
      )
      return group ? group.title || tOutline('unnamedGroup') : ''
    }
    const item = outlineItems?.find((row) => row.id === outlineSelection.id)
    if (!item) return ''
    const itemName = outlineItemLabel(item, tOutline('unnamedChapter'))
    const parent =
      item.volumeId === null
        ? null
        : (outlineVolumes.find((row) => row.id === item.volumeId) ?? null)
    if (parent === null) return itemName
    const parentName = parent.kind === 'group' ? parent.title : labels.volumeLabel(parent)
    return parentName !== '' ? `${parentName} · ${itemName}` : itemName
  }, [outlineSelection, outlineVolumes, outlineItems, labels, tOutline])

  return {
    resolveForeshadowTargetLabel,
    outlineTarget,
    foreshadowChapterContext,
    foreshadowOutlineContext
  }
}
