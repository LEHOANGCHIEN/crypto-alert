import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { flattenValidationErrors } from '../../../common/validation';
import { CreateIdeaDto, UpdateIdeaDto } from './ideas.dto';

const valid = { symbol: 'BTCUSDT', interval: '1h', direction: 'long', title: 'BTC', body: '', chartState: {} };
const check = <T extends object>(cls: new () => T, plain: object) => {
  const dto = plainToInstance(cls, plain);
  return { dto, errors: flattenValidationErrors(validateSync(dto, { stopAtFirstError: true })).map(({ field, code, params }) => ({ field, code, ...(params ? { params } : {}) })) };
};

describe('idea DTOs: title 3–120, body optional 0–5000 (trimmed)', () => {
  it('title: 3 characters after trimming is the minimum', () => {
    expect(check(CreateIdeaDto, { ...valid, title: '  BTC  ' }).errors).toEqual([]);
    expect(check(CreateIdeaDto, { ...valid, title: ' ab ' }).errors).toEqual([{ field: 'title', code: 'TOO_SHORT', params: { min: 3 } }]);
    expect(check(CreateIdeaDto, { ...valid, title: '   ' }).errors).toEqual([{ field: 'title', code: 'REQUIRED' }]);
    expect(check(CreateIdeaDto, { ...valid, title: 'x'.repeat(121) }).errors).toEqual([{ field: 'title', code: 'TOO_LONG', params: { max: 120 } }]);
  });

  it('body: empty, only spaces or left out are accepted; more than 5000 is not', () => {
    for (const body of ['', ' \n ', 'x']) expect(check(CreateIdeaDto, { ...valid, body }).errors).toEqual([]);
    expect(check(CreateIdeaDto, { ...valid, body: ' \n ' }).dto.body).toBe('');
    expect(check(CreateIdeaDto, { ...valid, body: undefined }).errors).toEqual([]);
    expect(check(CreateIdeaDto, { ...valid, body: undefined }).dto.body).toBeUndefined();
    expect(check(CreateIdeaDto, { ...valid, body: 'x'.repeat(5000) }).errors).toEqual([]);
    expect(check(CreateIdeaDto, { ...valid, body: ` ${'x'.repeat(5001)} ` }).errors).toEqual([{ field: 'body', code: 'TOO_LONG', params: { max: 5000 } }]);
    expect(check(CreateIdeaDto, { ...valid, body: null }).errors).toEqual([{ field: 'body', code: 'INVALID_TYPE' }]);
    expect(check(CreateIdeaDto, { ...valid, body: 5 }).errors).toEqual([{ field: 'body', code: 'INVALID_TYPE' }]);
  });

  it('an edit follows the same rules and may empty the body', () => {
    expect(check(UpdateIdeaDto, { body: '' }).errors).toEqual([]);
    expect(check(UpdateIdeaDto, { body: '  ' }).dto.body).toBe('');
    expect(check(UpdateIdeaDto, { title: 'ab' }).errors).toEqual([{ field: 'title', code: 'TOO_SHORT', params: { min: 3 } }]);
    expect(check(UpdateIdeaDto, { title: 'abc' }).errors).toEqual([]);
    expect(check(UpdateIdeaDto, { body: 'x'.repeat(5001) }).errors).toEqual([{ field: 'body', code: 'TOO_LONG', params: { max: 5000 } }]);
  });
});
