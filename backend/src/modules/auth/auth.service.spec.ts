import { AppError } from '../../common/app-error';
import { AuthService } from './auth.service';

/** Login must cost exactly one Argon2 verification on every failing path, so response time reveals nothing (decision 7c2 §2). */
function make(found: { passwordHash: string | null } | null) {
  const passwords = { verify: jest.fn().mockResolvedValue(false), verifyDummy: jest.fn().mockResolvedValue(undefined), hash: jest.fn() };
  const prisma = { user: { findUnique: jest.fn().mockResolvedValue(found && { id: 1, role: 'user', email: 'a@b.co', displayName: 'A', createdAt: new Date(), settings: null, identities: [], ...found }) } };
  const service = new AuthService(prisma as never, passwords as never, {} as never, {} as never, {} as never, {} as never);
  return { service, passwords };
}
const attempt = (service: AuthService) => service.login({ email: 'a@b.co', password: 'Whatever123' }).then(() => null, (e: unknown) => e);

describe('AuthService.login — one Argon2 verification on every failing path', () => {
  it('unknown email: dummy verification only', async () => {
    const { service, passwords } = make(null);
    const err = await attempt(service);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('INVALID_CREDENTIALS');
    expect(passwords.verifyDummy).toHaveBeenCalledTimes(1);
    expect(passwords.verify).not.toHaveBeenCalled();
  });

  it('account without a password (Google-only): the same single dummy verification, the same error', async () => {
    const { service, passwords } = make({ passwordHash: null });
    const err = await attempt(service);
    expect((err as AppError).code).toBe('INVALID_CREDENTIALS');
    expect(passwords.verifyDummy).toHaveBeenCalledTimes(1);
    expect(passwords.verifyDummy).toHaveBeenCalledWith('Whatever123');
    expect(passwords.verify).not.toHaveBeenCalled();
  });

  it('wrong password: one verification against the real hash, no dummy', async () => {
    const { service, passwords } = make({ passwordHash: '$argon2id$real' });
    const err = await attempt(service);
    expect((err as AppError).code).toBe('INVALID_CREDENTIALS');
    expect(passwords.verify).toHaveBeenCalledTimes(1);
    expect(passwords.verifyDummy).not.toHaveBeenCalled();
  });
});
