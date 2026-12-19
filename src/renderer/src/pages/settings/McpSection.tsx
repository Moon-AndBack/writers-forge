import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Switch } from '../../components/ui'
import { useSettingsValue } from '@renderer/shell/settings/useSettingsValue'
import { useMcpEnabled, type McpToggleError } from '@renderer/shell/settings/useMcpEnabled'
import {
  MCP_CONFIRM_WRITES_DEFAULT,
  MCP_CONFIRM_WRITES_KEY,
  decodeMcpConfirmWrites
} from '../../../../shared/mcp/settings'
import SectionCard from './SectionCard'
import SettingRow from './SettingRow'
import { settingRowDescriptionId } from './settingRowIds'

/** MCP 服务状态 / 切换错误 → settings ns 文案 key。 */
const MCP_ERROR_KEYS = {
  load: 'mcpEnable.loadFailed',
  enable: 'mcpEnable.enableFailed',
  disable: 'mcpEnable.disableFailed'
} as const satisfies Record<McpToggleError, string>

/**
 * 设置页 · MCP 独立分区。
 *
 * 同一张分区卡片内放两行：
 * - 「启用 MCP 服务」总开关：走专用 IPC `mcp:setEnabled`（主进程串行启停桥接，成功后
 *   才持久化 `mcp:enabled`）；默认关闭，切换中禁用防重复，失败保持原状态并显示行内错误；
 * - 「MCP 写操作确认」：沿用通用设置键 `mcp:confirmWrites`（默认开启）；总开关关闭时
 *   置灰不可操作，但保留用户已有选择，待总开关开启后恢复生效。
 */
export default function McpSection() {
  const { t } = useTranslation('settings')
  const mcp = useMcpEnabled()
  const mcpConfirm = useSettingsValue(
    MCP_CONFIRM_WRITES_KEY,
    MCP_CONFIRM_WRITES_DEFAULT,
    decodeMcpConfirmWrites
  )
  const enableId = useId()
  const confirmId = useId()
  const errorText = mcp.error !== null ? t(MCP_ERROR_KEYS[mcp.error]) : null

  return (
    <SectionCard>
      <SettingRow
        controlId={enableId}
        label={t('mcpEnable.label')}
        description={
          errorText !== null ? <span role="alert">{errorText}</span> : t('mcpEnable.description')
        }
        className={errorText !== null ? 'settings-row--error' : undefined}
      >
        <Switch
          id={enableId}
          aria-describedby={settingRowDescriptionId(enableId)}
          checked={mcp.enabled}
          disabled={mcp.pending}
          aria-label={t('mcpEnable.label')}
          aria-busy={mcp.pending || undefined}
          onChange={(event) => mcp.setEnabled(event.target.checked)}
        />
      </SettingRow>

      <SettingRow
        controlId={confirmId}
        label={t('mcpConfirm.label')}
        description={t('mcpConfirm.description')}
      >
        <Switch
          id={confirmId}
          aria-describedby={settingRowDescriptionId(confirmId)}
          checked={mcpConfirm.value}
          disabled={!mcp.enabled || mcp.pending}
          aria-label={t('mcpConfirm.label')}
          onChange={(event) => mcpConfirm.setValue(event.target.checked)}
        />
      </SettingRow>
    </SectionCard>
  )
}
