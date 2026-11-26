/**
 * 机翻占位 · 待校
 * CanvasGraph 共享画布命名空间（`graphCanvas`）英文译文由机器翻译生成，尚未人工校对；
 * 如见生硬 / 歧义，以 zh-CN 为准。key 与 zh-CN 全等由 `satisfies` 约束。
 */
import type { ZhCNResources } from '../zh-CN'

const graphCanvas = {
  canvas: {
    label: 'Relation graph canvas',
    keyboardHint:
      'Use arrow keys to move between nodes, Enter or Space to select, Shift+Enter to collapse or expand, Home and End to jump to the first or last node, plus and minus to zoom, and 0 or F to fit the canvas.'
  },
  controls: {
    group: 'Canvas zoom',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    fit: 'Fit to canvas',
    reset: 'Reset layout',
    percent: '{{percent}}%'
  },
  legend: {
    label: 'Relation graph legend',
    types: 'Node types',
    groups: 'Relation groups'
  },
  unlinked: {
    title: 'Unlinked nodes',
    hint: 'These nodes have no visible relations yet.'
  }
} satisfies ZhCNResources['graphCanvas']

export default graphCanvas
