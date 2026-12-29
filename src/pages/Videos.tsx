import React, { useState } from 'react';
import { VIDEOS } from '../data/videos';
import { formatPostDate } from '../lib/posts';
import type { VideoEntry } from '../types';

export const Videos: React.FC = () => {
  const [activeVideo, setActiveVideo] = useState<VideoEntry | null>(null);

  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">videos</h1>
        <p className="mt-1 text-muted">Talks and engineering breakdowns worth watching.</p>
      </header>

      {activeVideo && (
        <section aria-label="Video player" className="border-t border-border pt-4 space-y-2">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-semibold text-ink">{activeVideo.title}</h2>
            <div className="flex items-baseline gap-3 shrink-0 text-xs font-mono">
              <a
                href={`https://www.youtube.com/watch?v=${activeVideo.youtubeId}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                youtube
              </a>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                className="text-muted hover:text-ink underline"
              >
                close
              </button>
            </div>
          </div>
          <div className="relative w-full h-0 pb-[56.25%] overflow-hidden border border-border bg-surface">
            <iframe
              src={`https://www.youtube.com/embed/${activeVideo.youtubeId}?autoplay=1`}
              title={activeVideo.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
              className="absolute top-0 left-0 w-full h-full border-0"
            />
          </div>
        </section>
      )}

      {VIDEOS.length === 0 ? (
        <p className="text-muted border-t border-border pt-4">No videos published yet.</p>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-border pt-4">
          {VIDEOS.map((video) => {
            const isSelected = activeVideo?.id === video.id;
            return (
              <li key={video.id} className="min-w-0 flex">
                <button
                  type="button"
                  onClick={() => setActiveVideo(video)}
                  className="flex flex-col h-full w-full text-left group"
                >
                  <div
                    className={`relative aspect-video w-full overflow-hidden border bg-surface shrink-0 ${
                      isSelected ? 'border-accent' : 'border-border'
                    }`}
                  >
                    <img
                      src={`https://i.ytimg.com/vi/${video.youtubeId}/mqdefault.jpg`}
                      alt={video.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="mt-1.5 flex-1 text-xs sm:text-sm font-medium text-ink group-hover:text-accent leading-snug line-clamp-2">
                    {video.title}
                  </div>
                  {(video.summary || video.date) && (
                    <div className="mt-1 text-xs text-muted">
                      {video.summary}
                      {video.summary && video.date ? ' · ' : ''}
                      {video.date && <time dateTime={video.date}>{formatPostDate(video.date)}</time>}
                    </div>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
