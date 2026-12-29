export interface SocialLink {
  label: string;
  href: string;
  icon: 'github' | 'linkedin' | 'x' | 'email';
}

export interface SiteConfig {
  name: string;
  shortName: string;
  tagline: string;
  subTagline?: string;
  intro: string;
  location: string;
  email: string;
  resumeUrl: string;
  url: string;
  avatar: string;
  avatarAlt: string;
  ogImage: string;
  twitterHandle: string;
  socials: SocialLink[];
}

export interface TimelineEntry {
  id: string;
  kind: 'experience' | 'education' | 'certification';
  period: string;
  title: string;
  organization: string;
  url?: string;
  logo?: string;
  summary?: string;
  highlights?: string[];
}

export interface ProjectEntry {
  id: string;
  name: string;
  summary: string;
  role: string;
  stack: string[];
  featured: boolean;
  links?: {
    label: string;
    href: string;
  }[];
}

export interface NowData {
  lastUpdated: string;
  items: {
    heading: string;
    body: string;
  }[];
}

export interface UsesCategory {
  category: string;
  items: {
    name: string;
    note?: string;
    href?: string;
  }[];
}

export interface SkillGroup {
  label: string;
  items: string[];
}

export interface VideoEntry {
  id: string;
  title: string;
  date?: string;
  youtubeId: string;
  summary?: string;
}

export interface BlogFrontmatter {
  title: string;
  date: string;
  tags: string[];
  summary: string;
  draft?: boolean;
}

export interface BlogPost extends BlogFrontmatter {
  slug: string;
  html: string;
  readingTime: string;
  year: string;
}
