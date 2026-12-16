import { SetMetadata } from '@nestjs/common';

export const DEMO_ALLOWED = 'demoAllowed';

/** A write the demo account may use (API.md §3.1.3). Every other write is refused for it, so a new route needs nothing to be safe. */
export const DemoAllowed = () => SetMetadata(DEMO_ALLOWED, true);
