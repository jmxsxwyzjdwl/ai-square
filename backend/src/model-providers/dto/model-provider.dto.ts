import { ArrayMinSize, IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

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
}
