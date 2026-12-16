import { ipcRenderer } from 'electron'
import type {
  CreatePlotLineOptions,
  CreatePlotSceneInput,
  PlotLineRow,
  PlotSceneContentRow,
  PlotSceneRow,
  UpdatePlotLinePatch,
  UpdatePlotScenePatch
} from '../../main/database/plot'
import type {
  PlotSceneEntityInput,
  PlotSceneEntityRow
} from '../../main/database/plotSceneEntities'
import type { Api } from '../types/window'

/**
 * preload · 剧情域通道（`plot:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['plot']`，此处以 `satisfies` 结构校验。
 */
export const plotApi = {
  listLines: (bookId: string): Promise<PlotLineRow[]> =>
    ipcRenderer.invoke('plot:listLines', bookId),
  listScenes: (bookId: string): Promise<PlotSceneRow[]> =>
    ipcRenderer.invoke('plot:listScenes', bookId),
  /** 按 id 读取场景正文（富文本 JSON + 派生纯文本摘要）；不存在 / 已软删 → null */
  getSceneContent: (sceneId: number): Promise<PlotSceneContentRow | null> =>
    ipcRenderer.invoke('plot:getSceneContent', sceneId),
  /** 创建剧情线；name 缺省 →「新剧情线」；options 缺省取默认类型 + 首色 */
  createLine: (
    bookId: string,
    name?: string,
    options?: CreatePlotLineOptions
  ): Promise<PlotLineRow | null> => ipcRenderer.invoke('plot:createLine', bookId, name, options),
  renameLine: (id: number, name: string): Promise<PlotLineRow | null> =>
    ipcRenderer.invoke('plot:renameLine', id, name),
  /** 更新剧情线（名称 / 类型 / 颜色；仅覆盖提供的字段） */
  updateLine: (id: number, patch: UpdatePlotLinePatch): Promise<PlotLineRow | null> =>
    ipcRenderer.invoke('plot:updateLine', id, patch),
  /** 软删除剧情线（级联软删其下场景） */
  deleteLine: (id: number): Promise<boolean> => ipcRenderer.invoke('plot:deleteLine', id),
  /** 创建场景（lineId 须属同书剧情线） */
  createScene: (
    bookId: string,
    lineId: number,
    input?: CreatePlotSceneInput
  ): Promise<PlotSceneRow | null> => ipcRenderer.invoke('plot:createScene', bookId, lineId, input),
  /** 更新场景（仅覆盖提供的字段） */
  updateScene: (id: number, patch: UpdatePlotScenePatch): Promise<PlotSceneRow | null> =>
    ipcRenderer.invoke('plot:updateScene', id, patch),
  /** 软删除场景 */
  deleteScene: (id: number): Promise<boolean> => ipcRenderer.invoke('plot:deleteScene', id),
  /** 读取场景的手动关联设定（统一设定库实体，含名称 / 类型） */
  listSceneEntities: (sceneId: number): Promise<PlotSceneEntityRow[]> =>
    ipcRenderer.invoke('plot:listSceneEntities', sceneId),
  /** 整体替换场景的关联设定；场景不存在 / 入参畸形 → null */
  setSceneEntities: (
    sceneId: number,
    rows: PlotSceneEntityInput[]
  ): Promise<PlotSceneEntityRow[] | null> =>
    ipcRenderer.invoke('plot:setSceneEntities', sceneId, rows)
} satisfies Api['plot']
