import type { BookStats } from './database'
import type { DiagnosticsReport } from './diagnostics'

/**
 * preload 类型域 · 核心 / 统计 / 诊断 / 设置通道签名。
 *
 * 自 `window.d.ts` 按域拆出（§3 单文件 ≤500 行），由 `window.d.ts` 的 `Api`
 * 组合导出；与 `index.ts` 的 `api` 对象逐一对应。
 */
export interface CoreApi {
  /** 应用级通道：版本号读取与关闭前落盘流程 */
  app: {
    /** 应用版本号（主进程 `app.getVersion()`，不硬编码） */
    getVersion: () => Promise<string>
    /** 订阅「即将关闭」通知，返回取消订阅函数 */
    onBeforeClose: (callback: () => void) => () => void
    /** 落盘完成回执；主进程收到后才关窗（约 3 秒未回执则超时强制关闭） */
    notifyCloseReady: () => void
    /** 订阅 MCP 写前统一落盘请求（回调参数为请求 id），返回取消订阅函数 */
    onMcpFlush: (callback: (requestId: string) => void) => () => void
    /** MCP 写前统一落盘完成回执（带回请求 id 与是否成功） */
    notifyMcpFlushReady: (requestId: string, ok: boolean) => void
  }
  stats: {
    /** 全书累计有效字数 */
    totalWords: () => Promise<number>
    /** 今日写作字数（净增量，展示取 max(0, …)） */
    todayWords: () => Promise<number>
    /** 连续写作天数 */
    streakDays: () => Promise<number>
    /** 批量取全部书籍真实统计（键为 bookId） */
    bookStatsAll: () => Promise<Record<string, BookStats>>
  }
  /** 数据健康自检：启动时主进程跑一次并缓存，此处只读拉取 */
  diagnostics: {
    get: () => Promise<DiagnosticsReport>
  }
  settings: {
    get: (key: string) => Promise<string | null>
    set: (key: string, value: string) => Promise<boolean>
    /** 按指定键批量读取（敏感键即使被请求也不返回；缺失键值为 null） */
    getMany: (keys: string[]) => Promise<Record<string, string | null>>
    /** ⚠️ 不回传 `ai:*` 前缀键（其中含加密后的密钥；主进程侧已过滤） */
    all: () => Promise<Record<string, string>>
  }
}
