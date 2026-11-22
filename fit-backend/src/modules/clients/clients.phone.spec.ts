import { phoneKey } from './clients.service';

describe('phoneKey', () => {
  it('treats common formats of one number as equal', () => {
    const k = phoneKey('9876543210');
    expect(phoneKey('+91 98765 43210')).toBe(k);
    expect(phoneKey('+91-98765-43210')).toBe(k);
    expect(phoneKey('(098) 765 43210')).toBe(k);
  });
  it('distinguishes different numbers', () => {
    expect(phoneKey('9876543210')).not.toBe(phoneKey('9876543211'));
  });
  it('ignores empty or too-short input', () => {
    expect(phoneKey(undefined)).toBeNull();
    expect(phoneKey('')).toBeNull();
    expect(phoneKey('12345')).toBeNull();
  });
});
