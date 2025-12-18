import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/services';
import { BridgeTransactionsController } from './bridge-transactions.controller';
import { BridgeTransactionsService } from './bridge-transactions.service';

@Module({
  imports: [PrismaModule],
  controllers: [BridgeTransactionsController],
  providers: [BridgeTransactionsService],
})
export class BridgeTransactionsModule {}
