/**
 * 机翻占位 · 待校
 * 本文件英文译文由机器翻译生成，尚未人工校对；如见生硬 / 歧义，以 zh-CN 为准。
 */
import type { ZhCNResources } from '../zh-CN'

const update = {
  section: {
    title: 'About & updates'
  },
  about: {
    version: 'Current version',
    autoCheck: {
      label: 'Check for updates automatically',
      description:
        'Checks silently in the background about 10 seconds after launch. When off, only manual checks are available.'
    }
  },
  status: {
    idle: 'Not checked yet',
    checking: 'Checking for updates…',
    available: 'New version {{version}} available',
    skipped: 'Version {{version}} skipped',
    downloading: 'Downloading update…',
    downloaded: 'Update downloaded',
    upToDate: 'You are up to date',
    error: 'Update failed',
    unsupported: 'In-app updates are unavailable in this build'
  },
  description: {
    idle: 'Check GitHub Releases for a newer version.',
    checking: 'Contacting the update server, please wait…',
    available: 'You can restart to install after the download finishes.',
    skipped: 'This version will not be offered again until you clear the skip.',
    downloading: 'Keep the network connection active during the download.',
    downloaded: 'Restart the app to finish installing.',
    upToDate: 'The latest version is already installed.',
    unsupported:
      'Development builds or builds without update configuration cannot update in-app. Open the releases page to download manually.'
  },
  actions: {
    check: 'Check for updates',
    checking: 'Checking…',
    download: 'Download update',
    downloading: 'Downloading…',
    install: 'Restart & install',
    skip: 'Skip this version',
    clearSkip: 'Clear skip',
    releasePage: 'Open releases page',
    retry: 'Retry'
  },
  progress: {
    label: 'Download progress',
    detail: '{{percent}}% · {{transferred}} / {{total}}',
    speed: '{{speed}}/s'
  },
  notes: {
    label: 'Release notes'
  },
  installConfirm: {
    title: 'Install update',
    message: 'The app will quit and restart to finish installing. Save your current work first.',
    action: 'Restart & install'
  },
  errors: {
    network: 'Network connection failed. Check your network and try again.',
    http: 'The update server returned an error. Please try again later.',
    notFound: 'The update file (latest.yml) was not found. Download it from the releases page.',
    checksum: 'The update package failed verification. Please download it again.',
    signature: 'The installer signature check failed. Installation was stopped.',
    disk: 'Not enough disk space or no write permission. Free up space and try again.',
    unknown: 'An unknown update error occurred. Please try again.'
  }
} satisfies ZhCNResources['update']

export default update
