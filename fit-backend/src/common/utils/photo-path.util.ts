/**
 * Photo storage paths: who owns a path, and is it one we could have issued.
 *
 * The API builds every upload path itself (StorageService.buildObjectPath) as
 *   <clientId>/<folder>/<uuid>.<ext>
 * inside the single private bucket configured on the server. A path a client
 * sends back is only trusted if it matches that exact shape AND starts with the
 * id of the authenticated client (from the verified JWT), never an id the
 * client supplies. This blocks:
 *   - another client's path ("B/checkin/<uuid>.jpg" sent by A),
 *   - traversal ("A/../B/checkin/x.jpg"), extra or missing segments,
 *   - bucket or URL prefixes ("photos/A/...", "https://..."), other buckets,
 *   - unknown folders or file types.
 */

export type PhotoFolder = 'progress' | 'checkin';

/** File extensions the API issues (must match ALLOWED_IMAGE_TYPES in storage.service.ts). */
export const PHOTO_EXTENSIONS = ['jpg', 'png', 'webp', 'heic'] as const;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID_ONLY = new RegExp(`^${UUID}$`);
const PATH_SHAPE = new RegExp(`^(${UUID})/(progress|checkin)/${UUID}\\.(${PHOTO_EXTENSIONS.join('|')})$`);

/**
 * True only when [path] is a well-formed photo path owned by [ownerId].
 * Pass the folder(s) the path may live in for the flow at hand.
 */
export function isOwnedPhotoPath(
  path: unknown,
  ownerId: string | null | undefined,
  folders: readonly PhotoFolder[] = ['progress', 'checkin'],
): boolean {
  if (typeof path !== 'string' || typeof ownerId !== 'string') return false;
  if (!UUID_ONLY.test(ownerId)) return false;
  const m = PATH_SHAPE.exec(path);
  if (!m) return false;
  const [, owner, folder] = m;
  return owner === ownerId && (folders as readonly string[]).includes(folder);
}
