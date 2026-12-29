import React from 'react';
import { VIDEOS } from '../data/videos';
import { formatPostDate } from '../lib/posts';

export const Videos: React.FC = () => {
  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">videos</h1>
        <p className="mt-1 text-muted">Talks, walkthroughs, and technical videos.</p>
      </header>

      {VIDEOS.length === 0 ? (
        <p className="text-muted border-t border-border pt-4">No videos published yet.</p>
      ) : (
        <ul className="space-y-8 border-t border-border pt-4">
          {VIDEOS.map((video) => (
            <li key={video.id} className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-4">
                <h2 className="font-semibold text-ink">{video.title}</h2>
                <time dateTime={video.date} className="text-xs text-muted shrink-0">
                  {formatPostDate(video.date)}
                </time>
              </div>
              {video.summary && <p className="text-muted">{video.summary}</p>}
              <div className="aspect-video w-full border border-border bg-surface">
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${video.youtubeId}`}
                  title={video.title}
                  loading="lazy"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
