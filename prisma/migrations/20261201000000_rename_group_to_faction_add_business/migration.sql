-- Rename Group → Faction in place (tables, columns, constraints, indexes) so existing data is kept.

-- RenameTable
ALTER TABLE "Group"                RENAME TO "Faction";
ALTER TABLE "GroupRole"            RENAME TO "FactionRole";
ALTER TABLE "GroupRoleProgression" RENAME TO "FactionRoleProgression";
ALTER TABLE "GroupRoleMember"      RENAME TO "FactionRoleMember";

-- RenameColumn
ALTER TABLE "FactionRole"       RENAME COLUMN "groupId"        TO "factionId";
ALTER TABLE "FactionRole"       RENAME COLUMN "canManageGroup" TO "canManageFaction";
ALTER TABLE "FactionRoleMember" RENAME COLUMN "groupId"        TO "factionId";
ALTER TABLE "FactionRoleMember" RENAME COLUMN "groupRoleId"    TO "factionRoleId";

-- RenamePrimaryKey
ALTER TABLE "Faction"                RENAME CONSTRAINT "Group_pkey"                TO "Faction_pkey";
ALTER TABLE "FactionRole"            RENAME CONSTRAINT "GroupRole_pkey"            TO "FactionRole_pkey";
ALTER TABLE "FactionRoleProgression" RENAME CONSTRAINT "GroupRoleProgression_pkey" TO "FactionRoleProgression_pkey";
ALTER TABLE "FactionRoleMember"      RENAME CONSTRAINT "GroupRoleMember_pkey"      TO "FactionRoleMember_pkey";

-- RenameForeignKey
ALTER TABLE "FactionRole"            RENAME CONSTRAINT "GroupRole_groupId_fkey"                TO "FactionRole_factionId_fkey";
ALTER TABLE "FactionRoleProgression" RENAME CONSTRAINT "GroupRoleProgression_fromRoleId_fkey"  TO "FactionRoleProgression_fromRoleId_fkey";
ALTER TABLE "FactionRoleProgression" RENAME CONSTRAINT "GroupRoleProgression_toRoleId_fkey"    TO "FactionRoleProgression_toRoleId_fkey";
ALTER TABLE "FactionRoleMember"      RENAME CONSTRAINT "GroupRoleMember_groupId_fkey"          TO "FactionRoleMember_factionId_fkey";
ALTER TABLE "FactionRoleMember"      RENAME CONSTRAINT "GroupRoleMember_groupRoleId_fkey"      TO "FactionRoleMember_factionRoleId_fkey";
ALTER TABLE "FactionRoleMember"      RENAME CONSTRAINT "GroupRoleMember_characterId_fkey"      TO "FactionRoleMember_characterId_fkey";

-- RenameIndex
ALTER INDEX "GroupRole_groupId_name_key"             RENAME TO "FactionRole_factionId_name_key";
ALTER INDEX "GroupRoleMember_groupId_characterId_key" RENAME TO "FactionRoleMember_factionId_characterId_key";

-- Code names become unique per server instead of across all servers
DROP INDEX "Group_codeName_key";
CREATE UNIQUE INDEX "Faction_guildId_codeName_key" ON "Faction"("guildId", "codeName");

-- CreateTable
CREATE TABLE "Business" (
    "id" TEXT NOT NULL,
    "codeName" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "discordRoleId" TEXT,
    "isOpen" BOOLEAN NOT NULL DEFAULT false,
    "backgroundTheme" TEXT NOT NULL DEFAULT 'moon',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessRole" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "discordRoleId" TEXT,
    "color" TEXT,
    "name" TEXT NOT NULL,
    "subName" TEXT,
    "position" INTEGER NOT NULL,
    "canManageEmployees" BOOLEAN NOT NULL DEFAULT false,
    "canManageBusiness" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessRoleProgression" (
    "fromRoleId" TEXT NOT NULL,
    "toRoleId" TEXT NOT NULL,

    CONSTRAINT "BusinessRoleProgression_pkey" PRIMARY KEY ("fromRoleId","toRoleId")
);

-- CreateTable
CREATE TABLE "BusinessEmployee" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "businessRoleId" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessEmployee_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Business_guildId_codeName_key" ON "Business"("guildId", "codeName");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessRole_businessId_name_key" ON "BusinessRole"("businessId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessEmployee_businessId_characterId_key" ON "BusinessEmployee"("businessId", "characterId");

-- AddForeignKey
ALTER TABLE "BusinessRole" ADD CONSTRAINT "BusinessRole_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessEmployee" ADD CONSTRAINT "BusinessEmployee_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessEmployee" ADD CONSTRAINT "BusinessEmployee_businessRoleId_fkey" FOREIGN KEY ("businessRoleId") REFERENCES "BusinessRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessEmployee" ADD CONSTRAINT "BusinessEmployee_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessRoleProgression" ADD CONSTRAINT "BusinessRoleProgression_fromRoleId_fkey" FOREIGN KEY ("fromRoleId") REFERENCES "BusinessRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessRoleProgression" ADD CONSTRAINT "BusinessRoleProgression_toRoleId_fkey" FOREIGN KEY ("toRoleId") REFERENCES "BusinessRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;
