import { ValidationPipe } from '@nestjs/common';
import { ChangeUsernameDto } from './auth.dto';
import { CreateClientDto, ResetClientPasswordDto } from '../../clients/dto/client.dto';

// Same options as main.ts
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const run = <T>(metatype: new () => T, value: unknown): Promise<T> =>
  pipe.transform(value, { type: 'body', metatype }) as Promise<T>;

describe('login DTO validation', () => {
  describe('CreateClientDto', () => {
    const base = { email: ' Anil@Example.com ', fullName: ' Anil ', username: ' ANIL ' };

    it('lower-cases and trims the username and email', async () => {
      const dto = await run(CreateClientDto, base);
      expect(dto).toMatchObject({ email: 'anil@example.com', fullName: 'Anil', username: 'anil' });
    });

    it('requires a username', async () => {
      await expect(run(CreateClientDto, { ...base, username: undefined })).rejects.toThrow();
    });

    it.each(['ab', '1234567', 'anil@x.com', 'an il', '-anil', 'a'.repeat(31)])('rejects username %p', async (username) => {
      await expect(run(CreateClientDto, { ...base, username })).rejects.toThrow();
    });

    it('rejects unknown fields such as role, status or the old sendEmail', async () => {
      await expect(run(CreateClientDto, { ...base, role: 'ADMIN' })).rejects.toThrow();
      await expect(run(CreateClientDto, { ...base, status: 'ACTIVE' })).rejects.toThrow();
      await expect(run(CreateClientDto, { ...base, sendEmail: false })).rejects.toThrow();
      await expect(run(CreateClientDto, { ...base, password: 'x' })).rejects.toThrow();
    });
  });

  describe('ChangeUsernameDto', () => {
    it('accepts EMAIL and PHONE without a username', async () => {
      await expect(run(ChangeUsernameDto, { type: 'EMAIL' })).resolves.toMatchObject({ type: 'EMAIL' });
      await expect(run(ChangeUsernameDto, { type: 'PHONE' })).resolves.toMatchObject({ type: 'PHONE' });
    });

    it('requires a valid username for CUSTOM', async () => {
      await expect(run(ChangeUsernameDto, { type: 'CUSTOM' })).rejects.toThrow();
      await expect(run(ChangeUsernameDto, { type: 'CUSTOM', username: '12345' })).rejects.toThrow();
      await expect(run(ChangeUsernameDto, { type: 'CUSTOM', username: ' Nidhi_K ' })).resolves.toMatchObject({ username: 'nidhi_k' });
    });

    it('rejects other types and extra fields', async () => {
      await expect(run(ChangeUsernameDto, { type: 'ADMIN' })).rejects.toThrow();
      await expect(run(ChangeUsernameDto, { type: 'EMAIL', role: 'ADMIN' })).rejects.toThrow();
    });
  });

  describe('ResetClientPasswordDto', () => {
    it('allows an empty body and validates a username when given', async () => {
      await expect(run(ResetClientPasswordDto, {})).resolves.toBeDefined();
      await expect(run(ResetClientPasswordDto, { username: 'alam' })).resolves.toMatchObject({ username: 'alam' });
      await expect(run(ResetClientPasswordDto, { username: '99' })).rejects.toThrow();
    });
  });
});
