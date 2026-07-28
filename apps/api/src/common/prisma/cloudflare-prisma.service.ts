import { Injectable } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@cloudflare-prisma/client';
import { AsyncLocalStorage } from 'node:async_hooks';

const prismaRequestContext = new AsyncLocalStorage<PrismaClient>();

@Injectable()
export class CloudflarePrismaService extends PrismaClient {
  constructor() {
    super(createPrismaOptions());

    return new Proxy(this, {
      get(target, property) {
        const client = prismaRequestContext.getStore();
        if (!client) {
          return Reflect.get(target, property, target);
        }

        const value = Reflect.get(client, property, client);
        return typeof value === 'function' ? value.bind(client) : value;
      }
    });
  }
}

export async function runWithCloudflarePrisma<T>(
  callback: () => Promise<T>,
  connectionString?: string
) {
  const client = new PrismaClient(createPrismaOptions(connectionString));

  return prismaRequestContext.run(client, async () => {
    try {
      return await callback();
    } finally {
      await client.$disconnect();
    }
  });
}

function createPrismaOptions(runtimeConnectionString?: string) {
  const connectionString = runtimeConnectionString ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required in the Cloudflare Worker');
  }

  return {
    adapter: new PrismaPg({
      connectionString,
      max: 1,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 1_000
    })
  };
}
