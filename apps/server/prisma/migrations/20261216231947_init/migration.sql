-- CreateTable
CREATE TABLE "Forest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Tree" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "forestId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "Tree_forestId_fkey" FOREIGN KEY ("forestId") REFERENCES "Forest" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Domain" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "treeId" TEXT NOT NULL,
    "dnsName" TEXT NOT NULL,
    "netbiosName" TEXT NOT NULL,
    "domainSid" TEXT NOT NULL,
    "functionalLevel" TEXT NOT NULL DEFAULT 'Windows2022',
    CONSTRAINT "Domain_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "Tree" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DirectoryObject" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "objectGUID" TEXT NOT NULL,
    "objectSid" TEXT,
    "objectClass" TEXT NOT NULL,
    "cn" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "parentId" TEXT,
    "protectFromDeletion" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "DirectoryObject_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DirectoryObject_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "DirectoryObject" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SimState" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "clockOffsetMs" INTEGER NOT NULL DEFAULT 0,
    "rngSeed" INTEGER NOT NULL DEFAULT 42
);

-- CreateIndex
CREATE UNIQUE INDEX "Forest_name_key" ON "Forest"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Domain_dnsName_key" ON "Domain"("dnsName");

-- CreateIndex
CREATE UNIQUE INDEX "Domain_netbiosName_key" ON "Domain"("netbiosName");

-- CreateIndex
CREATE UNIQUE INDEX "Domain_domainSid_key" ON "Domain"("domainSid");

-- CreateIndex
CREATE UNIQUE INDEX "DirectoryObject_objectGUID_key" ON "DirectoryObject"("objectGUID");

-- CreateIndex
CREATE UNIQUE INDEX "DirectoryObject_objectSid_key" ON "DirectoryObject"("objectSid");

-- CreateIndex
CREATE INDEX "DirectoryObject_domainId_idx" ON "DirectoryObject"("domainId");

-- CreateIndex
CREATE INDEX "DirectoryObject_parentId_idx" ON "DirectoryObject"("parentId");
