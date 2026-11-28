import { Injectable } from '@nestjs/common';

/** Source modules register what `POST /test/reset` must reload (mock fixtures into their cache tables / memory). */
@Injectable()
export class TestResetRegistry {
  private readonly hooks: (() => Promise<void>)[] = [];

  register(hook: () => Promise<void>): void {
    this.hooks.push(hook);
  }

  async run(): Promise<void> {
    for (const hook of this.hooks) await hook();
  }
}
