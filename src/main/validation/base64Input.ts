/**
 * 严格 Base64 入参解码（MCP 封面写入等二进制字段使用）。
 *
 * 口径：
 * - 仅接受**标准 Base64**（字母表 `A-Z a-z 0-9 + /`，长度必须为 4 的倍数，末尾 padding 须规范）；
 * - **不 trim 空白**：含空格 / 换行 / 制表符等任何空白均拒绝；
 * - 不接受 data URL（`data:image/...;base64,`）、文件路径、URL 或非规范填充位写法；
 * - 空串 / 仅 padding / 解码后 0 字节均拒绝。
 *
 * 纯函数、无副作用、不访问文件系统或数据库。
 */

/** 标准 Base64 形态：4 字符块 + 可选的合法结尾（`XX==` 或 `XXX=`）。 */
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

/** 校验形态并返回原串（空串、长度非法或含非法字符返回 null）。 */
function normalizedBase64(value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (value.length === 0 || value.length % 4 !== 0) return null
  if (!BASE64_PATTERN.test(value)) return null
  return value
}

/** 由合法 Base64 形态计算解码后字节数（不实际解码）；非法返回 null。 */
export function estimateBase64DecodedBytes(value: unknown): number | null {
  const text = normalizedBase64(value)
  if (text === null) return null
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0
  const bytes = (text.length / 4) * 3 - padding
  return bytes > 0 ? bytes : null
}

/**
 * 严格解码标准 Base64 为 Buffer；空串 / 非法字符 / 非法长度 / 非规范写法 / 空内容返回 null。
 * 不处理空白裁剪，也不接受 data URL、路径或 URL。
 */
export function decodeBase64Strict(value: unknown): Buffer | null {
  const text = normalizedBase64(value)
  if (text === null) return null
  const buffer = Buffer.from(text, 'base64')
  if (buffer.byteLength === 0) return null
  // 规范编码校验：拒绝非零填充位等「能解码但非标准写法」的输入。
  if (buffer.toString('base64') !== text) return null
  return buffer
}
