import React, { useEffect, useState } from 'react';
import { ABOUT } from '../data/about';
import { SITE } from '../data/site';
import { Link } from '../lib/router';
import { SocialIcon } from '../components/Icons';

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
        <div className="flex flex-wrap items-center gap-3.5 pt-1">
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
      </section>
    </div>
  );
};
