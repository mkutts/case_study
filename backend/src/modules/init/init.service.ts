import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/services';

@Injectable()
export class InitService {
  constructor(private readonly prisma: PrismaService) {}

  async getAllInit() {
    const init = await this.prisma.init.findMany();

    return init;
  }

  async createInit() {
    const newInit = await this.prisma.init.create({ data: {} });

    return newInit;
  }
}
