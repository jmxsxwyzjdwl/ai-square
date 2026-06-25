import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateRoomMemberDto {
  @IsIn(['PLATFORM_AI', 'PRIVATE_AI', 'AI_ROLE'], { message: '成员类型不合法' })
  memberType: 'PLATFORM_AI' | 'PRIVATE_AI' | 'AI_ROLE';

  @IsString()
  @IsNotEmpty()
  memberId: string;
}

export class CreateRoomDto {
  @IsString()
  @IsNotEmpty({ message: '房间名不能为空' })
  @MaxLength(40)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsOptional()
  @IsIn(['ROLE', 'EXPERT'], { message: '群类型不合法' })
  groupType?: 'ROLE' | 'EXPERT';

  @IsOptional()
  @IsIn(['SMART', 'ROUND_ROBIN', 'ALL'], { message: '发言方式不合法' })
  speechMode?: 'SMART' | 'ROUND_ROBIN' | 'ALL';

  @IsOptional()
  @IsString()
  workflowTemplateId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateRoomMemberDto)
  members?: CreateRoomMemberDto[];
}

export class UpdateRoomDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: '房间名不能为空' })
  @MaxLength(40)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsOptional()
  @IsIn(['SMART', 'ROUND_ROBIN', 'ALL'], { message: '发言方式不合法' })
  speechMode?: 'SMART' | 'ROUND_ROBIN' | 'ALL';

  @IsOptional()
  @IsString()
  workflowTemplateId?: string;

  @IsOptional()
  @IsString()
  directorMemberId?: string | null;
}

export class AddMemberDto {
  @IsIn(['PLATFORM_AI', 'PRIVATE_AI', 'AI_ROLE'], { message: '成员类型不合法' })
  memberType: 'PLATFORM_AI' | 'PRIVATE_AI' | 'AI_ROLE';

  @IsString()
  @IsNotEmpty()
  memberId: string;
}

export class UpdateMemberDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  systemPrompt?: string;
}
