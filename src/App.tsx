import React, { useEffect, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { Layout } from './components/Layout';
import { RouterProvider, useRouter } from './lib/router';
import { buildCanonicalUrl, buildFullTitle, type PageMeta } from './lib/seo';
import { getPostBySlug } from './lib/posts';
import { SITE } from './data/site';
import { Home } from './pages/Home';
import { Projects } from './pages/Projects';
import { Blog } from './pages/Blog';
import { BlogPost } from './pages/BlogPost';
import { Archive } from './pages/Archive';
import { Now } from './pages/Now';
import { Uses } from './pages/Uses';
// import { Videos } from './pages/Videos';
import { About } from './pages/About';
import { Colophon } from './pages/Colophon';
import { NotFound } from './pages/NotFound';

export function resolveRouteMeta(pathname: string): PageMeta {
  if (pathname === '/') {
    return {
      title: SITE.name,
      description: SITE.intro,
      path: '/',
      type: 'profile',
    };
  }
  if (pathname === '/projects') {
    return {
      title: 'Projects',
      description: `Software, cloud, and AI projects by ${SITE.name}.`,
      path: '/projects',
    };
  }
  if (pathname === '/blog') {
    return {
      title: 'Blog',
      description: `Technical writing and notes by ${SITE.name}.`,
      path: '/blog',
    };
  }
  if (pathname.startsWith('/blog/')) {
    const slug = pathname.slice('/blog/'.length);
    const post = getPostBySlug(slug);
    if (post) {
      return {
        title: post.title,
        description: post.summary || SITE.tagline,
        path: `/blog/${post.slug}`,
        type: 'article',
        post,
      };
    }
  }
  if (pathname === '/archive') {
    return {
      title: 'Archive',
      description: `Posts by ${SITE.name}, grouped by year.`,
      path: '/archive',
    };
  }
  if (pathname === '/now') {
    return {
      title: 'Now',
      description: `What ${SITE.shortName} is working on right now.`,
      path: '/now',
    };
  }
  if (pathname === '/uses') {
    return {
      title: 'Uses',
      description: `Languages, frameworks, and tools used by ${SITE.shortName}.`,
      path: '/uses',
    };
  }
  // if (pathname === '/videos') {
  //   return {
  //     title: 'Videos',
  //     description: `Talks and technical videos by ${SITE.name}.`,
  //     path: '/videos',
  //   };
  // }
  if (pathname === '/about') {
    return {
      title: 'About',
      description: `About ${SITE.name} and how to get in touch.`,
      path: '/about',
      type: 'profile',
    };
  }
  if (pathname === '/colophon') {
    return {
      title: 'Colophon',
      description: `How ${SITE.shortName}'s personal website is built.`,
      path: '/colophon',
    };
  }
  return {
    title: '404 — Page not found',
    description: 'The requested page does not exist.',
    path: '/404',
    noindex: true,
  };
}

const RouteView: React.FC = () => {
  const { pathname } = useRouter();

  useEffect(() => {
    const meta = resolveRouteMeta(pathname);
    document.title = buildFullTitle(meta.title);

    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) {
      descEl.setAttribute('content', meta.description);
    }
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl && !meta.noindex) {
      canonicalEl.setAttribute('href', buildCanonicalUrl(meta.path));
    }
  }, [pathname]);

  let page: React.ReactNode;
  if (pathname === '/') {
    page = <Home />;
  } else if (pathname === '/projects') {
    page = <Projects />;
  } else if (pathname === '/blog') {
    page = <Blog />;
  } else if (pathname.startsWith('/blog/')) {
    const slug = pathname.slice('/blog/'.length);
    page = slug ? <BlogPost slug={slug} /> : <NotFound />;
  } else if (pathname === '/archive') {
    page = <Archive />;
  } else if (pathname === '/now') {
    page = <Now />;
  } else if (pathname === '/uses') {
    page = <Uses />;
  // } else if (pathname === '/videos') {
  //   page = <Videos />;
  } else if (pathname === '/about') {
    page = <About />;
  } else if (pathname === '/colophon') {
    page = <Colophon />;
  } else {
    page = <NotFound />;
  }

  return <Layout>{page}</Layout>;
};

export const App: React.FC<{ initialPath?: string }> = ({ initialPath }) => {
  const [telemetry, setTelemetry] = useState(false);

  useEffect(() => {
    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') {
      setTelemetry(true);
    }
  }, []);

  return (
    <RouterProvider initialPath={initialPath}>
      <RouteView />
      {telemetry && (
        <>
          <Analytics />
          <SpeedInsights />
        </>
      )}
    </RouterProvider>
  );
};

export default App;
