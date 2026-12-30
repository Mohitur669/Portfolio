# Portfolio Blog Inventory — Final Status

- **Total posts:** 35 (all `status: done`, 0 drafts, 0 subfolders)
- **Format:** Plain Markdown (`.md`) with `title`, `date`, `tags`, `summary`, `draft`.
- **Renderer updates:**
  - `src/lib/vite-markdown.ts` + `src/lib/posts.ts` + `src/entry-server.tsx`: split `?meta` vs lazy `.md` HTML chunks so main client JS dropped from `731.53 kB` to `211 kB` while keeping 100% static HTML pre-rendering.
  - Replaced `mermaid` fences in 6 Dec 2026 posts with Shiki-supported `text` ASCII diagrams.
- **All 35 posts** now follow the story-driven format (`## The Backstory: ...` problem statement, naive fix failure, step-by-step build, twist, payoff, try it yourself, and `/blog/<slug>` contextual cross-links).
- **Security & privacy:** Removed exact `$20.00` AWS budget threshold from `ses-billing-circuit-breaker-and-async-alerts.md`; zero secrets, ARNs, account IDs, or private domains in `src/content/blog/`.
