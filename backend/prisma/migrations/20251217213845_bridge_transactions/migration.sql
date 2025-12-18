-- CreateTable
CREATE TABLE "BridgeTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "amount" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "timestamp" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "BridgeTransaction_txHash_key" ON "BridgeTransaction"("txHash");

-- CreateIndex
CREATE INDEX "BridgeTransaction_account_idx" ON "BridgeTransaction"("account");

-- CreateIndex
CREATE INDEX "BridgeTransaction_timestamp_idx" ON "BridgeTransaction"("timestamp");
