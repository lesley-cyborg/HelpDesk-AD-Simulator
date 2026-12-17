-- CreateTable
CREATE TABLE "GroupMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "groupId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    CONSTRAINT "GroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "DirectoryObject" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "GroupMember_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "DirectoryObject" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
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
    "sAMAccountName" TEXT,
    "userPrincipalName" TEXT,
    "displayName" TEXT,
    "userAccountControl" INTEGER NOT NULL DEFAULT 512,
    "pwdLastSet" BIGINT NOT NULL DEFAULT 0,
    "accountExpires" BIGINT NOT NULL DEFAULT 0,
    "badPwdCount" INTEGER NOT NULL DEFAULT 0,
    "badPasswordTime" BIGINT NOT NULL DEFAULT 0,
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
INSERT INTO "new_DirectoryObject" ("cn", "domainId", "id", "objectClass", "objectGUID", "objectSid", "parentId", "protectFromDeletion") SELECT "cn", "domainId", "id", "objectClass", "objectGUID", "objectSid", "parentId", "protectFromDeletion" FROM "DirectoryObject";
DROP TABLE "DirectoryObject";
ALTER TABLE "new_DirectoryObject" RENAME TO "DirectoryObject";
CREATE UNIQUE INDEX "DirectoryObject_objectGUID_key" ON "DirectoryObject"("objectGUID");
CREATE UNIQUE INDEX "DirectoryObject_objectSid_key" ON "DirectoryObject"("objectSid");
CREATE UNIQUE INDEX "DirectoryObject_sAMAccountName_key" ON "DirectoryObject"("sAMAccountName");
CREATE UNIQUE INDEX "DirectoryObject_userPrincipalName_key" ON "DirectoryObject"("userPrincipalName");
CREATE INDEX "DirectoryObject_domainId_idx" ON "DirectoryObject"("domainId");
CREATE INDEX "DirectoryObject_parentId_idx" ON "DirectoryObject"("parentId");
CREATE INDEX "DirectoryObject_objectClass_idx" ON "DirectoryObject"("objectClass");
CREATE INDEX "DirectoryObject_sAMAccountName_idx" ON "DirectoryObject"("sAMAccountName");
CREATE TABLE "new_Domain" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "treeId" TEXT NOT NULL,
    "dnsName" TEXT NOT NULL,
    "netbiosName" TEXT NOT NULL,
    "domainSid" TEXT NOT NULL,
    "functionalLevel" TEXT NOT NULL DEFAULT 'Windows2016',
    CONSTRAINT "Domain_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "Tree" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Domain" ("dnsName", "domainSid", "functionalLevel", "id", "netbiosName", "treeId") SELECT "dnsName", "domainSid", "functionalLevel", "id", "netbiosName", "treeId" FROM "Domain";
DROP TABLE "Domain";
ALTER TABLE "new_Domain" RENAME TO "Domain";
CREATE UNIQUE INDEX "Domain_dnsName_key" ON "Domain"("dnsName");
CREATE UNIQUE INDEX "Domain_netbiosName_key" ON "Domain"("netbiosName");
CREATE UNIQUE INDEX "Domain_domainSid_key" ON "Domain"("domainSid");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "GroupMember_groupId_idx" ON "GroupMember"("groupId");

-- CreateIndex
CREATE INDEX "GroupMember_memberId_idx" ON "GroupMember"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupMember_groupId_memberId_key" ON "GroupMember"("groupId", "memberId");
