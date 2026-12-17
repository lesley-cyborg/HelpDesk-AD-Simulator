/*
  Warnings:

  - A unique constraint covering the columns `[parentId,cn]` on the table `DirectoryObject` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "DirectoryObject_sAMAccountName_idx";

-- CreateIndex
CREATE UNIQUE INDEX "DirectoryObject_parentId_cn_key" ON "DirectoryObject"("parentId", "cn");
