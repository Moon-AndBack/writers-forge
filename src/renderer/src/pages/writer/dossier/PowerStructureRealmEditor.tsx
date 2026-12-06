import { useMemo } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@renderer/lib/cn'
import { EmptyState } from '../../../components/EmptyState'
import {
  Button,
  Checkbox,
  FormField,
  IconButton,
  Input,
  Select,
  Textarea
} from '../../../components/ui'
import { TrashIcon } from '../../../components/icons'
import type { WorldPowerValidationIssue } from '../../../../../shared/powerSystem'
import { WORLD_POWER_REALM_TYPES } from '../../../../../shared/powerSystem'
import {
  appendRealm,
  buildRealmTree,
  collectDescendantKeys,
  indentRealm,
  moveRealm,
  nextSiblingOrder,
  outdentRealm,
  removeRealmAt,
  type PowerRealmDraft
} from './powerStructureDraft'

export interface PowerStructureRealmEditorProps {
  /** 当前境界草稿行（数组顺序即保存下标顺序）。 */
  realms: PowerRealmDraft[]
  /** 是否允许唯一名额（主大类名额果位 / 附加机制唯一名额）。 */
  uniqueAllowed: boolean
  /** 保存返回的校验问题（按 `realmIndex` 关联到行）。 */
  issues: WorldPowerValidationIssue[]
  /** 行变更（整体回传新数组）。 */
  onChange: (realms: PowerRealmDraft[]) => void
}

/**
 * 体系结构弹窗第 2 步：境界列表。
 *
 * 每行承载名称 / 类型 / 父境 / 顺序 / 突破条件 / 代价 / 唯一名额；
 * 增删与缩进都改草稿，保存时由 `toWorldPowerStructureInput` 转成提交数组下标。
 * 缩进层级只做视觉提示，父子真源仍是 `parentKey`。
 */
export default function PowerStructureRealmEditor({
  realms,
  uniqueAllowed,
  issues,
  onChange
}: PowerStructureRealmEditorProps): ReactElement {
  const { t } = useTranslation('powerSystem')
  const tree = useMemo(() => buildRealmTree(realms), [realms])
  const depthByKey = useMemo(
    () => new Map(tree.map((entry) => [entry.row.key, entry.depth])),
    [tree]
  )
  const realmTypeOptions = useMemo(
    () =>
      WORLD_POWER_REALM_TYPES.map((value) => ({
        value,
        label: t(`realmType.${value}` as never)
      })),
    [t]
  )

  return (
    <div className="ps-realms">
      <div className="ps-section__head">
        <div className="ps-section__intro">
          <h3 className="ps-section__title">{t('dialog.realmsTitle')}</h3>
          <p className="ps-section__hint">{t('dialog.realmsHint')}</p>
        </div>
        <Button variant="secondary" onClick={() => onChange(appendRealm(realms))}>
          {t('dialog.addRealm')}
        </Button>
      </div>

      {!uniqueAllowed ? <p className="ps-note">{t('dialog.uniqueSlotDisabled')}</p> : null}

      {realms.length === 0 ? (
        <EmptyState
          compact
          title={t('dialog.realmsEmptyTitle')}
          description={t('dialog.realmsEmptyDesc')}
        />
      ) : (
        <ol className="ps-realm-list">
          {realms.map((row, index) => (
            <RealmRow
              key={row.key}
              row={row}
              index={index}
              depth={depthByKey.get(row.key) ?? 0}
              realms={realms}
              issues={issues}
              uniqueAllowed={uniqueAllowed}
              realmTypeOptions={realmTypeOptions}
              onChange={onChange}
            />
          ))}
        </ol>
      )}
    </div>
  )
}

interface RealmRowProps {
  row: PowerRealmDraft
  index: number
  depth: number
  realms: PowerRealmDraft[]
  issues: WorldPowerValidationIssue[]
  uniqueAllowed: boolean
  realmTypeOptions: Array<{ value: string; label: string }>
  onChange: (realms: PowerRealmDraft[]) => void
}

const NAME_ISSUES = new Set(['realmNameEmpty', 'realmNameTooLong', 'realmNameDuplicate'])
const PARENT_ISSUES = new Set(['parentIndexInvalid', 'parentCycle'])
const REQUIREMENTS_ISSUES = new Set(['requirementsTooLong'])
const COST_ISSUES = new Set(['costTooLong'])
const UNIQUE_ISSUES = new Set(['uniqueSlotInvalid', 'uniqueSlotConflict'])

function RealmRow({
  row,
  index,
  depth,
  realms,
  issues,
  uniqueAllowed,
  realmTypeOptions,
  onChange
}: RealmRowProps): ReactElement {
  const { t } = useTranslation('powerSystem')
  const rowIssues = issues.filter((issue) => issue.realmIndex === index)
  const issueCodes = new Set(rowIssues.map((issue) => issue.code))
  const invalidName = Array.from(issueCodes).some((code) => NAME_ISSUES.has(code))
  const invalidParent = Array.from(issueCodes).some((code) => PARENT_ISSUES.has(code))
  const invalidRequirements = Array.from(issueCodes).some((code) => REQUIREMENTS_ISSUES.has(code))
  const invalidCost = Array.from(issueCodes).some((code) => COST_ISSUES.has(code))
  const invalidUnique = Array.from(issueCodes).some((code) => UNIQUE_ISSUES.has(code))
  const rowMessages = Array.from(
    new Set(rowIssues.map((issue) => t(`issue.${issue.code}` as never)))
  )

  const forbiddenParents = useMemo(
    () => new Set([row.key, ...collectDescendantKeys(realms, row.key)]),
    [realms, row.key]
  )
  const previous = realms[index - 1]
  const next = realms[index + 1]
  const canMoveUp =
    previous !== undefined && previous.key !== row.parentKey && !forbiddenParents.has(previous.key)
  const canMoveDown = next !== undefined && !forbiddenParents.has(next.key)
  const parentOptions = [
    { value: '', label: t('dialog.parentRoot') },
    ...realms
      .filter((candidate) => !forbiddenParents.has(candidate.key))
      .map((candidate) => ({
        value: candidate.key,
        label: candidate.name.trim() === '' ? t('dialog.unnamedRealm') : candidate.name.trim()
      }))
  ]

  const nameId = `ps-realm-${row.key}-name`
  const typeId = `ps-realm-${row.key}-type`
  const orderId = `ps-realm-${row.key}-order`
  const parentId = `ps-realm-${row.key}-parent`
  const requirementsId = `ps-realm-${row.key}-requirements`
  const costId = `ps-realm-${row.key}-cost`

  const patchRow = (patch: Partial<PowerRealmDraft>): void => {
    onChange(realms.map((realm) => (realm.key === row.key ? { ...realm, ...patch } : realm)))
  }

  const style = { '--ps-depth': Math.min(depth, 6) } as CSSProperties

  return (
    <li className="ps-realm on-soft" style={style}>
      <div className="ps-realm__head">
        <FormField label={t('dialog.nameLabel')} htmlFor={nameId}>
          <Input
            id={nameId}
            value={row.name}
            placeholder={t('dialog.namePlaceholder')}
            aria-invalid={invalidName || undefined}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => patchRow({ name: event.target.value })}
          />
        </FormField>

        <FormField label={t('dialog.typeLabel')} htmlFor={typeId}>
          <Select
            id={typeId}
            value={row.realmType}
            options={realmTypeOptions}
            invalid={issueCodes.has('realmTypeInvalid')}
            ariaLabel={t('dialog.typeLabel')}
            onChange={(value) => patchRow({ realmType: value as PowerRealmDraft['realmType'] })}
          />
        </FormField>

        <FormField label={t('dialog.orderLabel')} htmlFor={orderId}>
          <Input
            id={orderId}
            type="number"
            min={0}
            step={1}
            value={String(row.sortOrder)}
            aria-invalid={issueCodes.has('sortOrderInvalid') || undefined}
            onChange={(event) => {
              const parsed = Number.parseInt(event.target.value, 10)
              patchRow({ sortOrder: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0 })
            }}
          />
        </FormField>

        <Checkbox
          className={cn('ps-realm__unique', invalidUnique && 'is-invalid')}
          checked={row.uniqueSlot}
          disabled={!uniqueAllowed}
          label={t('dialog.uniqueSlotLabel')}
          onChange={(event) => patchRow({ uniqueSlot: event.target.checked })}
        />
      </div>

      <div className="ps-realm__tools">
        <FormField label={t('dialog.parentLabel')} htmlFor={parentId}>
          <Select
            id={parentId}
            value={row.parentKey ?? ''}
            options={parentOptions}
            invalid={invalidParent}
            ariaLabel={t('dialog.parentLabel')}
            onChange={(value) => {
              const parentKey = value === '' ? null : value
              patchRow({
                parentKey,
                sortOrder: nextSiblingOrder(realms, parentKey, row.key)
              })
            }}
          />
        </FormField>

        <div className="ps-realm__actions" role="group" aria-label={t('dialog.realmTools')}>
          <IconButton
            size="sm"
            label={t('dialog.indent')}
            disabled={index === 0}
            onClick={() => onChange(indentRealm(realms, index))}
          >
            <IndentIcon />
          </IconButton>
          <IconButton
            size="sm"
            label={t('dialog.outdent')}
            disabled={row.parentKey === null}
            onClick={() => onChange(outdentRealm(realms, index))}
          >
            <OutdentIcon />
          </IconButton>
          <IconButton
            size="sm"
            label={t('dialog.moveUp')}
            disabled={!canMoveUp}
            onClick={() => onChange(moveRealm(realms, index, -1))}
          >
            <ArrowUpIcon />
          </IconButton>
          <IconButton
            size="sm"
            label={t('dialog.moveDown')}
            disabled={!canMoveDown}
            onClick={() => onChange(moveRealm(realms, index, 1))}
          >
            <ArrowDownIcon />
          </IconButton>
          <IconButton
            size="sm"
            tone="danger"
            label={t('dialog.deleteRealm')}
            onClick={() => onChange(removeRealmAt(realms, index))}
          >
            <TrashIcon />
          </IconButton>
        </div>
      </div>

      <div className="ps-realm__notes">
        <FormField label={t('dialog.requirementsLabel')} htmlFor={requirementsId}>
          <Textarea
            id={requirementsId}
            rows={2}
            value={row.requirements}
            placeholder={t('dialog.requirementsPlaceholder')}
            aria-invalid={invalidRequirements || undefined}
            onChange={(event) => patchRow({ requirements: event.target.value })}
          />
        </FormField>

        <FormField label={t('dialog.costLabel')} htmlFor={costId}>
          <Textarea
            id={costId}
            rows={2}
            value={row.cost}
            placeholder={t('dialog.costPlaceholder')}
            aria-invalid={invalidCost || undefined}
            onChange={(event) => patchRow({ cost: event.target.value })}
          />
        </FormField>
      </div>

      {rowMessages.length > 0 ? (
        <ul className="ps-realm__errors" role="alert">
          {rowMessages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      ) : null}
    </li>
  )
}

function IndentIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 5h18M3 12h8M3 19h18" />
      <path d="m14 9 3 3-3 3" />
    </svg>
  )
}

function OutdentIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 5h18M13 12h8M3 19h18" />
      <path d="m10 9-3 3 3 3" />
    </svg>
  )
}

function ArrowUpIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  )
}

function ArrowDownIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M6 13l6 6 6-6" />
    </svg>
  )
}
