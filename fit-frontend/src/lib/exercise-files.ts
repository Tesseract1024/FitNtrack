import { ApiError, get, post } from './api';
import type { ExerciseFileLink } from './types';

/** File types an exercise can carry, keyed by extension (browsers often report CSV/Excel types inconsistently). */
export const FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
};
export const FILE_ACCEPT = '.pdf,.xlsx,.xls,.csv,' + Object.values(FILE_TYPES).join(',');
export const MAX_FILE_BYTES = 15 * 1024 * 1024;

export interface AttachmentInput {
  path: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}

export const fileSize = (n: number | null | undefined) =>
  !n ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

export function mimeFor(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return FILE_TYPES[ext] ?? null;
}

/** Checks a picked file; returns a message to show, or null when it is fine. */
export function checkFile(file: File): string | null {
  if (!mimeFor(file)) return 'Choose a PDF, Excel (.xlsx or .xls) or CSV file.';
  if (file.size > MAX_FILE_BYTES) return 'That file is larger than 15 MB. Save a smaller copy and try again.';
  if (file.size === 0) return 'That file is empty.';
  return null;
}

/**
 * Uploads straight to private storage through a signed link from the API.
 * The file never passes through the API server.
 */
export async function uploadExerciseFile(file: File, onProgress: (pct: number) => void): Promise<AttachmentInput> {
  const mimeType = mimeFor(file)!;
  const slot = await post<{ path: string; uploadUrl: string; name: string }>('admin/exercises/file-upload-url', {
    fileName: file.name,
    mimeType,
    sizeBytes: file.size,
  });
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', slot.uploadUrl);
    xhr.setRequestHeader('content-type', mimeType);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, 'The upload did not finish. Try again.')));
    xhr.onerror = () => reject(new ApiError(0, 'The upload failed. Check your connection and try again.'));
    xhr.send(file);
  });
  onProgress(100);
  return { path: slot.path, name: slot.name, mimeType, sizeBytes: file.size };
}

/** Opens the exercise's file in a new tab (PDF) or downloads it (spreadsheet). */
export async function openExerciseFile(exerciseId: string, scope: 'admin' | 'me' = 'admin') {
  // Open the tab first so pop-up blockers allow it, then point it at the signed link.
  const tab = window.open('', '_blank');
  try {
    const link = await get<ExerciseFileLink>(`${scope}/exercises/${exerciseId}/file`);
    if (tab) tab.location.href = link.url;
    else window.location.href = link.url;
  } catch (e) {
    tab?.close();
    throw e;
  }
}

export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,.jpg,.jpeg,.png,.webp,.heic';
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export async function uploadClientPhoto(
  file: File,
  purpose: 'progress' | 'checkin',
): Promise<{ storagePath: string; mimeType: string; sizeBytes: number }> {
  const mimeType = file.type || (file.name.toLowerCase().endsWith('.png') ? 'image/png' : file.name.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/jpeg');
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/heic'].includes(mimeType)) {
    throw new ApiError(400, 'Choose a JPG, PNG, WebP or HEIC photo.');
  }
  if (file.size > MAX_PHOTO_BYTES) {
    throw new ApiError(400, 'Photo exceeds the 5 MB limit.');
  }
  const slot = await post<{ path: string; uploadUrl: string }>('me/photos/upload-url', { mimeType, purpose });
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', slot.uploadUrl);
    xhr.setRequestHeader('content-type', mimeType);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, 'Upload did not finish. Try again.')));
    xhr.onerror = () => reject(new ApiError(0, 'Upload failed. Check your connection.'));
    xhr.send(file);
  });
  return { storagePath: slot.path, mimeType, sizeBytes: file.size };
}
