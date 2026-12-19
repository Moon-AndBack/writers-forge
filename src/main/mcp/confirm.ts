import { app, BrowserWindow, dialog } from 'electron'
import { logger } from '../logger'
import { getSetting } from '../database/settings'
import { MCP_CONFIRM_WRITES_KEY, decodeMcpConfirmWrites } from '../../shared/mcp/settings'
import type { BridgeWriteOp } from '../../shared/mcp/bridgeProtocol'
import { BridgeOpError } from './opsRead'

/**
 * MCP 写操作原生确认门（所有写工具共用）。
 *
 * - 每次现读 `getSetting('mcp:confirmWrites')`：仅显式 `'false'` 直接放行；读取失败按开启处理；
 * - 开启时取聚焦窗口 / 首个存活窗口弹 `dialog.showMessageBox`（异步，非 Sync）；
 *   仅按钮 0（确认执行）放行，取消 / 关闭 → `USER_DENIED`；
 * - 无可用窗口或 dialog 调用异常 → fail-closed `CONFIRM_UNAVAILABLE`（绝不绕过确认）；
 * - 并发确认串行化，避免同时弹多个模态框；连接中止时中止对话框并按拒绝处理。
 */

const log = logger.scope('mcp')

interface ConfirmText {
  title: string
  message: string
  confirm: string
  cancel: string
}

const CONFIRM_TEXT: Record<'zh' | 'en', ConfirmText> = {
  zh: {
    title: 'MCP 写操作确认',
    message: '允许 MCP 客户端执行此写操作？',
    confirm: '确认执行',
    cancel: '取消'
  },
  en: {
    title: 'MCP write confirmation',
    message: 'Allow the MCP client to perform this write operation?',
    confirm: 'Confirm',
    cancel: 'Cancel'
  }
}

export interface McpConfirmInput {
  op: BridgeWriteOp
  detail: string
  signal?: AbortSignal
}

/** 串行化确认队列：前一个确认结束（含失败）后才展示下一个。 */
let confirmQueue: Promise<void> = Promise.resolve()

/** 当前确认开关是否开启（现读；读取失败 fail-safe 视为开启）。 */
function isConfirmEnabled(): boolean {
  try {
    return decodeMcpConfirmWrites(getSetting(MCP_CONFIRM_WRITES_KEY))
  } catch (error) {
    log.error('读取 MCP 写确认开关失败，按开启确认处理', { error })
    return true
  }
}

/** 选择确认语言：设置 `locale` 为 `'en'` 用英文，其它非空值用中文；缺失 / 读失败回退系统语言。 */
function resolveConfirmLocale(): 'zh' | 'en' {
  try {
    const raw = getSetting('locale')
    if (raw !== null) return raw === 'en' ? 'en' : 'zh'
  } catch (error) {
    log.warn('读取界面语言设置失败，回退系统语言', { error })
  }
  try {
    return app.getLocale().toLowerCase().startsWith('en') ? 'en' : 'zh'
  } catch {
    return 'zh'
  }
}

function resolveConfirmWindow(): BrowserWindow | null {
  const focused = BrowserWindow.getFocusedWindow()
  if (focused && !focused.isDestroyed()) return focused
  return BrowserWindow.getAllWindows().find((win) => !win.isDestroyed()) ?? null
}

async function showConfirmDialog(input: McpConfirmInput): Promise<void> {
  if (input.signal?.aborted) {
    throw new BridgeOpError('USER_DENIED', '用户未确认 MCP 写操作')
  }
  const win = resolveConfirmWindow()
  if (!win) {
    log.warn('MCP 写确认不可用：没有可用窗口', { op: input.op })
    throw new BridgeOpError('CONFIRM_UNAVAILABLE', '无法显示 MCP 写操作确认对话框')
  }
  if (win.isMinimized()) {
    win.restore()
    win.focus()
  }
  const text = CONFIRM_TEXT[resolveConfirmLocale()]
  try {
    const { response } = await dialog.showMessageBox(win, {
      type: 'question',
      title: text.title,
      message: text.message,
      detail: input.detail,
      buttons: [text.confirm, text.cancel],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
      ...(input.signal ? { signal: input.signal } : {})
    })
    if (response === 0) return
    throw new BridgeOpError('USER_DENIED', '用户已取消 MCP 写操作')
  } catch (error) {
    if (error instanceof BridgeOpError) throw error
    if (input.signal?.aborted) {
      throw new BridgeOpError('USER_DENIED', '用户未确认 MCP 写操作')
    }
    log.warn('MCP 写确认对话框调用失败', { op: input.op, error })
    throw new BridgeOpError('CONFIRM_UNAVAILABLE', '无法显示 MCP 写操作确认对话框')
  }
}

/**
 * 请求 MCP 写操作确认：
 * - 关闭确认开关 → 直接放行（无需窗口 / 不弹窗）；
 * - 开启 → 串行弹原生确认框，确认放行；取消抛 `USER_DENIED`，窗口 / 对话框异常抛
 *   `CONFIRM_UNAVAILABLE`（fail-closed，绝不绕过确认执行写操作）。
 */
export function confirmMcpWrite(input: McpConfirmInput): Promise<void> {
  if (!isConfirmEnabled()) return Promise.resolve()
  const run = confirmQueue.then(async () => {
    // 排队期间开关可能被切换 / 连接可能已中止：展示前再读一次并检查信号。
    if (!isConfirmEnabled()) return
    await showConfirmDialog(input)
  })
  confirmQueue = run.then(
    () => undefined,
    () => undefined
  )
  return run
}
