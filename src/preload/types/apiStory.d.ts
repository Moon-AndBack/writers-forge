import type {
  CreatePlotLineOptions,
  CreatePlotSceneInput,
  PlotLineRow,
  PlotSceneContentRow,
  PlotSceneEntityInput,
  PlotSceneEntityRow,
  PlotSceneRow,
  UpdatePlotLinePatch,
  UpdatePlotScenePatch
} from './plot'
import type {
  AttachForeshadowAnchorResult,
  ForeshadowAnchor,
  ForeshadowCreatePayload,
  ForeshadowRow,
  ForeshadowUpdatePatch,
  SetForeshadowAbandonedResult
} from '../../main/database/foreshadows'
import type { ClearForeshadowAnchorResult } from '../../main/database/foreshadowsClear'
import type { ForeshadowAnchorHit } from '../../main/database/foreshadowsQuery'
import type {
  InspirationCreatePayload,
  InspirationRow,
  InspirationUpdatePatch
} from '../../main/database/inspirations'

/**
 * preload 类型域 · 剧情 / 伏笔 / 灵感通道签名。
 *
 * 自 `window.d.ts` 按域拆出（§3 单文件 ≤500 行），由 `window.d.ts` 的 `Api`
 * 组合导出；与 `index.ts` 的 `api` 对象逐一对应。
 */
export interface StoryApi {
  /** 剧情域：剧情线 → 场景节点两级结构（不复用章节 / 大纲表；仅 CRUD，无拖拽） */
  plot: {
    listLines: (bookId: string) => Promise<PlotLineRow[]>
    listScenes: (bookId: string) => Promise<PlotSceneRow[]>
    /** 按 id 读取场景正文（富文本 JSON + 派生纯文本摘要）；不存在 / 已软删 → null */
    getSceneContent: (sceneId: number) => Promise<PlotSceneContentRow | null>
    /** 创建剧情线；name 缺省 →「新剧情线」；options 缺省取默认类型 + 首色 */
    createLine: (
      bookId: string,
      name?: string,
      options?: CreatePlotLineOptions
    ) => Promise<PlotLineRow | null>
    renameLine: (id: number, name: string) => Promise<PlotLineRow | null>
    /** 更新剧情线（名称 / 类型 / 颜色；仅覆盖提供的字段） */
    updateLine: (id: number, patch: UpdatePlotLinePatch) => Promise<PlotLineRow | null>
    /** 软删除剧情线（级联软删其下场景） */
    deleteLine: (id: number) => Promise<boolean>
    /** 创建场景（lineId 须属同书剧情线） */
    createScene: (
      bookId: string,
      lineId: number,
      input?: CreatePlotSceneInput
    ) => Promise<PlotSceneRow | null>
    /** 更新场景（仅覆盖提供的字段） */
    updateScene: (id: number, patch: UpdatePlotScenePatch) => Promise<PlotSceneRow | null>
    /** 软删除场景 */
    deleteScene: (id: number) => Promise<boolean>
    /** 读取场景的手动关联设定（统一设定库实体，含名称 / 类型） */
    listSceneEntities: (sceneId: number) => Promise<PlotSceneEntityRow[]>
    /** 整体替换场景的关联设定；场景不存在 / 入参畸形 → null */
    setSceneEntities: (
      sceneId: number,
      rows: PlotSceneEntityInput[]
    ) => Promise<PlotSceneEntityRow[] | null>
  }
  /** 伏笔域：锚点快照（不存 paragraph_id）；数据层 / IPC 与伏笔面板 / 正文及大纲埋点 UI */
  foreshadow: {
    list: (bookId: string) => Promise<ForeshadowRow[]>
    get: (id: number) => Promise<ForeshadowRow | null>
    create: (bookId: string, payload: ForeshadowCreatePayload) => Promise<ForeshadowRow | null>
    update: (id: number, patch: ForeshadowUpdatePatch) => Promise<ForeshadowRow | null>
    /** 永久删除伏笔（物理删整行，双埋点 / 回收点一并消失） */
    delete: (id: number) => Promise<boolean>
    /** 按章节或大纲条目取锚定伏笔（章节 → 正文埋点 / 大纲 → 大纲埋点；优先 chapterId） */
    listByAnchor: (chapterId?: number, outlineItemId?: number) => Promise<ForeshadowRow[]>
    /** 锚点反查命中（同上匹配，回传命中槽位 `body` / `outline`） */
    listByAnchorHit: (chapterId?: number, outlineItemId?: number) => Promise<ForeshadowAnchorHit[]>
    /** 给伏笔补缺失的埋点槽位（槽位由锚点 kind 决定；槽位已占用以 `{ ok: false }` 返回） */
    attachAnchor: (id: number, anchor: ForeshadowAnchor) => Promise<AttachForeshadowAnchorResult>
    /** 清空正文埋点（`body_*` → none）；已回收 → `recovered`，不存在 → `notFound` */
    clearBodyAnchor: (id: number) => Promise<ClearForeshadowAnchorResult>
    /** 清空大纲埋点（`outline_*` → none）；已回收 → `recovered`，不存在 → `notFound` */
    clearOutlineAnchor: (id: number) => Promise<ClearForeshadowAnchorResult>
    /** 清空回收点（`recover_*` → none）；不存在 → null（撤销回收不受限） */
    clearRecoverAnchor: (id: number) => Promise<ForeshadowRow | null>
    /** 切换废弃标记（可撤销）；有回收点的伏笔拒绝废弃（`reason: 'recovered'`） */
    setAbandoned: (id: number, abandoned: boolean) => Promise<SetForeshadowAbandonedResult>
    /** 回收点锚点反查（章节 / 大纲条目，两者都给时优先 chapterId） */
    listByRecoverAnchor: (chapterId?: number, outlineItemId?: number) => Promise<ForeshadowRow[]>
  }
  /** 灵感域：碎片速记 + JSON 标签 */
  inspiration: {
    /** 列出灵感（`updated_at DESC`）；`tag` 非空时按标签筛选 */
    list: (bookId: string, tag?: string) => Promise<InspirationRow[]>
    /** 列出该书已使用的去重标签（供筛选下拉） */
    tags: (bookId: string) => Promise<string[]>
    /** 新建灵感（标题 / 正文 / 标签均可选） */
    create: (bookId: string, payload?: InspirationCreatePayload) => Promise<InspirationRow | null>
    /** 更新灵感（仅覆盖提供的字段） */
    update: (id: number, patch?: InspirationUpdatePatch) => Promise<InspirationRow | null>
    /** 永久删除灵感 */
    delete: (id: number) => Promise<boolean>
  }
}
