import { IsArray, IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SendChatDto {
  @IsString()
  @IsNotEmpty({ message: '消息内容不能为空' })
  @MaxLength(8000)
  content: string;

  /** @全部AI：房间内所有已启用 AI 依次回复 */
  @IsOptional()
  @IsBoolean()
  mentionAll?: boolean;

  /** 被 @ 的 AI 展示名列表（前端解析后提交结构化 payload） */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mentions?: string[];
}
