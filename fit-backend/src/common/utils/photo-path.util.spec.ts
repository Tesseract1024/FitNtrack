import { randomUUID } from 'node:crypto';
import { ALLOWED_IMAGE_TYPES } from '@/infrastructure/storage/storage.service';
import { isOwnedPhotoPath, PHOTO_EXTENSIONS } from './photo-path.util';

describe('isOwnedPhotoPath', () => {
  const A = randomUUID();
  const B = randomUUID();
  const file = () => randomUUID();

  it('accepts exactly the paths the API issues to the owner', () => {
    for (const ext of PHOTO_EXTENSIONS) {
      expect(isOwnedPhotoPath(`${A}/progress/${file()}.${ext}`, A)).toBe(true);
      expect(isOwnedPhotoPath(`${A}/checkin/${file()}.${ext}`, A)).toBe(true);
    }
  });

  it('respects the allowed folders', () => {
    expect(isOwnedPhotoPath(`${A}/progress/${file()}.jpg`, A, ['checkin'])).toBe(false);
    expect(isOwnedPhotoPath(`${A}/checkin/${file()}.jpg`, A, ['checkin'])).toBe(true);
  });

  it('rejects other owners and malformed input', () => {
    expect(isOwnedPhotoPath(`${B}/checkin/${file()}.jpg`, A)).toBe(false);
    expect(isOwnedPhotoPath(`${A}/../${B}/checkin/${file()}.jpg`, A)).toBe(false);
    expect(isOwnedPhotoPath(`${A}/checkin/${file()}.jpg`, 'not-a-uuid')).toBe(false);
    expect(isOwnedPhotoPath(`${A}/checkin/${file()}.jpg`, undefined)).toBe(false);
    expect(isOwnedPhotoPath(123, A)).toBe(false);
    expect(isOwnedPhotoPath(`${A}/checkin/${file()}.jpg\n`, A)).toBe(false);
  });

  it('knows every file type the upload endpoint can issue', () => {
    expect([...PHOTO_EXTENSIONS].sort()).toEqual(Object.values(ALLOWED_IMAGE_TYPES).sort());
  });
});
