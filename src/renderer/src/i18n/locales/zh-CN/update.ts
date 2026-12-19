/**
 * 应用内更新命名空间（`update`）：设置「关于与更新」分区、帮助弹窗紧凑更新条、
 * 状态机文案与错误码文案。
 *
 * 取用约定：`useTranslation('update')` 后点分取用；版本号 / 进度 / 字节数经
 * `{{version}}`、`{{percent}}`、`{{transferred}}` 等插值传入。错误码只映射
 * `src/shared/update.ts` 的 `UpdateErrorCode`，不展示主进程原始错误文本。
 */
const update = {
  section: {
    title: '关于与更新'
  },
  about: {
    version: '当前版本',
    autoCheck: {
      label: '自动检查更新',
      description: '启动后约 10 秒在后台静默检查；关闭后只能手动检查。'
    }
  },
  status: {
    idle: '尚未检查更新',
    checking: '正在检查更新…',
    available: '发现新版本 {{version}}',
    skipped: '已跳过版本 {{version}}',
    downloading: '正在下载更新…',
    downloaded: '新版本已下载',
    upToDate: '当前已是最新版本',
    error: '更新失败',
    unsupported: '当前构建不支持应用内更新'
  },
  description: {
    idle: '从 GitHub Releases 检查是否有新版本。',
    checking: '正在连接更新服务器，请稍候…',
    available: '下载完成后可选择立即重启安装。',
    skipped: '该版本不再提示；可随时取消跳过。',
    downloading: '下载过程中请保持网络连接。',
    downloaded: '重启应用即可完成安装。',
    upToDate: '已安装最新版本，无需更新。',
    unsupported: '开发版或缺少更新配置的构建无法自动更新，可打开发布页手动下载。'
  },
  actions: {
    check: '检查更新',
    checking: '正在检查…',
    download: '下载更新',
    downloading: '正在下载…',
    install: '重启并安装',
    skip: '跳过此版本',
    clearSkip: '取消跳过',
    releasePage: '打开发布页',
    retry: '重试'
  },
  progress: {
    label: '下载进度',
    detail: '{{percent}}% · {{transferred}} / {{total}}',
    speed: '{{speed}}/s'
  },
  notes: {
    label: '发布说明'
  },
  installConfirm: {
    title: '安装更新',
    message: '应用将退出并重新启动以完成安装。请先保存当前内容。',
    action: '重启并安装'
  },
  errors: {
    network: '网络连接失败，请检查网络后重试。',
    http: '更新服务器返回错误，请稍后重试。',
    notFound: '未找到更新文件（latest.yml 缺失），请到发布页手动下载。',
    checksum: '更新包校验失败，请重新下载。',
    signature: '安装包签名校验失败，已中止安装。',
    disk: '磁盘空间不足或没有写入权限，请清理后重试。',
    unknown: '更新过程发生未知错误，请重试。'
  }
}

export default update
