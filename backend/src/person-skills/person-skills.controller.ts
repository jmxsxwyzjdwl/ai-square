import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard, AuthUser, CurrentUser } from '../auth/jwt-auth.guard';
import { DistillJobService } from './distill-job.service';
import { DistillPersonSkillDto } from './dto/distill.dto';
import { PersonSkillsService } from './person-skills.service';

@Controller('person-skills')
@UseGuards(JwtAuthGuard)
export class PersonSkillsController {
  constructor(
    private readonly skills: PersonSkillsService,
    private readonly jobs: DistillJobService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.skills.list(user.userId);
  }

  @Get('jobs/:jobId')
  getJob(@CurrentUser() user: AuthUser, @Param('jobId') jobId: string) {
    return this.jobs.getJob(user.userId, jobId);
  }

  @Post('distill')
  distill(@CurrentUser() user: AuthUser, @Body() dto: DistillPersonSkillDto) {
    return this.jobs.create(user.userId, dto);
  }

  @Get(':id')
  detail(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('includeFull') includeFull?: string,
  ) {
    return this.skills.getOwned(user.userId, id, includeFull === '1');
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.skills.remove(user.userId, id);
  }
}
