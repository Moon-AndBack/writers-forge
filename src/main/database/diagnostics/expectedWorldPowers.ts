import type { ExpectedTable } from './expected'

/**
 * 设计结构真源 · **境界体系**分片（B-lite）。
 *
 * 新结构两表（`schema/worldPowerStructure.ts`）：
 * - `world_power_structure`：一实体一行（主大类 / 附加机制 JSON）；
 * - `world_power_realm`：一实体多行（境界名称 / 顺序 / 类型 / 父境界 / 条件 / 消耗 / 名额）。
 *
 * 旧 `world_power_system` 仍由 `database/worldPowerSystemDropDown.ts` 一次性 DROP，
 * 自检如再见该表即报 `structure.extraTable`。新表 `CREATE ... IF NOT EXISTS` 幂等建表，
 * 无回填；改动 DDL 两侧逐字同步。
 */

/** 境界体系结构 2 表。 */
export const EXPECTED_POWER_TABLES: readonly ExpectedTable[] = [
  {
    name: 'world_power_structure',
    columns: ['entity_id', 'main_type', 'plugins_json', 'updated_at']
  },
  {
    name: 'world_power_realm',
    columns: [
      'id',
      'entity_id',
      'name',
      'sort_order',
      'realm_type',
      'parent_realm_id',
      'requirements',
      'cost',
      'unique_slot'
    ]
  }
]

/** 境界体系索引：2（按实体 / 按实体 + 顺序）。 */
export const EXPECTED_POWER_INDEXES: readonly string[] = [
  'idx_world_power_realm_entity',
  'idx_world_power_realm_sort'
]
