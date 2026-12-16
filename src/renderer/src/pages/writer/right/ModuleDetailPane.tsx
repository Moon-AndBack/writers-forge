/**
 * 剧情 / 时间线 / 设定档案 / 伏笔 / 灵感模块的右栏详情视图与确认框。
 *
 * 自 `RightPane.tsx` 拆出（AGENTS §3 ≤500 行）：仅做各模块详情面板渲染与未保存切换确认；
 * 外壳、页签状态、需求回报留在 `RightPane`。
 *
 * - 剧情右栏 `PlotEditor` 保持常驻 + 内部 `active` 门控（不整块条件卸载，避免跳过其
 *   `saveRef` 清理 effect）。
 * - 时间线右栏按 `isModuleVisited('timeline')` 首次访问后懒挂载并保活；其中
 *   `TimelineOriginPanel` 由 `TimelineRightPanel` 按 `active && originSelected` 条件挂载，
 *   非时间线模块不读取 / 不挂载起点卡（卸载 flush 兜底保留在 `TimelineOriginPanel`）。
 */
import type { ReactElement, RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog'
import { useToast } from '../../../components/ui'
import type { WriterModule } from '../../../shell/activityBarModules'
import type { ChapterRow, VolumeRow } from '../chapters/chapterTree'
import DossierDetail from '../dossier/DossierDetail'
import type { DossierBundle } from '../dossier/dossierTree'
import ForeshadowPanel from '../foreshadow/ForeshadowPanel'
import type { ForeshadowBundle } from '../foreshadow/foreshadowTree'
import InspirationPanel from '../inspiration/InspirationPanel'
import type { InspirationBundle } from '../inspiration/inspirationTree'
import type { OutlineItemRow } from '../outline/outlineTree'
import PlotEditor from '../plot/PlotEditor'
import type { PlotLineRow, PlotSceneRow, UpdatePlotScenePatch } from '../plot/plotTree'
import type { TimelineOriginPatch } from '../timeline/useTimelineWorkspace'
import { TimelineRightPanel } from './TimelineRightPanel'

/** 调用方未传保存入口时的占位 ref（仅保证必填契约，编辑器写入无副作用）。 */
const EMPTY_SAVE_REF: RefObject<(() => void | Promise<boolean>) | null> = { current: null }

export interface ModuleDetailPaneProps {
  module: WriterModule
  bookId?: string
  /** 模块本会话是否已访问（时间线右栏首次访问后懒挂载并保活依据）。 */
  isModuleVisited: (module: WriterModule) => boolean
  chapters: readonly ChapterRow[]
  volumes: readonly VolumeRow[]
  outlineItems: OutlineItemRow[]
  plotLine?: PlotLineRow | null
  plotScene?: PlotSceneRow | null
  onUpdatePlotScene?: (id: number, patch: UpdatePlotScenePatch) => void | Promise<boolean>
  plotDirty?: boolean
  onPlotDirtyChange?: (dirty: boolean) => void
  plotSaveRef?: RefObject<(() => void | Promise<boolean>) | null>
  plotSwitchPending?: boolean
  plotConfirming?: boolean
  plotDraftResetKey?: number
  onResolvePlotSwitch?: (save: boolean) => void | Promise<boolean>
  timelineScene?: PlotSceneRow | null
  timelineOriginSelected?: boolean
  activeTimelineId?: string | null
  onUpdateTimelineOrigin: (patch: TimelineOriginPatch) => Promise<boolean>
  timelineFlushRef?: RefObject<(() => Promise<void>) | null>
  dossier?: DossierBundle | null
  foreshadow?: ForeshadowBundle | null
  inspiration?: InspirationBundle | null
}

export function ModuleDetailPane({
  module,
  bookId,
  isModuleVisited,
  chapters,
  volumes,
  outlineItems,
  plotLine = null,
  plotScene = null,
  onUpdatePlotScene,
  plotDirty = false,
  onPlotDirtyChange,
  plotSaveRef,
  plotSwitchPending = false,
  plotConfirming = false,
  plotDraftResetKey = 0,
  onResolvePlotSwitch,
  timelineScene = null,
  timelineOriginSelected = false,
  activeTimelineId = null,
  onUpdateTimelineOrigin,
  timelineFlushRef,
  dossier = null,
  foreshadow = null,
  inspiration = null
}: ModuleDetailPaneProps): ReactElement {
  const { t: tCommon } = useTranslation('common')
  const { t: tPlot } = useTranslation('plot')
  const { t: tDossier } = useTranslation('dossier')
  const { t: tForeshadow } = useTranslation('foreshadow')
  const { t: tInspiration } = useTranslation('inspiration')
  // 域内切条目的「保存」失败提示：不切换、脏态保留，可直接再点一次重试。
  const { show: showSaveFailed, node: saveFailedToast } = useToast()

  return (
    <>
      {/* 剧情模块：右栏为选中节点的正文富文本编辑器（底部手动保存）。 */}
      <div className={`rp-view${module === 'plot' ? ' is-active' : ''}`} data-view="plot">
        <div className="rp-body">
          <PlotEditor
            key={`${plotScene?.id}-${plotDraftResetKey}`}
            line={plotLine}
            scene={plotScene}
            active={module === 'plot'}
            dirty={plotDirty}
            onUpdateScene={onUpdatePlotScene ?? (() => undefined)}
            onDirtyChange={onPlotDirtyChange ?? (() => undefined)}
            saveRef={plotSaveRef ?? EMPTY_SAVE_REF}
          />
        </div>
        {/* 切换守卫（两态：保存 / 不保存）；Esc / 遮罩视为「不保存」，与取消同义。 */}
        <ConfirmDialog
          open={plotSwitchPending}
          title={tPlot('dialog.unsavedSwitch.title')}
          message={tPlot('dialog.unsavedSwitch.message')}
          confirmText={tCommon('save')}
          cancelText={tPlot('dialog.unsavedSwitch.discard')}
          tone="default"
          confirming={plotConfirming}
          onConfirm={() => {
            void Promise.resolve(onResolvePlotSwitch?.(true)).then((switched) => {
              if (switched === false) showSaveFailed(tCommon('saveFailed'))
            })
          }}
          onClose={() => {
            void onResolvePlotSwitch?.(false)
          }}
        />
      </div>

      {/* 独立时间线：不设面板头（模块标题由中栏承载）——`.rp-body--no-head` 补顶部内衬。
          按选中项只显示一张卡：选中起点 →「起点」编辑卡；选中场景 → 该场景只读详情；
          都没选 → 现有空态（样式见 writer-timeline.css）。首次访问后懒挂载并保活。 */}
      {isModuleVisited('timeline') ? (
        <div className={`rp-view${module === 'timeline' ? ' is-active' : ''}`} data-view="timeline">
          <TimelineRightPanel
            bookId={bookId}
            activeTimelineId={activeTimelineId}
            active={module === 'timeline'}
            onUpdateOrigin={onUpdateTimelineOrigin}
            flushRef={timelineFlushRef}
            scene={timelineScene}
            originSelected={timelineOriginSelected}
          />
        </div>
      ) : null}

      {/* 设定档案五域详情面板：五域（含境界体系）统一按 module 参数化复用 `DossierDetail`
          （上段子类字段 + 下段富文本正文 + 底部保存条）。 */}
      {dossier ? (
        <div className="rp-view is-active" data-view={dossier.module}>
          {/* 设定档案视图不设面板头（模块标题由中栏承载）：`.rp-body--no-head`
              把顶部内衬由 8px 补到 12px，避免详情卡贴栏顶。 */}
          <div className="rp-body rp-body--no-head">
            <DossierDetail
              module={dossier.module}
              detail={dossier.detail}
              detailPending={dossier.detailPending}
              detailLoadError={dossier.detailLoadError}
              onRetryDetail={dossier.retryDetail}
              dirty={dossier.dirty}
              onUpdate={dossier.onUpdate}
              onDirtyChange={dossier.onDirtyChange}
              saveRef={dossier.saveRef}
            />
          </div>
          {/* 未保存确认（两态：保存并切换 / 不保存）；Esc / 遮罩视为「不保存」。
              与设定库条目一致，文案走 dossier 专属 key（条目口径）。
              「保存」等落库结果：失败则不切换、脏态保留，关框后 toast 提示可重试。 */}
          <ConfirmDialog
            open={dossier.switchPending}
            title={tDossier('dialog.unsavedSwitch.title')}
            message={tDossier('dialog.unsavedSwitch.message')}
            confirmText={tCommon('save')}
            cancelText={tDossier('dialog.unsavedSwitch.discard')}
            tone="default"
            confirming={dossier.confirming}
            onConfirm={() => {
              void dossier.onResolveSwitch(true).then((switched) => {
                if (!switched) showSaveFailed(tCommon('saveFailed'))
              })
            }}
            onClose={() => {
              void dossier.onResolveSwitch(false)
            }}
          />
        </div>
      ) : null}

      {/* 伏笔详情面板：名称 / 描述 / 状态（草稿态 + 底部保存条）+ 只读锚点信息 + 删除确认。
          条件挂载（活动模块为伏笔时），选中项 / 草稿真源在页面层装配包。 */}
      {foreshadow ? (
        <div className="rp-view is-active" data-view="foreshadow">
          {/* 不设面板头（模块标题由中栏承载）：`.rp-body--no-head` 补顶部内衬，
              删掉标题栏让出的高度由可编辑块吸收（见 writer-foreshadow.css）。 */}
          <div className="rp-body rp-body--no-head">
            <ForeshadowPanel
              bundle={foreshadow}
              chapters={chapters}
              volumes={volumes}
              outlineItems={outlineItems}
            />
          </div>
          {/* 域内切换未保存确认（两态：保存并切换 / 不保存）；Esc / 遮罩视为「不保存」。 */}
          <ConfirmDialog
            open={foreshadow.switchPending}
            title={tForeshadow('dialog.unsavedSwitch.title')}
            message={tForeshadow('dialog.unsavedSwitch.message')}
            confirmText={tCommon('save')}
            cancelText={tForeshadow('dialog.unsavedSwitch.discard')}
            tone="default"
            confirming={foreshadow.confirming}
            onConfirm={() => {
              void foreshadow.onResolveSwitch(true).then((switched) => {
                if (!switched) showSaveFailed(tCommon('saveFailed'))
              })
            }}
            onClose={() => {
              void foreshadow.onResolveSwitch(false)
            }}
          />
        </div>
      ) : null}

      {/* 灵感详情面板：标题 / 正文 / 标签（草稿态 + 底部保存条与删除） + 删除 / 切换确认。
          条件挂载（活动模块为灵感时），选中项 / 草稿真源在页面层装配包。 */}
      {inspiration ? (
        <div className="rp-view is-active" data-view="inspiration">
          {/* 不设面板头（模块标题由中栏承载）：`.rp-body--no-head` 补顶部内衬，
              富文本正文区吸收剩余高度（见 writer-inspiration.css 的 `.inspiration-body`）。 */}
          <div className="rp-body rp-body--no-head">
            <InspirationPanel bundle={inspiration} />
          </div>
          {/* 域内切换未保存确认（两态：保存并切换 / 不保存）；Esc / 遮罩视为「不保存」。 */}
          <ConfirmDialog
            open={inspiration.switchPending}
            title={tInspiration('dialog.unsavedSwitch.title')}
            message={tInspiration('dialog.unsavedSwitch.message')}
            confirmText={tCommon('save')}
            cancelText={tInspiration('dialog.unsavedSwitch.discard')}
            tone="default"
            confirming={inspiration.confirming}
            onConfirm={() => {
              void inspiration.onResolveSwitch(true).then((switched) => {
                if (!switched) showSaveFailed(tCommon('saveFailed'))
              })
            }}
            onClose={() => {
              void inspiration.onResolveSwitch(false)
            }}
          />
        </div>
      ) : null}

      {/* 域内切换「保存」失败提示：剧情 / 设定档案 / 伏笔 / 灵感共用，toast 走 portal，位置不影响视觉。 */}
      {saveFailedToast}
    </>
  )
}

export default ModuleDetailPane
