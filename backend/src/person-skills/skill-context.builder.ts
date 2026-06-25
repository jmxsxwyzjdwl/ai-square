import { Injectable } from '@nestjs/common';
import { PersonSkill } from '@prisma/client';
import { estimateTokens } from '../common/token.util';
import { PersonSkillSection, PersonSkillSectionsDoc } from './person-skill.types';

export const SKILL_TOKEN_BUDGET = 3000;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s，。！？、；：""''（）【】《》\[\],.!?;:'"()\-]+/)
    .filter(Boolean);
}

function scoreSection(section: PersonSkillSection, userMessage: string): number {
  let score = 0;
  const text = userMessage.toLowerCase();
  for (const kw of section.keywords) {
    if (text.includes(kw.toLowerCase())) score += 2;
  }
  for (const word of tokenize(userMessage)) {
    if (word.length >= 2 && section.content.includes(word)) score += 0.5;
  }
  return score - section.priority * 0.1;
}

function pickSections(doc: PersonSkillSectionsDoc, userMessage: string): PersonSkillSection[] {
  const ranked = doc.sections
    .map((s) => ({ s, score: scoreSection(s, userMessage) }))
    .sort((a, b) => b.score - a.score);

  const top = ranked.filter((r) => r.score > 0).slice(0, 2).map((r) => r.s);
  if (top.length > 0) return top;

  const byId = new Map(doc.sections.map((s) => [s.id, s]));
  return [byId.get('speech_style'), byId.get('boundaries')].filter(
    (s): s is PersonSkillSection => !!s,
  );
}

function truncateToBudget(text: string, budget: number): string {
  if (estimateTokens(text) <= budget) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (estimateTokens(text.slice(0, mid)) <= budget) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo);
}

@Injectable()
export class SkillContextBuilder {
  build(skill: PersonSkill, userMessage: string, budget = SKILL_TOKEN_BUDGET): string {
    const doc = skill.sectionsJson as unknown as PersonSkillSectionsDoc;
    const sections = pickSections(doc, userMessage);

    const parts: string[] = [];
    parts.push('【人物核心设定】');
    parts.push(skill.summaryContent);

    for (const section of sections) {
      parts.push(`\n【补充细节 · ${section.title}】`);
      parts.push(section.content);
    }

    parts.push(`\n【扮演须知】`);
    parts.push(
      `你正在 AI 扮演「${skill.subjectName}」，非本人真实发言。保持人设一致，不要跳出角色，不要声称自己是真实历史人物。`,
    );

    let result = parts.join('\n');
    if (estimateTokens(result) > budget) {
      const overhead = estimateTokens(
        parts.filter((_, i) => i === 0 || i === parts.length - 2 || i === parts.length - 1).join('\n'),
      );
      const sectionBudget = Math.max(200, budget - overhead - estimateTokens(skill.summaryContent));
      const trimmedSections = sections.map((s) => ({
        ...s,
        content: truncateToBudget(s.content, Math.floor(sectionBudget / Math.max(sections.length, 1))),
      }));
      const rebuilt: string[] = ['【人物核心设定】', skill.summaryContent];
      for (const section of trimmedSections) {
        rebuilt.push(`\n【补充细节 · ${section.title}】`);
        rebuilt.push(section.content);
      }
      rebuilt.push('\n【扮演须知】');
      rebuilt.push(
        `你正在 AI 扮演「${skill.subjectName}」，非本人真实发言。保持人设一致，不要跳出角色，不要声称自己是真实历史人物。`,
      );
      result = rebuilt.join('\n');
      if (estimateTokens(result) > budget) {
        result = truncateToBudget(result, budget);
      }
    }

    return result;
  }
}
