/**
 * Workout guide files attached to exercises (PDF, Excel, CSV).
 *
 * The API builds every path itself as  library/<uuid>.<ext>  inside the private
 * bucket, so a path sent back by the admin is only accepted if it has exactly
 * that shape. Client photos live under "<clientId>/..." and can never match.
 */

export const EXERCISE_FILE_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-excel': 'xls',
  'text/csv': 'csv',
};

/** 15 MB: plenty for a multi-page PDF with pictures, small enough for mobile data. */
export const MAX_EXERCISE_FILE_BYTES = 15 * 1024 * 1024;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const PATH = new RegExp(`^library/${UUID}\\.(pdf|xlsx|xls|csv)$`);

/** True when [path] is a library file path the API could have issued for [mimeType]. */
export function isLibraryFilePath(path: unknown, mimeType?: string): boolean {
  if (typeof path !== 'string') return false;
  const m = PATH.exec(path);
  if (!m) return false;
  return mimeType === undefined || EXERCISE_FILE_TYPES[mimeType] === m[1];
}

/** A display name safe to show and to use as a download file name. */
export function cleanFileName(name: string, ext: string): string {
  const base = name
    .replace(/\.[A-Za-z0-9]{1,5}$/, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return `${base || 'workout-guide'}.${ext}`;
}
