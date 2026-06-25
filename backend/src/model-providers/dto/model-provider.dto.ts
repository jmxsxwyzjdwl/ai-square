import { ArrayMinSize, IsArray, IsBoolean, IsInt, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateModelProviderDto {
  @IsString()
  @IsNotEmpty({ message: '厂商名称不能为空' })
  @MaxLength(40)
  vendorName: string;

  @IsString()
  @IsNotEmpty({ message: 'API Base URL 不能为空' })
  apiBaseUrl: string;

  @IsString()
  @IsNotEmpty({ message: 'API Key 不能为空' })
  apiKey: string;

  @IsArray()
  @ArrayMinSize(1, { message: '至少添加一个模型' })
  @IsString({ each: true })
  modelIds: string[];

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  // ===== 模型参数 =====
  @IsOptional() @IsNumber() @Min(0) @Max(2)
  temperature?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(1)
  topP?: number;

  @IsOptional() @IsInt() @Min(1)
  topK?: number;

  @IsOptional() @IsInt() @Min(1)
  maxTokens?: number;

  @IsOptional() @IsNumber() @Min(-2) @Max(2)
  frequencyPenalty?: number;

  @IsOptional() @IsNumber() @Min(-2) @Max(2)
  presencePenalty?: number;

  @IsOptional()
  @IsObject()
  customParams?: Record<string, unknown>;
}

export class UpdateModelProviderDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  vendorName?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  apiBaseUrl?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: '至少保留一个模型' })
  @IsString({ each: true })
  modelIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  // ===== 模型参数（均可置 null 恢复默认）=====
  @IsOptional() @IsNumber() @Min(0) @Max(2)
  temperature?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(1)
  topP?: number;

  @IsOptional() @IsInt() @Min(1)
  topK?: number;

  @IsOptional() @IsInt() @Min(1)
  maxTokens?: number;

  @IsOptional() @IsNumber() @Min(-2) @Max(2)
  frequencyPenalty?: number;

  @IsOptional() @IsNumber() @Min(-2) @Max(2)
  presencePenalty?: number;

  @IsOptional()
  @IsObject()
  customParams?: Record<string, unknown>;
}

/** 测试连接请求 */
export class TestConnectionDto {
  @IsString()
  @IsNotEmpty()
  apiBaseUrl: string;

  @IsString()
  @IsNotEmpty()
  apiKey: string;

  @IsString()
  @IsNotEmpty()
  modelId: string;
}
