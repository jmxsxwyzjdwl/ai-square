import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser, CurrentUser } from '../auth/jwt-auth.guard';
import { CreateModelProviderDto, TestConnectionDto, UpdateModelProviderDto } from './dto/model-provider.dto';
import { ModelProvidersService } from './model-providers.service';

@Controller('model-providers')
@UseGuards(JwtAuthGuard)
export class ModelProvidersController {
  constructor(private readonly service: ModelProvidersService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.service.list(user.userId);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateModelProviderDto) {
    return this.service.create(user.userId, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateModelProviderDto) {
    return this.service.update(user.userId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.remove(user.userId, id);
  }

  @Post(':id/test-connection')
  testConnection(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: TestConnectionDto,
  ) {
    return this.service.testConnection(user.userId, id, dto);
  }
}
