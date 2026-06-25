import { BadRequestException } from '@nestjs/common';
import {
  PersonSkillSection,
  PersonSkillSectionsDoc,
  REQUIRED_SECTION_IDS,
} from './person-skill.types';

const VALID_IDS = new Set<string>(REQUIRED_SECTION_IDS);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseSection(raw: unknown): PersonSkillSection {
  if (!isRecord(raw)) throw new BadRequestException('section 格式无效');
  const id = raw.id;
  const title = raw.title;
  const content = raw.content;
  const keywords = raw.keywords;
  const priority = raw.priority;

  if (typeof id !== 'string' || !VALID_IDS.has(id)) {
    throw new BadRequestException(`section id 无效：${String(id)}`);
  }
  if (typeof title !== 'string' || !title.trim()) {
    throw new BadRequestException('section title 不能为空');
  }
  if (typeof content !== 'string' || !content.trim()) {
    throw new BadRequestException('section content 不能为空');
  }
  if (!Array.isArray(keywords) || keywords.length === 0 || !keywords.every((k) => typeof k === 'string' && k.trim())) {
    throw new BadRequestException('section keywords 必须为非空字符串数组');
  }
  if (typeof priority !== 'number' || !Number.isFinite(priority)) {
    throw new BadRequestException('section priority 必须为数字');
  }

  return {
    id: id as PersonSkillSection['id'],
    title: title.trim(),
    keywords: keywords.map((k) => k.trim()),
    content: content.trim(),
    priority,
  };
}

export function validateSectionsJson(input: unknown): PersonSkillSectionsDoc {
  if (!isRecord(input)) throw new BadRequestException('sectionsJson 格式无效');
  if (input.version !== 1) throw new BadRequestException('sectionsJson version 必须为 1');
  if (!Array.isArray(input.sections)) throw new BadRequestException('sections 必须为数组');

  const sections = input.sections.map(parseSection);
  if (sections.length < 4) {
    throw new BadRequestException('sections 至少需要 4 段');
  }

  const ids = new Set(sections.map((s) => s.id));
  for (const required of REQUIRED_SECTION_IDS) {
    if (!ids.has(required)) {
      throw new BadRequestException(`缺少必需 section：${required}`);
    }
  }

  return { version: 1, sections };
}

function extractJson(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

export function parsePass2Response(text: string): { summary: string; sectionsDoc: PersonSkillSectionsDoc } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJson(text));
  } catch {
    throw new BadRequestException('Pass-2 响应不是有效 JSON');
  }

  if (!isRecord(parsed) || typeof parsed.summary !== 'string') {
    throw new BadRequestException('Pass-2 响应缺少 summary 字段');
  }

  const summary = parsed.summary.trim();
  if (summary.length < 400) {
    throw new BadRequestException('summary 过短（至少 400 字）');
  }

  const sectionsDoc = validateSectionsJson({ version: 1, sections: parsed.sections });
  const finalSummary = summary.length > 2500 ? summary.slice(0, 2500) : summary;

  return { summary: finalSummary, sectionsDoc };
}
