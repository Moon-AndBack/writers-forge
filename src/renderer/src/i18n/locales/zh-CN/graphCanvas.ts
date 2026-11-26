/**
 * CanvasGraph 共享画布命名空间（`graphCanvas`）：画布可访问名称、键盘提示、
 * 缩放控件与基础图例文案。
 *
 * 只承载共享引擎自身的界面文案；节点名、类型名、关系名由业务传入（已 i18n）。
 * key 为真源；en 须保持全等（`satisfies ZhCNResources['graphCanvas']` 约束）。
 */
const graphCanvas = {
  canvas: {
    label: '关系图画布',
    keyboardHint:
      '使用方向键切换节点，Enter 或空格选中，Shift+Enter 折叠或展开，Home 和 End 跳到首尾节点，加号、减号缩放，0 或 F 适应画布。'
  },
  controls: {
    group: '画布缩放',
    zoomIn: '放大',
    zoomOut: '缩小',
    fit: '适应画布',
    reset: '重新布局',
    percent: '{{percent}}%'
  },
  legend: {
    label: '关系图图例',
    types: '节点类型',
    groups: '关系分组'
  },
  unlinked: {
    title: '未连线节点',
    hint: '这些节点暂无可见关系，选中后可继续补充。'
  }
}

/** CanvasGraph 资源结构类型（供 en 同名文件 `satisfies` 约束）。 */
export type ZhCNGraphCanvasResources = typeof graphCanvas

export default graphCanvas
