import { useEffect, useState } from 'react'

/**
 * 读取应用版本号：挂载时取一次 `window.api.app.getVersion()`。
 *
 * 失败 / 空值 / 非 Electron 预览统一降级为「—」，不阻塞调用方其余内容；
 * 初始值即降级值，避免读取期间出现空白跳变。preload 缺失时走可选链，
 * 不因 `window.api` 未注入而抛错。
 */
export function useAppVersion(): string {
  const [version, setVersion] = useState('—')

  useEffect(() => {
    let cancelled = false
    Promise.resolve(window.api?.app?.getVersion?.())
      .then((value) => {
        if (cancelled) return
        setVersion(typeof value === 'string' && value.trim() !== '' ? value : '—')
      })
      .catch(() => {
        if (!cancelled) setVersion('—')
      })
    return () => {
      cancelled = true
    }
  }, [])

  return version
}

export default useAppVersion
