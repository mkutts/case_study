import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { InitModule } from '../init';
import { PrismaModule } from 'src/services';
import { BridgeTransactionsModule } from '../bridge-transactions/bridge-transactions.module';

@Module({
  controllers: [AppController],
  providers: [AppService],
  imports: [InitModule, PrismaModule, BridgeTransactionsModule],
})
export class AppModule {}
