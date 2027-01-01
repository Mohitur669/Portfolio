import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { loadPostHtml } from './posts';

interface RouterContextValue {
  pathname: string;
  navigate: (to: string) => void;
}

const RouterContext = createContext<RouterContextValue>({
  pathname: '/',
  navigate: () => {},
});

export function normalizePath(path: string): string {
  const pathOnly = path.split('#')[0]?.split('?')[0] ?? '/';
  if (!pathOnly || pathOnly === '/') return '/';
  const cleaned = pathOnly.replace(/\/+$/, '');
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

export function scrollToAnchor(hash: string): void {
  if (typeof window === 'undefined' || !hash) return;
  const id = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!id) return;

  let attempts = 0;
  const tryScroll = () => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (attempts < 12) {
      attempts += 1;
      setTimeout(tryScroll, 50);
    }
  };
  requestAnimationFrame(tryScroll);
}

export const RouterProvider: React.FC<{
  initialPath?: string;
  children: React.ReactNode;
}> = ({ initialPath, children }) => {
  const [pathname, setPathname] = useState<string>(() =>
    normalizePath(initialPath ?? (typeof window !== 'undefined' ? window.location.pathname : '/'))
  );

  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizePath(window.location.pathname));
      if (window.location.hash) {
        scrollToAnchor(window.location.hash);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string) => {
    const [rawPath, rawHash] = to.split('#');
    const next = normalizePath(rawPath || '/');
    const hash = rawHash ? `#${rawHash}` : '';

    if (typeof window !== 'undefined') {
      const currentFull = `${normalizePath(window.location.pathname)}${window.location.hash}`;
      const targetFull = `${next}${hash}`;
      if (currentFull !== targetFull) {
        window.history.pushState({}, '', targetFull);
      }
      if (hash) {
        scrollToAnchor(hash);
      } else {
        window.scrollTo(0, 0);
      }
    }
    setPathname(next);
  }, []);

  return (
    <RouterContext.Provider value={{ pathname, navigate }}>
      {children}
    </RouterContext.Provider>
  );
};

export function useRouter(): RouterContextValue {
  return useContext(RouterContext);
}

interface LinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string;
}

export const Link: React.FC<LinkProps> = ({
  to,
  onClick,
  onMouseEnter,
  onFocus,
  onTouchStart,
  children,
  ...rest
}) => {
  const { navigate } = useRouter();

  const prefetchIfBlog = () => {
    if (to.startsWith('/blog/')) {
      const slug = normalizePath(to).slice('/blog/'.length);
      if (slug) void loadPostHtml(slug);
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onClick) onClick(e);
    if (
      e.defaultPrevented ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      rest.target === '_blank'
    ) {
      return;
    }
    e.preventDefault();
    navigate(to);
  };

  return (
    <a
      href={to}
      onClick={handleClick}
      onMouseEnter={(e) => {
        prefetchIfBlog();
        onMouseEnter?.(e);
      }}
      onFocus={(e) => {
        prefetchIfBlog();
        onFocus?.(e);
      }}
      onTouchStart={(e) => {
        prefetchIfBlog();
        onTouchStart?.(e);
      }}
      {...rest}
    >
      {children}
    </a>
  );
};
