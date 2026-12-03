import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** pgvector's text form `[0.1,0.2,…]`, bound as a parameter and cast with `::vector`. */
export type VectorLiteral = string;
export const toVectorLiteral = (v: number[]): VectorLiteral => `[${v.join(',')}]`;

/** All SQL on `ai_query_cache`: the hash of a search text and its vector, never the text or the user. */
@Injectable()
export class QueryCacheRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(queryHash: string): Promise<VectorLiteral | null> {
    const [row] = await this.prisma.$queryRaw<{ embedding: string }[]>(Prisma.sql`SELECT embedding::text AS embedding FROM ai_query_cache WHERE query_hash = ${queryHash}`);
    return row?.embedding ?? null;
  }

  async save(queryHash: string, embedding: VectorLiteral): Promise<void> {
    await this.prisma.$executeRaw(Prisma.sql`INSERT INTO ai_query_cache (query_hash, embedding) VALUES (${queryHash}, ${embedding}::vector) ON CONFLICT (query_hash) DO NOTHING`);
  }

  async deleteOlderThan(date: Date): Promise<number> {
    return (await this.prisma.aiQueryCache.deleteMany({ where: { createdAt: { lt: date } } })).count;
  }
}
