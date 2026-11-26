/**
 * 关系展示名的**渲染层唯一入口**（hook，包一层 `dossier` ns 的 i18n 映射）。
 *
 * 口径（方向事实：`from → to`，`code = superior` 表示「from 是 to 的上级」）：
 * 卡片 / 胶囊**不以「我」为中心**，而是直接描述对端身份——
 * - `superior`：出边（当前条目是 from）→「下级 对端名」；入边（当前条目是 to）→「上级 对端名」；
 * - `subordinate`：出边 →「上级 对端名」；入边 →「下级 对端名」；
 * - 人物有向码同理：`parent_of` 出边 →「子女 对端名」，入边 →「父母 对端名」；
 *   `mentor_of` / `leader_of` 与其反向码按同一规则对调；
 * - 亲缘码（父母 / 子女 / 兄弟姐妹）另由 `kinPeerLabel` 按对端性别与双方共同时间线出生年
 *   细化：父亲 / 母亲、儿子 / 女儿、哥哥 / 弟弟 / 姐姐 / 妹妹；取不到时回退中性标签；
 * - 人物对称码（兄弟姐妹 / 配偶 / 朋友 / 盟友 / 同门 / 敌人 / 对手 / 恋人）：只存一条，
 *   出边与入边显示同一标签（`inLabels` 未建 key，直接回退 `outLabels`）；
 * - `belongs_to`：**没有**「属于 / 所属」前缀——胶囊一律只显示对端名（出边入边、所有实体
 *   类型同款；`peerLabel` 对它返回空串）；关系类型名（下拉里的「属于」）仍取 `typeName`；
 * - `peer`：两端都**无前缀**，只显示对端名（`peerLabel` 返回空串）。
 *
 * 未知 / 空语义码同样返回空串（调用方按「只显示对端名」兜底）；`typeName` 供关系类型下拉
 * 与兜底使用，未知码返回空串，由调用方回退 DB 备注 / 裸码。映射的三份消费方
 * （卡片摘要、关联弹窗、新增关系下拉）共用本 hook，避免各写一套中文字面量而漂移。
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { KinPerson, KinTranslate } from './relationKin'
import { kinEdgeLabel, kinPeerWord } from './relationKin'

/** 关系方向：`'out'` 出边（当前条目是 `from`）/ `'in'` 入边（当前条目是 `to`）。 */
export type RelationPeerDirection = 'in' | 'out'

/** 关系展示能力（纯函数形式，供 `relationChipLabel` 等非 React 模块以参数接收）。 */
export interface RelationLabels {
  /** 关系类型名（组织四码 + 人物十四码），供下拉选项与类型名兜底；未知码返回空串。 */
  typeName: (code: string) => string
  /** 对端身份标签；对称人物码出 / 入同标签，`peer` / `belongs_to` 或未知码返回空串。 */
  peerLabel: (code: string, direction: RelationPeerDirection) => string
  /**
   * 亲缘对端称谓（父母 / 子女按对端性别，兄弟姐妹按共同时间线年龄）；
   * 非亲缘码或性别缺失返回空串，由调用方回退 {@link peerLabel}。
   */
  kinPeerLabel: (
    code: string,
    direction: RelationPeerDirection,
    peer: KinPerson,
    self: KinPerson
  ) => string
  /**
   * 亲缘边标签（有向边写起点身份「父亲」「儿子」；对称边写双端「哥哥 ↔ 弟弟」）；
   * 非亲缘码返回空串，由调用方回退 {@link typeName}。
   */
  kinEdgeLabel: (code: string, from: KinPerson, to: KinPerson) => string
}

export function useRelationLabels(): RelationLabels {
  const { t } = useTranslation('dossier')

  return useMemo<RelationLabels>(() => {
    /** 亲缘称谓的翻译桥：key 由 `relationKin` 收口，文案真源仍是 `dossier` ns。 */
    const kinTranslate: KinTranslate = (key, params) =>
      params === undefined ? t(key) : t(key, params)

    const typeNames: Readonly<Record<string, string>> = {
      superior: t('detail.relation.typeName.superior'),
      subordinate: t('detail.relation.typeName.subordinate'),
      peer: t('detail.relation.typeName.peer'),
      belongs_to: t('detail.relation.typeName.belongs_to'),
      parent_of: t('detail.relation.typeName.parent_of'),
      child_of: t('detail.relation.typeName.child_of'),
      mentor_of: t('detail.relation.typeName.mentor_of'),
      apprentice_of: t('detail.relation.typeName.apprentice_of'),
      leader_of: t('detail.relation.typeName.leader_of'),
      reports_to: t('detail.relation.typeName.reports_to'),
      sibling_of: t('detail.relation.typeName.sibling_of'),
      spouse_of: t('detail.relation.typeName.spouse_of'),
      friend_of: t('detail.relation.typeName.friend_of'),
      ally_of: t('detail.relation.typeName.ally_of'),
      fellow_disciple_of: t('detail.relation.typeName.fellow_disciple_of'),
      enemy_of: t('detail.relation.typeName.enemy_of'),
      rival_of: t('detail.relation.typeName.rival_of'),
      lover_of: t('detail.relation.typeName.lover_of')
    }

    /** 出边（当前条目是 `from`）：标签描述**对端**的身份。 */
    const outLabels: Readonly<Record<string, string>> = {
      superior: t('detail.relation.peerLabel.out.superior'),
      subordinate: t('detail.relation.peerLabel.out.subordinate'),
      parent_of: t('detail.relation.peerLabel.out.parent_of'),
      child_of: t('detail.relation.peerLabel.out.child_of'),
      mentor_of: t('detail.relation.peerLabel.out.mentor_of'),
      apprentice_of: t('detail.relation.peerLabel.out.apprentice_of'),
      leader_of: t('detail.relation.peerLabel.out.leader_of'),
      reports_to: t('detail.relation.peerLabel.out.reports_to'),
      sibling_of: t('detail.relation.peerLabel.out.sibling_of'),
      spouse_of: t('detail.relation.peerLabel.out.spouse_of'),
      friend_of: t('detail.relation.peerLabel.out.friend_of'),
      ally_of: t('detail.relation.peerLabel.out.ally_of'),
      fellow_disciple_of: t('detail.relation.peerLabel.out.fellow_disciple_of'),
      enemy_of: t('detail.relation.peerLabel.out.enemy_of'),
      rival_of: t('detail.relation.peerLabel.out.rival_of'),
      lover_of: t('detail.relation.peerLabel.out.lover_of')
    }

    /** 入边（当前条目是 `to`）：有向码标签对调；对称码不建 key，回退 `outLabels` 同标签。 */
    const inLabels: Readonly<Record<string, string>> = {
      superior: t('detail.relation.peerLabel.in.superior'),
      subordinate: t('detail.relation.peerLabel.in.subordinate'),
      parent_of: t('detail.relation.peerLabel.in.parent_of'),
      child_of: t('detail.relation.peerLabel.in.child_of'),
      mentor_of: t('detail.relation.peerLabel.in.mentor_of'),
      apprentice_of: t('detail.relation.peerLabel.in.apprentice_of'),
      leader_of: t('detail.relation.peerLabel.in.leader_of'),
      reports_to: t('detail.relation.peerLabel.in.reports_to')
    }

    return {
      typeName: (code: string): string => typeNames[code] ?? '',
      peerLabel: (code: string, direction: RelationPeerDirection): string => {
        const labels = direction === 'out' ? outLabels : inLabels
        return labels[code] ?? outLabels[code] ?? ''
      },
      kinPeerLabel: (code, direction, peer, self): string =>
        kinPeerWord(code, direction, peer, self, kinTranslate) ?? '',
      kinEdgeLabel: (code, from, to): string => kinEdgeLabel(code, from, to, kinTranslate) ?? ''
    }
  }, [t])
}
