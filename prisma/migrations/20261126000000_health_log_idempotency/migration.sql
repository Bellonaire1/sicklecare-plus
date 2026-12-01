-- Add nullable client keys so existing health events remain valid.
ALTER TABLE "CrisisLog" ADD COLUMN "clientLogId" TEXT;
ALTER TABLE "SymptomLog" ADD COLUMN "clientLogId" TEXT;
ALTER TABLE "HydrationLog" ADD COLUMN "clientLogId" TEXT;

-- PostgreSQL permits multiple NULL values, while enforcing one key per owner.
CREATE UNIQUE INDEX "CrisisLog_warriorId_clientLogId_key" ON "CrisisLog"("warriorId", "clientLogId");
CREATE UNIQUE INDEX "SymptomLog_warriorId_clientLogId_key" ON "SymptomLog"("warriorId", "clientLogId");
CREATE UNIQUE INDEX "HydrationLog_warriorId_clientLogId_key" ON "HydrationLog"("warriorId", "clientLogId");
