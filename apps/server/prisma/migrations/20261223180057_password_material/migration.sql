-- AlterTable
ALTER TABLE "DirectoryObject" ADD COLUMN "passwordHash" TEXT;
ALTER TABLE "DirectoryObject" ADD COLUMN "passwordSalt" TEXT;

-- CreateTable
CREATE TABLE "PasswordHistory" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "directoryObjectId" TEXT NOT NULL,
    "salt" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "setAt" BIGINT NOT NULL,
    CONSTRAINT "PasswordHistory_directoryObjectId_fkey" FOREIGN KEY ("directoryObjectId") REFERENCES "DirectoryObject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "PasswordHistory_directoryObjectId_idx" ON "PasswordHistory"("directoryObjectId");
