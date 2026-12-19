/**
 * 章节 AI 校对共享常量（`ai:proofread:run` 与渲染层校对口径共用）。
 *
 * - 单次校对硬超时（毫秒）；
 * - 校对输出稳定可解析：低温度 + 固定输出上限。
 */

export const PROOFREAD_TIMEOUT_MS = 90_000
export const PROOFREAD_TEMPERATURE = 0.2
export const PROOFREAD_MAX_TOKENS = 4096
