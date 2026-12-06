import type { ExpectedTable } from './expected'

/**
 * 设计结构真源 · **境界体系**分片（普通版：只有正文描述）。
 *
 * 境界体系不建结构表：B-lite 的 `world_power_structure` / `world_power_realm`
 * 已下线，老库由 `database/worldPowerStructureDropOut.ts` 一次性 DROP
 *（守卫键 `worldPower:structureDropOut:v1`）。自检如再见任一表即报
 * `structure.extraTable`。本分片保留空清单，避免 `expected.ts` 聚合引用漂移；
 * 改动 DDL 两侧逐字同步。
 */

/** 境界体系 0 表（结构表已下线，空清单）。 */
export const EXPECTED_POWER_TABLES: readonly ExpectedTable[] = []

/** 境界体系索引：0（结构表已下线）。 */
export const EXPECTED_POWER_INDEXES: readonly string[] = []
