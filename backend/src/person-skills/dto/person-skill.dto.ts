import { IsOptional, IsString } from 'class-validator';

export class PersonSkillQueryDto {
  @IsOptional()
  @IsString()
  includeFull?: string;
}
