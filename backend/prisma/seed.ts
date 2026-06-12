/**
 * 种子数据：3 档会员套餐 + 管理员账号 + 测试用户账号（含免费版配额）
 * 执行：npx prisma db seed
 */
import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

/** 下个自然月 1 号 0 点（额度重置时间） */
function nextMonthResetAt(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0);
}

async function seedPlans() {
  const plans = [
    {
      code: 'free',
      name: '免费版',
      monthlyPriceCents: 0,
      yearlyPriceCents: 0,
      yearlyDiscountPct: 0,
      normalQuota: 40,
      advancedQuota: 2,
      sortOrder: 1,
    },
    {
      code: 'standard',
      name: '标准版',
      monthlyPriceCents: 999, // $9.99
      yearlyPriceCents: 594, // $5.94/月（立减 40%）
      yearlyDiscountPct: 40,
      normalQuota: 5000,
      advancedQuota: 400,
      sortOrder: 2,
    },
    {
      code: 'pro',
      name: '专业版',
      monthlyPriceCents: 2480, // $24.80
      yearlyPriceCents: 992, // $9.92/月（立减 60%）
      yearlyDiscountPct: 60,
      normalQuota: 15000,
      advancedQuota: 1800,
      sortOrder: 3,
    },
  ];

  for (const plan of plans) {
    await prisma.plan.upsert({
      where: { code: plan.code },
      update: plan,
      create: plan,
    });
  }
  console.log('✓ 套餐已就绪：免费版 / 标准版 / 专业版');
}

async function seedUsers() {
  const freePlan = await prisma.plan.findUniqueOrThrow({ where: { code: 'free' } });

  const accounts = [
    {
      email: 'admin@ai-square.local',
      password: 'Admin@123456',
      nickname: '管理员',
      role: UserRole.ADMIN,
    },
    {
      email: 'test@ai-square.local',
      password: 'Test@123456',
      nickname: '测试用户',
      role: UserRole.USER,
    },
  ];

  for (const account of accounts) {
    const passwordHash = await bcrypt.hash(account.password, 10);
    const user = await prisma.user.upsert({
      where: { email: account.email },
      update: { role: account.role },
      create: {
        email: account.email,
        passwordHash,
        nickname: account.nickname,
        role: account.role,
      },
    });

    // 所有用户默认享有免费版额度
    await prisma.quota.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        userId: user.id,
        normalRemaining: freePlan.normalQuota,
        advancedRemaining: freePlan.advancedQuota,
        resetAt: nextMonthResetAt(),
      },
    });
  }
  console.log('✓ 账号已就绪：admin@ai-square.local / test@ai-square.local');
}

async function main() {
  await seedPlans();
  await seedUsers();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
