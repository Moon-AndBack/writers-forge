/**
 * 写作模块标题栏动作组（伏笔 / 灵感 / 设定档案共用，§9）。
 *
 * 统一结构（左 → 右）：
 * - 组首竖线：与左侧书名分隔，写作模块标题栏动作组统一以此线开头；
 * - 按右栏正文编辑器聚焦态两态切换：
 *   - 编辑中：`RichTextToolbar`，`leadingSeparator={false}`——组首线已由本组件给出，
 *     否则会出现两条紧邻竖线；
 *   - 未编辑：「新建」加号；
 * - `trailing` 扩展位（若有，势力为「卡片 / 架构」切换）：**编辑态与非编辑态都保留**，
 *   前置竖线由本组件统一给出；
 * - 筛选行槽（仅非编辑态）：竖线 + `filterRow`；`filterRowCollapsed` 时只视觉收起
 *   （DOM 常驻 + `inert`），不卸载节点。
 *
 * 因此非编辑态顺序为「新建 → `trailing` → 筛选行」，编辑态为「工具栏 → `trailing`」；
 * 未传 `trailing` 的域（伏笔 / 灵感）保持「新建 → 筛选行」。
 *
 * 差异只经注入项表达：`createLabel`（各域 `t()` 文案）、`filterRow`（节点，props 由各域
 * 原样透传）。文案统一「标签 = tooltip」。
 *
 * 位置说明：本组件属写作页层（`pages/writer`），因复用同层内联 `PlusIcon`；
 * 放到 `components/` 会反向引用 `pages/`（分层倒挂，见 `components/icons.tsx`）。
 */
import type { ReactNode } from 'react'
import type { Editor } from '@tiptap/core'
import { IconButton } from '../../components/ui'
import { EditorActionSep } from '../../components/editor/EditorActionGroup'
import { RichTextToolbar } from '../../components/editor/RichTextToolbar'
import { PlusIcon } from './icons'

export interface ModuleActivityActionsProps {
  /** 「新建」按钮的标签 / tooltip（各域自带命名空间文案）。 */
  createLabel: string
  /** 打开「新建」弹窗（弹窗本体由各域挂载）。 */
  onCreate: () => void
  /** 非编辑态显示的筛选行节点（各域自行注入 props）。 */
  filterRow: ReactNode
  /** 筛选行槽是否视觉收起（DOM 常驻、挂 `inert`）；仅影响非编辑态。 */
  filterRowCollapsed?: boolean
  /** 加号 / 工具栏之后的扩展节点（两态都渲染，如势力的「卡片 / 架构」切换）。 */
  trailing?: ReactNode
  /** 右栏正文编辑器实例（`null` 时工具栏各分组置灰）。 */
  editor: Editor | null
  /** 归属书 id（工具栏插图按书隔离入库）。 */
  bookId?: string
  /** 右栏正文编辑器是否聚焦编辑中（决定工具栏 / 加号 + 筛选行两态）。 */
  editing: boolean
}

/** 写作模块标题栏动作组：组首线 + 编辑态工具栏 / 非编辑态加号 → 切换器 → 筛选行。 */
export function ModuleActivityActions({
  createLabel,
  onCreate,
  filterRow,
  filterRowCollapsed = false,
  trailing,
  editor,
  bookId,
  editing
}: ModuleActivityActionsProps): ReactNode {
  return (
    <>
      {/* 组首竖线：与左侧书名分隔；写作模块标题栏动作组统一以此线开头。 */}
      <EditorActionSep />
      {editing ? (
        /* 聚焦编辑：组首线已由本节点给出，工具栏不再重复，避免编辑态出现双线。 */
        <RichTextToolbar
          editor={editor}
          bookId={bookId}
          className="tb-editor-actions"
          leadingSeparator={false}
        />
      ) : (
        /* 未编辑：「新建」加号；筛选行的前置竖线随筛选槽一起渲染。 */
        <IconButton
          className="tb-action"
          label={createLabel}
          tooltip={createLabel}
          tooltipPlacement="bottom"
          onClick={onCreate}
        >
          <PlusIcon />
        </IconButton>
      )}
      {trailing === undefined || trailing === null ? null : (
        /* 视图切换等扩展位：两态都保留，排在加号 / 工具栏之后、筛选行之前。 */
        <>
          <EditorActionSep />
          {trailing}
        </>
      )}
      {editing ? null : (
        /* 筛选槽：竖线 + 各域筛选行；收起时保留 DOM，仅收窄 / 淡出并移出交互。 */
        <span
          className="tb-filter-slot"
          data-collapsed={filterRowCollapsed ? 'true' : undefined}
          inert={filterRowCollapsed || undefined}
        >
          <EditorActionSep />
          {filterRow}
        </span>
      )}
    </>
  )
}

export default ModuleActivityActions
