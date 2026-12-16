/**
 * 伏笔右栏详情：每字段一块独立底色卡 ——
 * ① 名称块（单行输入）；② 描述块（富文本草稿态，仅实体自动高亮）；
 * ③ 只读块：正文埋点位置 + 原文摘抄（可移除）；
 * ④ 只读块：大纲埋点位置 + 原文摘抄（可移除）；
 * ⑤ 只读块：回收位置 + 原文摘抄 + 回收备注（可移除）；
 * ⑥ 底部固定保存条（左侧「废弃 / 恢复」toggle）。
 * 字段块不再显示小标签，可访问名由 `aria-label` 提供；状态由中栏卡片胶囊展示，右栏不重复。
 * 删除入口只在卡片上（中栏 `ForeshadowView`），右栏不再提供。
 *
 * 状态口径：**不可手动编辑**，「建设中 / 埋设中 / 已回收 / 已废弃」由
 * `deriveForeshadowStatus`（`src/shared/foreshadowStatus.ts`）按锚点与废弃标记派生。
 * 三个移除入口（正文埋点 / 大纲埋点 / 回收位置）均走二次确认后落库，列表刷新后状态自动重算；
 * 已回收（有回收点）时两个埋点的「移除」禁用——须先移除回收位置，服务端同样拒绝。
 *
 * 保存口径与剧情 / 设定档案一致：
 * - 表单只改本地草稿，点保存条才组装「仅变更字段」补丁落库；
 * - 脏态经 `onDirtyChange` 上报（保存按钮 + 切换守卫共用），`saveRef` 挂载时写入
 *   `saveNow`（域内切换确认 / 关闭前 flush / 切模块兜底调用）；
 * - ⚠️ 卸载时**不注销** `saveRef`：右栏条件挂载，切模块时先卸载表单、后执行装配清理，
 *   workspace 仍需取到最后一笔草稿做自动保存兜底。
 */
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../../components/EmptyState'
import type { ChapterRow, VolumeRow } from '../chapters/chapterTree'
import type { OutlineItemRow } from '../outline/outlineTree'
import ForeshadowPanelForm from './ForeshadowPanelForm'
import type { ForeshadowBundle } from './foreshadowTree'

export interface ForeshadowPanelProps {
  bundle: ForeshadowBundle
  /** 未删除章（解析章节锚点目标名 / 失效判定）。 */
  chapters: readonly ChapterRow[]
  /** 章节页可见卷（补全章节锚点的「卷 · 章」完整位置）。 */
  volumes: readonly VolumeRow[]
  /** 未删除大纲条目（解析大纲锚点目标名 / 失效判定）。 */
  outlineItems: readonly OutlineItemRow[]
}

export default function ForeshadowPanel({
  bundle,
  chapters,
  volumes,
  outlineItems
}: ForeshadowPanelProps) {
  const { t } = useTranslation('foreshadow')
  const row = bundle.activeRow
  const { onDirtyChange } = bundle

  // 空态（无选中条目 / 条目被删）= 无草稿：上报净态，避免切走后守卫仍持过期脏标记。
  useEffect(() => {
    if (row === null) onDirtyChange(false)
  }, [row, onDirtyChange])

  if (row === null) {
    return <EmptyState compact title={t('detail.emptyTitle')} description={t('detail.emptyDesc')} />
  }

  return (
    <ForeshadowPanelForm
      key={`${row.id}-${bundle.draftResetKey}`}
      row={row}
      bookId={bundle.bookId}
      chapters={chapters}
      volumes={volumes}
      outlineItems={outlineItems}
      onUpdate={bundle.onUpdate}
      onClearBodyAnchor={bundle.onClearBodyAnchor}
      onClearOutlineAnchor={bundle.onClearOutlineAnchor}
      onClearRecoverAnchor={bundle.onClearRecoverAnchor}
      onSetAbandoned={bundle.onSetAbandoned}
      onDirtyChange={bundle.onDirtyChange}
      saveRef={bundle.saveRef}
    />
  )
}
