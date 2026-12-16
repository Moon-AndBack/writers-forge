import type Database from 'better-sqlite3'

/**
 * 章节域 schema：`volumes`（卷）+ `chapters`（章）两表（结构全新，无迁移）。
 *
 * 设计要点：
 * - **卷按 kind 三分**（判别列 `kind`，CHECK 守卫）：
 *   `normal` = 正文卷（参与「卷X」自动编号）、`custom` = 自定义卷（整名，不编号）、
 *   `group` = 分组容器（**仅大纲页可见**，章节页不可见，其下不能挂章节）；
 *   大纲条目挂在分组卷下的语义见 `schema/outlineItems.ts`；
 * - `volumes.title` 即完整卷名（普通卷的自动编号由渲染层按 `kind='normal'` 的序号拼出，
 *   库内只存用户可见名）；`sort_order` **仅在 `(book_id, kind)` 内有意义**，不同 kind
 *   各自分离的序号空间；
 * - **每卷必有一条卷纲行**：建卷即在同一事务内插入 `outline_items` 的 `scope='volume'`
 *   行（卷纲正文，见 `volumes.insertVolumeOutlineRow`），由 `outline_items` 的部分唯一索引
 *   `idx_outline_items_volume_scope` 保证「每卷至多一条」；**该事实不由本表镜像**——旧
 *   `volumes.has_outline` 列已删除，「卷是否有卷纲」一律以卷纲行是否存在为判据；
 * - **复合唯一键 `UNIQUE (book_id, id)`**：供 `chapters` / `outline_items` 的复合外键引用，
 *   保证子行的 `book_id` 与父卷 `book_id` 严格同书（跨书挂载被外键拒绝）；
 * - **`chapters.volume_id` NOT NULL**：每章必属一卷，外键 `ON DELETE CASCADE`
 *   （卷被物理删除时其下章物理删除；常规删卷走软删除，不触发）；
 * - **系统「未分卷」卷**：每书至多一条 `is_unfiled = 1` 的卷（部分唯一索引
 *   `idx_volumes_unfiled` 强制），借用 `kind='custom'`（不参与编号、章节页可见、
 *   大纲页不可见），`title` 恒空串（展示名「未分卷」由渲染层给）；系统卷不可改名 /
 *   删除 / 重排 / 还原 / 彻底删除，也不允许直接建章，只承接回收站还原与拖拽移入的章。
 *   老库由 `ensureColumn` 幂等补列，存量卷默认 `0`；
 * - **章名拆列**：`title` 存**名段**（普通章 = 自定义名，可空），`special_prefix` 存特殊章
 *   前段（如「序章」「楔子」「番外」，用户自由文本），普通章恒 NULL；显示名由渲染层拼接；
 * - `chapters.kind`：`normal` = 普通章（参与「第X章」编号）、`special` = 特殊章（前段由
 *   `special_prefix` 给，不参与「第X章」计数）；
 * - **特殊章置顶 / 置底**：`pin TEXT CHECK (pin IS NULL OR pin IN ('top','bottom'))`，
 *   表级 `CHECK (kind = 'special' OR pin IS NULL)` 保证**仅特殊章可置顶**；
 * - `status` 两态（`draft` 草稿 / `done` 定稿），默认 `draft`；
 * - **字数落列 `word_count`**：该章正文的有效字数（口径同 `shared/wordCount.ts`，排除标点 /
 *   符号 / 空白 / 控制符），由 `paragraphs.ts` 的 `saveParagraphs` 在同一事务内维护；
 *   书架统计只读本列，不再扫描全库正文。老库由 `ensureColumn` 幂等补列（默认 0），并由
 *   `chapterWordCountMigration.ts` 一次性回填；软删章不清列，回收站还原后字数自然恢复；
 * - **软删除 / 回收站**：两表均有 `deleted_at TEXT`（NULL = 未删除）；
 * - 全部 `CREATE ... IF NOT EXISTS`，幂等；**不写任何一次性迁移**（用户手动删库，新库直建）。
 *   注：老库残留的废弃 `volumes.has_outline` 列由 `database/worldDropVolumeHasOutline.ts`
 *   一次性 `DROP COLUMN` 收敛（幂等、事务、守卫键），新代码不再读写该列。
 */
export function createChapterSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS volumes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'normal' CHECK (kind IN ('normal', 'custom', 'group')),
      title TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT,
      is_unfiled INTEGER NOT NULL DEFAULT 0,
      UNIQUE (book_id, id),
      FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
    )
  `)

  // 老库（无 `is_unfiled` 列）幂等补列：`CREATE TABLE IF NOT EXISTS` 不会给已存在的表加列。
  // 存量卷全部按普通卷解释（默认 0），不清洗任何数据。
  ensureColumn(db, 'volumes', 'is_unfiled', 'INTEGER NOT NULL DEFAULT 0')
  db.exec(`
    CREATE TABLE IF NOT EXISTS chapters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id TEXT NOT NULL,
      volume_id INTEGER NOT NULL,
      kind TEXT NOT NULL DEFAULT 'normal' CHECK (kind IN ('normal', 'special')),
      title TEXT NOT NULL DEFAULT '',
      special_prefix TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'done')),
      pin TEXT CHECK (pin IS NULL OR pin IN ('top', 'bottom')),
      word_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT,
      CHECK (kind = 'special' OR pin IS NULL),
      FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
      FOREIGN KEY (book_id, volume_id) REFERENCES volumes(book_id, id) ON DELETE CASCADE
    )
  `)

  // 老库（无 `word_count` 列）幂等补列：`CREATE TABLE IF NOT EXISTS` 不会给已存在的表加列。
  // 存量章默认 0，由 `chapterWordCountMigration.ts` 一次性回填（守卫键 `chapters:wordCount:v1`），
  // 之后由 `saveParagraphs` 增量维护。
  ensureColumn(db, 'chapters', 'word_count', 'INTEGER NOT NULL DEFAULT 0')

  // 索引：卷列表（章节页 / 大纲页卷列表 + 回收站）；章按书 / 按卷 / 回收站 / 进度统计。
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_volumes_book
      ON volumes(book_id, kind, sort_order, id) WHERE deleted_at IS NULL
  `)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_volumes_trash
      ON volumes(book_id, kind, sort_order) WHERE deleted_at IS NOT NULL
  `)
  // 每书至多一条系统「未分卷」卷（含回收站态也算，确保系统卷唯一且不可被复制）。
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_volumes_unfiled
      ON volumes(book_id) WHERE is_unfiled = 1
  `)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_chapters_book
      ON chapters(book_id, volume_id, sort_order, id) WHERE deleted_at IS NULL
  `)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_chapters_volume
      ON chapters(volume_id, sort_order, id) WHERE deleted_at IS NULL
  `)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_chapters_trash
      ON chapters(book_id, volume_id) WHERE deleted_at IS NOT NULL
  `)
  // 进度统计（定稿占比）：只索引未删行。
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_chapters_live
      ON chapters(book_id, status) WHERE deleted_at IS NULL
  `)
  // 取号（`nextVolumeSortOrder` / `nextChapterSortOrder`）含软删行，无法命中仅索引活跃行的
  // 部分索引，故补不带部分谓词的全量排序索引，避免建章 / 移章 / 还原时全表扫描。
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_volumes_sort_all
      ON volumes(book_id, kind, sort_order)
  `)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_chapters_sort_all
      ON chapters(book_id, volume_id, sort_order)
  `)
}

/** 检测表是否已有某列，缺失才 `ADD COLUMN`（幂等补列，不破坏既有数据；对齐 `schema/plot.ts`）。 */
function ensureColumn(
  db: Database.Database,
  table: string,
  column: string,
  definition: string
): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  if (columns.some((item) => item.name === column)) return
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
}
