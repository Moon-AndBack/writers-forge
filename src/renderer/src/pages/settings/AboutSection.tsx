import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { UPDATE_AUTO_CHECK_KEY } from '../../../../shared/update'
import { Switch } from '../../components/ui'
import { useAppVersion } from '../../lib/useAppVersion'
import { useSettingsValue } from '../../shell/settings/useSettingsValue'
import { UpdatePanel } from '../../updates/UpdatePanel'
import SectionCard from './SectionCard'
import SettingRow from './SettingRow'
import { settingRowDescriptionId } from './settingRowIds'

/** 自动检查偏好解码：缺省为开，仅显式 `'false'` 为关（与主进程读取口径一致）。 */
function decodeAutoCheck(raw: string | null): boolean {
  return raw === null ? true : raw !== 'false'
}

/**
 * 设置 · 关于与更新。
 *
 * - 版本：经共享 `useAppVersion` 读取 `app:getVersion`，失败降级为「—」；
 * - 自动检查：真源为 settings 键 `update:autoCheck`，启动后约 10 秒静默检查一次；
 * - 状态 / 检查 / 下载 / 安装 / 跳过 / 发布页：全部交给共享 `UpdatePanel`，
 *   与帮助弹窗紧凑条复用同一状态仓与动作，避免两处各写一套状态机。
 */
export default function AboutSection() {
  const { t } = useTranslation('update')
  const version = useAppVersion()
  const autoCheck = useSettingsValue(UPDATE_AUTO_CHECK_KEY, true, decodeAutoCheck)
  const autoCheckId = useId()

  return (
    <SectionCard>
      <SettingRow label={t('about.version')}>
        <span className="settings-static-value">{version}</span>
      </SettingRow>

      <SettingRow
        controlId={autoCheckId}
        label={t('about.autoCheck.label')}
        description={t('about.autoCheck.description')}
      >
        <Switch
          id={autoCheckId}
          aria-describedby={settingRowDescriptionId(autoCheckId)}
          checked={autoCheck.value}
          aria-label={t('about.autoCheck.label')}
          onChange={(event) => autoCheck.setValue(event.target.checked)}
        />
      </SettingRow>

      <UpdatePanel />
    </SectionCard>
  )
}
