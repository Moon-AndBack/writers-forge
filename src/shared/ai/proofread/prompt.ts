import type { ProofreadStrength, Segment } from './types'

/**
 * 校对提示词（模型侧文案，不走 i18n；跨层共享）。
 *
 * 输出约束：
 * - 只返回一个 JSON 对象，不包 Markdown 围栏、不写解释；
 * - `paragraph` 用本次 user 消息里的「本地段号」（从 0 开始），由 parse.ts 映射回全局段号；
 * - `original` 必须逐字复制，且不能跨段 / 含换行；
 * - `replacement` 为空串表示删除（标点冗余等场景）。
 */

/** 提示词消息的最小结构（与主进程 `AiChatMessage` 结构兼容，避免共享层依赖 preload / main）。 */
export interface ProofreadPromptMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

const SCHEMA_DOC = `返回 JSON 的固定结构：
{"issues":[{"paragraph":0,"original":"原文片段","replacement":"修改后文本","type":"typo","reason":"简短理由","severity":"medium"}]}

字段说明：
- paragraph：整数，对应下方段列表的段号（从 0 开始）；
- original：必须逐字复制该段中的原文，不得改写、不得跨段、不得包含换行，不超过 2000 字符；
- replacement：修改后的文本，不得与 original 相同、不得包含换行，不超过 2000 字符；删除冗余内容时用空字符串；
- type：只写以下一个值：typo=错别字，punctuation=标点，grammar=语病，wording=措辞或语序，other=其他；
- reason：不超过 50 字的简短说明；
- severity：只写以下一个值：high=影响理解，medium=明显不规范，low=可改可不改。
没有问题时返回 {"issues":[]}。`

const COMMON_RULES = `你是中文写作校对助手。请只检查下方给出的段落，不要检查段外内容。
严格要求：
1. 只返回一个合法 JSON 对象，禁止输出 Markdown 代码块、解释、前后缀文字；
2. 每条建议的 original 必须逐字出现在对应段落中，且在该段内只出现一次；无法保证唯一时不要报该条；
3. 不要合并相邻的两处修改，不要提出需要重写整段的建议；
4. original 与 replacement 各不超过 2000 字符；replacement 不得与 original 相同，不得包含换行；
5. 每段最多 20 条建议；不确定的内容不要报；
6. 保留作者的语气与信息，不要增删事实、人物、情节。`

/** 两档强度：保守只报硬错误；通顺允许在不改信息的前提下调整表达。 */
function strengthRules(strength: ProofreadStrength): string {
  if (strength === 'conservative') {
    return `本次为「保守校对」：只报错别字、标点误用、明显的语法错误（成分残缺、搭配不当、语序错误）。
不要因为风格偏好、口语表达、修辞或可改可不改的措辞而报错；不确定是否错误时不要报。`
  }
  return `本次为「通顺校对」：在保守校对的基础上，允许指出语序不顺、搭配生硬、重复啰嗦、指代不清等表达问题。
可以调整语序与词语搭配，但不得改变原文信息、事实、人物关系与情节；不要做整段重写。`
}

/** system：角色 + 强度 + schema。 */
export function buildProofreadSystemPrompt(strength: ProofreadStrength): string {
  return `${COMMON_RULES}\n\n${strengthRules(strength)}\n\n${SCHEMA_DOC}`
}

/** user：本地段号 + 段落文本（`0. 段落` 格式）。 */
export function buildProofreadUserPrompt(segment: Segment): string {
  const lines = segment.paragraphs.map(
    (paragraph, localIndex) => `${localIndex}. ${paragraph.text}`
  )
  return `请校对以下段落（段号从 0 开始，段号只用于本消息）：\n\n${lines.join('\n\n')}`
}

/** 组装单段请求消息（system + user）。 */
export function buildProofreadMessages(
  strength: ProofreadStrength,
  segment: Segment
): ProofreadPromptMessage[] {
  return [
    { role: 'system', content: buildProofreadSystemPrompt(strength) },
    { role: 'user', content: buildProofreadUserPrompt(segment) }
  ]
}
