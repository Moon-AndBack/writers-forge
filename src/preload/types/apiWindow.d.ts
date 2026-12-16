import type { SnapConfig, SnapStatus, TitleBarOverlayOptions, WindowMaterial } from './plot'

/**
 * preload 类型域 · 窗口 / 磁吸 / 系统主题通道签名。
 *
 * 自 `window.d.ts` 按域拆出（§3 单文件 ≤500 行），由 `window.d.ts` 的 `Api`
 * 组合导出；与 `index.ts` 的 `api` 对象逐一对应。
 */
export interface WindowChannelsApi {
  titleBar: {
    setOverlay: (options: TitleBarOverlayOptions) => Promise<boolean>
  }
  windowMaterial: {
    /** 切换窗口系统材质（'acrylic' / 'mica' / 'none'）；返回实际生效值（不支持时降级 'none'） */
    set: (material: WindowMaterial) => Promise<WindowMaterial | null>
    /** 当前系统是否支持窗口材质（Electron 限制：仅 Windows 11 22H2+） */
    materialSupported: () => Promise<boolean>
  }
  windowSnap: {
    /** 开启宽度磁吸并上报配置，非法配置返回 false */
    set: (config: SnapConfig) => Promise<boolean>
    /** 关闭磁吸（离开书籍页时调用） */
    clear: () => Promise<boolean>
    /** 读取当前吸附状态 */
    status: () => Promise<SnapStatus | null>
    /** 当前窗口外宽（DIP） */
    boundsWidth: () => Promise<number>
  }
  /** 系统强调色（品牌色）：仅 light / dark 主题消费，sage / honey 用主题静态色 */
  systemTheme: {
    /**
     * 应用主题档位到 nativeTheme（仅 Windows 写入 themeSource），返回解析后的权威明暗；
     * 非法入参返回 null。渲染层切回 `system` 时用返回值校正系统明暗。
     */
    apply: (theme: string) => Promise<{
      resolvedTheme: 'light' | 'dark' | 'sage' | 'honey'
      shouldUseDarkColors: boolean
    } | null>
    /** 读取系统强调色，已解析为 `#rrggbb`；系统不支持 / 读取失败时为 null */
    getAccentColor: () => Promise<string | null>
    /** 订阅系统强调色变化，返回取消订阅函数 */
    onAccentChange: (callback: (color: string | null) => void) => () => void
  }
}
