import type { ImageDisplayPayload, ImagePayload, ImageRow, ImageThumbInput } from './images'
import type {
  DeletedOutlineContent,
  OutlineContentPayload,
  OutlineItemRow,
  OutlinePurgeCounts,
  OutlineVolumeContentRefRow,
  OutlineVolumeRow
} from './outline'

/**
 * preload 类型域 · 图片与大纲通道签名。
 *
 * 自 `window.d.ts` 按域拆出（§3 单文件 ≤500 行），由 `window.d.ts` 的 `Api`
 * 组合导出；与 `index.ts` 的 `api` 对象逐一对应。
 */
export interface OutlineContentApi {
  /** 图片域：大纲正文内嵌图片的二进制资源（按书隔离，删书级联删除） */
  images: {
    /** 写入一张图片（`bookId` = 归属书）；mime 白名单 / 20 MB 上限非法 → null */
    create: (
      bookId: string,
      mime: string,
      data: Uint8Array,
      thumb?: ImageThumbInput
    ) => Promise<ImageRow | null>
    /** 按 id 取图片**原图**二进制（`data` 为 Uint8Array）；不存在 → null */
    get: (id: number) => Promise<ImagePayload | null>
    /** 取图：有缩略图返回缩略图，否则原图；`kind='original'` 即待回填信号 */
    getDisplay: (id: number) => Promise<ImageDisplayPayload | null>
    /** 写入缩略图；`INSERT OR IGNORE` 已存在不覆盖，实际写入才为 true */
    setThumb: (id: number, thumb: ImageThumbInput) => Promise<boolean>
    /** 物理删除图片；不清理正文内引用（悬空 id 由正文按缺图占位容忍） */
    delete: (id: number) => Promise<boolean>
  }
  /** 大纲域：独立条目结构（不复用章节表）；正文内联在 outline_items.content_json */
  outline: {
    listVolumes: (bookId: string) => Promise<OutlineVolumeRow[]>
    list: (bookId: string) => Promise<OutlineItemRow[]>
    /** 创建正文卷；name 缺省 →「新卷」；同事务建卷级大纲行（scope='volume'） */
    createVolume: (bookId: string, name?: string) => Promise<OutlineVolumeRow | null>
    /** 重命名卷（改 title 名段） */
    renameVolume: (id: number, name: string) => Promise<OutlineVolumeRow | null>
    /** 软删除卷（级联软删其下条目） */
    deleteVolume: (id: number) => Promise<boolean>
    reorderVolume: (id: number, index: number) => Promise<boolean>
    /** 创建条目；title 可空 = 纯自定义名、无编号；volumeId 为 null = 独立条目（置顶），
     *  为数字 = 挂到该书的正文卷或分组卷（volumes.kind ∈ ('normal','group')）下 */
    create: (
      bookId: string,
      volumeId: number | null,
      title?: string
    ) => Promise<OutlineItemRow | null>
    /** 创建分组容器（落一行 volumes.kind='group'，其下不产生条目行）；title 可空 */
    createGroup: (bookId: string, title?: string) => Promise<OutlineVolumeRow | null>
    /** 重命名条目（改 title） */
    rename: (id: number, title: string) => Promise<OutlineItemRow | null>
    /** 软删除条目 */
    delete: (id: number) => Promise<boolean>
    reorder: (id: number, index: number) => Promise<boolean>
    /** 跨卷移动（移至目标卷末尾） */
    move: (id: number, volumeId: number) => Promise<boolean>
    /** 读取正文（条目 / 卷级大纲通用）；不存在或已软删返回 null */
    getContent: (itemId: number) => Promise<OutlineContentPayload | null>
    /** 按卷 id 读取该卷的卷级大纲行（`scope='volume'`，即卷纲）正文载荷；
     *  渲染层点开正文卷时经此拿到卷纲载体行 id；无卷纲行 / 已软删 / 卷不存在 → null */
    getVolumeOutline: (volumeId: number) => Promise<OutlineContentPayload | null>
    /** 批量取全部卷纲行轻量引用（卷 id / 载体行 id / 最后编辑时间），不含正文；
     *  供列表页一次拿齐「每卷是否有卷纲」，替代逐卷读取整份正文 */
    listVolumeContentRefs: (bookId: string) => Promise<OutlineVolumeContentRefRow[]>
    /** 保存正文：contentJson 非空须为合法 JSON 串（主进程复验），空串/null = 清空正文；
     *  纯文本由主进程从 contentJson 派生；行不存在返回 false */
    saveContent: (itemId: number, contentJson: string | null) => Promise<boolean>
    /** 回收站内容（软删的卷与条目；条目含原归属卷名 volumeTitle） */
    listDeleted: (bookId: string) => Promise<DeletedOutlineContent>
    /** 还原条目（追加到所属卷末尾） */
    restore: (id: number) => Promise<boolean>
    /** 还原卷及其下软删条目 */
    restoreVolume: (id: number) => Promise<boolean>
    /** 彻底删除条目 */
    purge: (id: number) => Promise<boolean>
    /** 彻底删除卷（含其下条目） */
    purgeVolume: (id: number) => Promise<boolean>
    /** 清空回收站 */
    purgeAllDeleted: (bookId: string) => Promise<OutlinePurgeCounts>
  }
}
