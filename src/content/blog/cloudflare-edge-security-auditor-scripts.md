---
title: "Auditing Cloudflare Edge Security: Anti-Scraping, IP Spoofing, and Log Forensics"
date: 2026-11-04
tags:
  - Python
  - Security
  - Cloudflare
  - DevSecOps
summary: "Why trusting WAF dashboard toggles blindly fails—and how SpeakIT's scripts/cloudflare-scan/ Python suite verifies anti-scraping, catches IP-header spoofing, and turns edge logs into IP Lists."
draft: false
---

## The Backstory: Never Trust a WAF Rule You Haven't Probed

Cloudflare WAF rules and hotlink protection look reassuring in a dashboard, but edge rules are notoriously easy to misconfigure. A single overly broad `User-Agent` exception can let scrapers drain your R2 CDN bandwidth, while a misconfigured proxy header trust chain (`X-Forwarded-For` vs. `CF-Connecting-IP`) can let an attacker spoof arbitrary IPs and sail straight past backend rate limits. Meanwhile, legitimate clients—like our native iOS `AVPlayer`—can accidentally get blocked by bot rules if headers aren't tested together.

Rather than guessing whether our edge rules actually held up, we built `scripts/cloudflare-scan/`: a custom Python security suite that actively probes our CDN and API endpoints and turns raw Cloudflare edge logs into reviewed WAF blocklists.

## Step 1: Verify CDN Anti-Scraping Rules With `bucket-protection.py`

`scripts/cloudflare-scan/bucket-protection.py` tests Cloudflare WAF Custom Rules and Hotlink Protection against real CDN URLs listed in `data/cdn-url-list.txt`. It replays automated scraper profiles (`python-requests/2.31.0`, `curl/8.7.1`, `Wget/1.21.4`, `Scrapy/2.11.2`) alongside legitimate control profiles (iOS App and Desktop Browser).

Built on Python 3's standard library (`urllib.request`, `ssl`) with optional `rich` progress tables, `reportlab` PDF export, and `openpyxl` Excel reporting, it flags any bot `200 OK` or blocked legitimate client immediately:

```python
# scripts/cloudflare-scan/bucket-protection.py
SCRAPER_PROFILES = {
    "1": {
        "name": "Python Scraper (requests/urllib)",
        "user_agent": "python-requests/2.31.0",
        "method": "GET",
        "is_bot": True,
    },
    "2": {
        "name": "cURL CLI Tool",
        "user_agent": "curl/8.7.1",
        "method": "GET",
        "is_bot": True,
    },
    # Wget, Scrapy, Go-http-client, plus legitimate iOS & browser controls...
}
```

## Step 2: Test Proxy Header Sanitization With `ip-header-spoof-protection.py`

If an origin server trusts client-supplied `X-Forwarded-For`, `X-Real-IP`, `CF-Connecting-IP`, or `True-Client-IP` headers without stripping them at the edge, attackers can rotate forged IP headers on every request to bypass `RateLimitAspect`. `scripts/cloudflare-scan/ip-header-spoof-protection.py` reads `PROD_API_URL` from `backend/.env` (or `--url`, e.g., `https://api.example.com`) and fires probes carrying spoofed IP headers:

```python
# scripts/cloudflare-scan/ip-header-spoof-protection.py
def load_env_variables(filepath: str) -> Dict[str, str]:
    env_vars = {}
    if not os.path.exists(filepath):
        return env_vars
    with open(filepath, "r", encoding="utf-8") as f:
        for line in f:
            clean = line.strip()
            if clean and not clean.startswith("#") and "=" in clean:
                key, val = clean.split("=", 1)
                env_vars[key.strip()] = val.strip().strip('"').strip("'")
    return env_vars
```

By inspecting `CF-Ray` headers and rate-limit responses across forged headers, the script verifies that Cloudflare and the upstream proxy overwrite untrusted client headers before `IpUtil.getClientIp(...)` ever reads them.

## Step 3: Score Edge HTTP Logs and Build WAF Rules With `log-security-auditor.py`

After `logpush-fetcher.py` exports edge HTTP logs to CSV, `scripts/cloudflare-scan/log-security-auditor.py` streams the file and flags credential/config probes (`.env`, `.git`, `wp-config.php`, `actuator/env`, `actuator/heapdump`, `id_rsa`, `*.sql`/`*.zip` backups) that received an edge `2xx` status:

```python
# scripts/cloudflare-scan/log-security-auditor.py
HIGH_RISK_PATH_PATTERNS = [
    r"(^|/)\.env(?:[.\-_]|\b|$)",
    r"(^|/)\.git(?:/|$)",
    r"(^|/)\.aws(?:/|$)",
    r"(^|/)\.ssh(?:/|$)",
    r"(^|/)actuator/(?:env|heapdump|threaddump|configprops)",
    r"(^|/)(?:database|dump|backup)[^/]*\.(?:sql|tar|gz|zip|bak)",
]
```

To avoid locking out legitimate users or search crawlers, `log-security-auditor.py` enforces strict safety guardrails:
1. IPv6 addresses are grouped by `/64` prefix, while non-public IPs, allow-listed CIDRs, and reverse-DNS-verified bots (`Googlebot`, `Bingbot`, `Applebot`) are excluded automatically.
2. High request rate alone only recommends `MANAGED-CHALLENGE`; `BLOCK` requires explicit scanner intent (sensitive probe paths, scanner `User-Agent`, or fake search-bot spoofing).
3. Optional `--live` checks issue read-only `GET` requests without redirects, enforce TLS verification, and verify hostnames resolve only to public IPs.
4. Outputs include `blocklist_ips.txt`, `challenge_ips.txt`, `cloudflare_list_import.csv`, and ready-to-paste `waf_rules.txt` expressions—and `--push-list` stays a dry-run unless `--apply` is explicitly supplied.

## Lessons & Trade-offs

- **Continuous verification beats assumptions:** Running `bucket-protection.py` and `ip-header-spoof-protection.py` after any WAF or proxy change catches silent regressions immediately.
- **Human-in-the-loop blocking:** Requiring `--apply` before mutating Cloudflare IP Lists prevents a noisy log spike from ever auto-banning real traffic.
