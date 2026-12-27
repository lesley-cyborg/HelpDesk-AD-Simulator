-- AlterTable
ALTER TABLE "DirectoryObject" ADD COLUMN "tier" INTEGER;

-- CreateTable
CREATE TABLE "AccessControlEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "principalId" TEXT NOT NULL,
    "right" TEXT NOT NULL,
    "scopeObjectId" TEXT NOT NULL,
    "inherits" BOOLEAN NOT NULL DEFAULT true,
    "deny" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "AccessControlEntry_scopeObjectId_fkey" FOREIGN KEY ("scopeObjectId") REFERENCES "DirectoryObject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AccessControlEntry_scopeObjectId_idx" ON "AccessControlEntry"("scopeObjectId");

-- CreateIndex
CREATE INDEX "AccessControlEntry_principalId_idx" ON "AccessControlEntry"("principalId");
