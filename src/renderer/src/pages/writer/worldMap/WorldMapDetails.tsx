import { useEffect, useRef } from 'react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { resolveDocJson } from '../../../../../shared/richTextDoc'
import type { WorldEntityRow } from '../../../../../preload/types/worldEntity'
import { EmptyState } from '../../../components/EmptyState'
import { Button, Tag } from '../../../components/ui'
import { formatBirthYear } from '../dossier/characterAge'
import { characterGenderLabel } from '../dossier/characterGender'
import { entityChipClass } from '../dossier/relationChip'
import { readEntityAppearances, useEntityAppearances } from '../dossier/useEntityAppearances'
import SubtypeFieldsReadonly from '../dossier/SubtypeFieldsReadonly'
import { useRelationLabels } from '../dossier/useRelationLabels'
import type { RelationPeerDirection } from '../dossier/useRelationLabels'
import { EntityReadonlyRichText } from '../entities/EntityReadonlyRichText'
import { AppearanceFields } from '../right/AppearanceFields'
import { DetailSection } from '../right/DetailSection'
import { ReadonlyField } from '../right/ReadonlyField'
import { WORLD_GRAPH_GROUP_ORDER } from './worldGraph'
import type { WorldGraphEdge, WorldGraphGroup, WorldGraphNode } from './worldGraph'
import { WORLD_MAP_GROUP_LABEL_KEYS, WORLD_MAP_TYPE_LABEL_KEYS } from './worldMapLabels'
import { useWorldMapEntityDetail } from './useWorldMapEntityDetail'

export interface WorldMapDetailsProps {
  /** 当前选中节点；`null` 时显示选择提示。 */
  node: WorldGraphNode | null
  /** 选中节点对应的列表行（名称 / 别名 / 性别 / 出生年 / 品阶档位 / 纯文本正文）。 */
  row: WorldEntityRow | null
  /** 归属书 id（正文实体高亮按书匹配）。 */
  bookId: string
  /** 书籍 + 列表行 revision 签名：变化时清空详情缓存。 */
  dataSignature: string
  /** 全量关系边：详情按选中节点的全部关系分组，不随关系筛选隐藏。 */
  edges: readonly WorldGraphEdge[]
  /** 对端名称解析（含未连线节点，避免详情缺失对端）。 */
  nodeById: ReadonlyMap<number, WorldGraphNode>
  /** 点击对端：选中并居中（同时恢复被类型 / 未连线开关隐藏的对端）。 */
  onLocateNode: (id: number) => void
}

interface RelationEntry {
  edgeId: number
  peer: WorldGraphNode
  /** 关系文案：人物取亲缘 / 对端身份，组织取关系类型名。 */
  caption: string
}

/**
 * 右栏只读详情（程序只读分区 / 字段块）：标题 → 基本信息 → 分类专属字段 → 四组关系 → 正文。
 *
 * - 每个分区用共享 `DetailSection`（`pane-region` 软底 + 统一标题），内容落
 *   `.wf-readonly-block` 值块；基本信息在值块内用标准 `.wf-entity-detail__form`
 *   两列字段网格，短字段各占一格、长字段跨列；
 *
 * - 列表行 `row` 先提供名称 / 别名 / 性别 / 出生年 / 品阶档位 / 纯文本正文；选中时按需
 *   `worldEntity:get` 补标签、分类专属字段与 `bodyJson`（LRU 缓存，快速切换丢弃旧结果）；
 * - 基本信息追加首次 / 最后登场（与卡片同源，按书缓存一次 IPC；同章只显示首次一行）；
 * - 人物追加性别与按时间线的出生年（多时间线显示时间线 id），物品追加品阶 / 档位；
 * - 关系取全量边分组，不随画布关系开关裁剪；每组以胶囊展示「关系文案 + 对端名」，
 *   点击胶囊选中并居中对端；
 * - 读取中分类字段显示加载、正文回退列表行纯文本；失败保留已有信息 + 行内重试；
 *   `get` 返回 `null` 时保留行摘要并提示「条目已不存在」；切换节点重置右栏滚动位置。
 */
export default function WorldMapDetails({
  node,
  row,
  bookId,
  dataSignature,
  edges,
  nodeById,
  onLocateNode
}: WorldMapDetailsProps): ReactElement {
  const { t } = useTranslation('worldMap')
  const { t: tDossier } = useTranslation('dossier')
  const { t: tEntities } = useTranslation('entities')
  const { t: tPlot } = useTranslation('plot')
  const { typeName, peerLabel, kinPeerLabel } = useRelationLabels()
  const detailState = useWorldMapEntityDetail(dataSignature, node?.id ?? null)
  const appearances = useEntityAppearances(bookId)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const selectedId = node?.id ?? null

  // 切换节点：外层插槽不再整栏滚动，分别复位正文区与关系卡的内滚位置。
  useEffect(() => {
    if (selectedId === null) return
    const root = rootRef.current
    if (root === null) return
    root
      .querySelectorAll<HTMLElement>(
        '.wf-world-map-details__body-scroll, .wf-world-map-details__card--relations'
      )
      .forEach((scroller) => {
        scroller.scrollTop = 0
      })
  }, [selectedId])

  if (node === null) {
    return (
      <EmptyState
        compact
        title={t('detailsEmpty')}
        description={t('detailsHint')}
        className="wf-world-map-details__empty"
      />
    )
  }

  const nameRaw = row?.name ?? node.name
  const name = nameRaw.trim() === '' ? t('unnamed') : nameRaw
  const { first, last } = readEntityAppearances(appearances.map, node.id)
  const typeLabel = t(WORLD_MAP_TYPE_LABEL_KEYS[node.type])
  const subtype = (row?.subType ?? node.subType).trim()
  const presetKey = row?.presetKey ?? node.presetKey
  const chipClass = entityChipClass(row?.entityType ?? node.type, presetKey)
  const aliases = row?.aliases ?? node.aliases
  const genderLabel = characterGenderLabel(row?.gender ?? node.gender, tDossier)
  const births = row?.characterBirths ?? node.births
  const grade = (row?.grade ?? '').trim()
  const rank = row?.rank ?? 0
  const rowBody = (row?.body ?? '').trim()
  const detail = detailState.detail
  const detailMissing = !detailState.loading && !detailState.error && detail === null
  const bodyJson = detail === null ? null : resolveDocJson(detail.bodyJson, detail.body)
  const tags = detail?.tags ?? []
  const selfKin = { gender: row?.gender ?? node.gender, characterBirths: births }

  const birthYearText =
    births.length === 0
      ? ''
      : births
          .map((birth) => {
            const year = formatBirthYear(birth.birthYear, tPlot)
            return births.length === 1
              ? year
              : t('detailsBirthTimeline', {
                  timeline: `${tDossier('detail.characterAge.timeline')} ${birth.timelineId}`,
                  year
                })
          })
          .join(' / ')

  const grouped = new Map<WorldGraphGroup, RelationEntry[]>()
  for (const group of WORLD_GRAPH_GROUP_ORDER) grouped.set(group, [])

  for (const edge of edges) {
    if (edge.from !== node.id && edge.to !== node.id) continue
    const peerId = edge.from === node.id ? edge.to : edge.from
    const peer = nodeById.get(peerId)
    if (peer === undefined) continue

    const naturalDirection: RelationPeerDirection = edge.from === node.id ? 'out' : 'in'
    // 层级 `subordinate` / 反向归属在归一化时翻转过方向，对端称谓需按原语义再翻回。
    const direction: RelationPeerDirection = edge.reversed
      ? naturalDirection === 'out'
        ? 'in'
        : 'out'
      : naturalDirection
    const peerTypeLabel = t(WORLD_MAP_TYPE_LABEL_KEYS[peer.type])

    let caption: string
    if (edge.group === 'character') {
      const kin =
        peer.type === 'character' && node.type === 'character'
          ? kinPeerLabel(
              edge.code,
              naturalDirection,
              {
                gender: peer.gender,
                characterBirths: peer.births
              },
              selfKin
            )
          : ''
      caption = kin !== '' ? kin : peerLabel(edge.code, naturalDirection)
      if (caption === '') caption = typeName(edge.code)
    } else if (edge.group === 'hierarchy') {
      caption = peerLabel(edge.code, direction)
      if (caption === '') caption = typeName(edge.code)
    } else if (edge.group === 'belonging') {
      // 成员侧显示「属于」；组织侧反向读作对端实体类型，避免方向倒置。
      caption = edge.from === node.id ? typeName(edge.code) : peerTypeLabel
    } else {
      caption = typeName(edge.code)
    }
    if (caption === '') caption = peerTypeLabel

    grouped.get(edge.group)?.push({ edgeId: edge.id, peer, caption })
  }

  const hasRelations = [...grouped.values()].some((entries) => entries.length > 0)

  const chips = (values: readonly string[], keyPrefix: string): ReactElement => (
    <div className="wf-entity-detail__chips">
      {values.map((value, index) => (
        <Tag key={`${keyPrefix}-${index}`} tone="neutral" className="dossier-card__chip">
          {value}
        </Tag>
      ))}
    </div>
  )

  return (
    <div className="wf-world-map-details" ref={rootRef}>
      <div className="wf-readonly-block wf-world-map-details__head">
        <Tag tone="neutral" className={`chip-pill chip-m-${node.type} wf-world-map-details__type`}>
          {typeLabel}
        </Tag>
        <h2 className="wf-world-map-details__name">{name}</h2>
        <Tag tone="neutral" className={`chip-pill ${chipClass} wf-world-map-details__subtype`}>
          {subtype === '' ? t('none') : subtype}
        </Tag>
      </div>

      {detailState.error ? (
        <div className="wf-world-map-details__notice" role="alert">
          <span>{t('detailsLoadFailed')}</span>
          <Button variant="ghost" onClick={detailState.retry}>
            {t('detailsRetry')}
          </Button>
        </div>
      ) : null}
      {detailMissing ? (
        <p className="wf-world-map-details__notice is-muted">{t('detailsMissing')}</p>
      ) : null}

      <DetailSection title={t('detailsBasics')}>
        <div className="wf-readonly-block">
          <dl className="wf-entity-detail__form">
            <ReadonlyField label={t('detailsType')}>
              <div className="wf-entity-detail__chips">
                <Tag tone="neutral" className={`chip-pill chip-m-${node.type}`}>
                  {typeLabel}
                </Tag>
              </div>
            </ReadonlyField>
            {subtype === '' ? null : (
              <ReadonlyField label={t('detailsSubtype')}>
                <div className="wf-entity-detail__chips">
                  <Tag tone="neutral" className={`chip-pill ${chipClass}`}>
                    {subtype}
                  </Tag>
                </div>
              </ReadonlyField>
            )}
            {aliases.length === 0 ? null : (
              <ReadonlyField label={t('detailsAliases')} wide>
                {chips(aliases, 'alias')}
              </ReadonlyField>
            )}
            <AppearanceFields
              first={first}
              last={last}
              firstLabel={tEntities('firstAppearance')}
              lastLabel={tEntities('lastAppearance')}
              emptyLabel={tEntities('firstAppearanceNone')}
            />
            {tags.length === 0 ? null : (
              <ReadonlyField label={t('detailsTags')} wide>
                {chips(tags, 'tag')}
              </ReadonlyField>
            )}

            {node.type === 'character' && genderLabel !== null ? (
              <ReadonlyField label={tDossier('characterProfile.genderLabel')}>
                {genderLabel}
              </ReadonlyField>
            ) : null}
            {node.type === 'character' && birthYearText !== '' ? (
              <ReadonlyField label={tDossier('detail.characterAge.birthYearLabel')}>
                {birthYearText}
              </ReadonlyField>
            ) : null}
            {node.type === 'item' && grade !== '' ? (
              <ReadonlyField label={tDossier('detail.gradeLabel')}>{grade}</ReadonlyField>
            ) : null}
            {node.type === 'item' && rank > 0 ? (
              <ReadonlyField label={tDossier('detail.rankLabel')}>{String(rank)}</ReadonlyField>
            ) : null}
            <ReadonlyField label={t('detailsDegree')}>
              {t('nodeDegree', { count: node.degree })}
            </ReadonlyField>
          </dl>
        </div>
      </DetailSection>

      {detail !== null ? (
        <SubtypeFieldsReadonly detail={detail} title={t('detailsCategoryFields')} />
      ) : detailState.loading ? (
        <DetailSection title={t('detailsCategoryFields')}>
          <div className="wf-readonly-block">
            <p className="wf-world-map-details__muted">{t('detailsLoading')}</p>
          </div>
        </DetailSection>
      ) : null}

      <DetailSection
        title={t('detailsRelations')}
        className="wf-world-map-details__card--relations"
      >
        {hasRelations ? (
          <div className="wf-readonly-block wf-world-map-details__relations-block">
            {WORLD_GRAPH_GROUP_ORDER.map((group) => {
              const entries = grouped.get(group) ?? []
              if (entries.length === 0) return null
              return (
                <div className="wf-world-map-details__group" key={group}>
                  <div className="wf-world-map-details__group-head">
                    <span>{t(WORLD_MAP_GROUP_LABEL_KEYS[group])}</span>
                    <span className="wf-world-map-details__group-count">{entries.length}</span>
                  </div>
                  <div className="wf-world-map-details__relation-chips">
                    {entries.map((entry) => {
                      const peerName =
                        entry.peer.name.trim() === '' ? t('unnamed') : entry.peer.name
                      const relationLabel =
                        entry.caption === '' ? peerName : `${entry.caption} ${peerName}`
                      return (
                        <button
                          key={entry.edgeId}
                          type="button"
                          className={`wf-world-map-details__relation-chip chip-pill ${entityChipClass(entry.peer.type, entry.peer.presetKey)}`}
                          title={relationLabel}
                          aria-label={relationLabel}
                          onClick={() => onLocateNode(entry.peer.id)}
                        >
                          {relationLabel}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="wf-readonly-block">
            <p className="wf-world-map-details__empty-relations">{t('detailsNoRelations')}</p>
          </div>
        )}
      </DetailSection>

      <DetailSection title={t('detailsBody')} className="wf-world-map-details__card--body">
        <div className="wf-world-map-details__body-scroll">
          {detail !== null ? (
            <EntityReadonlyRichText
              bookId={bookId}
              json={bodyJson}
              emptyText={tEntities('detail.bodyEmpty')}
              className="wf-entity-detail__body wf-readonly-block wf-world-map-details__body-content"
              hoverCard={false}
            />
          ) : rowBody === '' ? (
            detailState.loading ? (
              <div className="wf-entity-detail__placeholder wf-readonly-block wf-world-map-details__body-content">
                {t('detailsLoading')}
              </div>
            ) : null
          ) : (
            <div className="wf-entity-detail__platext wf-readonly-block wf-world-map-details__body-content">
              {rowBody}
            </div>
          )}
        </div>
        <p className="wf-world-map-details__hint">{t('detailsReadonly')}</p>
      </DetailSection>
    </div>
  )
}
