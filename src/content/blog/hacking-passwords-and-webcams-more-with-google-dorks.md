---
title: Hacking Passwords and Webcams & more with Google Dorks
date: '2021-02-01'
tags:
  - LearnWeb
  - Security
summary: >-
  How search engine crawlers index misconfigured servers, and how security
  researchers use Google Dork operators like site:, inurl:, intitle:, and
  filetype: to audit exposed assets.
draft: false
---

When you type a normal query into Google, ranking algorithms return the most relevant public web pages. **Google Dorking** (or Google Hacking) uses advanced search operators to bypass broad ranking and pinpoint specific files, configuration leaks, or exposed interfaces that search crawlers have indexed.

## How search engines index sensitive files

Search engines discover pages by following links and reading `sitemap.xml` files with automated crawlers (spiders). Every file on a web server lives under a directory path. Normally, sensitive files—database credentials, `.env` files, backup archives, and admin consoles—are blocked via server rules, authentication, or `robots.txt` / `noindex` directives.

When a developer forgets to restrict access to a directory or leaves directory listing enabled, crawlers can index those paths just like normal web pages.

## Common Google Dork operators

- `site:` — Restricts results to a specific domain or TLD (e.g., `site:example.com`).
- `inurl:` — Matches pages whose URL contains a specific string (e.g., `inurl:wp-config.php`).
- `intext:` — Matches pages containing specific body text (e.g., `intext:DB_PASSWORD`).
- `intitle:` — Matches text inside the HTML `<title>` tag.
- `filetype:` — Filters results by file extension (`txt`, `sql`, `env`, `log`, `pdf`).

Combining them lets auditors quickly check whether sensitive files are accidentally public:

```text
site:example.com inurl:wp-config.php intext:DB_PASSWORD
```

## Examples used in security audits (OSINT)

Security teams and penetration testers routinely run dork queries during passive reconnaissance to spot misconfigurations before attackers do:

**Exposed credential or config files:**

```text
inurl:login.txt filetype:txt
intitle:settings.py intext:EMAIL_HOST_PASSWORD -git -stackoverflow
```

**Public admin and monitoring portals:**

```text
intitle:"admin console" inurl:login site:*.edu | site:*.gov
inurl:"/zabbix/index.php"
```

**Unprotected network camera interfaces:**

```text
intitle:"Live View / - AXIS"
inurl:"CgiStart?page="
intitle:"WJ-NTI 04 Main Page"
```

## How to protect your servers

- Never place secrets, backups, or config files inside a public web root.
- Disable directory indexing (`Options -Indexes` in Apache, `autoindex off` in Nginx).
- Require authentication and IP allowlisting on admin panels and camera UIs.
- Use `robots.txt` and `X-Robots-Tag: noindex` for non-public routes (while remembering `robots.txt` is advisory, not access control).
