import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export class CreateAiRoleDto {
  @IsString()
  @IsNotEmpty({ message: '角色名称不能为空' })
  @MaxLength(40)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  avatar?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsString()
  @IsNotEmpty({ message: '请选择模型供应商' })
  providerId: string;

  @IsString()
  @IsNotEmpty({ message: '请选择模型' })
  modelId: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  systemPrompt?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateAiRoleDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  avatar?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  providerId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  modelId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  systemPrompt?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class BindPersonSkillDto {
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @IsNotEmpty()
  personSkillId: string | null;
}
