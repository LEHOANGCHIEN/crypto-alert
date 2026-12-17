import { BadRequestException, HttpException, NotFoundException } from '@nestjs/common';
import { IsEmail, IsNotEmpty, IsString, MinLength, validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { Prisma } from '@prisma/client';
import { AppError } from './app-error';
import { toErrorCode } from './all-exceptions.filter';
import { ERROR_HTTP_STATUS } from './error-codes';
import { serialize } from './serialize';
import { flattenValidationErrors } from './validation';

class Dto {
  @IsEmail({}, { context: { code: 'INVALID_EMAIL' } }) email!: string;
  @IsString() @MinLength(8, { context: { code: 'TOO_SHORT', params: { min: 8 } } }) password!: string;
  @IsNotEmpty() name!: string;
}

describe('error mapping', () => {
  it('AppError keeps code and HTTP status from API.md', () => {
    expect(toErrorCode(new AppError('ALERT_NOT_FOUND'))).toMatchObject({ code: 'ALERT_NOT_FOUND', status: 404 });
    expect(toErrorCode(new AppError('ALERT_CONDITION_ALREADY_MET')).status).toBe(422);
  });
  it('Nest HttpExceptions map to API codes', () => {
    expect(toErrorCode(new NotFoundException()).code).toBe('NOT_FOUND');
    expect(toErrorCode(new BadRequestException()).code).toBe('VALIDATION_ERROR');
    expect(toErrorCode(new HttpException('x', 429)).code).toBe('RATE_LIMITED');
  });
  it('unknown exceptions become INTERNAL_ERROR', () => {
    expect(toErrorCode(new Error('boom'))).toEqual({ code: 'INTERNAL_ERROR', status: 500 });
  });
  it('has all 43 documented codes', () => {
    expect(Object.keys(ERROR_HTTP_STATUS)).toHaveLength(43);
    expect(ERROR_HTTP_STATUS.DEMO_READ_ONLY).toBe(403);
    expect(ERROR_HTTP_STATUS).toMatchObject({ CONVERSATION_NOT_FOUND: 404, ASSISTANT_MESSAGE_NOT_FOUND: 404, ACTION_ALREADY_DONE: 409, ASSISTANT_BUSY: 409, ASSISTANT_OFF: 503 });
    for (const code of ['IDEA_NOT_FOUND', 'MIND_NOT_FOUND', 'COMMENT_NOT_FOUND', 'USER_NOT_FOUND'] as const) expect(ERROR_HTTP_STATUS[code]).toBe(404);
    expect(ERROR_HTTP_STATUS).toMatchObject({ USERNAME_TAKEN: 409, EMAIL_NOT_VERIFIED: 403, CANNOT_FOLLOW_SELF: 400, IMAGE_INVALID: 400, FORBIDDEN: 403 });
    expect(ERROR_HTTP_STATUS.NEWS_NOT_FOUND).toBe(404);
    expect(ERROR_HTTP_STATUS).toMatchObject({ NEWS_NOT_TRANSLATABLE: 409, AI_UNAVAILABLE: 503, AI_BUDGET_EXHAUSTED: 503 });
    expect(ERROR_HTTP_STATUS.EMAIL_TOKEN_INVALID).toBe(400);
    expect(ERROR_HTTP_STATUS.EMAIL_ALREADY_VERIFIED).toBe(409);
    expect(ERROR_HTTP_STATUS.EMAIL_UNAVAILABLE).toBe(503);
    expect(ERROR_HTTP_STATUS.PASSWORD_ALREADY_SET).toBe(409);
    expect(ERROR_HTTP_STATUS.PASSWORD_NOT_SET).toBe(409);
    expect(ERROR_HTTP_STATUS.SOURCE_UNAVAILABLE).toBe(503);
  });
});

describe('validation mapping', () => {
  it('produces field codes with params', async () => {
    const dto = plainToInstance(Dto, { email: 'nope', password: 'abc' });
    const errors = await validate(dto, { whitelist: true });
    const flat = flattenValidationErrors(errors);
    expect(flat).toEqual(
      expect.arrayContaining([
        { field: 'email', code: 'INVALID_EMAIL' },
        { field: 'password', code: 'TOO_SHORT', params: { min: 8 } },
        { field: 'name', code: 'REQUIRED' },
      ]),
    );
  });
  it('maps unknown properties to UNKNOWN_FIELD', async () => {
    const dto = plainToInstance(Dto, { email: 'a@b.co', password: 'abcdefg1', name: 'x', extra: 1 });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    expect(flattenValidationErrors(errors)).toEqual([{ field: 'extra', code: 'UNKNOWN_FIELD' }]);
  });
});

describe('serialize', () => {
  it('converts Decimal to number and Date to ISO', () => {
    const out = serialize({ p: new Prisma.Decimal('67234.5'), at: new Date('2026-11-21T07:05:00.000Z'), n: [new Prisma.Decimal(1)] });
    expect(out).toEqual({ p: 67234.5, at: '2026-11-21T07:05:00.000Z', n: [1] });
  });
});
