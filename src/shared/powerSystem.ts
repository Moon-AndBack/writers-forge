/**
 * 境界体系（B-lite）· 主进程 / preload / 渲染层共用的纯逻辑。
 *
 * 设计口径：
 * - 体系形态由「主大类（6）+ 附加机制（7）+ 境界列表」描述；
 * - 境界内部关系不建关系表：父境界 + 顺序 + 境界类型实时推导；
 * - 本文件只放类型、枚举、校验与推导，不出现界面文案（中文标签由 i18n / 种子提供）。
 */

/** 主大类：决定体系整体形态。 */
export const WORLD_POWER_MAIN_TYPES = [
  'linear',
  'qualitative',
  'branch',
  'quota',
  'trigger',
  'multitrack'
] as const

export type WorldPowerMainType = (typeof WORLD_POWER_MAIN_TYPES)[number]

/** 附加机制：可多选叠加。 */
export const WORLD_POWER_PLUGINS = [
  'resource_cost',
  'unique_quota',
  'condition_gate',
  'devour_fusion',
  'random_task',
  'cycle_reset',
  'multitrack_extra'
] as const

export type WorldPowerPlugin = (typeof WORLD_POWER_PLUGINS)[number]

/**
 * 境界类型：决定这一行与父境界之间那条内部边的语义。
 * - `sequence`：主序列 / 等级；
 * - `branch`：路线分支起点；
 * - `quota`：名额 / 果位；
 * - `parallel`：多轨并行中的一条独立轨道起点。
 */
export const WORLD_POWER_REALM_TYPES = ['sequence', 'branch', 'quota', 'parallel'] as const

export type WorldPowerRealmType = (typeof WORLD_POWER_REALM_TYPES)[number]

/** 结构边界（主进程与渲染层共用，避免两套魔法值）。 */
export const WORLD_POWER_LIMITS = {
  /** 单个体系最多境界行数。 */
  maxRealms: 500,
  /** 境界名称长度上限。 */
  nameMaxLength: 120,
  /** 突破条件长度上限。 */
  requirementsMaxLength: 2000,
  /** 晋升消耗长度上限。 */
  costMaxLength: 1000
} as const

/**
 * 写入用境界行：`parentIndex` 是**本次提交数组的下标**，不是数据库 id。
 *
 * 整体替换时旧 id 会全部重建，因此用下标表达父子关系，才能在一次提交里
 * 同时支持「保留原有层级」与「新增 / 重排 / 删除境界」。
 */
export interface WorldPowerRealmInput {
  name: string
  /** 同一父境界下的展示序；缺省按数组下标。 */
  sortOrder?: number
  /** 缺省按 `sequence`。 */
  realmType?: WorldPowerRealmType
  /** 父境界在本次数组中的下标；`null` = 根。 */
  parentIndex?: number | null
  /** 突破条件（自由文本）。 */
  requirements?: string
  /** 晋升消耗（自由文本）。 */
  cost?: string
  /** 是否为独占名额 / 果位。 */
  uniqueSlot?: boolean
}

/** 读取用境界行：父境界以数据库 id 表达。 */
export interface WorldPowerRealm {
  id: number
  name: string
  sortOrder: number
  realmType: WorldPowerRealmType
  parentRealmId: number | null
  requirements: string
  cost: string
  uniqueSlot: boolean
}

/** 读写共用的境界体系结构。 */
export interface WorldPowerStructure {
  entityId: number
  /** false = 尚未配置（老库 `power_system` 实体首次读取 / 新建实体未保存）。 */
  configured: boolean
  /** `''` 仅在未配置时出现；已配置结构一定是合法主大类。 */
  mainType: WorldPowerMainType | ''
  plugins: WorldPowerPlugin[]
  realms: WorldPowerRealm[]
  /** 结构行更新时间；未配置为空串。 */
  updatedAt: string
}

/** 保存入参。 */
export interface WorldPowerStructureInput {
  mainType: WorldPowerMainType
  plugins: readonly WorldPowerPlugin[]
  realms: readonly WorldPowerRealmInput[]
}

/** 校验问题码（文案由调用方按 i18n 映射，本文件不带中文）。 */
export type WorldPowerValidationCode =
  | 'inputInvalid'
  | 'mainTypeInvalid'
  | 'pluginInvalid'
  | 'pluginDuplicate'
  | 'realmsInvalid'
  | 'tooManyRealms'
  | 'realmNameEmpty'
  | 'realmNameTooLong'
  | 'realmNameDuplicate'
  | 'realmTypeInvalid'
  | 'sortOrderInvalid'
  | 'parentIndexInvalid'
  | 'parentCycle'
  | 'requirementsTooLong'
  | 'costTooLong'
  | 'uniqueSlotInvalid'
  | 'uniqueSlotConflict'
  | 'entityNotFound'
  | 'entityTypeMismatch'

export interface WorldPowerValidationIssue {
  code: WorldPowerValidationCode
  /** 出错境界在提交数组中的下标（体系级问题省略）。 */
  realmIndex?: number
}

/** 保存结果：失败时带回可读问题码，不向渲染层抛异常。 */
export interface WorldPowerSaveResult {
  ok: boolean
  structure: WorldPowerStructure | null
  issues: WorldPowerValidationIssue[]
}

/** 归一化后的境界行（数据层写库使用）。 */
export interface NormalizedWorldPowerRealm {
  name: string
  sortOrder: number
  realmType: WorldPowerRealmType
  parentIndex: number | null
  requirements: string
  cost: string
  uniqueSlot: boolean
}

export interface NormalizedWorldPowerStructure {
  mainType: WorldPowerMainType
  plugins: WorldPowerPlugin[]
  realms: NormalizedWorldPowerRealm[]
}

/** 内部关系推导结果：`fromIndex = null` 表示根 / 轨道起点。 */
export interface WorldPowerRelation {
  fromIndex: number | null
  toIndex: number
  kind: WorldPowerRealmType
  sortOrder: number
}

/** 说明区所需的结构摘要（文案由渲染层按 i18n 生成）。 */
export interface WorldPowerStructureSummary {
  mainType: WorldPowerMainType
  plugins: readonly WorldPowerPlugin[]
  realmCount: number
  rootCount: number
  branchCount: number
  quotaCount: number
  parallelCount: number
  uniqueSlotCount: number
  maxDepth: number
  /** 每个深度的境界数量，下标 = 深度。 */
  depthCounts: readonly number[]
}

export function isWorldPowerMainType(value: unknown): value is WorldPowerMainType {
  return typeof value === 'string' && WORLD_POWER_MAIN_TYPES.includes(value as WorldPowerMainType)
}

export function isWorldPowerPlugin(value: unknown): value is WorldPowerPlugin {
  return typeof value === 'string' && WORLD_POWER_PLUGINS.includes(value as WorldPowerPlugin)
}

export function isWorldPowerRealmType(value: unknown): value is WorldPowerRealmType {
  return typeof value === 'string' && WORLD_POWER_REALM_TYPES.includes(value as WorldPowerRealmType)
}

/** 填充缺省值并去首尾空白；不做合法性判断（见 {@link validateWorldPowerStructure}）。 */
export function normalizeWorldPowerStructure(
  input: WorldPowerStructureInput
): NormalizedWorldPowerStructure {
  const plugins: WorldPowerPlugin[] = []
  for (const plugin of input.plugins) {
    if (isWorldPowerPlugin(plugin) && !plugins.includes(plugin)) plugins.push(plugin)
  }
  return {
    mainType: input.mainType,
    plugins,
    realms: input.realms.map((realm, index) => ({
      name: realm.name.trim(),
      sortOrder: realm.sortOrder ?? index,
      realmType: realm.realmType ?? 'sequence',
      parentIndex: realm.parentIndex ?? null,
      requirements: (realm.requirements ?? '').trim(),
      cost: (realm.cost ?? '').trim(),
      uniqueSlot: realm.uniqueSlot === true
    }))
  }
}

/** 父链环检测：返回参与环的下标；无环返回 `null`。 */
export function findWorldPowerParentCycle(
  realms: readonly Pick<WorldPowerRealmInput, 'parentIndex'>[]
): number | null {
  for (let start = 0; start < realms.length; start += 1) {
    const seen = new Set<number>()
    let current: number | null = start
    while (current !== null) {
      if (seen.has(current)) return current
      seen.add(current)
      const parent: number | null | undefined = realms[current]?.parentIndex
      current = isValidParentIndex(parent, realms.length, current) ? parent : null
    }
  }
  return null
}

function isValidParentIndex(
  value: unknown,
  realmCount: number,
  selfIndex: number
): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < realmCount &&
    value !== selfIndex
  )
}

/** 校验结构；返回空数组表示可写库。 */
export function validateWorldPowerStructure(
  input: WorldPowerStructureInput
): WorldPowerValidationIssue[] {
  const issues: WorldPowerValidationIssue[] = []
  if (!isWorldPowerMainType(input.mainType)) {
    issues.push({ code: 'mainTypeInvalid' })
  }

  if (!Array.isArray(input.plugins)) {
    issues.push({ code: 'pluginInvalid' })
  } else {
    const seenPlugins = new Set<string>()
    for (const plugin of input.plugins) {
      if (!isWorldPowerPlugin(plugin)) {
        issues.push({ code: 'pluginInvalid' })
        continue
      }
      if (seenPlugins.has(plugin)) issues.push({ code: 'pluginDuplicate' })
      seenPlugins.add(plugin)
    }
  }

  if (!Array.isArray(input.realms)) {
    issues.push({ code: 'realmsInvalid' })
    return issues
  }
  if (input.realms.length > WORLD_POWER_LIMITS.maxRealms) {
    issues.push({ code: 'tooManyRealms' })
  }

  const allowsUniqueSlot =
    input.mainType === 'quota' ||
    (Array.isArray(input.plugins) && input.plugins.includes('unique_quota'))
  const names = new Set<string>()
  const slotPositions = new Set<string>()

  input.realms.forEach((realm, index) => {
    const name = typeof realm.name === 'string' ? realm.name.trim() : ''
    if (name === '') {
      issues.push({ code: 'realmNameEmpty', realmIndex: index })
    } else if (name.length > WORLD_POWER_LIMITS.nameMaxLength) {
      issues.push({ code: 'realmNameTooLong', realmIndex: index })
    } else {
      if (names.has(name)) issues.push({ code: 'realmNameDuplicate', realmIndex: index })
      names.add(name)
    }

    if (realm.realmType !== undefined && !isWorldPowerRealmType(realm.realmType)) {
      issues.push({ code: 'realmTypeInvalid', realmIndex: index })
    }

    if (
      realm.sortOrder !== undefined &&
      (!Number.isInteger(realm.sortOrder) || realm.sortOrder < 0)
    ) {
      issues.push({ code: 'sortOrderInvalid', realmIndex: index })
    }

    if (
      realm.parentIndex !== undefined &&
      realm.parentIndex !== null &&
      !isValidParentIndex(realm.parentIndex, input.realms.length, index)
    ) {
      issues.push({ code: 'parentIndexInvalid', realmIndex: index })
    }

    if (
      realm.requirements !== undefined &&
      realm.requirements.length > WORLD_POWER_LIMITS.requirementsMaxLength
    ) {
      issues.push({ code: 'requirementsTooLong', realmIndex: index })
    }
    if (realm.cost !== undefined && realm.cost.length > WORLD_POWER_LIMITS.costMaxLength) {
      issues.push({ code: 'costTooLong', realmIndex: index })
    }

    if (realm.uniqueSlot !== undefined && typeof realm.uniqueSlot !== 'boolean') {
      issues.push({ code: 'uniqueSlotInvalid', realmIndex: index })
    }
    if (realm.uniqueSlot === true) {
      if (!allowsUniqueSlot) {
        issues.push({ code: 'uniqueSlotInvalid', realmIndex: index })
      }
      const parentKey =
        typeof realm.parentIndex === 'number' && Number.isInteger(realm.parentIndex)
          ? String(realm.parentIndex)
          : 'root'
      const positionKey = `${parentKey}:${String(realm.sortOrder ?? index)}`
      if (slotPositions.has(positionKey)) {
        issues.push({ code: 'uniqueSlotConflict', realmIndex: index })
      }
      slotPositions.add(positionKey)
    }
  })

  const cycleIndex = findWorldPowerParentCycle(input.realms)
  if (cycleIndex !== null) issues.push({ code: 'parentCycle', realmIndex: cycleIndex })

  return issues
}

/**
 * 推导境界内部关系骨架。
 *
 * 每条境界行产出一条「父 → 子」边；父为空即根。边类型取子行 `realmType`，
 * 顺序取 `sortOrder`。不生成兄弟之间的顺序边：线性体系本身就是父链，
 * 分支 / 多轨只通过父下标挂接。
 */
export function deriveWorldPowerRelations(
  realms: readonly WorldPowerRealmInput[]
): WorldPowerRelation[] {
  return realms.map((realm, index) => {
    const parent = realm.parentIndex
    const hasParent = isValidParentIndex(parent, realms.length, index)
    return {
      fromIndex: hasParent ? parent : null,
      toIndex: index,
      kind: isWorldPowerRealmType(realm.realmType) ? realm.realmType : 'sequence',
      sortOrder: typeof realm.sortOrder === 'number' ? realm.sortOrder : index
    }
  })
}

/** 生成说明区所需摘要；环上的节点按根处理，保证不递归溢出。 */
export function summarizeWorldPowerStructure(
  input: WorldPowerStructureInput
): WorldPowerStructureSummary {
  const realms = input.realms
  const depths = new Array<number>(realms.length).fill(0)
  const state = new Array<number>(realms.length).fill(0)
  const visit = (index: number): number => {
    if (state[index] === 2) return depths[index]
    if (state[index] === 1) return 0
    state[index] = 1
    const parent = realms[index]?.parentIndex
    const depth = isValidParentIndex(parent, realms.length, index) ? visit(parent) + 1 : 0
    state[index] = 2
    depths[index] = Math.min(depth, realms.length)
    return depths[index]
  }
  for (let index = 0; index < realms.length; index += 1) visit(index)

  const depthCounts: number[] = []
  for (const depth of depths) depthCounts[depth] = (depthCounts[depth] ?? 0) + 1

  return {
    mainType: input.mainType,
    plugins: [...input.plugins],
    realmCount: realms.length,
    rootCount: realms.filter(
      (realm) => realm.parentIndex === null || realm.parentIndex === undefined
    ).length,
    branchCount: realms.filter((realm) => realm.realmType === 'branch').length,
    quotaCount: realms.filter((realm) => realm.realmType === 'quota').length,
    parallelCount: realms.filter((realm) => realm.realmType === 'parallel').length,
    uniqueSlotCount: realms.filter((realm) => realm.uniqueSlot === true).length,
    maxDepth: depths.length === 0 ? 0 : Math.max(...depths),
    depthCounts
  }
}

/** 默认骨架的一条轨道：`anchorIndex` 仅 `branch` 使用，缺省挂到主轴末境。 */
export interface WorldPowerSkeletonTrack {
  realms: readonly string[]
  anchorIndex?: number
}

/**
 * 按主大类生成默认境界骨架。
 *
 * 调用方提供境界名称（种子 / 界面），本函数只负责父子下标、顺序与类型：
 * - linear / qualitative / trigger：单链；
 * - quota：单链 + 每行 `uniqueSlot`；
 * - branch：首条轨道为主轴，其余轨道从锚点分出；
 * - multitrack：每条轨道一根，轨道内单链。
 */
export function buildWorldPowerSkeleton(
  mainType: WorldPowerMainType,
  tracks: readonly WorldPowerSkeletonTrack[]
): WorldPowerRealmInput[] {
  const cleaned = tracks.map((track) => ({
    realms: track.realms.map((name) => name.trim()).filter((name) => name !== ''),
    anchorIndex: track.anchorIndex
  }))
  if (cleaned.length === 0) return []
  const result: WorldPowerRealmInput[] = []

  if (mainType === 'multitrack') {
    cleaned.forEach((track, trackIndex) => {
      track.realms.forEach((name, realmIndex) => {
        result.push({
          name,
          sortOrder: realmIndex === 0 ? trackIndex : realmIndex,
          realmType: realmIndex === 0 ? 'parallel' : 'sequence',
          parentIndex: realmIndex === 0 ? null : result.length - 1
        })
      })
    })
    return result
  }

  const mainline = cleaned.find((track) => track.realms.length > 0)
  if (!mainline) return []
  mainline.realms.forEach((name, index) => {
    result.push({
      name,
      sortOrder: index,
      realmType: mainType === 'quota' ? 'quota' : 'sequence',
      parentIndex: index === 0 ? null : index - 1,
      uniqueSlot: mainType === 'quota'
    })
  })
  if (mainType !== 'branch') return result

  const trunkLength = mainline.realms.length
  cleaned.forEach((track, trackIndex) => {
    if (trackIndex === 0 || track.realms.length === 0) return
    const anchor = Math.max(
      0,
      Math.min(trunkLength - 1, Math.trunc(track.anchorIndex ?? trunkLength - 1))
    )
    track.realms.forEach((name, realmIndex) => {
      result.push({
        name,
        sortOrder: realmIndex === 0 ? trackIndex : realmIndex,
        realmType: realmIndex === 0 ? 'branch' : 'sequence',
        parentIndex: realmIndex === 0 ? anchor : result.length - 1
      })
    })
  })
  return result
}
