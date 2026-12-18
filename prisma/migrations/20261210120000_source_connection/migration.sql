-- CreateTable
CREATE TABLE "SourceConnection" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "clientInformation" JSONB,
    "tokensEncrypted" TEXT,
    "codeVerifier" TEXT,
    "oauthState" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SourceConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SourceConnection_userId_source_key" ON "SourceConnection"("userId", "source");

-- CreateIndex
CREATE INDEX "IngestRun_userId_status_idx" ON "IngestRun"("userId", "status");

-- AddForeignKey
ALTER TABLE "SourceConnection" ADD CONSTRAINT "SourceConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

