/**
 * 写操作确认摘要通用 helper（与协议 / 各业务域 builder 共用）。
 * 仅生成目标 id / 名称 / 数量 / 模式等简洁信息，不放入大段正文或富文本 JSON。
 */

/** 确认摘要构建函数：把某写操作的摘要行追加到 lines。 */
export type ConfirmDetailBuilder = (raw: Record<string, unknown>, lines: string[]) => void

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function clipText(value: unknown, maxChars: number): string {
  if (typeof value !== 'string') return '—'
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (normalized === '') return '（空）'
  return normalized.length > maxChars ? `${normalized.slice(0, maxChars)}…` : normalized
}

export function formatNumber(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '—'
}

export function formatLength(value: unknown): string {
  return typeof value === 'string' ? `${value.length} 字符` : '—'
}

export function formatCount(value: unknown): string {
  return Array.isArray(value) ? `${value.length} 条` : '—'
}
