/**
 * 右栏章节 / 大纲页签对数据域的需求（Writer 需求矩阵合并用）。
 *
 * 仅在右栏实际可见（未被用户偏好 / 窄窗隐藏）且当前模块为章节或大纲时上报；
 * 隐藏 / 窄窗 / 其它模块一律上报 `NO_RIGHT_PANE_DEMAND`。
 */
import type { RightPaneTab } from './rightPaneTabSets'

export interface RightPaneDemand {
  /** 章节右栏「大纲」页签：需要大纲树 + 卷纲载体。 */
  outline: boolean
  /** 章节 / 大纲右栏「剧情」页签：需要剧情 + 时间线（成对）。 */
  plot: boolean
  /** 章节 / 大纲右栏「伏笔」页签：需要章节 / 卷池 / 大纲条目解析锚点。 */
  foreshadow: boolean
}

export const NO_RIGHT_PANE_DEMAND: RightPaneDemand = {
  outline: false,
  plot: false,
  foreshadow: false
}

/** 当前页签 → 数据需求（调用方负责判定右栏可见且模块为章节 / 大纲）。 */
export function demandForRightPaneTab(tab: RightPaneTab, chapterView: boolean): RightPaneDemand {
  return {
    outline: chapterView && tab === 'outline',
    plot: tab === 'plot',
    foreshadow: tab === 'foreshadow'
  }
}
