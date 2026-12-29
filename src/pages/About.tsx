import React, { useEffect, useState } from 'react';
import { ABOUT } from '../data/about';
import { SITE } from '../data/site';
import { Link } from '../lib/router';

export const About: React.FC = () => {
  const [visitorIp, setVisitorIp] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('https://api.ipify.org?format=json', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ip?: string } | null) => {
        if (data?.ip) setVisitorIp(data.ip);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">about</h1>
        <p className="mt-1 text-muted">{SITE.location}</p>
      </header>

      <div className="space-y-3 border-t border-border pt-4">
        <p>
          Hello! I&apos;m {SITE.shortName}
          {visitorIp ? (
            <>
              , and you are <strong className="font-mono font-semibold text-ink">{visitorIp}</strong>
            </>
          ) : null}
          . Nice to meet you!
        </p>

        <p>
          You&apos;re currently visiting my personal website. I use it to document backend systems,
          cloud infrastructure, and things I&apos;m building. If you want to see how it is built,
          check the <Link to="/colophon">colophon</Link>.
        </p>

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
