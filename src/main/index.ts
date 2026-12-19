import { app, BrowserWindow, dialog, Menu } from 'electron'
import { configureAppPaths } from './appPaths'
import { getDb, shutdownDatabase } from './database'
import { runDiagnostics } from './database/diagnostics'
import { registerIpc } from './ipc'
import { configureLogger, getLogFilePath, logger } from './logger'
import { startMcpBridge, stopMcpBridge } from './mcp'
import { cleanupLegacyOneDriveClientId } from './onedrive/clientIdCleanup'
import { registerResizeSnap } from './resizeSnap'
import { applyThemeSource, readInitialThemeId } from './theme'
import { AUTO_UPDATE_CHECK_DELAY_MS, initUpdater, runAutoUpdateCheck } from './updater'
import { createMainWindow } from './window'

// 必须在 app ready 之前、且早于任何 app.getPath('userData') / getDb() 调用
configureAppPaths()

/**
 * 单实例锁：必须在 app ready 之前获取，并早于日志 / 数据库 / 窗口初始化。
 *
 * 未拿到锁的实例直接退出，不初始化日志、不打开数据库、不创建窗口，
 * 避免两个实例并发写同一个 SQLite 文件。
 */
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  startApplication()
}

/** 启动日志、数据库、窗口与生命周期监听（仅持有单实例锁的进程执行）。 */
function startApplication(): void {
  // 日志系统：须在 configureAppPaths() 之后（固定 userData）、getDb() 之前初始化。
  // 同时注册崩溃 / 未捕获异常捕获与主进程→渲染进程的转发桥。
  configureLogger()

  /** 入口模块日志 scope。 */
  const log = logger.scope('app')

  // 第二实例启动时聚焦现有主窗口；最小化则先还原。
  app.on('second-instance', () => {
    const [mainWindow] = BrowserWindow.getAllWindows()
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
    log.info('第二实例已聚焦现有主窗口')
  })

  app.whenReady().then(() => {
    // 启动初始化整体兜底：数据库 / IPC / 建窗任一步失败都不能留下「无窗口但仍持有
    // 单实例锁」的半死进程（用户再次启动会被 second-instance 吞掉）。失败时弹框告知
    // 日志位置并主动退出，释放单实例锁，让用户可以修复后重试。
    try {
      log.info('app ready', {
        version: app.getVersion(),
        packaged: app.isPackaged,
        platform: process.platform
      })

      // 自绘标题栏：移除系统应用菜单栏
      Menu.setApplicationMenu(null)

      // 初始化数据库（触发建表与迁移）并注册 IPC。迁移失败会从这里抛出。
      getDb()

      // 主题 → DWM 材质明暗：必须在建窗前应用，保证首帧窗口材质即与持久化主题一致。
      // 仅 Windows 写入 nativeTheme.themeSource；读取 / 应用异常均已在内部降级，不阻断启动。
      applyThemeSource(readInitialThemeId())

      // 一次性清理已下线的自定义 clientId；失败只记日志，不阻断启动。
      cleanupLegacyOneDriveClientId()

      // 数据健康自检：在数据库就绪（含 foreign_keys=ON）之后、窗口创建之前同步执行一次。
      // 结果存主进程内存，供渲染层经 `diagnostics:get` 拉取——此时序保证渲染层挂载时
      // 报告必然已就绪（getDb() 同步且早于 createMainWindow()），无竞态。
      const diagnosticsReport = runDiagnostics()

      registerIpc(diagnosticsReport)
      log.info('IPC 注册完成')

      // 应用内更新：配置 autoUpdater / 接线事件 / 读取跳过版本。仅打包态且存在
      // resources/app-update.yml 时 supported，开发态与缺配置时所有操作安全空转。
      initUpdater()

      const mainWindow = createMainWindow()
      // 注册宽度磁吸监听（默认不启用，由书籍页 IPC 开启）
      registerResizeSnap(mainWindow)

      // MCP 本地桥接：按设置 mcp:enabled 启停（默认关闭），未设置时以 --mcp-bridge / 环境变量兜底；
      // 启动失败只记日志不阻断应用启动。
      void startMcpBridge()

      // 首屏就绪后延迟 10s 静默检查；受 update:autoCheck 控制，失败仅落日志。
      mainWindow.once('ready-to-show', () => {
        setTimeout(() => {
          void runAutoUpdateCheck()
        }, AUTO_UPDATE_CHECK_DELAY_MS)
      })

      app.on('activate', () => {
        // macOS：点击 Dock 图标且无窗口时重建
        if (BrowserWindow.getAllWindows().length === 0) {
          log.info('activate 且无窗口，重建主窗口')
          registerResizeSnap(createMainWindow())
        }
      })
    } catch (error) {
      log.error('启动初始化失败（数据库 / IPC / 窗口）', error)
      dialog.showErrorBox(
        '数据库初始化失败',
        `Writer's Forge 启动失败，详细日志：\n${getLogFilePath()}\n\n应用将退出，请修复后重试。`
      )
      app.quit()
    }
  })

  app.on('window-all-closed', () => {
    // macOS 之外的平台关闭全部窗口即退出
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })

  app.on('before-quit', () => {
    // 此时窗口的 close 拦截尚未执行（渲染层 flush 未完成），不可关库。
    log.info('before-quit，等待窗口关闭与渲染层 flush')
  })

  let quitCleanupStarted = false
  let quitCleanupDone = false
  app.on('will-quit', (event) => {
    // will-quit 在所有窗口关闭之后触发，此时渲染层 flush 已完成；先异步停止章节搜索 worker
    // （持有只读库连接）再关闭数据库。清理完成前阻止退出，完成后重新 quit 由守卫放行。
    if (quitCleanupDone) return
    event.preventDefault()
    if (quitCleanupStarted) return
    quitCleanupStarted = true
    log.info('will-quit，停止 MCP 桥接与搜索 worker 并关闭数据库')
    void (async () => {
      try {
        await stopMcpBridge()
      } catch (error) {
        log.error('will-quit 停止 MCP 桥接失败', error)
      }
      try {
        await shutdownDatabase()
      } catch (error) {
        log.error('will-quit 关闭数据库失败', error)
      } finally {
        quitCleanupDone = true
        app.quit()
      }
    })()
  })
}
