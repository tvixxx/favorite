import {
  Injectable,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { LocalTimingPool, recordQuery } from '../common/local-timing';

@Injectable()
export class PrismaService
  extends PrismaClient<{
    adapter: PrismaPg;
    log: { emit: 'event'; level: 'query' }[];
  }>
  implements OnModuleInit, OnApplicationShutdown
{
  constructor() {
    const connectionString = process.env.DATABASE_URL!;
    const options = { connectionString, connectionTimeoutMillis: 5000 };
    const local = process.env.NODE_ENV !== 'production';
    const adapter = local
      ? new PrismaPg(new LocalTimingPool(options), {
          disposeExternalPool: true,
        })
      : new PrismaPg(options);
    super({ adapter, log: local ? [{ level: 'query', emit: 'event' }] : [] });
    if (local) this.$on('query', recordQuery);
  }

  public async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  public async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
