import { Injectable } from '@nestjs/common';
import { SourceError, type SourceName } from './source.types';

/** Test switch of the mock providers (POST /test/sources/state): while a source is `failing` its mock throws `HTTP_503`. */
@Injectable()
export class MockSourceControl {
  private readonly failing = new Set<SourceName>();

  setFailing(source: SourceName, failing: boolean): void {
    if (failing) this.failing.add(source);
    else this.failing.delete(source);
  }

  /** Called at the start of every mock provider method. */
  assertWorking(source: SourceName): void {
    if (this.failing.has(source)) throw new SourceError('HTTP_503');
  }

  reset(): void {
    this.failing.clear();
  }
}
