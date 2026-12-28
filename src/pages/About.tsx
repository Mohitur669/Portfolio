import React from 'react';
import { ABOUT } from '../data/about';
import { SITE } from '../data/site';

export const About: React.FC = () => {
  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">about</h1>
        <p className="mt-1 text-muted">{SITE.location}</p>
      </header>

      <div className="space-y-3 border-t border-border pt-4">
        {ABOUT.paragraphs.map((p, idx) => (
          <p key={idx}>{p}</p>
        ))}
      </div>

      <section aria-labelledby="contact-heading" className="border-t border-border pt-4 space-y-2">
        <h2 id="contact-heading" className="font-semibold">
          contact
        </h2>
        <p className="text-muted">{ABOUT.contactNote}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {SITE.socials.map((s) => (
            <li key={s.label}>
              <a
                href={s.href}
                target={s.href.startsWith('http') ? '_blank' : undefined}
                rel={s.href.startsWith('http') ? 'noopener noreferrer' : undefined}
              >
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
