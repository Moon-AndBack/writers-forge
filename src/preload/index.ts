import { contextBridge } from 'electron'
import type { Api } from './types/window'
import { appApi } from './api/app'
import { updateApi } from './api/update'
import { booksApi } from './api/books'
import { categoriesApi } from './api/categories'
import { chaptersApi } from './api/chapters'
import { entitiesApi } from './api/entities'
import { worldEntityApi } from './api/worldEntity'
import { worldSubtypeApi } from './api/worldSubtype'
import { chipColorsApi } from './api/chipColors'
import { imagesApi } from './api/images'
import { outlineApi } from './api/outline'
import { plotApi } from './api/plot'
import { foreshadowApi } from './api/foreshadow'
import { inspirationApi } from './api/inspiration'
import { statsApi } from './api/stats'
import { diagnosticsApi } from './api/diagnostics'
import { mcpApi } from './api/mcp'
import { settingsApi } from './api/settings'
import { aiApi } from './api/ai'
import { cleanWordsApi } from './api/cleanWords'
import { onedriveApi } from './api/onedrive'
import { backupApi } from './api/backup'
import { titleBarApi, windowMaterialApi, windowSnapApi, systemThemeApi } from './api/window'

const api = {
  /** 应用级通道：版本号读取与关闭前落盘流程 */
  app: appApi,
  /** 应用内更新：状态 / 检查 / 手动下载 / 安装 / 跳过版本 + 状态订阅 */
  update: updateApi,
  books: booksApi,
  /** 分类域：分类树只读入口（官方分类 + 旧版自定义分类冻结保留） */
  categories: categoriesApi,
  chapters: chaptersApi,
  entities: entitiesApi,
  /** 统一设定库：四域统一寻址（软删除）；含别名 / 长文本 / 标签 / 引用 / 境界体系 */
  worldEntity: worldEntityApi,
  /** 统一设定库：子类分类表（预设 21 条 + 用户自定义，软删除） */
  worldSubtype: worldSubtypeApi,
  /** 胶囊配色表（26 行：21 预设子类 + 5 模块兜底），全局只读 */
  chipColors: chipColorsApi,
  /** 图片域：大纲正文内嵌图片的二进制资源（按书隔离，删书级联删除） */
  images: imagesApi,
  /** 大纲域：复用章节域统一卷池；条目结构为 outline_items；正文内联在 content_json */
  outline: outlineApi,
  /** 剧情域：剧情线 → 场景节点两级结构（不复用章节 / 大纲表；仅 CRUD，无拖拽） */
  plot: plotApi,
  /** 伏笔域：锚点快照（不存 paragraph_id）；数据层 / IPC 与伏笔面板 / 正文及大纲埋点 UI */
  foreshadow: foreshadowApi,
  /** 灵感域：碎片速记 + JSON 标签 */
  inspiration: inspirationApi,
  stats: statsApi,
  /** 数据健康自检：启动时主进程跑一次并缓存，此处只读拉取（结构 / 外键 / 不变量 / 完整性） */
  diagnostics: diagnosticsApi,
  /** MCP 服务：状态查询 + 设置内启停（mcp:enabled 仅经专用 IPC 写入） */
  mcp: mcpApi,
  settings: settingsApi,
  /** AI 域：配置（仅掩码视图）/ 模型列表 / 连通性测试 / 流式对话 + 会话与消息 */
  ai: aiApi,
  /** 违禁词库：词表浏览 / 计数 / 检测用启用词 / 用户词导入（来源固定 user）/ 启停 / 删除 */
  cleanWords: cleanWordsApi,
  /** OneDrive 备份：授权 / 状态 / 手动备份 + 进度订阅（错误以结构化 code 回传） */
  onedrive: onedriveApi,
  /** 本地备份 / 恢复：列表 / 立即备份 / 恢复 / 整库导出 / 打开目录 / 删除 */
  backup: backupApi,
  titleBar: titleBarApi,
  windowMaterial: windowMaterialApi,
  windowSnap: windowSnapApi,
  systemTheme: systemThemeApi
} satisfies Api

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('api', api)
}
