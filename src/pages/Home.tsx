import React, { useEffect } from 'react';
import { SITE } from '../data/site';
import { TIMELINE } from '../data/timeline';
import { PROJECTS } from '../data/projects';
import { SKILLS } from '../data/skills';
import { getAllPosts, prefetchPosts } from '../lib/posts';
import { Link } from '../lib/router';
import { SocialIcon } from '../components/Icons';
import { PostList } from '../components/PostList';

import type { TimelineEntry } from '../types';

const TimelineSection: React.FC<{ id: string; heading: string; entries: TimelineEntry[] }> = ({
  id,
  heading,
  entries,
}) => (
  <section aria-labelledby={id} className="mt-7">
    <h2 id={id} className="font-semibold border-b border-border pb-0.5 mb-3">
      {heading}
    </h2>
    <ol className="space-y-4">
      {entries.map((entry, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === entries.length - 1;
        return (
          <li
            key={entry.id}
            className="relative pl-6 sm:pl-0 grid grid-cols-1 sm:grid-cols-[8.5rem_1.5rem_1fr] gap-0.5 sm:gap-x-2"
          >
            {/* Mobile vertical line + dot */}
            <span
              aria-hidden="true"
              className={`sm:hidden absolute left-[7px] w-px bg-border ${
                isFirst ? 'top-3' : 'top-0'
              } ${isLast ? 'bottom-0' : '-bottom-4'}`}
            />
            <span
              aria-hidden="true"
              className="sm:hidden absolute left-[3.5px] top-2 w-2 h-2 rounded-full bg-muted ring-2 ring-bg"
            />

            {/* Column 1: Period */}
            <div className="text-[14px] font-mono text-muted sm:text-right sm:whitespace-nowrap pt-0.5 sm:pt-[3px]">
              {entry.period || '\u00A0'}
            </div>

            {/* Column 2 (sm+): Karpathy-style vertical line + intersecting dot */}
            <div className="hidden sm:block relative" aria-hidden="true">
              <span
                className={`absolute left-1/2 -translate-x-1/2 w-px bg-border ${
                  isFirst ? 'top-3' : 'top-0'
                } ${isLast ? 'bottom-0' : '-bottom-4'}`}
              />
              <span className="absolute left-1/2 top-2 -translate-x-1/2 w-2 h-2 rounded-full bg-muted ring-2 ring-bg" />
            </div>

            {/* Column 3: Content */}
            <div className="min-w-0">
              <div className="font-medium text-ink">
                {entry.logo && (
                  <img
                    src={entry.logo}
                    alt=""
                    width={16}
                    height={16}
                    loading="lazy"
                    decoding="async"
                    className="inline-block w-4 h-4 mr-1.5 align-text-bottom object-contain"
                  />
                )}
                {entry.kind === 'certification' && entry.url ? (
                  <a href={entry.url} target="_blank" rel="noopener noreferrer">
                    {entry.title}
                  </a>
                ) : (
                  entry.title
                )}
              </div>
              <div className="text-xs">
                {entry.kind !== 'certification' && entry.url ? (
                  <a href={entry.url} target="_blank" rel="noopener noreferrer">
                    {entry.organization}
                  </a>
                ) : (
                  <span className="text-muted">{entry.organization}</span>
                )}
              </div>
              {entry.summary && <p className="mt-1 text-muted">{entry.summary}</p>}
              {entry.highlights && entry.highlights.length > 0 && (
                <ul className="mt-1.5 list-disc pl-4 space-y-1 text-muted">
                  {entry.highlights.map((item, hIdx) => (
                    <li key={hIdx}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  </section>
);

export const Home: React.FC = () => {
  const experienceEntries = TIMELINE.filter((e) => e.kind === 'experience');
  const educationEntries = TIMELINE.filter((e) => e.kind === 'education');
  const certificationEntries = TIMELINE.filter((e) => e.kind === 'certification');
  const featuredProjects = PROJECTS.filter((p) => p.featured).slice(0, 4);
  const latestPosts = getAllPosts().slice(0, 5);

  useEffect(() => {
    return prefetchPosts(latestPosts.map((p) => p.slug));
  }, []);

  return (
    <div>
      {/* Classic Karpathy-style header */}
      <section className="flex flex-row items-center text-left gap-4 sm:gap-7 pt-2 pb-4">
        <img
          src={SITE.avatar}
          alt={SITE.avatarAlt}
          width={176}
          height={176}
          {...({ fetchpriority: 'high' } as Record<string, string>)}
          decoding="async"
          className="w-28 h-28 sm:w-44 sm:h-44 object-cover shrink-0"
        />
        <div className="min-w-0">
          <h1 className="text-[26px] sm:text-[42px] font-normal leading-tight text-ink">
            {SITE.name}
          </h1>
          <p className="mt-1 text-[14px] sm:text-[18px] text-muted">{SITE.tagline}</p>
          {SITE.subTagline && (
            <p className="mt-0.5 text-[13px] sm:text-[15px] text-muted">{SITE.subTagline}</p>
          )}
          <p className="mt-0.5 text-[13px] sm:text-[15px] text-muted">Kolkata, India</p>
          <div className="mt-2.5 sm:mt-3 flex flex-wrap items-center justify-start gap-3.5">
            {SITE.socials.map((s) => (
              <a
                key={s.label}
                href={s.href}
                aria-label={s.label}
                title={s.label}
                target={s.href.startsWith('http') ? '_blank' : undefined}
                rel={s.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                className="inline-flex items-center justify-center text-ink hover:text-accent no-underline"
              >
                <SocialIcon name={s.icon} className="w-5 h-5" />
              </a>
            ))}
          </div>
        </div>
      </section>

      <hr />

      {/* About */}
      <section aria-label="Introduction">
        <p>{SITE.intro}</p>
      </section>

      <TimelineSection id="experience-heading" heading="experience" entries={experienceEntries} />

      <section aria-labelledby="skills-heading" className="mt-7">
        <h2 id="skills-heading" className="font-semibold border-b border-border pb-0.5 mb-3">
          skills
        </h2>
        <ol className="space-y-3">
          {SKILLS.map((group, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === SKILLS.length - 1;
            return (
              <li
                key={group.label}
                className="relative pl-6 sm:pl-0 grid grid-cols-1 sm:grid-cols-[8.5rem_1.5rem_1fr] gap-0.5 sm:gap-x-2"
              >
                <span
                  aria-hidden="true"
                  className={`sm:hidden absolute left-[7px] w-px bg-border ${
                    isFirst ? 'top-3' : 'top-0'
                  } ${isLast ? 'bottom-0' : '-bottom-3'}`}
                />
                <span
                  aria-hidden="true"
                  className="sm:hidden absolute left-[3.5px] top-2 w-2 h-2 rounded-full bg-muted ring-2 ring-bg"
                />

                <div className="text-[14px] font-mono text-muted sm:text-right pt-0.5 sm:pt-[3px] break-words">
                  {group.label}
                </div>

                <div className="hidden sm:block relative" aria-hidden="true">
                  <span
                    className={`absolute left-1/2 -translate-x-1/2 w-px bg-border ${
                      isFirst ? 'top-3' : 'top-0'
                    } ${isLast ? 'bottom-0' : '-bottom-3'}`}
                  />
                  <span className="absolute left-1/2 top-2 -translate-x-1/2 w-2 h-2 rounded-full bg-muted ring-2 ring-bg" />
                </div>

                <div className="min-w-0 text-ink">{group.items.join(', ')}</div>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Featured projects */}
      <section aria-labelledby="projects-heading" className="mt-7">
        <div className="flex items-baseline justify-between border-b border-border pb-0.5 mb-3">
          <h2 id="projects-heading" className="font-semibold">
            projects
          </h2>
          <Link to="/projects" className="text-xs">
            all projects
          </Link>
        </div>
        <ul className="space-y-3">
          {featuredProjects.map((project) => (
            <li key={project.id}>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium text-ink">{project.name}</span>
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
              <p className="mt-0.5 text-muted">{project.summary}</p>
            </li>
          ))}
        </ul>
      </section>

      <TimelineSection id="education-heading" heading="education" entries={educationEntries} />

      {/* Certifications */}
      {certificationEntries.length > 0 && (
        <TimelineSection
          id="certifications-heading"
          heading="certifications"
          entries={certificationEntries}
        />
      )}

      {/* Latest posts */}
      <section aria-labelledby="writing-heading" className="mt-7">
        <div className="flex items-baseline justify-between border-b border-border pb-0.5 mb-3">
          <h2 id="writing-heading" className="font-semibold">
            latest posts
          </h2>
          <div className="flex items-center gap-3 text-xs">
            <Link to="/archive">archive</Link>
            <Link to="/blog">all posts</Link>
          </div>
        </div>
        <PostList posts={latestPosts} />
      </section>
    </div>
  );
};
