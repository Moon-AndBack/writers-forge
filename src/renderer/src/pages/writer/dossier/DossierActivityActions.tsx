/**
 * 设定档案五域标题栏动作：经模块级 action 插槽注册，由外壳标题栏按当前活动域渲染。
 * 顺序：组首 ｜ 新建{模块名} ｜（势力：[卡片 / 架构]；角色：[卡片 / 关系图]）｜ 筛选行；编辑态为
 * 组首 ｜ 工具栏 ｜（势力 / 角色：切换器）。组首线、两态、切换器前置竖线与筛选槽的防双线
 * 由 `ModuleActivityActions` 统一处理；切换器经 `trailing` 注入，两态都保留。
 *
 * 势力的视图切换（`view`）与角色的关系图切换编辑态与非编辑态**都保留**，否则点进正文后
 * 无法切视图；切到架构 / 关系图视图时整行筛选视觉收起（`filterRowCollapsed`），条件仍保留
 * 在 Context 中。
 * 编辑态为 `RichTextToolbar`（正文手动保存，无保存入口）。
 *
 * 注：竖线为纯装饰，教学书种子（`seedGuideBook/`）无需同步。
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Segmented } from '../../../components/ui'
import { useModuleLabel } from '../../../shell/activityBarModules'
import { useSetActivityActions } from '../../../shell/activityActions'
import { useRichTextEditor } from '../../../components/editor/richTextEditorContext'
import ModuleActivityActions from '../ModuleActivityActions'
import DossierFilterRow from './DossierFilterRow'
import type { DossierModule } from './dossierTree'

/** 势力 / 角色模块的视图切换配置；其它三域不传，标题栏不渲染切换器。 */
export interface DossierViewSwitch {
  mode: 'cards' | 'org' | 'graph'
  onChange: (mode: 'cards' | 'org' | 'graph') => void
}

export interface DossierActivityActionsProps {
  /** 所属域（同时作为 action 插槽键）。 */
  module: DossierModule
  /** 打开「新建」弹窗（弹窗本体挂载在中栏卡片视图内）。 */
  onCreate: () => void
  /** 「加号 / 工具栏之后、筛选行之前」的视图切换（势力 / 角色模块）。 */
  view?: DossierViewSwitch
}

export default function DossierActivityActions({
  module,
  onCreate,
  view
}: DossierActivityActionsProps) {
  const { t } = useTranslation('dossier')
  const moduleLabel = useModuleLabel(module)
  // 右栏正文编辑器共享态（实例 + 聚焦态 + 归属书 id）；无 Provider 时为空值。
  const { editor, editing, bookId } = useRichTextEditor('dossier')

  const node = useMemo(() => {
    /* 视图切换器：势力「卡片 / 架构」、角色「卡片 / 关系图」，经 trailing 插在
       加号 / 工具栏之后、筛选行之前；竖线由外壳统一给。 */
    const viewSwitch =
      view !== undefined ? (
        <span className="tb-view-switch">
          <Segmented<'cards' | 'org' | 'graph'>
            size="sm"
            value={view.mode}
            onChange={view.onChange}
            aria-label={t(
              module === 'characters' ? 'characterGraph.viewLabel' : 'orgChart.viewLabel'
            )}
            options={
              module === 'characters'
                ? [
                    { value: 'cards', label: t('characterGraph.viewCards') },
                    { value: 'graph', label: t('characterGraph.viewGraph') }
                  ]
                : [
                    { value: 'cards', label: t('orgChart.viewCards') },
                    { value: 'org', label: t('orgChart.viewTree') }
                  ]
            }
          />
        </span>
      ) : null

    return (
      <ModuleActivityActions
        createLabel={t('createAction', { module: moduleLabel })}
        onCreate={onCreate}
        filterRow={<DossierFilterRow module={module} />}
        filterRowCollapsed={view !== undefined && view.mode !== 'cards'}
        trailing={viewSwitch}
        editor={editor}
        bookId={bookId}
        editing={editing}
      />
    )
  }, [editing, editor, bookId, module, onCreate, t, moduleLabel, view])

  useSetActivityActions(module, node)

  return null
}
