import { getDb } from './index'
import { getParagraphs, updateChangedParagraphs } from './paragraphs'
import { markChapterContentChanged } from './chapterContentVersion'
import { blockJsonPlainText, replaceAllInBlockJson, replaceInBlockJson } from './richTextReplace'
import { recordDailyDelta } from './stats'
import { countEffectiveChars } from './wordCount'
import { MAX_DOC_CHARS, docEffectiveChars } from '../ipc/docLimit'
import { logger } from '../logger'
import { countOccurrences, replaceOccurrences } from './chapterSearchCore'
import type {
  ChapterReplaceAllInput,
  ChapterReplaceAllOptions,
  ChapterReplaceAllResult,
  ChapterReplaceInput,
  ChapterReplaceResult,
  ChapterSearchScope
} from './chapterSearchTypes'

/**
 * 章节「搜索 / 替换」数据层 · 替换写路径。
 *
 * 替换经 `updateChangedParagraphs` 只更新变化段落（按 `(chapter_id, idx)` UPDATE，同事务重算
 * `chapters.word_count`），并按 chapters IPC 同口径记录「当日净增量」（原文本有效字数 →
 * 落库 → `recordDailyDelta`）。替换绕开 `chapters:saveParagraphs` 通道，故在落库前**自行**做
 * 单篇上限校验（W10 遗留补齐）。搜索缓存失效由 `chapterSearch.ts` 门面在成功后统一处理
 * （缓存状态留在门面，避免与替换模块循环依赖）。
 */

/** 章节搜索域日志 scope（与 `ipc/chapterSearch.ts` 一致）。 */
const log = logger.scope('chapterSearch')

/** 由章 id 反查属于该书且未删除的章 id（跨书 / 回收站章返回 null）。 */
function findLiveChapterId(bookId: string, chapterId: number): number | null {
  const row = getDb()
    .prepare('SELECT id FROM chapters WHERE id = ? AND book_id = ? AND deleted_at IS NULL LIMIT 1')
    .get(chapterId, bookId) as { id: number } | undefined
  return row?.id ?? null
}

/**
 * 段级 JSON 保留格式替换：返回替换后的 `contentJson`；纯文本段 / JSON 非法或与 `text` 列
 * 不一致 / 命中跨文本节点（或替换文本含换行）时返回 null，调用方按既有语义把 `contentJson`
 * 置 null 回落纯文本；后两种回落会丢段内格式，故记 warn 便于统计发生频率。
 */
function replaceParagraphJson(
  contentJson: string | null,
  text: string,
  replace: (json: string) => string | null,
  where: { chapterId: number; paragraphIdx: number }
): string | null {
  if (contentJson === null || contentJson.trim() === '') return null
  if (blockJsonPlainText(contentJson) !== text) {
    log.warn('段级 JSON 非法或与 text 不一致，替换回落为纯文本', where)
    return null
  }
  const replaced = replace(contentJson)
  if (replaced === null) {
    log.warn('替换命中跨文本节点（或含换行），段落格式已丢失，已回落为纯文本', where)
  }
  return replaced
}

/**
 * 单条替换：重新读取该章段落，校验 `text.slice(start, end) === query`（过期命中则不改），
 * 改写该段后经 `updateChangedParagraphs` 只更新变化段落并记录当日增量。
 *
 * **单篇上限兜底（W10）**：替换直接改库、不过 `chapters:saveParagraphs`，故在落库前
 * 以 `docEffectiveChars` 校验替换后有效字数；超限拒绝本次替换（返回 `replaced: 0`）并记日志。
 */
export function replaceHit(bookId: string, input: ChapterReplaceInput): ChapterReplaceResult {
  const noChange: ChapterReplaceResult = { replaced: 0, chapterId: null }
  if (
    bookId === '' ||
    input.query === '' ||
    !Number.isInteger(input.chapterId) ||
    input.chapterId <= 0 ||
    !Number.isInteger(input.paragraphIdx) ||
    !Number.isInteger(input.start) ||
    !Number.isInteger(input.end) ||
    input.start < 0 ||
    input.end < input.start
  ) {
    return noChange
  }

  const chapterId = findLiveChapterId(bookId, input.chapterId)
  if (chapterId === null) return noChange

  const rows = getParagraphs(chapterId)
  const index = rows.findIndex((row) => row.idx === input.paragraphIdx)
  if (index === -1) return { replaced: 0, chapterId }

  const text = rows[index].text
  if (input.end > text.length || text.slice(input.start, input.end) !== input.query) {
    return { replaced: 0, chapterId }
  }

  // 未改动的段落保留既有 contentJson；被替换段落优先在段级 JSON 内替换（保留 marks 与块结构），
  // 无法在单个文本节点内落位时回落 null，让 text 成为唯一真源（既有行为）。
  const paragraphs = rows.map((row) => ({
    text: row.text,
    contentJson: row.contentJson
  }))
  const nextText = text.slice(0, input.start) + input.replacement + text.slice(input.end)
  paragraphs[index] = {
    text: nextText,
    contentJson: replaceParagraphJson(
      rows[index].contentJson,
      text,
      (json) => replaceInBlockJson(json, input.start, input.end, input.replacement),
      { chapterId, paragraphIdx: input.paragraphIdx }
    )
  }

  const nextTexts = paragraphs.map((item) => item.text)
  // 单篇上限兜底：替换后超限则拒绝本次替换（返回既有「无变更」形态，不改库）。
  const effectiveChars = docEffectiveChars(nextTexts)
  if (effectiveChars > MAX_DOC_CHARS) {
    log.error('chapters:replace 替换后超出单篇上限，已拒绝替换', {
      bookId,
      chapterId: input.chapterId,
      effectiveChars,
      limit: MAX_DOC_CHARS
    })
    return { replaced: 0, chapterId }
  }

  // 替换不增删段落，原文本即 `rows` 的文本，避免再次整章查询 `chapterEffectiveWords`。
  const before = countEffectiveChars(rows.map((row) => row.text))
  updateChangedParagraphs(chapterId, paragraphs, [index])
  // 替换已成功落库：递增该章内容版本，供实体登场索引增量重扫。
  markChapterContentChanged(chapterId)
  recordDailyDelta(before, nextTexts)
  return { replaced: 1, chapterId }
}

/** 取范围内待处理的章（章 id），按章节展示序。 */
function listScopeChapters(
  bookId: string,
  scope: ChapterSearchScope,
  currentChapterId: number | null
): Array<{ chapterId: number }> {
  const db = getDb()
  if (scope === 'chapter') {
    if (currentChapterId === null) return []
    return db
      .prepare(
        'SELECT id AS chapterId FROM chapters WHERE id = ? AND book_id = ? AND deleted_at IS NULL'
      )
      .all(currentChapterId, bookId) as Array<{ chapterId: number }>
  }
  return db
    .prepare(
      `SELECT id AS chapterId FROM chapters
       WHERE book_id = ? AND deleted_at IS NULL ORDER BY sort_order, id`
    )
    .all(bookId) as Array<{ chapterId: number }>
}

/**
 * 替换全部：范围内逐章读取段落、非重叠替换、仅对**有变化**的章落库（并记录当日增量），
 * 整批包在一个事务内保证原子性；返回受影响字数（= 替换的命中数）与受影响章。
 *
 * **单篇上限兜底（W10）**：逐章在落库前校验替换后的有效字数，超限则**跳过该章**并记日志，
 * 其余章继续；`replaced` 计数仅在**校验通过、真正落库后**累加（被跳过的章不计入命中数）。
 */
export function replaceAllChapters(
  bookId: string,
  input: ChapterReplaceAllInput,
  options?: ChapterReplaceAllOptions
): ChapterReplaceAllResult {
  if (bookId === '' || input.query === '') return { replaced: 0, chapters: 0, chapterIds: [] }
  if (options?.signal?.aborted) return { replaced: 0, chapters: 0, chapterIds: [] }

  const scopeChapters = listScopeChapters(bookId, input.scope, input.currentChapterId)
  const db = getDb()
  const run = db.transaction((): { replaced: number; chapterIds: number[] } => {
    const chapterIds: number[] = []
    let replaced = 0
    for (const chapter of scopeChapters) {
      if (options?.skipChapterIds?.has(chapter.chapterId)) continue
      const rows = getParagraphs(chapter.chapterId)
      const paragraphs = rows.map((row) => ({ text: row.text, contentJson: row.contentJson }))
      const texts = paragraphs.map((item) => item.text)
      const changedIndexes: number[] = []
      let changed = false
      let chapterReplaced = 0
      for (let i = 0; i < texts.length; i += 1) {
        const text = texts[i]
        if (!text.includes(input.query)) continue
        const next = replaceOccurrences(text, input.query, input.replacement)
        if (next === text) continue
        // 同 replaceHit：优先在段级 JSON 内替换（保留 marks）；无法落位时回落纯文本。
        const nextJson = replaceParagraphJson(
          rows[i].contentJson,
          text,
          (json) => replaceAllInBlockJson(json, input.query, input.replacement),
          { chapterId: chapter.chapterId, paragraphIdx: i }
        )
        // 与 content_json 同源派生 text：JSON 替换成功时以其块纯文本为准，避免两列结果不一致。
        const jsonText = nextJson === null ? null : blockJsonPlainText(nextJson)
        const nextText = jsonText ?? next
        texts[i] = nextText
        paragraphs[i] = { text: nextText, contentJson: nextJson }
        changedIndexes.push(i)
        chapterReplaced += countOccurrences(text, input.query)
        changed = true
      }
      if (!changed) continue
      // 单篇上限兜底：超限则跳过该章（不入命中数、不落库），其余章继续。
      const effectiveChars = docEffectiveChars(texts)
      if (effectiveChars > MAX_DOC_CHARS) {
        log.error('chapters:replaceAll 替换后超出单篇上限，已跳过该章', {
          bookId,
          chapterId: chapter.chapterId,
          effectiveChars,
          limit: MAX_DOC_CHARS
        })
        continue
      }
      // 替换不增删段落，`rows` 即替换前原文本，避免再次整章查询 `chapterEffectiveWords`。
      const before = countEffectiveChars(rows.map((row) => row.text))
      updateChangedParagraphs(chapter.chapterId, paragraphs, changedIndexes)
      recordDailyDelta(before, texts)
      replaced += chapterReplaced
      chapterIds.push(chapter.chapterId)
    }
    return { replaced, chapterIds }
  })

  const { replaced, chapterIds } = run()
  // 事务已提交：逐章递增内容版本（供实体登场索引增量重扫；回滚时不会走到这里）。
  for (const chapterId of chapterIds) markChapterContentChanged(chapterId)
  return { replaced, chapters: chapterIds.length, chapterIds }
}
