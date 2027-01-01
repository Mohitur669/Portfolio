---
title: "DevSecOps for Solo Developers: Automating Vulnerability Triage with CodeQL, Dependabot, and AI Agents"
date: 2026-09-28
tags:
  - DevSecOps
  - Security
  - AI
  - Automation
  - CI/CD
summary: "How a solo full-stack developer avoids drowning in CodeQL and Dependabot alerts using a four-stage triage pipeline under scripts/dependabot-vapt/ with automatic git rollbacks."
draft: false
---

## The Backstory: Security Triage Without a Security Team

On a solo-engineered SaaS, security scanners are a double-edged sword. Turning on Dependabot and CodeQL immediately catches real risks—like unvalidated path parameters or vulnerable transitive parsers—but it also creates an endless stream of alerts across `backend/` and `frontend/`. Without automation, you either ignore the Security tab until it becomes overwhelming, or you spend every Sunday manually copying CVE numbers into `package.json` and `pom.xml`.

To keep SpeakIT's alert backlog near zero without sacrificing build stability, we built a four-stage local remediation pipeline under `scripts/dependabot-vapt/` that bridges GitHub Security exports, deterministic `npm` patching, and AI-assisted CodeQL/Maven fixes behind strict test gates.

## Pipeline Architecture

```text
GitHub Security API (Dependabot + CodeQL)
  |
  v (1. Ingestion)
export-dependabot-alerts.py / export-code-scanning-alerts.py
  |
  v (2. Queue Synthesis)
generate-vapt-reports.sh ===> agent-queue.json + fix briefs
  |
  +---> auto-fix-npm.py -----> updates frontend/package.json overrides + runs tests
  +---> fix-alerts.py -------> feeds backend/SAST briefs to AI agent CLI
  |
  v (3. Verification Gate)
Vitest / Maven test suite ---> Pass? Commit. Fail? Automatic git rollback.
```

## Step 1: Deduplicate Overlapping Alerts Into `agent-queue.json`

A single vulnerable transitive package in `package-lock.json` frequently triggers multiple Dependabot alerts at once. `get_npm_groups` in `scripts/dependabot-vapt/auto-fix-npm.py` reads `agent-queue.json`, skips packages already processed (`processed_pkgs`), and collapses duplicate alerts into a single package upgrade target while tracking every alert number it closes:

```python
# scripts/dependabot-vapt/auto-fix-npm.py
def resolve_queue_path() -> Path:
    candidates = [
        Path("reports/dependabot-vapt/agent-queue.json"),
        Path("reports/dependabot/agent-queue.json"),
    ]
    for p in candidates:
        if p.exists():
            return p
    print("Queue file not found. Exiting.")
    sys.exit(1)

def get_npm_groups(queue):
    processed_pkgs = {
        'vitest', 'tar', 'hono', '@hono/node-server',
        'immutable', 'express-rate-limit', 'undici',
        '@angular/core', '@angular/compiler'
    }
    groups = []
    seen_pkgs = set(processed_pkgs)
    for item in queue:
        if item.get("ecosystem") != "npm":
            continue
        pkg = item.get("package")
        if pkg in seen_pkgs:
            continue
        seen_pkgs.add(pkg)
        groups.append({
            "alert": item.get("alert_number"),
            "closes": item.get("closes_alerts", []),
            "pkg": pkg,
            "target": item.get("target_version"),
        })
    return groups
```

## Step 2: Apply Deterministic Fixes With Automatic Rollback

For each grouped package, `process_package_fix` writes the target version into `frontend/package.json`, regenerates `package-lock.json` via `npm install`, and executes `npm run build && npm test -- --watch=false`. Any non-zero exit code triggers `git checkout` immediately:

```python
# scripts/dependabot-vapt/auto-fix-npm.py
if not run_cmd("npm run build && npm test -- --watch=false", cwd="frontend"):
    print(f"Skipping {pkg} due to test/build failure.")
    run_cmd("git checkout package.json package-lock.json", cwd="frontend")
    return False
```

## Step 3: Route CodeQL SAST and Maven Alerts to `fix-alerts.py`

Static analysis findings from CodeQL—such as taint-analysis warnings requiring `voiceId.matches("^[a-zA-Z0-9_-]+$")` validation in `TtsController.java`—and breaking Maven upgrades in `pom.xml` cannot be fixed by JSON overrides. `fix-alerts.py` feeds self-contained remediation briefs to an AI agent CLI gated by `VERIFY_CMD`:

```python
# scripts/dependabot-vapt/fix-alerts.py
agent_cmd = os.environ.get("AGENT_CMD", "agy")
report_dir = os.environ.get("REPORT_DIR", "reports/dependabot-vapt")
queue_file = os.path.join(report_dir, "agent-queue.json")
if os.path.exists("pom.xml"):
    verify_cmd = "./mvnw -B verify"
```

## Lessons & Trade-offs

- **Tests are the safety net:** AI-assisted remediation only works reliably when `npm test` and `mvn test` act as hard binary gates.
- **Deterministic first, agentic second:** Never spend LLM tokens on a deterministic `npm` override that a 40-line Python script can apply and verify in seconds.
