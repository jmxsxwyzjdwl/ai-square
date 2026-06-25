export interface PersonSkillSection {
  id: 'identity' | 'speech_style' | 'values' | 'knowledge' | 'boundaries' | 'examples';
  title: string;
  keywords: string[];
  content: string;
  priority: number;
}

export interface PersonSkillSectionsDoc {
  version: 1;
  sections: PersonSkillSection[];
}

export interface PersonSkillMeta {
  pipeline: 'huashu-nvwa';
  pipelineVersion: string;
  modelUsed: string;
  providerId?: string;
  estimatedTokens?: { summary: number; full: number; sections: number };
  locale?: string;
  disclaimer: 'AI 扮演，非本人发言';
}

export const REQUIRED_SECTION_IDS: PersonSkillSection['id'][] = [
  'identity',
  'speech_style',
  'values',
  'knowledge',
  'boundaries',
  'examples',
];
