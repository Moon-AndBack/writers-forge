import { ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import type { SnapConfig, SnapStatus } from '../../main/resizeSnap'
import type { TitleBarOverlayOptions, WindowMaterial } from '../types/plot'
import type { Api } from '../types/window'

/**
 * preload · 窗口域通道（标题栏 / 系统材质 / 宽度磁吸 / 系统主题与强调色）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['titleBar']` / `Api['windowMaterial']` / `Api['windowSnap']` / `Api['systemTheme']`。
 */

export const titleBarApi = {
  setOverlay: (options: TitleBarOverlayOptions): Promise<boolean> =>
    ipcRenderer.invoke('window:titlebar:set-overlay', options)
} satisfies Api['titleBar']

export const windowMaterialApi = {
  /** 切换窗口系统材质（'acrylic' / 'mica' / 'none'）；返回实际生效值（不支持时降级 'none'） */
  set: (material: WindowMaterial): Promise<WindowMaterial | null> =>
    ipcRenderer.invoke('window:setMaterial', material),
  /** 当前系统是否支持窗口材质（Electron 限制：仅 Windows 11 22H2+） */
  materialSupported: (): Promise<boolean> => ipcRenderer.invoke('window:materialSupported')
} satisfies Api['windowMaterial']

export const windowSnapApi = {
  /** 开启宽度磁吸并上报配置，非法配置主进程返回 false */
  set: (config: SnapConfig): Promise<boolean> => ipcRenderer.invoke('window:snap:set', config),
  /** 关闭磁吸（离开书籍页时调用） */
  clear: (): Promise<boolean> => ipcRenderer.invoke('window:snap:clear'),
  /** 读取当前吸附状态 */
  status: (): Promise<SnapStatus | null> => ipcRenderer.invoke('window:snap:status'),
  /** 当前窗口外宽（DIP），供渲染层计算 overhead */
  boundsWidth: (): Promise<number> => ipcRenderer.invoke('window:bounds:get')
} satisfies Api['windowSnap']

export const systemThemeApi = {
  /**
   * 应用主题档位到 nativeTheme（仅 Windows 写入 themeSource），返回解析后的权威明暗；
   * 非法入参返回 null。渲染层切回 `system` 时用返回值校正系统明暗。
   */
  apply: (
    theme: string
  ): Promise<{
    resolvedTheme: 'light' | 'dark' | 'sage' | 'honey'
    shouldUseDarkColors: boolean
  } | null> => ipcRenderer.invoke('theme:apply', theme),
  /** 读取系统强调色，已解析为 `#rrggbb`；系统不支持 / 读取失败时为 null */
  getAccentColor: (): Promise<string | null> => ipcRenderer.invoke('theme:accent:get'),
  /** 订阅系统强调色变化，返回取消订阅函数（内部 removeListener，不暴露 ipcRenderer） */
  onAccentChange: (callback: (color: string | null) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, color: string | null): void => callback(color)
    ipcRenderer.on('theme:accent:changed', listener)
    return () => {
      ipcRenderer.removeListener('theme:accent:changed', listener)
    }
  }
} satisfies Api['systemTheme']
