import { Body, Controller, Get, Post } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { LoginDto, RefreshDto, RegisterDto } from './dto/auth.dto';
import { AuthUser, CurrentUser, Public } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Public()
  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post('logout')
  logout() {
    // 无状态 JWT：客户端丢弃 token 即退出，此接口仅作语义占位
    return { ok: true };
  }

  /** 当前用户信息：资料 + 当前套餐 + 剩余额度 */
  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    const [profile, quota, subscription] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: user.userId },
        select: { id: true, email: true, nickname: true, role: true, createdAt: true },
      }),
      this.prisma.quota.findUnique({ where: { userId: user.userId } }),
      this.prisma.subscription.findFirst({
        where: { userId: user.userId, status: 'ACTIVE', expiresAt: { gt: new Date() } },
        orderBy: { expiresAt: 'desc' },
        include: { plan: true },
      }),
    ]);

    return {
      ...profile,
      quota: quota
        ? {
            normalRemaining: quota.normalRemaining,
            advancedRemaining: quota.advancedRemaining,
            resetAt: quota.resetAt,
          }
        : null,
      plan: subscription
        ? {
            code: subscription.plan.code,
            name: subscription.plan.name,
            billingCycle: subscription.billingCycle,
            expiresAt: subscription.expiresAt,
          }
        : { code: 'free', name: '免费版', billingCycle: null, expiresAt: null },
    };
  }
}
