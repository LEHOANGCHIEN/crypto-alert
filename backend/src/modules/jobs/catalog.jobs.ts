import { Injectable } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service';
import type { Job } from './job';
import { JobsService } from './jobs.service';

const MIN_MS = 60_000;
const HOUR_MS = 60 * MIN_MS;

/** Each subclass registers itself in its own constructor (after its `name` field is initialised). */
abstract class CatalogJob implements Job {
  readonly source = 'catalog' as const;
  abstract readonly name: string;
  abstract readonly intervalMs: number;
  abstract isStale(): Promise<boolean>;
  abstract run(): Promise<void>;
}

/** /global every 30 min; also writes one market snapshot (the own market-cap history, ADR-17). */
@Injectable()
export class CatalogGlobalJob extends CatalogJob {
  readonly name = 'catalog-global';
  readonly intervalMs = 30 * MIN_MS;
  constructor(
    private readonly catalog: CatalogService,
    jobs: JobsService,
  ) {
    super();
    jobs.register(this);
  }
  async isStale() {
    return (await this.catalog.globalAgeMs()) > this.intervalMs;
  }
  run() {
    return this.catalog.refreshGlobal();
  }
}

/** /coins/markets page 1 (ranks 1–250) every 15 min. */
@Injectable()
export class CatalogMarkets1Job extends CatalogJob {
  readonly name = 'catalog-markets-1';
  readonly intervalMs = 15 * MIN_MS;
  constructor(
    private readonly catalog: CatalogService,
    jobs: JobsService,
  ) {
    super();
    jobs.register(this);
  }
  async isStale() {
    return (await this.catalog.marketsAgeMs(1)) > this.intervalMs;
  }
  run() {
    return this.catalog.refreshMarkets(1);
  }
}

/** /coins/markets page 2 (ranks 251–500) every 60 min. */
@Injectable()
export class CatalogMarkets2Job extends CatalogJob {
  readonly name = 'catalog-markets-2';
  readonly intervalMs = HOUR_MS;
  constructor(
    private readonly catalog: CatalogService,
    jobs: JobsService,
  ) {
    super();
    jobs.register(this);
  }
  async isStale() {
    return (await this.catalog.marketsAgeMs(2)) > this.intervalMs;
  }
  run() {
    return this.catalog.refreshMarkets(2);
  }
}

/** /coins/categories (stablecoin cap and 24h change) every 60 min. */
@Injectable()
export class CatalogCategoriesJob extends CatalogJob {
  readonly name = 'catalog-categories';
  readonly intervalMs = HOUR_MS;
  constructor(
    private readonly catalog: CatalogService,
    jobs: JobsService,
  ) {
    super();
    jobs.register(this);
  }
  async isStale() {
    return !this.catalog.hasCategories();
  }
  run() {
    return this.catalog.refreshCategories();
  }
}

/** Category membership of our 11 category keys every 24 h (≤ 11 calls). */
@Injectable()
export class CatalogCategoryMembersJob extends CatalogJob {
  readonly name = 'catalog-category-members';
  readonly intervalMs = 24 * HOUR_MS;
  constructor(
    private readonly catalog: CatalogService,
    jobs: JobsService,
  ) {
    super();
    jobs.register(this);
  }
  async isStale() {
    return !(await this.catalog.hasCategoryMembers());
  }
  run() {
    return this.catalog.refreshCategoryMembers();
  }
}

/** /search/trending every 60 min. */
@Injectable()
export class CatalogTrendingJob extends CatalogJob {
  readonly name = 'catalog-trending';
  readonly intervalMs = HOUR_MS;
  constructor(
    private readonly catalog: CatalogService,
    jobs: JobsService,
  ) {
    super();
    jobs.register(this);
  }
  async isStale() {
    return !this.catalog.hasTrending();
  }
  run() {
    return this.catalog.refreshTrending();
  }
}
