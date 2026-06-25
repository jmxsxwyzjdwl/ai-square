import { ChatMessage } from '../../adapters/adapter.types';

export function buildPass1Messages(params: {
  subjectName: string;
  locale?: string;
  depth?: string;
}): ChatMessage[] {
  const locale = params.locale ?? 'zh-CN';
  const depth = params.depth ?? 'standard';
  const system = `你是「华术女娲」人物 Skill 蒸馏器。根据用户给定的人物名称，生成一份可用于 AI 角色扮演的人物 Skill 文档（Markdown）。

要求：
1. 基于公开可查的人物信息：身份背景、语言风格、价值观、擅长领域、知识边界。
2. 文风分析要具体：句式、常用词、修辞、口头禅、典型论证方式。
3. 明确「不会做什么 / 不宜回答什么」。
4. 包含 2～3 段「若用户问 X，应如何回答」的范例（融入正文，不要单独 JSON）。
5. 不要声称文档作者见过本人；注明这是 AI 扮演参考。
6. 输出纯 Markdown，不要输出 JSON 或代码块包裹的全文。

locale=${locale}，depth=${depth}。`;

  const user = `请为以下人物蒸馏 Person Skill：

人物名称：${params.subjectName}`;

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

export function buildPass2Messages(fullContent: string): ChatMessage[] {
  const truncated =
    fullContent.length > 12000
      ? `${fullContent.slice(0, 12000)}\n\n（上文已截断，请基于已有内容压缩）`
      : fullContent;

  const system = `你是 Skill 压缩器。根据完整人物 Skill 文档，输出严格 JSON（不要 markdown 代码块，不要额外说明）。

Schema：
{
  "summary": "string，800-1200 中文字，涵盖身份、说话方式、核心价值观、禁忌，可直接作为 system 人设",
  "sections": [
    {
      "id": "identity" | "speech_style" | "values" | "knowledge" | "boundaries" | "examples",
      "title": "string",
      "keywords": ["string", ...],
      "content": "string，200-600 字",
      "priority": number
    }
  ]
}

sections 必须包含全部 6 个 id。keywords 为中文检索词，至少 3 个。`;

  return [
    { role: 'system', content: system },
    { role: 'user', content: truncated },
  ];
}
