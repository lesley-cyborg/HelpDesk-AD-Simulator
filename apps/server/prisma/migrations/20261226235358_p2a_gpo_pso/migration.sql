-- CreateTable
CREATE TABLE "Gpo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "displayName" TEXT NOT NULL,
    "description" TEXT,
    "domainId" TEXT NOT NULL,
    "gpcPath" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "securityFilter" TEXT NOT NULL DEFAULT '[]',
    "settings" TEXT NOT NULL DEFAULT '{}',
    CONSTRAINT "Gpo_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GpoLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gpoId" TEXT NOT NULL,
    "containerId" TEXT NOT NULL,
    "linkOrder" INTEGER NOT NULL DEFAULT 1,
    "enforced" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "GpoLink_gpoId_fkey" FOREIGN KEY ("gpoId") REFERENCES "Gpo" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GpoLink_containerId_fkey" FOREIGN KEY ("containerId") REFERENCES "DirectoryObject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PasswordSettingsObject" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "displayName" TEXT NOT NULL,
    "description" TEXT,
    "domainId" TEXT NOT NULL,
    "precedence" INTEGER NOT NULL,
    "minPwdLength" INTEGER NOT NULL DEFAULT 7,
    "pwdHistoryLength" INTEGER NOT NULL DEFAULT 24,
    "maxPwdAgeMs" BIGINT NOT NULL,
    "minPwdAgeMs" BIGINT NOT NULL,
    "complexityEnabled" BOOLEAN NOT NULL DEFAULT true,
    "reversibleEncryption" BOOLEAN NOT NULL DEFAULT false,
    "lockoutThreshold" INTEGER NOT NULL DEFAULT 0,
    "lockoutDurationMs" BIGINT NOT NULL DEFAULT 0,
    "lockoutObservationWindowMs" BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT "PasswordSettingsObject_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "_PSOAppliesTo" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_PSOAppliesTo_A_fkey" FOREIGN KEY ("A") REFERENCES "DirectoryObject" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_PSOAppliesTo_B_fkey" FOREIGN KEY ("B") REFERENCES "PasswordSettingsObject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DirectoryObject" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "objectGUID" TEXT NOT NULL,
    "objectSid" TEXT,
    "objectClass" TEXT NOT NULL,
    "cn" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "parentId" TEXT,
    "protectFromDeletion" BOOLEAN NOT NULL DEFAULT false,
    "gpoBlockInheritance" BOOLEAN NOT NULL DEFAULT false,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" DATETIME,
    "lastKnownDn" TEXT,
    "sAMAccountName" TEXT,
    "userPrincipalName" TEXT,
    "displayName" TEXT,
    "passwordHash" TEXT,
    "passwordSalt" TEXT,
    "userAccountControl" INTEGER NOT NULL DEFAULT 512,
    "pwdLastSet" BIGINT NOT NULL DEFAULT 0,
    "accountExpires" BIGINT NOT NULL DEFAULT 0,
    "lockoutTime" BIGINT NOT NULL DEFAULT 0,
    "lastLogonTimestamp" BIGINT NOT NULL DEFAULT 0,
    "primaryGroupId" INTEGER NOT NULL DEFAULT 513,
    "adminCount" INTEGER,
    "givenName" TEXT,
    "sn" TEXT,
    "mail" TEXT,
    "department" TEXT,
    "title" TEXT,
    "manager" TEXT,
    "groupType" INTEGER,
    "description" TEXT,
    CONSTRAINT "DirectoryObject_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DirectoryObject_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "DirectoryObject" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_DirectoryObject" ("accountExpires", "adminCount", "cn", "deletedAt", "department", "description", "displayName", "domainId", "givenName", "groupType", "id", "isDeleted", "lastKnownDn", "lastLogonTimestamp", "lockoutTime", "mail", "manager", "objectClass", "objectGUID", "objectSid", "parentId", "passwordHash", "passwordSalt", "primaryGroupId", "protectFromDeletion", "pwdLastSet", "sAMAccountName", "sn", "title", "userAccountControl", "userPrincipalName") SELECT "accountExpires", "adminCount", "cn", "deletedAt", "department", "description", "displayName", "domainId", "givenName", "groupType", "id", "isDeleted", "lastKnownDn", "lastLogonTimestamp", "lockoutTime", "mail", "manager", "objectClass", "objectGUID", "objectSid", "parentId", "passwordHash", "passwordSalt", "primaryGroupId", "protectFromDeletion", "pwdLastSet", "sAMAccountName", "sn", "title", "userAccountControl", "userPrincipalName" FROM "DirectoryObject";
DROP TABLE "DirectoryObject";
ALTER TABLE "new_DirectoryObject" RENAME TO "DirectoryObject";
CREATE UNIQUE INDEX "DirectoryObject_objectGUID_key" ON "DirectoryObject"("objectGUID");
CREATE UNIQUE INDEX "DirectoryObject_objectSid_key" ON "DirectoryObject"("objectSid");
CREATE UNIQUE INDEX "DirectoryObject_sAMAccountName_key" ON "DirectoryObject"("sAMAccountName");
CREATE UNIQUE INDEX "DirectoryObject_userPrincipalName_key" ON "DirectoryObject"("userPrincipalName");
CREATE INDEX "DirectoryObject_domainId_idx" ON "DirectoryObject"("domainId");
CREATE INDEX "DirectoryObject_parentId_idx" ON "DirectoryObject"("parentId");
CREATE INDEX "DirectoryObject_objectClass_idx" ON "DirectoryObject"("objectClass");
CREATE UNIQUE INDEX "DirectoryObject_parentId_cn_key" ON "DirectoryObject"("parentId", "cn");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Gpo_gpcPath_key" ON "Gpo"("gpcPath");

-- CreateIndex
CREATE INDEX "Gpo_domainId_idx" ON "Gpo"("domainId");

-- CreateIndex
CREATE INDEX "GpoLink_containerId_idx" ON "GpoLink"("containerId");

-- CreateIndex
CREATE UNIQUE INDEX "GpoLink_gpoId_containerId_key" ON "GpoLink"("gpoId", "containerId");

-- CreateIndex
CREATE INDEX "PasswordSettingsObject_domainId_idx" ON "PasswordSettingsObject"("domainId");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordSettingsObject_domainId_precedence_key" ON "PasswordSettingsObject"("domainId", "precedence");

-- CreateIndex
CREATE UNIQUE INDEX "_PSOAppliesTo_AB_unique" ON "_PSOAppliesTo"("A", "B");

-- CreateIndex
CREATE INDEX "_PSOAppliesTo_B_index" ON "_PSOAppliesTo"("B");
