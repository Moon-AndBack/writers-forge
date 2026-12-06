/**
 * 教学书籍种子数据（首启唯一书籍「Writer's Forge · 使用指南」）：**聚合入口**。
 *
 * 实现按职责拆分为 `seedGuideBook/` 子模块（保持单文件 ≤500 行，§3）：
 * - `seedGuideBook/volumes.ts`：卷序 + 书籍元信息（各卷正文按功能分文件）；
 * - `seedGuideBook/volumesStart.ts`：卷一「开始使用」（首启笔名、书架、书籍增删改）；
 * - `seedGuideBook/volumesChapters.ts`：卷二「章节写作」（卷章组织、正文、排序、回收站等）；
 * - `seedGuideBook/volumesOutline.ts`：卷三「大纲」（条目、卷纲、查找替换、回收站）；
 * - `seedGuideBook/volumesStory.ts`：卷四「剧情与时间线」（剧情线、场景、时间线）；
 * - `seedGuideBook/volumesEntities.ts`：卷五前半（五域总览、卡片、关系、角色图、架构图）；
 *   `volumesWorldGraph.ts` 为其中「全书关系大图」章，`volumesSubtypes.ts` 为子类 / 境界 / 登场位置三章；
 * - `seedGuideBook/volumesThreads.ts`：卷六「伏笔与灵感」；
 * - `seedGuideBook/volumesAi.ts`：卷七「AI 助手」（校对章见 `volumesAiProofread.ts`）；
 * - `seedGuideBook/volumesInterface.ts`：卷八「界面与外观」；
 * - `seedGuideBook/volumesBackup.ts`：卷九「备份」；
 * - `seedGuideBook/volumesSettings.ts`：卷十「设置与快捷键」；
 * - `seedGuideBook/outline.ts`：大纲域载体（分组 + 条目 + 独立条目，正文整条内联）；
 * - `seedGuideBook/plot.ts`：剧情域载体（2 剧情线 × 各 3 场景；场景 `entityKeys` 只作历史连接回填）；
 * - `seedGuideBook/threads.ts`：伏笔 / 灵感示范数据（锚点以「位置 + 关键字」声明，播种时解析）。
 *
 * 本文件仅做 re-export，保持既有导入路径（`./seedGuideBook`）与导出面稳定。
 *
 * ⚠️ 维护约定（AGENTS §7.5 教学书籍种子维护）：**新增任何功能或做出不兼容变更
 * （数据结构变更、交互破坏性改动，如按钮位置 / 快捷键 / 流程变化）时，必须同步
 * 修改 `seedGuideBook/` 下的教学数据**，保证首次启动的教学书始终反映当前功能集，
 * 且教学文案与实际交互（按钮、快捷键、范围、默认值）逐条一致。
 * 教学书正文**不使用表格块**（属教学取舍：正文改用列表与段落表达；表格块仅大纲条目可用）。
 */

export { GUIDE_BOOK, GUIDE_VOLUMES } from './seedGuideBook/volumes'
export { GUIDE_OUTLINE, GUIDE_OUTLINE_STANDALONE } from './seedGuideBook/outline'
export type { SeedOutlineEntry, SeedOutlineGroup } from './seedGuideBook/outline'
export { GUIDE_PLOT_LINES } from './seedGuideBook/plot'
export type { SeedPlotLine, SeedPlotScene } from './seedGuideBook/plot'
export { GUIDE_FORESHADOWS, GUIDE_INSPIRATIONS } from './seedGuideBook/threads'
export type {
  SeedForeshadowBodyAnchor,
  SeedForeshadowOutlineAnchor,
  SeedGuideForeshadow,
  SeedGuideInspiration
} from './seedGuideBook/threads'
