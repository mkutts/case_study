import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/services';
import { CreateBridgeTransactionDto } from './dto/create-bridge-transaction.dto';

@Injectable()
export class BridgeTransactionsService {
  private readonly logger = new Logger(BridgeTransactionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateBridgeTransactionDto) {
    // Convert timestamp safely
    const timestamp =
      typeof dto.timestamp === 'number'
        ? new Date(dto.timestamp)
        : new Date(dto.timestamp);

    if (Number.isNaN(timestamp.getTime())) {
      // This would otherwise silently produce "Invalid Date" and Prisma can blow up.
      throw new Error(`Invalid timestamp: ${dto.timestamp}`);
    }

    // This log tells us if you’re writing to the DB you think you are.
    // (Prisma exposes it through env var; still useful to print.)
    this.logger.log(`DATABASE_URL=${process.env.DATABASE_URL}`);

    try {
      const created = await this.prisma.bridgeTransaction.create({
        data: {
          amount: String(dto.amount),
          account: dto.account.toLowerCase(),
          txHash: dto.txHash,
          timestamp,
        },
      });

      this.logger.log(`Created bridgeTransaction id=${created.id} txHash=${created.txHash}`);
      return created;
    } catch (e: any) {
      this.logger.error(`Prisma create failed: ${e?.message}`, e?.stack);
      throw e;
    }
  }

  list(account?: string) {
    return this.prisma.bridgeTransaction.findMany({
      where: account ? { account: account.toLowerCase() } : undefined,
      orderBy: { timestamp: 'desc' },
    });
  }
}
