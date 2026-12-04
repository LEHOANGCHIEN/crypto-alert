/** Prisma does not escape the wildcards of LIKE: without this, `%` would match everything. */
export const escapeLike = (text: string): string => text.replace(/[\\%_]/g, '\\$&');
