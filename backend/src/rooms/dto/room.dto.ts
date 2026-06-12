import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateRoomDto {
  @IsString()
  @IsNotEmpty({ message: '房间名不能为空' })
  @MaxLength(40)
  name: string;
}

export class RenameRoomDto extends CreateRoomDto {}

export class AddMemberDto {
  @IsIn(['PLATFORM_AI', 'PRIVATE_AI'], { message: '成员类型不合法' })
  memberType: 'PLATFORM_AI' | 'PRIVATE_AI';

  @IsString()
  @IsNotEmpty()
  memberId: string;
}
