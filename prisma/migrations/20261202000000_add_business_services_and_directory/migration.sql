-- A short summary of what the business provides (optional, up to 300 characters)
ALTER TABLE "Business" ADD COLUMN "services" TEXT;

-- Where /business directory has been posted, so status and services changes can redraw every directory
-- CreateTable
CREATE TABLE "BusinessDirectoryPost" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessDirectoryPost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BusinessDirectoryPost_messageId_key" ON "BusinessDirectoryPost"("messageId");

-- CreateIndex
CREATE INDEX "BusinessDirectoryPost_guildId_idx" ON "BusinessDirectoryPost"("guildId");
