/**
 * 校对提示词（渲染层重导出）。
 *
 * 提示词构造与分段消息组装已迁至 `src/shared/ai/proofread/prompt.ts`（主进程校对服务共用），
 * 本文件保持既有导入路径不变。
 */

export {
  buildProofreadMessages,
  buildProofreadSystemPrompt,
  buildProofreadUserPrompt
} from '../../../../../../../shared/ai/proofread/prompt'
