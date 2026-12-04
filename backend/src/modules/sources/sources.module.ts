import { Global, Module } from '@nestjs/common';
import { CLOCK, CallBudgetService } from './call-budget.service';
import { PrismaCallCounterStore } from './call-counter.store';
import { MockSourceControl } from './mock-source-control';
import { SourceStatusRegistry } from './source-status.registry';
import { TestResetRegistry } from './test-reset.registry';

@Global()
@Module({
  providers: [
    SourceStatusRegistry,
    PrismaCallCounterStore,
    CallBudgetService,
    MockSourceControl,
    TestResetRegistry,
    { provide: CLOCK, useValue: () => new Date() },
  ],
  exports: [SourceStatusRegistry, PrismaCallCounterStore, CallBudgetService, MockSourceControl, TestResetRegistry, CLOCK],
})
export class SourcesModule {}
