/// <reference types="vite/client" />

declare module '*.md' {
  import type { BlogFrontmatter } from './types';
  export const frontmatter: BlogFrontmatter;
  export const html: string;
  export const readingTime: string;
  const value: {
    frontmatter: BlogFrontmatter;
    html: string;
    readingTime: string;
  };
  export default value;
}
