import { Controller, Get, Post } from '@nestjs/common';
import { InitService } from './init.service';

@Controller('init')
export class InitController {
  constructor(private readonly initService: InitService) {}

  @Get()
  async getInit() {
    const init = await this.initService.getAllInit();

    return init;
  }

  @Post()
  async init() {
    const newInit = await this.initService.createInit();

    return newInit;
  }
}
