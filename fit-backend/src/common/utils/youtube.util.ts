/**
 * Extracts the 11-character video id from any common YouTube URL shape:
 *   https://www.youtube.com/watch?v=ID
 *   https://youtu.be/ID
 *   https://www.youtube.com/shorts/ID
 *   https://www.youtube.com/embed/ID
 *   https://m.youtube.com/watch?v=ID&t=30s
 * Returns null when the URL is not a YouTube link.
 */
export function extractYoutubeId(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\.|^m\./, '');
  const isValid = (id: string | null | undefined): id is string =>
    typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id);

  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/')[1];
    return isValid(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = parsed.searchParams.get('v');
    if (isValid(v)) return v;
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (['shorts', 'embed', 'v', 'live'].includes(segments[0] ?? '') && isValid(segments[1])) {
      return segments[1];
    }
  }
  return null;
}

export function youtubeThumbnail(videoId: string): string {
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

export function youtubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}`;
}
