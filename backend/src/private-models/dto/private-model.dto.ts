import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';

export class CreatePrivateModelDto {
  @IsString()
  @IsNotEmpty({ message: '模型昵称不能为空' })
  @MaxLength(30)
  nickname: string;

  @IsUrl({ require_tld: false }, { message: 'API Base 地址格式不正确' })
  baseUrl: string;

  @IsString()
  @IsNotEmpty({ message: 'API Key 不能为空' })
  apiKey: string;

  @IsString()
  @IsNotEmpty({ message: '模型 ID 不能为空' })
  modelId: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdatePrivateModelDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  nickname?: string;

  @IsOptional()
  @IsUrl({ require_tld: false }, { message: 'API Base 地址格式不正确' })
  baseUrl?: string;

  /** 不传表示不修改 Key */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  apiKey?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  modelId?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}
