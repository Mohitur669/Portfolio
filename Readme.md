# Mohd Mohitur Rahaman — Personal Site

Content-first personal site built with React, Vite, TypeScript (strict), and Tailwind CSS. Every route is pre-rendered to static HTML at build time, with build-time Markdown compilation and Shiki syntax highlighting.

## Commands

```bash
npm run dev        # Start local dev server (includes draft posts)
npm run typecheck  # Run strict TypeScript check
npm test           # Run Vitest unit tests
npm run build      # Typecheck, build client + SSR, pre-render static HTML and sitemap
npm run preview    # Preview built dist/ locally
```

## How to add a blog post

1. Create a Markdown file in `src/content/blog/`, for example `src/content/blog/my-new-post.md`.
2. Add YAML frontmatter at the top:

```markdown
---
title: Post title
date: 2026-12-28
tags:
  - java
  - aws
summary: One-sentence summary for the blog list and RSS feed.
draft: false
---

Your Markdown content here. Fenced code blocks are syntax-highlighted at build time.
```

3. Set `draft: true` to preview locally in `npm run dev` while excluding the post from production builds and `sitemap.xml`.
4. Run `npm run build`. The post will appear on `/`, `/blog`, `/archive`, `/blog/my-new-post`, and `sitemap.xml`.

## How to add or update a project

1. Edit `src/data/projects.ts` and add a `ProjectEntry` object to `PROJECTS`:

```ts
{
  id: 'project-slug',
  name: 'Project Name',
  summary: 'What the project does in 1–2 sentences.',
  role: 'Your role on the project',
  stack: ['Java', 'Spring Boot', 'AWS'],
  featured: true, // true shows on Home (up to 4 featured projects)
  links: [
    { label: 'github', href: 'https://github.com/...' },
  ],
}
```

2. Run `npm run typecheck && npm run build`.
