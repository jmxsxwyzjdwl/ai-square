import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { IsIn, IsString } from 'class-validator';
import { Request } from 'express';
import { AuthUser, CurrentUser, Public } from '../auth/jwt-auth.guard';
import { BillingService } from './billing.service';

class CheckoutDto {
  @IsString()
  @IsIn(['standard', 'pro'], { message: '仅支持购买标准版 / 专业版' })
  planCode: string;

  @IsIn(['MONTHLY', 'YEARLY'])
  cycle: 'MONTHLY' | 'YEARLY';
}

@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  /** 发起订阅（MOCK_PAYMENT=true 时直接开通） */
  @Post('checkout')
  checkout(@CurrentUser() user: AuthUser, @Body() dto: CheckoutDto) {
    return this.billing.checkout(user.userId, dto.planCode, dto.cycle);
  }

  /** Stripe Webhook（需原始请求体校验签名） */
  @Public()
  @Post('webhook')
  webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    if (!req.rawBody) throw new BadRequestException('缺少原始请求体');
    return this.billing.handleWebhook(req.rawBody, signature ?? '');
  }
}
