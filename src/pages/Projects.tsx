import React from 'react';
import { PROJECTS } from '../data/projects';
import { Link } from '../lib/router';

export const Projects: React.FC = () => {
  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">projects</h1>
        <p className="mt-1 text-muted">Production services, tools, and self-hosted experiments.</p>
      </header>

      <ul className="space-y-5 border-t border-border pt-4">
        {PROJECTS.map((project) => (
          <li key={project.id} id={`project-${project.id}`} className="space-y-1 scroll-mt-16">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h2 className="font-semibold text-ink">{project.name}</h2>
              {project.links?.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs"
                >
                  [{link.label}]
                </a>
              ))}
            </div>
            <p className="text-ink">{project.summary}</p>
            <p className="text-muted">
              <span className="text-ink">role:</span> {project.role}
            </p>
            <p className="text-xs font-mono text-muted">{project.stack.join(', ')}</p>
            {project.id === 'speakit' && (
              <p className="text-xs text-muted">
                architecture notes:{' '}
                <Link to="/blog/speakit-five-schema-monolith">5-schema monolith</Link>
                {' · '}
                <Link to="/blog/multi-provider-tts-router-and-live-flags">TTS router</Link>
                {' · '}
                <Link to="/blog/dpdp-account-deletion-and-post-commit-r2-purge">DPDP deletion</Link>
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};
