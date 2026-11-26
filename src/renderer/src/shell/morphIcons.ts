import type { IconInput } from 'morphicons/react'
import {
  ArrowLeft,
  CircleQuestionMark,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Settings,
  X
} from 'lucide'

/**
 * 形变图标数据（morphicons + Lucide `IconNode`）。
 *
 * morphicons 把图标当作**数据**消费（Lucide 的 `[tag, attrs][]` 结构），
 * 因此从 `lucide`（图标数据包，非 `lucide-react` 组件包）按名引入所需图标：
 * Vite 依据 `sideEffects: false` 与具名导入做 tree-shaking，产物只含用到的
 * 这几个图标，不会打进整包。
 *
 * 集中在此处的好处：形变对（两态 / 四态）与业务组件解耦，后续新增形变按钮
 * 只需在此登记图标数据。
 */

/**
 * 主题按钮四态（按解析后的实际主题）→ Lucide 图标：亮色太阳 / 暗色月亮 /
 * 浅绿叶 / 浅黄护眼。图标数据已迁至 `theme/themeIcons.ts`（主题切换覆盖层
 * 中心的大图标共用同一份），此处保留原导出名以兼容既有调用。
 */
export { THEME_ICONS as THEME_MORPH_ICONS } from '../theme/themeIcons'

/** 右栏开关两态：显示中（箭头朝面板 = 可收起）/ 已收起（箭头离开面板 = 可展开）。 */
export const RIGHT_PANE_MORPH_ICONS: Record<'shown' | 'hidden', IconInput> = {
  shown: PanelRightClose,
  hidden: PanelRightOpen
}

/**
 * 标题栏图标（返回 / 设置 / 关闭 / 帮助 / 关系大图及其关闭态）：同为 Lucide
 * `IconNode`。返回 / 帮助为静态单态（`reducedMotion="always"`）；设置齿轮在
 * 「设置弹窗关闭 / 打开」两态间切换为 `close`（×），关系大图在「未打开 /
 * 已打开」两态间切换为 `worldMapClose`（×），两者均由 `TitleBar` 以
 * `reducedMotion="user"` 渲染，开合时形变。
 */
export const TITLEBAR_ICONS: Record<
  'back' | 'settings' | 'close' | 'help' | 'worldMap' | 'worldMapClose',
  IconInput
> = {
  back: ArrowLeft,
  settings: Settings,
  close: X,
  help: CircleQuestionMark,
  worldMap: Network,
  worldMapClose: X
}
