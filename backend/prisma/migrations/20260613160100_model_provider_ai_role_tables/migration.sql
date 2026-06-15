-- CreateTable: model_providers
CREATE TABLE "model_providers" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "vendor_name" TEXT NOT NULL,
    "api_base_url" TEXT NOT NULL,
    "encrypted_api_key" TEXT NOT NULL,
    "model_ids" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "model_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ai_roles
CREATE TABLE "ai_roles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "avatar" TEXT NOT NULL DEFAULT '🤖',
    "description" TEXT NOT NULL DEFAULT '',
    "provider_id" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "system_prompt" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_roles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "model_providers_user_id_idx" ON "model_providers"("user_id");
CREATE INDEX "ai_roles_user_id_idx" ON "ai_roles"("user_id");
CREATE INDEX "ai_roles_provider_id_idx" ON "ai_roles"("provider_id");

-- AddForeignKey
ALTER TABLE "model_providers" ADD CONSTRAINT "model_providers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_roles" ADD CONSTRAINT "ai_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_roles" ADD CONSTRAINT "ai_roles_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "model_providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Migrate legacy private_models → model_providers + ai_roles
INSERT INTO "model_providers" ("id", "user_id", "vendor_name", "api_base_url", "encrypted_api_key", "model_ids", "created_at", "updated_at")
SELECT "id", "user_id", "nickname", "base_url", "encrypted_api_key", jsonb_build_array("model_id"), "created_at", "updated_at"
FROM "private_models"
ON CONFLICT DO NOTHING;

INSERT INTO "ai_roles" ("id", "user_id", "name", "avatar", "description", "provider_id", "model_id", "system_prompt", "enabled", "created_at", "updated_at")
SELECT
    'legacy_role_' || "id",
    "user_id",
    "nickname",
    '🤖',
    '',
    "id",
    "model_id",
    '',
    "enabled",
    "created_at",
    "updated_at"
FROM "private_models"
ON CONFLICT DO NOTHING;

-- Update room members: PRIVATE_AI → AI_ROLE where legacy role exists
UPDATE "room_members" rm
SET "member_type" = 'AI_ROLE', "member_id" = 'legacy_role_' || rm."member_id"
WHERE rm."member_type" = 'PRIVATE_AI'
  AND EXISTS (SELECT 1 FROM "private_models" pm WHERE pm."id" = rm."member_id");
