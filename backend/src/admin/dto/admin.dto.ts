import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** 套餐编辑（仅允许改价格 / 折扣 / 额度，三档固定不可增删） */
export class UpdatePlanDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  monthlyPriceCents?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  yearlyPriceCents?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  yearlyDiscountPct?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  normalQuota?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  advancedQuota?: number;
}

export class CreatePlatformModelDto {
  @IsString()
  @IsNotEmpty({ message: '展示名称不能为空' })
  @MaxLength(40)
  displayName: string;

  @IsString()
  @IsNotEmpty({ message: '模型唯一标识不能为空' })
  modelKey: string;

  @IsIn(['OPENAI_COMPATIBLE', 'ANTHROPIC', 'CUSTOM_TEMPLATE'])
  provider: 'OPENAI_COMPATIBLE' | 'ANTHROPIC' | 'CUSTOM_TEMPLATE';

  @IsIn(['NORMAL', 'ADVANCED'])
  tier: 'NORMAL' | 'ADVANCED';

  @IsUrl({ require_tld: false }, { message: 'API 请求地址格式不正确' })
  apiBaseUrl: string;

  @IsString()
  @IsNotEmpty({ message: '平台托管 API Key 不能为空' })
  apiKey: string;

  @IsOptional()
  @IsObject()
  headersTemplate?: Record<string, string>;

  @IsOptional()
  @IsObject()
  bodyTemplate?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  iconUrl?: string;

  @IsOptional()
  @IsInt()
  sortWeight?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdatePlatformModelDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  displayName?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  modelKey?: string;

  @IsOptional()
  @IsIn(['OPENAI_COMPATIBLE', 'ANTHROPIC', 'CUSTOM_TEMPLATE'])
  provider?: 'OPENAI_COMPATIBLE' | 'ANTHROPIC' | 'CUSTOM_TEMPLATE';

  @IsOptional()
  @IsIn(['NORMAL', 'ADVANCED'])
  tier?: 'NORMAL' | 'ADVANCED';

  @IsOptional()
  @IsUrl({ require_tld: false })
  apiBaseUrl?: string;

  /** 不传表示不修改 Key */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  apiKey?: string;

  @IsOptional()
  @IsObject()
  headersTemplate?: Record<string, string>;

  @IsOptional()
  @IsObject()
  bodyTemplate?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  iconUrl?: string;

  @IsOptional()
  @IsInt()
  sortWeight?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}
