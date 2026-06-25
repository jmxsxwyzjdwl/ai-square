import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class DistillOptionsDto {
  @IsOptional()
  @IsIn(['zh-CN', 'en-US'])
  locale?: 'zh-CN' | 'en-US';

  @IsOptional()
  @IsIn(['standard', 'deep'])
  depth?: 'standard' | 'deep';
}

export class DistillPersonSkillDto {
  @IsString()
  @IsNotEmpty({ message: '人物名称不能为空' })
  @MaxLength(80)
  subjectName: string;

  @IsOptional()
  @IsString()
  targetRoleId?: string;

  @IsOptional()
  @IsString()
  providerId?: string;

  @IsOptional()
  @IsString()
  modelId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => DistillOptionsDto)
  options?: DistillOptionsDto;
}
