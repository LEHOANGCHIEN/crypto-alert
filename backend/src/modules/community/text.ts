import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsDefined, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { sha256 } from '../../common/sha256';

/** Control characters except the line break, and the marks that can reverse the order of the text around them. */
const UNWANTED = /[^\P{Cc}\n]|[\u202a-\u202e\u2066-\u2069]/gu;

/** User text as stored: plain text, trimmed, `\n` line breaks. `<` and `>` stay: every page renders it as text. */
export const cleanText = (raw: string): string => raw.replace(/\p{Cs}/gu, '\ufffd').replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(UNWANTED, '').trim();
export const cleanLine = (raw: string): string => cleanText(raw).replace(/\s+/g, ' ');

/** Required user text, judged after cleaning. The first failing rule (top-down) is the reported one. */
export const UserText = (min: number, max: number, clean: (raw: string) => string = cleanText) =>
  applyDecorators(
    IsDefined(),
    IsNotEmpty(),
    IsString(),
    MinLength(min, { context: { code: 'TOO_SHORT', params: { min } } }),
    MaxLength(max, { context: { code: 'TOO_LONG', params: { max } } }),
    Transform(({ value }) => (typeof value === 'string' ? clean(value) : value)),
  );

/** User text that may be left out; nothing but spaces counts as left out. */
export const OptionalUserText = (max: number) =>
  applyDecorators(
    IsOptional(),
    IsString(),
    MaxLength(max, { context: { code: 'TOO_LONG', params: { max } } }),
    Transform(({ value }) => (typeof value === 'string' ? cleanText(value) || undefined : value)),
  );

/** Text that may be empty (the body of an idea): left out counts as empty, `null` or another type is refused. */
export const EmptyableUserText = (max: number) =>
  applyDecorators(
    ValidateIf((_, v) => v !== undefined),
    IsString(),
    MaxLength(max, { context: { code: 'TOO_LONG', params: { max } } }),
    Transform(({ value }) => (typeof value === 'string' ? cleanText(value) : value)),
  );

/** The text the moderation reads; its hash decides whether it has to be read again. An idea without a body is its title alone. */
export const moderatedText = (item: { title?: string; body: string }): string => (item.title === undefined ? item.body : item.body === '' ? item.title : `${item.title}\n${item.body}`);
export const contentHash = (item: { title?: string; body: string }): string => sha256(moderatedText(item));

/** An edit: only a changed text is moderated again. A hidden item stays hidden until an admin decides. */
export function editFields(before: { contentHash: string }, after: { title?: string; body: string }) {
  const hash = contentHash(after);
  return {
    editedAt: new Date(),
    ...(hash === before.contentHash ? {} : { contentHash: hash, modStatus: 'PENDING' as const, modAttempts: 0, modCategories: [], reviewedAt: null }),
  };
}

const EXCERPT_MAX = 80;
export function excerpt(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  const chars = Array.from(line);
  return chars.length <= EXCERPT_MAX ? line : `${chars.slice(0, EXCERPT_MAX - 1).join('').trimEnd()}…`;
}
