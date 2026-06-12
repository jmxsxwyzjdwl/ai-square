import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/jwt-auth.guard';
import { AdminService } from './admin.service';
import {
  CreatePlatformModelDto,
  UpdatePlanDto,
  UpdatePlatformModelDto,
} from './dto/admin.dto';

/** 管理后台接口：整个控制器强制 admin 角色 */
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  // ===== 3.1 会员套餐配置 =====

  @Get('plans')
  listPlans() {
    return this.admin.listPlans();
  }

  @Patch('plans/:id')
  updatePlan(@Param('id') id: string, @Body() dto: UpdatePlanDto) {
    return this.admin.updatePlan(id, dto);
  }

  // ===== 3.2 平台预设模型管理 =====

  @Get('models')
  listModels() {
    return this.admin.listModels();
  }

  @Post('models')
  createModel(@Body() dto: CreatePlatformModelDto) {
    return this.admin.createModel(dto);
  }

  @Patch('models/:id')
  updateModel(@Param('id') id: string, @Body() dto: UpdatePlatformModelDto) {
    return this.admin.updateModel(id, dto);
  }

  @Delete('models/:id')
  deleteModel(@Param('id') id: string) {
    return this.admin.deleteModel(id);
  }

  // ===== 3.3 用户 & 调用日志 =====

  @Get('users')
  listUsers(@Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.admin.listUsers(Number(page) || 1, Math.min(Number(pageSize) || 20, 100));
  }

  @Get('usage-logs')
  listUsageLogs(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('userId') userId?: string,
  ) {
    return this.admin.listUsageLogs({
      page: Number(page) || 1,
      pageSize: Math.min(Number(pageSize) || 20, 100),
      userId: userId || undefined,
    });
  }
}
