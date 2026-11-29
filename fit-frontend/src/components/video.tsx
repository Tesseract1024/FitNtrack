'use client';

import { useState } from 'react';
import { Sheet } from './ui';
import { ytThumb } from '@/lib/youtube';

/** Privacy-enhanced embed: no YouTube cookies until the video is played. */
const embed = (id: string, autoplay: boolean) =>
  `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1${autoplay ? '&autoplay=1' : ''}`;

function PlayBadge({ size = 56 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="flex items-center justify-center rounded-full bg-ink/75 text-white shadow-lg transition-transform group-hover:scale-105"
      style={{ width: size, height: size }}
    >
      <svg width={size * 0.4} height={size * 0.4} viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
    </span>
  );
}

/** A thumbnail that turns into the playing video when clicked. Used in the exercise form. */
export function InlineVideo({ videoId, title }: { videoId: string; title: string }) {
  const [playing, setPlaying] = useState(false);
  if (playing) {
    return (
      <div className="aspect-video overflow-hidden rounded-[var(--radius-control)] bg-ink">
        <iframe
          className="h-full w-full"
          src={embed(videoId, true)}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      className="group relative block aspect-video w-full overflow-hidden rounded-[var(--radius-control)] border border-rule"
      aria-label={`Play video: ${title}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={ytThumb(videoId)} alt="" className="h-full w-full object-cover" />
      <span className="absolute inset-0 flex items-center justify-center bg-ink/10"><PlayBadge /></span>
    </button>
  );
}

/** Small thumbnail with a play mark, for tables and lists. */
export function VideoThumb({ videoId, thumbnailUrl, title, onPlay, className = 'h-10 w-[4.5rem]' }: { videoId: string; thumbnailUrl?: string | null; title: string; onPlay: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onPlay(); }}
      className={`group relative block flex-none overflow-hidden rounded-[6px] ${className}`}
      aria-label={`Play video: ${title}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumbnailUrl || ytThumb(videoId)} alt="" className="h-full w-full object-cover" />
      <span className="absolute inset-0 flex items-center justify-center bg-ink/20"><PlayBadge size={22} /></span>
    </button>
  );
}

/** Plays a YouTube video in a dialog on the page, never sending the coach to YouTube. */
export function VideoDialog({ video, onClose }: { video: { id: string; title: string } | null; onClose: () => void }) {
  return (
    <Sheet open={!!video} onClose={onClose} wide title={video?.title ?? 'Video'}>
      {video ? (
        <div className="aspect-video overflow-hidden rounded-[var(--radius-control)] bg-ink">
          <iframe
            key={video.id}
            className="h-full w-full"
            src={embed(video.id, true)}
            title={video.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      ) : null}
    </Sheet>
  );
}
