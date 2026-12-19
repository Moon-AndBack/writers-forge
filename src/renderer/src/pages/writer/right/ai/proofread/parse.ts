/**
 * 模型输出解析（渲染层重导出）。
 *
 * 解析 / 校验 / 去重 / 排序已迁至 `src/shared/ai/proofread/parse.ts`（主进程校对服务共用），
 * 本文件保持既有导入路径不变。
 */

export {
  ProofreadParseError,
  countOccurrences,
  defaultCheckedIds,
  parseSegmentIssues
} from '../../../../../../../shared/ai/proofread/parse'
