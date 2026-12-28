import type { ProjectEntry } from '../types';

export const PROJECTS: ProjectEntry[] = [
  {
    id: 'speakit',
    name: 'SpeakIT',
    summary:
      'Distributed speech/voice conversion platform integrating AWS Polly, ElevenLabs, and Sarvam AI across 20+ languages with sub-200ms latency. Includes an AWS Lambda + SNS + Budgets cost-control pipeline, Docker on EC2, GitHub Actions + Coolify CI/CD, and Sentry/New Relic observability.',
    role: 'Architecture, Spring Boot backend, AWS infrastructure, and CI/CD',
    stack: ['Java', 'Spring Boot 3', 'AWS Polly', 'ElevenLabs', 'Sarvam AI', 'Docker', 'AWS EC2'],
    featured: true,
    links: [
      { label: 'live', href: 'https://speakit.mohitur.com' },
      { label: 'github', href: 'https://github.com/Mohitur669/speakit' },
    ],
  },
  {
    id: 'sync-code',
    name: 'SyncCode (Realtime Collaborative Code Editor)',
    summary:
      'Browser-based collaborative code editor using Monaco Editor and Socket.io rooms to synchronize keystrokes and cursor state across connected clients.',
    role: 'Full-stack WebSocket server and editor client',
    stack: ['Node.js', 'Socket.io', 'React', 'Monaco Editor'],
    featured: true,
    links: [
      { label: 'live', href: 'https://editor.mohitur.com' },
      { label: 'github', href: 'https://github.com/Mohitur669/code-editor' },
    ],
  },
  {
    id: 'home-server',
    name: 'Self-Hosted Home Server & Homelab',
    summary:
      'Containerized Linux homelab running 20+ self-hosted services across admin and monitoring (Portainer, AdGuard Home, Beszel, OASM, Code-Server, Heimdall), productivity and automation (Nextcloud, OnlyOffice, Stirling PDF, n8n), media (Jellyfin, Sonarr, Radarr, Prowlarr), and utilities (PostgreSQL, RustDesk).',
    role: 'System administration and container orchestration',
    stack: ['Linux', 'Docker', 'Portainer', 'AdGuard Home', 'Nextcloud', 'n8n', 'Jellyfin', 'PostgreSQL'],
    featured: true,
  },
  {
    id: 'olympic-analysis',
    name: 'Olympic Athlete Analytics',
    summary:
      'Exploratory data analysis dashboard covering 120 years of Olympic athlete demographics and medal counts.',
    role: 'Data cleaning, aggregations, and interactive visualizations',
    stack: ['Python', 'Pandas', 'NumPy', 'Streamlit', 'Plotly'],
    featured: false,
    links: [{ label: 'github', href: 'https://github.com/Mohitur669/Olympic-Athlete-Analysis' }],
  },
  {
    id: 'amazon-scraper',
    name: 'Amazon Product Scraper',
    summary:
      'Python utility to extract structured product titles, prices, and ratings from search listings into CSV.',
    role: 'HTML parsing and CSV pipeline',
    stack: ['Python', 'BeautifulSoup4', 'Requests'],
    featured: false,
    links: [{ label: 'github', href: 'https://github.com/Mohitur669/Amazon-Web-Scraping' }],
  },
  {
    id: 'covid-tracker',
    name: 'COVID-19 Global Data Pipeline',
    summary:
      'SQL analysis pipeline using window functions and CTEs, paired with Tableau Public dashboards.',
    role: 'SQL modeling and dashboarding',
    stack: ['SQL', 'PostgreSQL', 'Tableau Public'],
    featured: false,
    links: [
      { label: 'github', href: 'https://github.com/Mohitur669/COVID-19-Data-Exploration' },
      { label: 'tableau', href: 'https://public.tableau.com/app/profile/mohitur' },
    ],
  },
];
