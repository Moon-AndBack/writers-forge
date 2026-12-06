/**
 * preload 类型域 · **境界体系结构**（`worldPower:*` 通道）。
 *
 * 类型单一真源在 `src/shared/powerSystem.ts`（主进程 / preload / 渲染层共用），
 * 此处只做转出，避免逐字镜像。
 */

export type {
  WorldPowerMainType,
  WorldPowerPlugin,
  WorldPowerRealm,
  WorldPowerRealmInput,
  WorldPowerRealmType,
  WorldPowerSaveResult,
  WorldPowerStructure,
  WorldPowerStructureInput,
  WorldPowerStructureSummary,
  WorldPowerValidationIssue
} from '../../shared/powerSystem'
