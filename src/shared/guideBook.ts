/**
 * 教学书「Writer's Forge · 使用指南」的跨进程常量 / 契约。
 *
 * 固定书籍 id 的真源仍是 `database/seedGuideBook/volumes.ts` 的 `GUIDE_BOOK.id`；
 * 渲染层 / preload 不能直接引用主进程种子模块，故在此保留同值常量供路由与存在性判断。
 */

/** 教学书固定 id。 */
export const GUIDE_BOOK_ID = 'guide'

/** 恢复教学书结果：`restored = false` 表示书行已存在，未重复灌入（幂等）。 */
export interface GuideBookRestoreResult {
  restored: boolean
}
