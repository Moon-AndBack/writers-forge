import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
// 跨域复用档案域的胶囊纯函数（entities → dossier）：别名胶囊按模块 + 分类取色
// （函数级依赖，不引入 dossier 组件；上提到共享层时此处随之改路径即可）。
import { entityChipClass } from '../dossier/relationChip'
import { characterGenderLabel } from '../dossier/characterGender'
import { AppearanceLines } from '../dossier/AppearanceLine'
import { hasAppearanceData, resolveAppearanceRows } from '../dossier/appearanceRows'
import { readEntityAppearances, useEntityAppearances } from '../dossier/useEntityAppearances'
import { useRichTextEditor } from '../../../components/editor/richTextEditorContext'
import { HoverPopupShell } from '../../../components/HoverPopupShell'
import { Button } from '../../../components/ui'
import {
  CARD_WIDTH,
  CARD_WIDTH_WITH_FIELDS,
  FIELDS_CARD_GAP,
  FIELDS_CARD_WIDTH
} from '../../../components/popoverGeometry'
import { POPOVER_HIDE_DELAY, POPOVER_SHOW_DELAY } from '../../../components/popoverTiming'
import EntityCardFields from './EntityCardFields'
import { collectEntityCardFieldSources } from './entityCardFieldEntries'
import { EntityCardRelations } from './EntityCardRelations'
import { resolveBodyParagraphs } from './entityCardBody'
// 详情 LRU 缓存已迁出（`entityDetailCache.ts`）：容量淘汰 + 显式失效两条出口，无 TTL。
import { cacheGet, cacheSet } from './entityDetailCache'
import type { EntityDetail } from './entityDetailCache'

/* ---------- 计时器工具 ---------- */

/** 清空挂起的计时器（`null` 视为空闲）。 */
function clearTimer(ref: { current: number | null }): void {
  if (ref.current === null) return
  window.clearTimeout(ref.current)
  ref.current = null
}

export interface HoverAnchor {
  /** 锚点元素的视口矩形（悬停瞬间快照，滚动后失效）。 */
  rect: DOMRect
  entityId: number
  /** 显式锚点元素（可选）：关系 chip 等场景直接传入；缺省按 `span[data-entity-id]` 反查正文高亮。 */
  anchorEl?: HTMLElement | null
}

/** 解析锚点元素：同一实体多处高亮时取距悬停矩形最近者；显式 `anchorEl` 只认该元素。 */
function resolveAnchorElement(anchor: HoverAnchor): HTMLElement | null {
  if (anchor.anchorEl !== undefined) {
    return anchor.anchorEl?.isConnected ? anchor.anchorEl : null
  }
  const nodes = document.querySelectorAll<HTMLElement>(`span[data-entity-id="${anchor.entityId}"]`)
  let best: HTMLElement | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]
    const rect = node.getBoundingClientRect()
    const distance = Math.abs(rect.top - anchor.rect.top) + Math.abs(rect.left - anchor.rect.left)
    if (distance < bestDistance) {
      bestDistance = distance
      best = node
    }
  }
  return best
}

/* ---------- 悬停弹窗组件 ---------- */

interface HoverCardProps {
  anchor: HoverAnchor | null
  /** 鼠标离开高亮区（含弹窗）后的关闭回调。 */
  onClose: () => void
  /** 鼠标进入卡片时触发（可选）：上层借此取消自身的隐藏定时器（如关系胶囊的 120ms 隐藏）。 */
  onPointerEnter?: () => void
  /** 鼠标离开卡片时触发（可选）：上层借此重启自身的隐藏定时器，与内部延迟关闭并行。 */
  onPointerLeave?: () => void
  /** 关系胶囊是否可 hover 展开对端详情（默认 true）；嵌套层传 false。 */
  relationsExpandable?: boolean
  /** 嵌套层级：关系胶囊展开出的卡片传 true，层级提升到 `--z-popover-nested`。 */
  nested?: boolean
}

/** 实体悬停弹窗：fixed 定位 + 视口边界翻转；数据经 LRU 缓存，未命中走 `worldEntity:get`。 */
export function HoverCard({
  anchor,
  onClose,
  onPointerEnter,
  onPointerLeave,
  relationsExpandable = true,
  nested = false
}: HoverCardProps) {
  const { t } = useTranslation('entities')
  const { t: tCommon } = useTranslation('common')
  // 性别文案复用档案域 key（与设定库卡片共用同一 code → 文案映射）。
  const { t: tDossier } = useTranslation('dossier')
  // 当前写作书（Provider 级 bookId，与设定库工具栏同源）：登场位置映射按书缓存。
  // 仅卡片真正打开（锚点存在）时才请求：打开书籍 / 章节不再触发 `worldEntity:appearances`。
  const { bookId } = useRichTextEditor('chapter')
  const appearances = useEntityAppearances(bookId, anchor !== null)
  const [loadedDetail, setLoadedDetail] = useState<EntityDetail | null>(null)
  const [loading, setLoading] = useState(false)
  // 详情读取失败（按实体 id 打标）：与 `worldEntity.get` 返回 null 的「未找到」区分。
  const [detailError, setDetailError] = useState<{ entityId: number } | null>(null)
  // 重试令牌：自增后触发下方加载 effect 重新请求（失败不写缓存，重试会重新走 IPC）。
  const [loadAttempt, setLoadAttempt] = useState(0)
  // 只认当前锚点实体的详情：切换实体时即使 effect 尚未清空，也不会短暂显示上一实体内容 / 旧宽度。
  const detail =
    loadedDetail !== null && anchor !== null && loadedDetail.id === anchor.entityId
      ? loadedDetail
      : null
  // 只认当前锚点实体的读取错误：换实体后上一实体的失败不沿用。
  const detailFailed =
    detailError !== null && anchor !== null && detailError.entityId === anchor.entityId
  const cardRef = useRef<HTMLDivElement | null>(null)
  // Shell 根节点回调 ref：Shell 只回调节点，ref 写入留在本组件（内容宽 ResizeObserver 用）。
  const setCardRef = useCallback((node: HTMLDivElement | null): void => {
    cardRef.current = node
  }, [])
  // 锚点 span 活元素（挂载时按「与悬停快照最近」解析）：交给 HoverPopupShell 作连通性跟随，
  // 断开时 Shell 回退 `anchor.rect` 快照。属于「怎么拿到锚点」，故留在本组件内。
  const resolvedAnchorEl = useMemo(() => (anchor ? resolveAnchorElement(anchor) : null), [anchor])
  // 「弹窗 → 高亮」往返余量：鼠标离开弹窗后延迟关闭
  const closeTimerRef = useRef<number | null>(null)
  // 卡片内容宽实测值：关系行容量按此重测（滚动条出现 / 消失也会改变它）
  const [contentWidth, setContentWidth] = useState(CARD_WIDTH)
  // 关系胶囊展开出的对端详情锚点（带父实体 id：换实体后旧锚点自动失效）
  const [nestedHover, setNestedHover] = useState<{
    anchor: HoverAnchor
    parentId: number
  } | null>(null)
  // 「胶囊 → 嵌套卡」往返余量：显示延迟 / 隐藏延迟各一套
  const nestedShowTimerRef = useRef<number | null>(null)
  const nestedHideTimerRef = useRef<number | null>(null)

  const retryDetail = useCallback((): void => {
    setLoadAttempt((attempt) => attempt + 1)
  }, [])

  // 详情随 anchor 加载：所有 setState 均在异步边界内（react-hooks/set-state-in-effect）
  useEffect(() => {
    if (!anchor) return undefined
    const { entityId } = anchor
    let cancelled = false
    const cached = cacheGet(entityId)
    Promise.resolve()
      .then(() => {
        if (cancelled) return
        setDetailError(null)
        if (cached !== undefined) {
          setLoadedDetail(cached)
          setLoading(false)
          return
        }
        // 未命中：先清掉上一实体详情，避免旧字段 / 旧宽度在加载期间残留。
        setLoadedDetail(null)
        setLoading(true)
        return window.api.worldEntity.get(entityId)
      })
      .then((result) => {
        if (cancelled || result === undefined) return
        cacheSet(entityId, result)
        setLoadedDetail(result)
      })
      .catch(() => {
        if (cancelled) return
        setLoadedDetail(null)
        setDetailError({ entityId })
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [anchor, loadAttempt])

  // 卸载时清理挂起关闭 / 嵌套显示计时
  useEffect(() => {
    return () => {
      clearTimer(closeTimerRef)
      clearTimer(nestedShowTimerRef)
      clearTimer(nestedHideTimerRef)
    }
  }, [])

  /** 取消本卡的延迟关闭：本卡 / 嵌套卡 / 「+N」浮窗进入时共用（父卡先关会连带卸载嵌套卡）。 */
  const cancelRootClose = useCallback((): void => {
    clearTimer(closeTimerRef)
  }, [])

  /** 重启本卡的延迟关闭：离开卡片 / 嵌套卡 / 浮窗时共用同一计时器。 */
  const scheduleRootClose = useCallback((): void => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current)
    closeTimerRef.current = window.setTimeout(onClose, POPOVER_HIDE_DELAY)
    onPointerLeave?.()
  }, [onClose, onPointerLeave])

  const clearNestedTimers = useCallback((): void => {
    clearTimer(nestedShowTimerRef)
    clearTimer(nestedHideTimerRef)
  }, [])

  /** 卡片根节点进入（本卡与嵌套卡共用）：取消本卡关闭与嵌套卡隐藏计时，并通知上层取消 chip 隐藏。 */
  const handleRootEnter = useCallback((): void => {
    cancelRootClose()
    clearNestedTimers()
    onPointerEnter?.()
  }, [cancelRootClose, clearNestedTimers, onPointerEnter])

  /** 关系胶囊 hover 进入：260ms 后展开对端详情；换对端时先撤旧卡，避免延迟窗口内显示上一条。 */
  const handleChipEnter = useCallback(
    (el: HTMLElement, peerId: number): void => {
      clearNestedTimers()
      // 自指关系（主进程正常不会产出）不展开，避免同一实体叠卡
      if (detail === null || peerId === detail.id) return
      const parentId = detail.id
      setNestedHover(null)
      nestedShowTimerRef.current = window.setTimeout(() => {
        nestedShowTimerRef.current = null
        if (!el.isConnected) return
        setNestedHover({
          anchor: { rect: el.getBoundingClientRect(), entityId: peerId, anchorEl: el },
          parentId
        })
      }, POPOVER_SHOW_DELAY)
    },
    [clearNestedTimers, detail]
  )

  /** 离开关系胶囊：延迟收起嵌套卡，给「胶囊 → 本卡 → 嵌套卡」的往返留余量。 */
  const handleChipLeave = useCallback((): void => {
    clearNestedTimers()
    nestedHideTimerRef.current = window.setTimeout(() => {
      nestedHideTimerRef.current = null
      setNestedHover(null)
    }, POPOVER_HIDE_DELAY)
  }, [clearNestedTimers])

  /** 关闭嵌套卡（其自身鼠标离开 120ms 后回调）。 */
  const closeNested = useCallback((): void => {
    clearNestedTimers()
    setNestedHover(null)
  }, [clearNestedTimers])

  // 卡片内容宽实测（含滚动条占宽变化）：关系行按此重测容量。
  // 关系行只在主卡内，必须量 `.entity-card-main`；量整簇会把字段卡宽度也算进去。
  useEffect(() => {
    const card = cardRef.current
    if (!card || typeof ResizeObserver === 'undefined') return undefined
    const target = card.querySelector<HTMLElement>('.entity-card-main') ?? card
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width
      if (width === undefined) return
      setContentWidth(Math.round(width))
    })
    observer.observe(target)
    return () => observer.disconnect()
  }, [anchor, detail])

  /** 视觉重定位（实测口径）统一由 HoverPopupShell 负责：本组件只声明内容变化键（详情 / 加载态会改变卡片高度）。 */
  // 登场位置：`undefined` = 无数据（加载中 / 失败 / 实体不在映射内）→ 不渲染该行；
  // `null` = 已匹配且未登场；有值 = 位置串。首次 / 最后两行的出现与高度都计入
  // contentKey：异步到达后卡片高度从「无行」变「一行 / 两行」时必须重新贴合锚点。
  const { first, last } = readEntityAppearances(appearances.map, detail !== null ? detail.id : -1)
  const appearanceRows = resolveAppearanceRows(first, last)
  const appearanceKey =
    appearances.map === null
      ? appearances.loading
        ? 'pending'
        : 'hidden'
      : hasAppearanceData(first, last)
        ? appearanceRows.kind
        : 'hidden'
  // 分类专属字段：字段数量同时决定整簇宽度与 contentKey（异步详情到达后重新贴合）。
  const fieldCount = detail !== null ? collectEntityCardFieldSources(detail).length : 0
  const hasFields = fieldCount > 0
  const cardWidth = hasFields ? CARD_WIDTH_WITH_FIELDS : CARD_WIDTH
  // 双卡宽度与间距由几何常量注入 CSS 变量：CSS 只负责布局，不在样式表重复 340 / 240 / 8。
  const clusterStyle = {
    '--entity-card-main-width': `${CARD_WIDTH}px`,
    '--entity-card-fields-width': `${FIELDS_CARD_WIDTH}px`,
    '--entity-card-gap': `${FIELDS_CARD_GAP}px`
  } as CSSProperties
  const contentKey = `${detail !== null ? detail.id : 'none'}|${loading ? 'loading' : detailFailed ? 'error' : 'idle'}|fa:${appearanceKey}|fields:${fieldCount}`

  if (!anchor) return null

  // 正文逐段渲染：bodyJson 优先，未富文本化时回退单段 body（解析见 entityCardBody）。
  const bodyParagraphs = detail !== null ? resolveBodyParagraphs(detail) : []
  // 角色性别：预设 code 走 i18n，自定义原文原样展示；空串 / 非角色 = 不渲染 chip。
  const genderLabel = detail !== null ? characterGenderLabel(detail.gender, tDossier) : null

  // 经 HoverPopupShell portal 挂到 body：脱离 `.ep-view` 的 transform / overflow 链后按视口坐标定位。
  const cardNode = (
    <HoverPopupShell
      anchorRect={anchor.rect}
      anchorEl={resolvedAnchorEl}
      elementRef={setCardRef}
      className={`entity-card-cluster${nested ? ' entity-card-cluster--nested' : ''}`}
      style={clusterStyle}
      width={cardWidth}
      align="left"
      // 根卡（锚在正文标记行）参与上方堆叠：与伏笔提示同时显示时本卡叠到提示上方
      // （本卡 → 8px → 提示 → 10px → 标记行）；单侧显示时位置与改造前一致。
      // 嵌套卡锚在卡片内的关系胶囊上，不参与正文标记行的堆叠。
      stackAbove={!nested}
      contentKey={contentKey}
      onPointerEnter={handleRootEnter}
      onPointerLeave={scheduleRootClose}
    >
      <div className="entity-card entity-card--main">
        <div className="entity-card-main">
          {detail ? (
            <>
              {/* 名字 + 性别靠左、模块胶囊贴右：名字是卡片主标题，DOM 顺序同步屏幕阅读器朗读顺序。 */}
              <div className="entity-card-head">
                <span className="entity-card-head-main">
                  <span className="entity-card-name">{detail.name}</span>
                  {genderLabel !== null ? (
                    <span className="entity-card-chip entity-card-gender">{genderLabel}</span>
                  ) : null}
                </span>
                {/* `chip-m-*` 让徽标跟随数据库模块色（--chip-bg / --chip-fg），与胶囊、正文高亮同口径。 */}
                <span
                  className={`entity-card-type entity-card-${detail.entityType} chip-m-${detail.entityType}`}
                >
                  {t(`type.${detail.entityType}`)}
                </span>
              </div>
              {detail.aliases.length > 0 && (
                <div className="entity-card-aliases">
                  <span className="entity-card-label">{t('aliases')}</span>
                  <span className="entity-card-chips">
                    {detail.aliases.map((alias) => (
                      <span
                        key={alias}
                        className={`entity-card-chip chip-pill ${entityChipClass(detail.entityType, detail.presetKey)}`}
                      >
                        {alias}
                      </span>
                    ))}
                  </span>
                </div>
              )}
              {bodyParagraphs.length > 0 ? (
                <div className="entity-card-desc">
                  {bodyParagraphs.map((paragraph, index) => (
                    <p key={`p-${index}`} className="entity-card-para">
                      {paragraph}
                    </p>
                  ))}
                </div>
              ) : null}
              {hasAppearanceData(first, last) ? (
                <AppearanceLines
                  first={first}
                  last={last}
                  firstLabel={t('firstAppearance')}
                  lastLabel={t('lastAppearance')}
                  emptyLabel={t('firstAppearanceNone')}
                />
              ) : null}
              {detail.relations.length > 0 && (
                <EntityCardRelations
                  relations={detail.relations}
                  self={detail}
                  layoutKey={contentWidth}
                  expandable={relationsExpandable}
                  onChipEnter={handleChipEnter}
                  onChipLeave={handleChipLeave}
                  onMoreItemEnter={handleChipEnter}
                  onMoreItemLeave={handleChipLeave}
                  onPopupEnter={cancelRootClose}
                  onPopupLeave={scheduleRootClose}
                />
              )}
            </>
          ) : loading ? (
            <div className="entity-card-loading">{tCommon('loading')}</div>
          ) : detailFailed ? (
            <div className="entity-card-loading" role="alert">
              <div>{tCommon('loadFailedTitle')}</div>
              <Button variant="secondary" size="sm" onClick={retryDetail}>
                {tCommon('retry')}
              </Button>
            </div>
          ) : (
            <div className="entity-card-loading">{t('notFound')}</div>
          )}
        </div>
      </div>
      {detail !== null && hasFields ? (
        <div className="entity-card entity-card--fields">
          <EntityCardFields detail={detail} />
        </div>
      ) : null}
    </HoverPopupShell>
  )

  // 嵌套卡只在本卡详情仍属同一父实体时渲染（换实体后旧锚点自动失效）
  const nestedAnchor =
    nestedHover !== null && detail !== null && nestedHover.parentId === detail.id
      ? nestedHover.anchor
      : null

  return (
    <>
      {cardNode}
      {relationsExpandable && nestedAnchor !== null ? (
        <HoverCard
          anchor={nestedAnchor}
          onClose={closeNested}
          // 进入嵌套卡：取消父卡关闭；离开：重启父卡关闭（避免父卡先关而连带卸载嵌套卡）
          onPointerEnter={handleRootEnter}
          onPointerLeave={scheduleRootClose}
          // 展开只允许一层：嵌套层的关系行仅展示，「+N」不展开
          relationsExpandable={false}
          nested
        />
      ) : null}
    </>
  )
}

export default HoverCard
