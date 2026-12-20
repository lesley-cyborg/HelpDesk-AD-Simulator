ALTER TABLE "DirectoryObject" ADD COLUMN "isDeleted" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DirectoryObject" ADD COLUMN "deletedAt" DATETIME;
ALTER TABLE "DirectoryObject" ADD COLUMN "lastKnownDn" TEXT;
