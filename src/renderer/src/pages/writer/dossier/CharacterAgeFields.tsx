import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, FormField, Input, Select } from '../../../components/ui'
import type { CharacterBirthAnchor } from '../../../../../preload/types/worldEntity'
import {
  DEFAULT_TIMELINE_ID,
  parseTimelineList,
  resolveActiveEntry,
  timelineActiveKey,
  timelineListKey,
  type TimelineEntry
} from '../timeline/timelineOrigin'
import { formatBirthYear, parseIntegerText } from './characterAge'

export interface CharacterAgeFieldsProps {
  /** 当前书 id（时间线列表 / 激活项按书隔离）。 */
  bookId: string
  /** 当前角色实体 id（生成控件 id）。 */
  entityId: number
  /** 草稿中的出生年（受控真源）。 */
  values: CharacterBirthAnchor[]
  /** 草稿变更（整体出生年数组；只写父级草稿，不直接写库）。 */
  onChange: (births: CharacterBirthAnchor[]) => void
}

/** 单条时间线的输入态（`''` = 未设置；出生年保留原文供中途为空）。 */
interface BirthRow {
  birthYearText: string
}

const EMPTY_ROW: BirthRow = { birthYearText: '' }

/** 出生年 → 输入态（输入框只显示纯数字，不带纪元文案）。 */
function rowFromBirth(birth: CharacterBirthAnchor): BirthRow {
  return { birthYearText: String(birth.birthYear) }
}

/** 输入态 → 出生年；为空 / 非整数返回 null。 */
function birthFromRow(timelineId: string, row: BirthRow): CharacterBirthAnchor | null {
  const birthYear = parseIntegerText(row.birthYearText)
  if (birthYear === null) return null
  return { timelineId, birthYear }
}

/** 非空时是否为整数（允许负数与 0）；空白视为未填（未填不报非法，由未完成提示承接）。 */
function isIntegerText(text: string): boolean {
  if (text.trim() === '') return true
  return parseIntegerText(text) !== null
}

/**
 * 角色出生年编辑块（仅角色右栏）。
 *
 * 区块标题「出生年」单独一行；时间线下拉与出生年输入框在同一行（整数，可为负 / 0）。
 * 每条时间线独立一个出生年：输入为整数才写入草稿并实时格式化展示；
 * 未填 / 非法输入只保留在上方输入态里，不删除该时间线已有出生年，需显式点
 * 「清除此时间线出生年」才从草稿移除。切换时间线时各线输入态与出生年都保留。
 * 所有文案走 `dossier` ns；纪年展示复用共享 `plot` ns，时间线默认名复用 `timeline` ns。
 */
export default function CharacterAgeFields({
  bookId,
  entityId,
  values,
  onChange
}: CharacterAgeFieldsProps) {
  const { t } = useTranslation('dossier')
  const { t: tPlot } = useTranslation('plot')
  const { t: tTimeline } = useTranslation('timeline')

  const [timelines, setTimelines] = useState<TimelineEntry[]>([
    { id: DEFAULT_TIMELINE_ID, name: '', origin: '', originName: '', description: '' }
  ])
  const [selectedId, setSelectedId] = useState(DEFAULT_TIMELINE_ID)
  // 已编辑过的输入态（含未填完的中间态）；未出现的时间线回落到草稿出生年。
  const [rows, setRows] = useState<Record<string, BirthRow>>(() => {
    const initial: Record<string, BirthRow> = {}
    for (const birth of values) initial[birth.timelineId] = rowFromBirth(birth)
    return initial
  })

  // 时间线列表 + 激活 id 与时间线模块同源（settings 键按书隔离）。
  useEffect(() => {
    let cancelled = false
    void Promise.all([
      window.api?.settings.get(timelineListKey(bookId)),
      window.api?.settings.get(timelineActiveKey(bookId))
    ])
      .then(([listRaw, activeRaw]) => {
        if (cancelled) return
        const parsed = parseTimelineList(listRaw ?? null)
        const list: TimelineEntry[] =
          parsed.length > 0
            ? parsed
            : [
                {
                  id: DEFAULT_TIMELINE_ID,
                  name: '',
                  origin: '',
                  originName: '',
                  description: ''
                }
              ]
        setTimelines(list)
        setSelectedId(resolveActiveEntry(list, activeRaw ?? null)?.id ?? DEFAULT_TIMELINE_ID)
      })
      .catch(() => {
        // 读取失败：保留默认时间线占位，不阻断出生年编辑。
      })
    return () => {
      cancelled = true
    }
  }, [bookId])

  const activeRow = useMemo(() => {
    const row = rows[selectedId]
    if (row) return row
    const birth = values.find((item) => item.timelineId === selectedId)
    return birth ? rowFromBirth(birth) : EMPTY_ROW
  }, [rows, selectedId, values])

  const timelineOptions = useMemo(
    () =>
      timelines.map((entry) => ({
        value: entry.id,
        label: entry.name.trim() !== '' ? entry.name : tTimeline('defaultName')
      })),
    [timelines, tTimeline]
  )

  const currentBirth = values.find((item) => item.timelineId === selectedId)
  const invalid = !isIntegerText(activeRow.birthYearText)
  const hasInput = activeRow.birthYearText.trim() !== ''
  // 非法输入不参与预览：避免展示看似已按新值生效。
  const previewBirth = invalid ? null : birthFromRow(selectedId, activeRow)
  const birthYear = previewBirth ? previewBirth.birthYear : null
  // 未完成视觉态：已有输入或已有出生年时，提示本次输入尚未生效、旧出生年仍保留。
  const incomplete = birthYear === null && (hasInput || currentBirth !== undefined)
  const showClear = hasInput || currentBirth !== undefined

  const applyRow = (patch: Partial<BirthRow>): void => {
    const nextRow = { ...activeRow, ...patch }
    setRows((prev) => ({ ...prev, [selectedId]: nextRow }))
    // 不完整 / 非法：草稿保留该时间线上一次完整出生年，不静默删除。
    if (!isIntegerText(nextRow.birthYearText)) return
    const birth = birthFromRow(selectedId, nextRow)
    if (!birth) return
    onChange([...values.filter((item) => item.timelineId !== selectedId), birth])
  }

  // 切换时间线只换选中项：未完成输入留在 rows、已有出生年留在 values，互不删除。
  const handleTimelineChange = (id: string): void => {
    setSelectedId(id)
  }

  // 唯一显式移除出生年的入口：清空该线输入并把它从草稿里删掉（落库仍走底部保存）。
  const handleClear = (): void => {
    setRows((prev) => ({ ...prev, [selectedId]: EMPTY_ROW }))
    onChange(values.filter((item) => item.timelineId !== selectedId))
  }

  const timelineId = `character-age-timeline-${entityId}`
  const birthYearId = `character-birth-year-${entityId}`

  return (
    <div className="dossier-detail__section dossier-age-fields">
      <p className="dossier-detail__label">{t('detail.characterAge.title')}</p>

      <div className="dossier-age-fields__grid">
        <FormField label={t('detail.characterAge.timeline')} htmlFor={timelineId}>
          <Select
            id={timelineId}
            value={selectedId}
            options={timelineOptions}
            ariaLabel={t('detail.characterAge.timeline')}
            onChange={handleTimelineChange}
          />
        </FormField>

        <FormField
          label={t('detail.characterAge.birthYearLabel')}
          htmlFor={birthYearId}
          error={invalid ? t('detail.characterAge.birthYearInvalid') : undefined}
        >
          <Input
            id={birthYearId}
            type="number"
            step={1}
            value={activeRow.birthYearText}
            placeholder={t('detail.characterAge.birthYearPlaceholder')}
            aria-label={t('detail.characterAge.birthYearLabel')}
            invalid={invalid}
            autoComplete="off"
            onChange={(event) => applyRow({ birthYearText: event.target.value })}
          />
        </FormField>
      </div>

      <div className="dossier-age-fields__status">
        <p className={incomplete ? 'dossier-age-hint is-incomplete' : 'dossier-age-hint'}>
          {birthYear !== null
            ? t('detail.characterAge.birthYear', { year: formatBirthYear(birthYear, tPlot) })
            : incomplete
              ? t('detail.characterAge.incompleteHint')
              : t('detail.characterAge.unsetHint')}
        </p>
        {showClear ? (
          <Button variant="ghost" onClick={handleClear}>
            {t('detail.characterAge.clearAnchor')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
