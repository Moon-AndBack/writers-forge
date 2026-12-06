import type {
  CharacterBirthAnchor,
  DossierDetail as DossierDetailData,
  DossierUpdatePatch
} from './dossierTree'
import { characterBirthsEqual, sortCharacterBirths } from './characterAge'
import { keyValueInputs, keyValuesEqual, toKeyValueRows, type KeyValueRow } from './keyValueRows'

/**
 * 设定档案右栏「子类字段」草稿：三组专属字段 + 自定义键值行 + 角色出生年。
 * 与 `DossierDetail`（条目详情）分离，改字段只改草稿，点保存才落库。
 */
export interface DossierSubtypeValues {
  worldviewFields: Record<string, string>
  itemFields: Record<string, string>
  factionFields: Record<string, string>
  /** 自定义子类键值行（可含尚未填写的空键行）。 */
  customFields: KeyValueRow[]
}

/** 右栏全部可编辑内容的草稿（正文 + 子类字段 + 角色出生年）。 */
export interface DossierDraft extends DossierSubtypeValues {
  /** 角色出生年（按时间线独立；非角色恒为空数组）。 */
  characterBirths: CharacterBirthAnchor[]
  /** 正文纯文本摘要（`world_texts.body`）。 */
  body: string
  /** 正文整条块级 JSON 真源（`world_texts.body_json`，`''` = 空正文）。 */
  bodyJson: string
}

/** 取详情的子类字段原值（三组专属字段 / 自定义键值）建草稿片段。 */
export function createSubtypeValues(detail: DossierDetailData): DossierSubtypeValues {
  return {
    worldviewFields: { ...detail.worldviewFields },
    itemFields: { ...detail.itemFields },
    factionFields: { ...detail.factionFields },
    customFields: toKeyValueRows(detail.customFields)
  }
}

/** 取详情原值建完整草稿（挂载一次；切条目由外层按 `detail.id` 重建组件）。 */
export function createDossierDraft(detail: DossierDetailData): DossierDraft {
  return {
    ...createSubtypeValues(detail),
    characterBirths: detail.characterBirths.map((birth) => ({ ...birth })),
    body: detail.body,
    bodyJson: detail.bodyJson
  }
}

/** 两组字典字段是否逐键相等（键集 + 值）。 */
function sameFields(a: Record<string, string>, b: Record<string, string>): boolean {
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every((key) => a[key] === b[key])
}

/**
 * 草稿 → **仅变更字段**补丁（空对象 = 无改动）。
 *
 * 正文以 `bodyJson` 为真源比对，但 `body` 同时参与比对：老数据 `body_json = ''`
 * 而 `body` 有纯文本兜底时，清空正文必须能识别为改动（否则摘要列残留旧文本）。
 * 变更时**两列成对提交**（与数据层 / 剧情正文同口径）。
 */
export function buildDossierPatch(
  detail: DossierDetailData,
  draft: DossierDraft
): DossierUpdatePatch {
  const patch: DossierUpdatePatch = {}

  if (draft.body !== detail.body || draft.bodyJson !== detail.bodyJson) {
    patch.body = draft.body
    patch.bodyJson = draft.bodyJson
  }
  if (!characterBirthsEqual(draft.characterBirths, detail.characterBirths)) {
    // 按 timelineId 规范化顺序后整组提交（数据层全量替换）。
    patch.characterBirths = sortCharacterBirths(draft.characterBirths)
  }
  if (!sameFields(draft.worldviewFields, detail.worldviewFields)) {
    patch.worldviewFields = { ...draft.worldviewFields }
  }
  if (!sameFields(draft.itemFields, detail.itemFields)) {
    patch.itemFields = { ...draft.itemFields }
  }
  if (!sameFields(draft.factionFields, detail.factionFields)) {
    patch.factionFields = { ...draft.factionFields }
  }
  const customFields = keyValueInputs(draft.customFields)
  if (!keyValuesEqual(customFields, detail.customFields)) {
    patch.customFields = customFields
  }

  return patch
}
