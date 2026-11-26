/**
 * 四类关系图布局 · 公共选项、内部几何模型与选项解析（纯类型 / 常量 / 纯函数）。
 *
 * 拆出本文件只为让 `worldGraphLayout.ts` 与簇几何模块共享选项解析与簇中间结构，
 * 对外仍从 `worldGraphLayout.ts` 取公开类型与布局函数。
 */
import { GRAPH_NODE_HEIGHT, GRAPH_NODE_WIDTH } from '../graphLayoutPrimitives'
import type { WorldGraphNode } from './worldGraph'

/** 节点卡尺寸（与画布 CSS 假设一致）。 */
export const WORLD_GRAPH_NODE_WIDTH = GRAPH_NODE_WIDTH
export const WORLD_GRAPH_NODE_HEIGHT = GRAPH_NODE_HEIGHT

const DEFAULT_NODE_GAP = 28
const DEFAULT_CLUSTER_GAP_X = 56
const DEFAULT_CLUSTER_GAP_Y = 56
const DEFAULT_CLUSTER_PADDING = 32
const DEFAULT_WORLDVIEW_GAP = 56
const DEFAULT_PADDING = 48
const DEFAULT_MAX_WIDTH = 1600
const DEFAULT_MIN_RING_RADIUS = 96

export interface WorldGraphLayoutOptions {
  nodeWidth?: number
  nodeHeight?: number
  /** 同簇节点 / 环上相邻卡片的净间距。 */
  nodeGap?: number
  clusterGapX?: number
  clusterGapY?: number
  /** 簇背景包围盒相对节点的内衬。 */
  clusterPadding?: number
  /** 顶部世界观簇与下方势力货架的间距。 */
  worldviewGap?: number
  /** 画布四缘留白。 */
  padding?: number
  /** 画布可用总宽（含留白）；簇本身超宽时独占一行并允许横向溢出。 */
  maxWidth?: number
  /** 环半径下限。 */
  minRingRadius?: number
}

/** 簇类型：顶部世界观 / 势力 / 未归属。 */
export type WorldGraphClusterKind = 'worldview' | 'faction' | 'unassigned'

/** 解析后的布局选项（所有字段必有值）。 */
export interface ResolvedLayoutOptions {
  nodeWidth: number
  nodeHeight: number
  nodeGap: number
  clusterGapX: number
  clusterGapY: number
  clusterPadding: number
  worldviewGap: number
  padding: number
  maxWidth: number
  minRingRadius: number
}

export interface Point {
  x: number
  y: number
}

/** 簇内节点：保留数据节点 + 簇局部中心坐标。 */
export interface LocalNode {
  node: WorldGraphNode
  x: number
  y: number
}

/** 簇内部构建结果（尚未分配全局簇 id / 坐标）。 */
export interface ClusterBuild {
  kind: WorldGraphClusterKind
  hubId: number | null
  familyId: number | null
  parentFactionId: number | null
  depth: number
  hierarchyOrder: number
  nodes: LocalNode[]
  width: number
  height: number
}

export function resolveLayoutOptions(options: WorldGraphLayoutOptions): ResolvedLayoutOptions {
  return {
    nodeWidth: options.nodeWidth ?? WORLD_GRAPH_NODE_WIDTH,
    nodeHeight: options.nodeHeight ?? WORLD_GRAPH_NODE_HEIGHT,
    nodeGap: options.nodeGap ?? DEFAULT_NODE_GAP,
    clusterGapX: options.clusterGapX ?? DEFAULT_CLUSTER_GAP_X,
    clusterGapY: options.clusterGapY ?? DEFAULT_CLUSTER_GAP_Y,
    clusterPadding: options.clusterPadding ?? DEFAULT_CLUSTER_PADDING,
    worldviewGap: options.worldviewGap ?? DEFAULT_WORLDVIEW_GAP,
    padding: options.padding ?? DEFAULT_PADDING,
    maxWidth: options.maxWidth ?? DEFAULT_MAX_WIDTH,
    minRingRadius: options.minRingRadius ?? DEFAULT_MIN_RING_RADIUS
  }
}
