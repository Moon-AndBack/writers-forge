/**
 * 本地备份任务互斥（主进程单实例内）。
 *
 * 覆盖「立即备份 / 恢复 / 整库导出 / OneDrive 备份」四类会长时间占用数据库的操作：
 * - 同一时刻只允许一个任务；
 * - 创建 / OneDrive 备份与恢复必须互斥，避免恢复替换数据库时仍有快照在写；
 * - 导出与恢复 / OneDrive 备份互斥，避免数据库关闭或替换期间导出。
 */

export type BackupJobKind = 'create' | 'restore' | 'export' | 'onedrive'

let activeJob: BackupJobKind | null = null

/** 是否有本地备份任务进行中。 */
export function isBackupJobRunning(): boolean {
  return activeJob !== null
}

/** 是否有恢复任务进行中。 */
export function isRestoreRunning(): boolean {
  return activeJob === 'restore'
}

/** 尝试占用任务槽位；已有任务时返回 false。 */
export function tryStartBackupJob(kind: BackupJobKind): boolean {
  if (activeJob !== null) return false
  activeJob = kind
  return true
}

/** 释放任务槽位（必须放在 finally）。 */
export function finishBackupJob(): void {
  activeJob = null
}
