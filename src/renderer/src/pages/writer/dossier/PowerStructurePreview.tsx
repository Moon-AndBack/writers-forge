import { useMemo } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import type { JSONContent } from '@tiptap/core'
import { EmptyState } from '../../../components/EmptyState'
import { Button, useToast } from '../../../components/ui'
import { useRichTextEditor } from '../../../components/editor/richTextEditorContext'
import type { WorldPowerRealmType } from '../../../../../shared/powerSystem'
import { summarizeWorldPowerStructure } from '../../../../../shared/powerSystem'
import {
  buildRealmTree,
  toWorldPowerStructureInput,
  type PowerStructureDraft
} from './powerStructureDraft'

export interface PowerStructurePreviewProps {
  /** 当前草稿（说明与骨架均从草稿实时推导，不读库）。 */
  draft: PowerStructureDraft
  /** 体系实体名称（插入正文的说明标题）。 */
  entityName: string
}

/**
 * 体系结构弹窗第 3 步：推导骨架 + 自动生成说明。
 *
 * - 骨架由 `buildRealmTree`（父境 + 顺序）与境界类型推出，不写 `world_refs`；
 * - 说明由 `summarizeWorldPowerStructure` 的计数经 `t()` 拼装，不落库；
 * - 「插入正文」把当前说明与骨架写成块级 JSON，显式插入正文草稿
 *   （仍走右栏底部「保存」落库，弹窗不写正文）。
 */
export default function PowerStructurePreview({
  draft,
  entityName
}: PowerStructurePreviewProps): ReactElement {
  const { t } = useTranslation('powerSystem')
  const { editor } = useRichTextEditor('dossier')
  const { show: showToast, node: toastNode } = useToast()

  const input = useMemo(() => toWorldPowerStructureInput(draft), [draft])
  const summary = useMemo(
    () => (input === null ? null : summarizeWorldPowerStructure(input)),
    [input]
  )
  const tree = useMemo(() => buildRealmTree(draft.realms), [draft.realms])
  const nameByKey = useMemo(
    () => new Map(draft.realms.map((realm) => [realm.key, realm.name.trim()])),
    [draft.realms]
  )

  const mainTypeLabel =
    draft.mainType === ''
      ? t('summary.unknownMainType')
      : t(`mainType.${draft.mainType}.name` as never)
  const pluginLabels = draft.plugins.map((plugin) => t(`plugin.${plugin}.name` as never))
  const pluginText =
    pluginLabels.length === 0
      ? t('dialog.descriptionPluginsNone')
      : pluginLabels.join(t('dialog.listSeparator'))
  const depthText =
    summary === null
      ? ''
      : summary.depthCounts
          .map((count, index) => t('dialog.depthItem', { depth: index + 1, count }))
          .join(t('dialog.listSeparator'))

  const realmTypeLabel = (realmType: WorldPowerRealmType): string =>
    t(`realmType.${realmType}` as never)

  const realmName = (key: string): string => {
    const name = nameByKey.get(key)
    return name === undefined || name === '' ? t('dialog.unnamedRealm') : name
  }

  const buildInsertContent = (): JSONContent[] => {
    const nodes: JSONContent[] = [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: t('dialog.insertHeading', { name: entityName }) }]
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: t('dialog.descriptionMainType', { name: mainTypeLabel }) }]
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: t('dialog.descriptionPlugins', { plugins: pluginText }) }]
      }
    ]

    if (summary !== null && summary.realmCount > 0) {
      nodes.push({
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: t('dialog.descriptionRealms', {
              count: summary.realmCount,
              roots: summary.rootCount,
              branches: summary.branchCount,
              quotas: summary.quotaCount,
              parallels: summary.parallelCount,
              uniqueSlots: summary.uniqueSlotCount,
              maxDepth: summary.maxDepth
            })
          }
        ]
      })
      nodes.push({
        type: 'paragraph',
        content: [{ type: 'text', text: t('dialog.depthLine', { distribution: depthText }) }]
      })
    }

    if (tree.length > 0) {
      nodes.push({
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: t('dialog.insertSkeletonTitle') }]
      })
      nodes.push({
        type: 'bulletList',
        content: tree.map(({ row }) => {
          const name = realmName(row.key)
          const type = realmTypeLabel(row.realmType)
          const text =
            row.parentKey === null
              ? t('dialog.insertRoot', { name, type })
              : t('dialog.insertChild', {
                  parent: realmName(row.parentKey),
                  name,
                  type
                })
          return {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
          }
        })
      })
    }

    return nodes
  }

  const handleInsert = (): void => {
    if (!editor || editor.isDestroyed || input === null) {
      showToast(t('dialog.insertUnavailable'))
      return
    }
    const content = buildInsertContent()
    const inserted = editor.isEmpty
      ? editor.commands.setContent(content)
      : editor.chain().insertContentAt(editor.state.doc.content.size, content).run()
    showToast(inserted ? t('dialog.inserted') : t('dialog.insertUnavailable'))
  }

  return (
    <div className="ps-preview">
      <section className="ps-preview__section">
        <div className="ps-section__intro">
          <h3 className="ps-section__title">{t('dialog.previewTitle')}</h3>
          <p className="ps-section__hint">{t('dialog.previewHint')}</p>
        </div>

        {tree.length === 0 ? (
          <EmptyState
            compact
            title={t('dialog.previewEmptyTitle')}
            description={t('dialog.previewEmptyDesc')}
          />
        ) : (
          <ol className="ps-preview__tree">
            {tree.map(({ row, depth }) => {
              const style = { '--ps-depth': Math.min(depth, 6) } as CSSProperties
              return (
                <li key={row.key} className="ps-preview__node" style={style}>
                  <span className="ps-preview__node-name">{realmName(row.key)}</span>
                  <span className="ps-preview__badge">{realmTypeLabel(row.realmType)}</span>
                  <span className="ps-preview__parent">
                    {row.parentKey === null
                      ? t('dialog.previewRoot')
                      : t('dialog.childOf', { parent: realmName(row.parentKey) })}
                  </span>
                </li>
              )
            })}
          </ol>
        )}
      </section>

      <section className="ps-preview__section">
        <div className="ps-preview__head">
          <div className="ps-section__intro">
            <h3 className="ps-section__title">{t('dialog.descriptionTitle')}</h3>
          </div>
          <Button
            variant="secondary"
            onClick={handleInsert}
            disabled={!editor || editor.isDestroyed || input === null}
          >
            {t('dialog.insert')}
          </Button>
        </div>

        <div className="ps-preview__desc">
          <p className="ps-preview__line">
            {t('dialog.descriptionMainType', { name: mainTypeLabel })}
          </p>
          <p className="ps-preview__line">
            {t('dialog.descriptionPlugins', { plugins: pluginText })}
          </p>
          {summary !== null && summary.realmCount > 0 ? (
            <>
              <p className="ps-preview__line">
                {t('dialog.descriptionRealms', {
                  count: summary.realmCount,
                  roots: summary.rootCount,
                  branches: summary.branchCount,
                  quotas: summary.quotaCount,
                  parallels: summary.parallelCount,
                  uniqueSlots: summary.uniqueSlotCount,
                  maxDepth: summary.maxDepth
                })}
              </p>
              <div className="ps-preview__depth">
                <span className="ps-preview__depth-label">{t('dialog.depthLabel')}</span>
                <span className="ps-preview__depth-items">
                  {summary.depthCounts.map((count, index) => (
                    <span key={index} className="ps-preview__depth-item">
                      {t('dialog.depthItem', { depth: index + 1, count })}
                    </span>
                  ))}
                </span>
              </div>
            </>
          ) : null}
        </div>

        {!editor ? <p className="ps-note">{t('dialog.insertUnavailable')}</p> : null}
      </section>

      {toastNode}
    </div>
  )
}
