import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { randomInt } from 'node:crypto';

@Injectable()
export class PasswordService {
  // argon2id, OWASP-recommended parameters for interactive logins
  private readonly options: argon2.Options = {
    type: argon2.argon2id,
    memoryCost: 19 * 1024, // 19 MiB
    timeCost: 2,
    parallelism: 1,
  };

  hash(plain: string): Promise<string> {
    return argon2.hash(plain, this.options);
  }

  async verify(hash: string | null | undefined, plain: string): Promise<boolean> {
    if (!hash) return false;
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }

  /** Readable temporary password: satisfies the complexity rule, no ambiguous chars. */
  generateTemporary(length = 12): string {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghjkmnpqrstuvwxyz';
    const digits = '23456789';
    const all = upper + lower + digits;
    const pick = (set: string) => set[randomInt(set.length)];
    const chars = [pick(upper), pick(lower), pick(digits)];
    while (chars.length < length) chars.push(pick(all));
    // shuffle
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }
}
