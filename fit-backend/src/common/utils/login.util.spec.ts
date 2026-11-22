import { defaultPasswordFor, isValidCustomUsername, looksLikePhone, PASSWORD_RULE, phoneKey } from './login.util';
import { PasswordService } from '@/modules/auth/password.service';

describe('login rules', () => {
  it('default password is username)(713)(', () => {
    expect(defaultPasswordFor('anil')).toBe('anil)(713)(');
  });

  it('custom usernames need 3-30 allowed characters and a letter', () => {
    expect(isValidCustomUsername('anil')).toBe(true);
    expect(isValidCustomUsername('anil.k_2')).toBe(true);
    expect(isValidCustomUsername('ab')).toBe(false);
    expect(isValidCustomUsername('1234567')).toBe(false); // would clash with mobile-number usernames
    expect(isValidCustomUsername('anil@gmail.com')).toBe(false); // would clash with email usernames
    expect(isValidCustomUsername('a b c')).toBe(false);
    expect(isValidCustomUsername('_anil')).toBe(false);
    expect(isValidCustomUsername('a'.repeat(31))).toBe(false);
  });

  it('recognises mobile numbers in any common format', () => {
    for (const v of ['9876543210', '+91 98765 43210', '09876543210', '+91-98765-43210']) {
      expect(looksLikePhone(v)).toBe(true);
      expect(phoneKey(v)).toBe('9876543210');
    }
    expect(looksLikePhone('anil')).toBe(false);
    expect(looksLikePhone('anil@gmail.com')).toBe(false);
    expect(looksLikePhone('12345')).toBe(false);
  });

  it('password suggestions always pass the password rule', () => {
    const service = new PasswordService();
    for (let i = 0; i < 500; i++) {
      const p = service.generateTemporary(12);
      expect(p).toHaveLength(12);
      expect(PASSWORD_RULE.test(p)).toBe(true);
    }
  });
});
