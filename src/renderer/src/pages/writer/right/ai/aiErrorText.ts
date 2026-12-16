/**
 * AI 错误码 → 文案 key 映射（`ai` ns，单一真源见 `lib/aiErrorKeys.ts`）。
 *
 * 独立成模块的原因：`ChatMessage.tsx` 只导出组件，若同时导出常量会触发
 * react-refresh 的 `only-export-components` 告警；而 AI 面板（模型拉取失败 /
 * 快捷结果失败）与消息气泡需要共用同一张表，保证同一错误在两处措辞一致。
 */
export { AI_ERROR_KEYS as AI_ERROR_TEXT_KEYS } from '../../../../lib/aiErrorKeys'
