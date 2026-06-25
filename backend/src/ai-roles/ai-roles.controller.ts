import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser, CurrentUser } from '../auth/jwt-auth.guard';
import { CreateAiRoleDto, UpdateAiRoleDto, BindPersonSkillDto } from './dto/ai-role.dto';
import { AiRolesService } from './ai-roles.service';

@Controller('ai-roles')
@UseGuards(JwtAuthGuard)
export class AiRolesController {
  constructor(private readonly service: AiRolesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.service.list(user.userId);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAiRoleDto) {
    return this.service.create(user.userId, dto);
  }

  @Patch(':id/person-skill')
  bindPersonSkill(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: BindPersonSkillDto,
  ) {
    return this.service.bindPersonSkill(user.userId, id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateAiRoleDto) {
    return this.service.update(user.userId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.remove(user.userId, id);
  }
}
