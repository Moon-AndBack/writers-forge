import type { BookRow, BookStats, CreateBookInput, UpdateBookPatch } from './database'
import type { CoverDisplayPayload, CoverPayload, CoverThumbInput } from './plot'
import type { CategoryRow } from './categories'
import type { GuideBookRestoreResult } from '../../shared/guideBook'

/**
 * preload 类型域 · 书籍与分类通道签名。
 *
 * 自 `window.d.ts` 按域拆出（§3 单文件 ≤500 行），由 `window.d.ts` 的 `Api`
 * 组合导出；与 `index.ts` 的 `api` 对象逐一对应。
 */
export interface BooksApi {
  books: {
    list: () => Promise<BookRow[]>
    get: (id: string) => Promise<BookRow | null>
    create: (input: CreateBookInput) => Promise<BookRow | null>
    update: (id: string, patch: UpdateBookPatch) => Promise<BookRow | null>
    delete: (id: string) => Promise<boolean>
    /** 恢复教学书（幂等）：书行已存在时不重复灌入 */
    restoreGuide: () => Promise<GuideBookRestoreResult>
    /** 批量取全部书籍真实统计（章数 / 定稿数 / 有效字数 / 进度），键为 bookId */
    statsAll: () => Promise<Record<string, BookStats>>
    cover: {
      get: (bookId: string) => Promise<CoverPayload | null>
      /** 取封面：有缩略图返回缩略图，否则原图；`kind='original'` 即待回填信号 */
      getDisplay: (bookId: string) => Promise<CoverDisplayPayload | null>
      /** data 传 Uint8Array / ArrayBuffer，主进程存为 BLOB；thumb 可选，同事务写入 */
      set: (
        bookId: string,
        mime: string,
        data: Uint8Array,
        thumb?: CoverThumbInput
      ) => Promise<boolean>
      /** 写入封面缩略图；已存在不覆盖（幂等），实际写入才为 true */
      setThumb: (bookId: string, thumb: CoverThumbInput) => Promise<boolean>
      delete: (bookId: string) => Promise<boolean>
    }
  }
  /** 分类域：分类树只读入口（官方分类 + 旧版自定义分类冻结保留） */
  categories: {
    /** 读全树（含旧版自定义分类）；渲染层自行按 `parentId` 组装层级 */
    list: () => Promise<CategoryRow[]>
  }
}
