CREATE TABLE "DomainController" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    CONSTRAINT "DomainController_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DomainController_name_key" ON "DomainController"("name");
CREATE INDEX "DomainController_domainId_idx" ON "DomainController"("domainId");

CREATE TABLE "DcObjectState" (
    "directoryObjectId" TEXT NOT NULL,
    "domainControllerId" TEXT NOT NULL,
    "badPwdCount" INTEGER NOT NULL DEFAULT 0,
    "badPasswordTime" BIGINT NOT NULL DEFAULT 0,
    "lastLogon" BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY ("directoryObjectId", "domainControllerId"),
    CONSTRAINT "DcObjectState_directoryObjectId_fkey" FOREIGN KEY ("directoryObjectId") REFERENCES "DirectoryObject" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DcObjectState_domainControllerId_fkey" FOREIGN KEY ("domainControllerId") REFERENCES "DomainController" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "DcObjectState_domainControllerId_idx" ON "DcObjectState"("domainControllerId");

CREATE TABLE "AuditEvent" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventId" INTEGER NOT NULL,
    "occurredAt" DATETIME NOT NULL,
    "actor" TEXT NOT NULL,
    "targetId" TEXT,
    "domainControllerId" TEXT,
    "outcome" TEXT NOT NULL,
    "details" TEXT NOT NULL DEFAULT '{}',
    CONSTRAINT "AuditEvent_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "DirectoryObject" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_domainControllerId_fkey" FOREIGN KEY ("domainControllerId") REFERENCES "DomainController" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "AuditEvent_eventId_idx" ON "AuditEvent"("eventId");
CREATE INDEX "AuditEvent_occurredAt_idx" ON "AuditEvent"("occurredAt");
CREATE INDEX "AuditEvent_targetId_idx" ON "AuditEvent"("targetId");

CREATE TABLE "ReplicationMetadata" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "directoryObjectId" TEXT NOT NULL,
    "attributeName" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "originatingTime" BIGINT NOT NULL,
    "originatingDcId" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    CONSTRAINT "ReplicationMetadata_directoryObjectId_fkey" FOREIGN KEY ("directoryObjectId") REFERENCES "DirectoryObject" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReplicationMetadata_originatingDcId_fkey" FOREIGN KEY ("originatingDcId") REFERENCES "DomainController" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ReplicationMetadata_directoryObjectId_attributeName_version_key" ON "ReplicationMetadata"("directoryObjectId", "attributeName", "version");
CREATE INDEX "ReplicationMetadata_directoryObjectId_attributeName_idx" ON "ReplicationMetadata"("directoryObjectId", "attributeName");

ALTER TABLE "DirectoryObject" DROP COLUMN "badPwdCount";
ALTER TABLE "DirectoryObject" DROP COLUMN "badPasswordTime";
