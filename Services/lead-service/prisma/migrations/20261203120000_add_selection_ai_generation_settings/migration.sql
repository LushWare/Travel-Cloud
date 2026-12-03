-- Preserve the exact request used to generate and price each lead package alternative.
ALTER TABLE "crm_leads"."LeadPackageSelection" ADD COLUMN "aiGenerationSettings" JSONB;