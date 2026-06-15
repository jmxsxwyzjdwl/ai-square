-- AlterTable: 群类型、发言方式、专家群工作流
CREATE TYPE "GroupType" AS ENUM ('ROLE', 'EXPERT');
CREATE TYPE "SpeechMode" AS ENUM ('SMART', 'ROUND_ROBIN', 'ALL');

ALTER TABLE "chat_rooms" ADD COLUMN "description" TEXT NOT NULL DEFAULT '';
ALTER TABLE "chat_rooms" ADD COLUMN "group_type" "GroupType" NOT NULL DEFAULT 'ROLE';
ALTER TABLE "chat_rooms" ADD COLUMN "speech_mode" "SpeechMode" NOT NULL DEFAULT 'SMART';
ALTER TABLE "chat_rooms" ADD COLUMN "workflow_template_id" TEXT;
ALTER TABLE "chat_rooms" ADD COLUMN "round_robin_index" INTEGER NOT NULL DEFAULT 0;
