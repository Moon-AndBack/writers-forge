import type { ExpectedTable } from './expected'

/**
 * 设计结构真源 · **境界体系**分片（原 `schema/worldPowers.ts` 已下线）。
 *
 * `world_power_system` 整表下线（`kind` 为唯一业务列，旧数据丢弃），
 * 老库由 `database/worldPowerSystemDropDown.ts` 一次性 DROP 收敛。
 * 本分片保留空清单，避免 `expected.ts` 聚合引用漂移；自检如再见该表即报 `structure.extraTable`。
 * 改动 DDL 两侧逐字同步。
 */

/** 境界体系 0 表（已下线，空清单）。 */
export const EXPECTED_POWER_TABLES: readonly ExpectedTable[] = []

/** 境界体系索引：0（单表已下线）。 */
export const EXPECTED_POWER_INDEXES: readonly string[] = []
