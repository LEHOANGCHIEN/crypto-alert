import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The version of the root package.json, read from disk: `npm_package_version` depends on how the process was started.
 * `src/common` and the built `dist/common` are the same three folders below the repository root.
 */
export const APP_VERSION = (JSON.parse(readFileSync(join(__dirname, '../../../package.json'), 'utf8')) as { version: string }).version;
