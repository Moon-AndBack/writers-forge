import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { MorphIcon } from 'morphicons/react'
import { IconButton } from '../components/ui'
import { useActivityActions } from './activityActions'
import { useActivityBar } from './activityBarContext'
import { useFlushAllBeforeClose } from './beforeCloseFlush'
import { useModuleLabel } from './activityBarModules'
import { RIGHT_PANE_MORPH_ICONS, TITLEBAR_ICONS } from './morphIcons'
import { BrandIcon } from './brandIcon'
import { useRightPaneVisibility } from './rightPaneVisibility'
import ThemeSwitcherPopover from './ThemeSwitcherPopover'
import { useTitleBarActions } from './titleBarActions'
import { useWorldMapRoute } from './worldMap'
import '../styles/titlebar.css'

/**
 * 设置弹窗按需加载：`pages/settings/*`（弹窗与 6 个 Section）与 `settings.css` 合计约
 * 24 kB，只有用户点齿轮时才需要，故从入口 chunk 拆出独立 chunk。
 *
 * 模块说明符在本文件只此一处（`lazy` 与 hover 预取共用同一个函数），Vite 只会
 * 产出一个 chunk；`import()` 自身带模块缓存，重复调用不会重复请求。
 */
const loadSettingsDialog = (): Promise<typeof import('../pages/settings/SettingsDialog')> =>
  import('../pages/settings/SettingsDialog')

const SettingsDialog = lazy(loadSettingsDialog)

/**
 * 帮助弹窗同样按需加载：`HelpDialog` 与 `help-dialog.css` 只在用户点问号时需要，
 * 沿用设置弹窗的拆分方式；模块说明符只此一处，`lazy` 与 hover 预取共用。
 */
const loadHelpDialog = (): Promise<typeof import('../components/dialogs/HelpDialog')> =>
  import('../components/dialogs/HelpDialog')

const HelpDialog = lazy(loadHelpDialog)

/**
 * 外壳标题栏（<header class="titlebar">）。
 *
 * 布局（左 → 右）：
 *   brand → [返回图标（仅写作页）] → [模块操作按钮组（仅写作页 · 有注册动作的模块）] →
 *   页面上下文操作插槽（.tb-page-actions，书籍页注册「新建书籍」加号；写作页无额外操作）
 *   → .tb-spacer → .tb-right-tools（关系大图（仅写作页）· 设置 · 右栏开关 · 主题 · 帮助）
 *   →（系统窗口控制按钮由 titleBarOverlay 绘制）。
 *
 * - 返回图标由本组件按路由渲染（写作页才有），点击回到书架（`/`）；
 * - 模块操作按钮组（章节：新建卷 / 保存 / 撤销 / 重做 / 搜索 / 回收站；
 *   大纲：添加 / 保存 / 撤销 / 重做 / 搜索 / 回收站）
 *   由各模块视图经模块级 action 插槽（`useActivityActions(active)`）注册，
 *   此处渲染在返回图标右侧（`.tb-module-actions`），仅写作页有注册动作的模块有值；
 * - 设置入口为**弹窗**（`SettingsDialog`）：齿轮点击打开，打开期间齿轮形变为 ×、
 *   再次点击关闭；品牌名不再随设置变化。帮助同为**弹窗**（`HelpDialog`），点击问号
 *   打开，不随首启引导门控禁用。
 *   右栏面板开关仅写作页显示（书架 / 欢迎页没有右栏；active 高亮 = 右栏**实际**
 *   显示中；窄窗由 CSS 强制隐藏右栏时按钮同步为不可用，窗口变宽后按用户偏好恢复），
 *   主题入口沿用 `ThemeSwitcherPopover`（改为纯图标触发，弹窗内容见其实现）；
 * - `.tb-right-tools` 置于 `.tb-spacer` 之后、系统预留区之前，不与系统按钮重叠；
 * - 标题栏整体 `-webkit-app-region: drag`，内部交互元素由 shell.css 统一
 *   `no-drag`（`.titlebar button` 等），故图标/按钮均可点击。
 */
export interface TitleBarProps {
  /**
   * 引导未完成时为 true：设置齿轮禁用，避免首启（仅欢迎页）打开依赖已落库偏好的
   * 设置项。门控状态的真源在 `App`（`useOnboarding`），此处只接收结果，不再另读一次。
   */
  settingsLocked?: boolean
}

export default function TitleBar({ settingsLocked = false }: TitleBarProps) {
  const { t } = useTranslation('titlebar')
  const { t: tCommon } = useTranslation('common')
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const isWriter = pathname.startsWith('/write/')
  // 关系大图（`?map=1`）：仅写作页生效；入口按钮与快捷键共用同一 URL 真源。
  const {
    open: worldMapParamOpen,
    closeMap: closeWorldMap,
    toggleMap: toggleWorldMap
  } = useWorldMapRoute()
  const worldMapOpen = isWriter && worldMapParamOpen
  const { active } = useActivityBar()
  const moduleLabel = useModuleLabel(active)

  // 设置弹窗开关：由标题栏齿轮持有（弹窗挂在本组件末尾）。
  const [settingsOpen, setSettingsOpen] = useState(false)
  // 懒加载门控：`Suspense` 必须真正渲染子节点才会触发 `import()`，故首次点击
  // 齿轮后才挂载 `SettingsDialog`；此后保持挂载，关闭仍由 `Modal` 自己播退场
  // 动画并延迟卸载，与静态导入时的生命周期一致。
  const [settingsMounted, setSettingsMounted] = useState(false)

  // 帮助弹窗开关：与设置弹窗同构，由标题栏问号持有；遮罩覆盖标题栏，关闭交给弹窗。
  const [helpOpen, setHelpOpen] = useState(false)
  const [helpMounted, setHelpMounted] = useState(false)

  // 品牌名随上下文派生：写作页显示当前活动模块名（如「章节」，模块栏切换时随
  // Provider 的 active 实时更新）；关系大图打开时显示「关系大图」；其余显示「书架」。
  const brandName = worldMapOpen ? t('worldMapTitle') : isWriter ? moduleLabel : t('bookshelf')

  // 章节操作按钮组：由当前活动模块注册（写作页 · 章节模块才有值；其它模块 / 页面为 null）。
  const activityActions = useActivityActions(active)

  const actions = useTitleBarActions()
  // 离页前统一落盘：复用已注册的关闭前 flush 处理器（写作页 flushAll 聚合全部模块）。
  const flushAllBeforeLeave = useFlushAllBeforeClose()
  const leavingRef = useRef(false)

  // 右栏显隐（用户偏好，settings 持久化）：按钮只在写作页渲染（非写作页无右栏）；
  // 写作页实际消费显隐。
  // 按钮态取 `effectiveHidden`（偏好隐藏 OR 窄窗强制隐藏），保证与实际右栏一致；
  // 窄窗下按钮禁用并提示，避免「高亮但右栏不存在」的误导。
  const {
    effectiveHidden: rightPaneEffectiveHidden,
    narrow: rightPaneNarrow,
    toggle: toggleRightPane
  } = useRightPaneVisibility()

  const handleBack = useCallback((): void => {
    // 等待全部已注册模块的 flush 完成后再返回书架，避免离页丢失未保存草稿；连点只触发一次。
    if (leavingRef.current) return
    leavingRef.current = true
    // 关系大图打开时先关图再返回书架：地图态不残留到书架路由。
    if (worldMapOpen) closeWorldMap()
    void (async () => {
      try {
        await flushAllBeforeLeave()
      } finally {
        navigate('/')
      }
    })()
  }, [closeWorldMap, flushAllBeforeLeave, navigate, worldMapOpen])

  // 打开关系大图：打开态由 `WorldMapPage` 接管 `Ctrl/Cmd + Shift + G`（关闭），
  // 本组件只在未打开时响应，避免两个监听同时处理同一次按键。
  useEffect(() => {
    if (!isWriter || worldMapOpen) return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey) return
      if (event.key.toLowerCase() !== 'g') return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      event.preventDefault()
      toggleWorldMap()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isWriter, toggleWorldMap, worldMapOpen])

  // 设置弹窗开关：引导未完成时不得打开（首启只有欢迎页，设置项依赖已落库的
  // 偏好）。打开期间齿轮形变为 ×，再次点击关闭；弹窗自带的遮罩 / Esc / 头部 ×
  // 亦可关闭。
  const handleToggleSettings = useCallback((): void => {
    if (settingsLocked) return
    // 幂等：已挂载后重复置 true 会被 React 直接跳过，不产生额外渲染。
    setSettingsMounted(true)
    setSettingsOpen((open) => !open)
  }, [settingsLocked])

  // 预取：齿轮 hover / 聚焦时提前请求设置 chunk，摊掉首次打开的加载延迟；
  // 预取失败不影响后续打开（`lazy` 会在真正渲染时重试并走自身的错误边界）。
  const preloadSettingsDialog = useCallback((): void => {
    void loadSettingsDialog().catch(() => undefined)
  }, [])

  // 帮助弹窗打开：不受 `settingsLocked` 门控，任何页面始终可用。
  const handleOpenHelp = useCallback((): void => {
    setHelpMounted(true)
    setHelpOpen(true)
  }, [])

  // 帮助 chunk 预取：策略与设置弹窗一致，失败不阻塞真正打开时的重试。
  const preloadHelpDialog = useCallback((): void => {
    void loadHelpDialog().catch(() => undefined)
  }, [])

  // 右栏开关文案：窄窗优先提示不可用；否则随实际显隐切换「显示 / 隐藏」。
  const rightPaneLabel = rightPaneNarrow
    ? t('rightPaneNarrow')
    : rightPaneEffectiveHidden
      ? t('showRightPane')
      : t('hideRightPane')

  return (
    <>
      <header className="titlebar">
        {!isWriter ? (
          <div className="tb-brand">
            <span className="tb-brand-mark" aria-hidden="true">
              <BrandIcon />
            </span>
            <span className="tb-brand-name">{brandName}</span>
          </div>
        ) : null}

        {isWriter ? (
          <IconButton
            variant="ghost"
            className="tb-back"
            label={t('backToBookshelf')}
            onClick={handleBack}
          >
            {/* 静态 Lucide 图标（返回箭头），不做两态形变。 */}
            <MorphIcon
              icon={TITLEBAR_ICONS.back}
              size={16}
              strokeWidth={1.9}
              reducedMotion="always"
            />
          </IconButton>
        ) : null}

        {isWriter ? <span className="tb-brand-name">{brandName}</span> : null}

        {isWriter && !worldMapOpen ? (
          <div className="tb-module-actions">{activityActions}</div>
        ) : null}

        {worldMapOpen ? null : <div className="tb-page-actions">{actions}</div>}

        <div className="tb-spacer" />

        <div className="tb-right-tools">
          {/* 关系大图入口（仅写作页）：点击切换 `?map=1`；打开时高亮，按钮仍可
              再次点击关闭。设置 / 帮助 / 主题在地图打开期间保持可用。
              专属 `.tb-map-toggle`：更强的按压缩放（0.94）+ --dur-fast 过渡；
              图标在关系图谱与 × 之间形变（reducedMotion="user" 跟随系统）。 */}
          {isWriter ? (
            <IconButton
              variant="ghost"
              className={`tb-tool tb-map-toggle${worldMapOpen ? ' is-active' : ''}`}
              label={worldMapOpen ? t('closeWorldMap') : t('worldMap')}
              tooltip={worldMapOpen ? t('closeWorldMap') : t('worldMap')}
              aria-pressed={worldMapOpen}
              onClick={toggleWorldMap}
            >
              <MorphIcon
                icon={worldMapOpen ? TITLEBAR_ICONS.worldMapClose : TITLEBAR_ICONS.worldMap}
                size={16}
                strokeWidth={1.9}
                spring="smooth"
                reducedMotion="user"
              />
            </IconButton>
          ) : null}

          {/* 设置：齿轮点击打开弹窗；打开期间同一按钮形变为 ×，再次点击关闭。
              引导未完成（首启）时禁用——设置项依赖已落库的偏好。 */}
          <IconButton
            variant="ghost"
            className="tb-tool"
            label={settingsOpen ? tCommon('close') : t('settings')}
            tooltip={settingsOpen ? tCommon('close') : t('settings')}
            disabled={settingsLocked}
            onClick={handleToggleSettings}
            onMouseEnter={preloadSettingsDialog}
            onFocus={preloadSettingsDialog}
          >
            {/* 两态形变：齿轮 ↔ ×；reducedMotion="user" 跟随系统减少动效偏好。
                两态结构差异较大，用 smooth 弹簧避免过冲带来的杂乱观感。 */}
            <MorphIcon
              icon={settingsOpen ? TITLEBAR_ICONS.close : TITLEBAR_ICONS.settings}
              size={16}
              strokeWidth={1.9}
              spring="smooth"
              reducedMotion="user"
            />
          </IconButton>

          {/* 右栏面板开关：仅写作页显示（书架 / 欢迎页不存在右栏，避免无效开关）。
              active 高亮 = 右栏实际显示中；图标为 morphicons 形变图标：收起 / 展开时
              在「面板 + 向内箭头」与「面板 + 向外箭头」两态间平滑形变
              （`reducedMotion="user"` 跟随系统减少动效偏好）。
              窄窗（≤1240px）时 CSS 强制隐藏右栏，按钮同步禁用并提示，
              避免按钮高亮而右栏不可见。 */}
          {isWriter ? (
            <IconButton
              variant="ghost"
              className={`tb-tool tb-pane-toggle${!rightPaneEffectiveHidden ? ' is-active' : ''}`}
              label={rightPaneLabel}
              tooltip={rightPaneLabel}
              aria-pressed={!rightPaneEffectiveHidden}
              disabled={rightPaneNarrow}
              onClick={toggleRightPane}
            >
              <MorphIcon
                icon={
                  rightPaneEffectiveHidden
                    ? RIGHT_PANE_MORPH_ICONS.hidden
                    : RIGHT_PANE_MORPH_ICONS.shown
                }
                size={16}
                strokeWidth={1.9}
                reducedMotion="user"
              />
            </IconButton>
          ) : null}

          <ThemeSwitcherPopover />

          {/* 帮助：点击打开帮助弹窗（快捷键 / 关于）。 */}
          <IconButton
            variant="ghost"
            className="tb-tool"
            label={t('help')}
            tooltip={t('help')}
            onClick={handleOpenHelp}
            onMouseEnter={preloadHelpDialog}
            onFocus={preloadHelpDialog}
          >
            {/* 静态 Lucide 图标（问号圆）。 */}
            <MorphIcon
              icon={TITLEBAR_ICONS.help}
              size={16}
              strokeWidth={1.9}
              reducedMotion="always"
            />
          </IconButton>
        </div>
      </header>

      {/* 设置弹窗：portal 挂到 body，置于 #root 之外；状态由标题栏齿轮持有。
          首次打开才挂载（懒加载 chunk 随挂载请求），fallback 用 `null`：本地
          file:// 下加载极快且已有 hover 预取，不做额外占位以免闪一帧骨架。 */}
      {settingsMounted ? (
        <Suspense fallback={null}>
          <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        </Suspense>
      ) : null}

      {/* 帮助弹窗：与设置弹窗同为 portal + 懒加载；首次打开才挂载。 */}
      {helpMounted ? (
        <Suspense fallback={null}>
          <HelpDialog
            open={helpOpen}
            onClose={() => setHelpOpen(false)}
            guideLocked={settingsLocked}
          />
        </Suspense>
      ) : null}
    </>
  )
}
