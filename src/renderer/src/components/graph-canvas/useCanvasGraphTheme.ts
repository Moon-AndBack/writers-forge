/**
 * CanvasGraph 主题 hook：首帧同步读取当前 `data-theme` / `data-material` 与
 * `theme.css` 令牌，随后用 MutationObserver 监听根节点属性变化（主题 / 材质 /
 * 系统强调色注入的 style）并在下一帧刷新，保证 Canvas 重绘用上新令牌。
 */
import { useEffect, useState } from 'react'
import { readCanvasGraphTheme } from './canvasGraphTheme'
import type { CanvasGraphTheme } from './canvasGraphTheme'

function readInitialTheme(): CanvasGraphTheme {
  if (typeof document === 'undefined') {
    // 非浏览器环境兜底：字段齐全但全部透明；实际 Electron 渲染层不会走这里。
    return readCanvasGraphThemeFallback()
  }
  return readCanvasGraphTheme()
}

function readCanvasGraphThemeFallback(): CanvasGraphTheme {
  return {
    theme: '',
    material: 'none',
    isMaterial: false,
    isDark: false,
    colors: {
      pane: { r: 0, g: 0, b: 0, a: 0 },
      text: { r: 0, g: 0, b: 0, a: 0 },
      textDim: { r: 0, g: 0, b: 0, a: 0 },
      textMute: { r: 0, g: 0, b: 0, a: 0 },
      line: { r: 0, g: 0, b: 0, a: 0 },
      brand: { r: 0, g: 0, b: 0, a: 0 },
      brand2: { r: 0, g: 0, b: 0, a: 0 },
      ok: { r: 0, g: 0, b: 0, a: 0 },
      warn: { r: 0, g: 0, b: 0, a: 0 },
      danger: { r: 0, g: 0, b: 0, a: 0 },
      dot: { r: 0, g: 0, b: 0, a: 0 }
    },
    canvasBackground: null,
    unlinked: {
      fill: 'transparent',
      ring: 'transparent',
      title: 'transparent',
      hint: 'transparent',
      group: 'transparent',
      count: 'transparent',
      radius: 8
    },
    nodeSizes: {
      hexagon: { width: 120, height: 48 },
      roundRect: { width: 120, height: 48 },
      circle: { width: 56, height: 56 },
      itemHexagon: { width: 96, height: 40 },
      diamond: { width: 72, height: 40 }
    },
    dotGap: 24,
    edgeWidth: 1.25,
    glowStrength: 0.55,
    focusOpacity: 0.24,
    selectTint: 0.18,
    nodeFillMix: 0.18,
    lodNameScale: 0.45,
    lodDotScale: 0.25,
    bodyFontSize: 12,
    microFontSize: 10,
    fontFamily: 'sans-serif'
  }
}

export function useCanvasGraphTheme(): CanvasGraphTheme {
  const [theme, setTheme] = useState<CanvasGraphTheme>(readInitialTheme)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    let frame = 0

    const refresh = (): void => {
      if (frame !== 0) return
      frame = requestAnimationFrame(() => {
        frame = 0
        setTheme(readCanvasGraphTheme(root))
      })
    }

    const observer = new MutationObserver(refresh)
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-material', 'style', 'class']
    })
    // 挂载后补读一次：首次渲染与 effect 之间可能已经完成主题切换。
    refresh()

    return () => {
      observer.disconnect()
      if (frame !== 0) cancelAnimationFrame(frame)
    }
  }, [])

  return theme
}

export default useCanvasGraphTheme
