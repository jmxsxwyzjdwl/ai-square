-- AlterEnum: add AI_ROLE to MemberType (must commit before use)
ALTER TYPE "MemberType" ADD VALUE IF NOT EXISTS 'AI_ROLE';
