import { Body, Controller, Get, Post, Query, Logger } from '@nestjs/common';
import { CreateBridgeTransactionDto } from './dto/create-bridge-transaction.dto';
import { BridgeTransactionsService } from './bridge-transactions.service';

@Controller('bridge-transactions')
export class BridgeTransactionsController {
  private readonly logger = new Logger(BridgeTransactionsController.name);

  constructor(private readonly svc: BridgeTransactionsService) {}

  @Post()
  async create(@Body() body: CreateBridgeTransactionDto) {
    this.logger.log(`POST /bridge-transactions body=${JSON.stringify(body)}`);
    try {
      return await this.svc.create(body);
    } catch (e: any) {
      this.logger.error(`Create failed: ${e?.message}`, e?.stack);
      throw e;
    }
  }

  @Get()
  list(@Query('account') account?: string) {
    return this.svc.list(account);
  }
}
