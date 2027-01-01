---
title: 'Automated VAPT & Dependency Remediation: Bridging Dependabot with AI Agents'
date: '2026-10-30'
tags:
  - DevSecOps
  - Security
  - AI
  - Automation
summary: >-
  Why Dependabot alert fatigue stalls solo teams—and how SpeakIT's three-phase VAPT pipeline pairs dependabot_report.py, deterministic npm overrides in auto-fix-npm.py, and test-gated Maven upgrades.
draft: false
---

## The Backstory: Drowning in Transitive CVE Alerts

Every polyglot repository eventually hits Dependabot alert fatigue. Between a Java/Maven backend and a TypeScript/Angular frontend, a single upstream advisory in a transitive package like `undici`, `tar`, or `jackson-databind` can spawn five overlapping alerts across lockfiles. Clicking through GitHub's Security tab one alert at a time eats entire weekends, while blindly running `npm audit fix --force` breaks Angular builds with major-version jumps.

We needed a repeatable **Vulnerability Assessment and Penetration Testing (VAPT)** workflow that turned raw GitHub Security alerts into a prioritized queue, handled deterministic `npm` overrides automatically, and isolated breaking `pom.xml` upgrades behind `mvn test` gates.

## Step 1: Aggregate CVEs and Score Severity in `.github/scripts/dependabot_report.py`

A scheduled workflow (`.github/workflows/dependabot-report.yml`) invokes `dependabot_report.py` to pull paginated Dependabot alerts from the GitHub REST API, normalize CVSS v3/v4 vectors and EPSS exploitability scores, and sort every open alert by severity:

```python
# .github/scripts/dependabot_report.py
SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "moderate": 2, "low": 3}

UPGRADE_HINTS = {
    "npm": {
        "direct": "npm install {name}@^{version}",
        "transitive": (
            "Transitive dependency — bump the parent package, or pin it:\n"
            '  package.json  "overrides": {{ "{name}": "^{version}" }}'
        ),
    },
    "maven": {
        "direct": "Set <version>{version}</version> for {name} in pom.xml",
    },
}
```

From one API pass, `dependabot_report.py` writes `alerts.json` (unmodified API ground truth), `agent-queue.json` (a severity-ordered work queue), per-alert fix briefs, and styled HTML/PDF audit reports.

## Step 2: Fast-Track Deterministic `npm` Overrides in `auto-fix-npm.py`

Locally, `scripts/dependabot-vapt/generate-vapt-reports.sh` provisions a Python environment, verifies `gh` CLI permissions, and triggers `scripts/dependabot-vapt/auto-fix-npm.py`. For direct dependencies, `update_package_json` bumps the version in `dependencies` or `devDependencies`; for transitive packages, `_sync_override` pins the patched version under `frontend/package.json` `overrides`:

```python
# scripts/dependabot-vapt/auto-fix-npm.py
def _sync_override(data, pkg, target, is_direct):
    overrides = data.setdefault("overrides", {})
    if not is_direct:
        overrides[pkg] = f"^{target}"
    elif pkg in overrides:
        overrides[pkg] = target

def update_package_json(pkg, target):
    pkg_path = Path("frontend/package.json")
    with open(pkg_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    replaced = False
    for section in ["dependencies", "devDependencies"]:
        if section in data and pkg in data[section]:
            data[section][pkg] = target
            replaced = True

    _sync_override(data, pkg, target, replaced)
    with open(pkg_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
```

## Step 3: Gate Every Bump With Install, Build, and Tests

Automation without a rollback gate is worse than manual editing. `process_package_fix` runs `npm install` followed by `npm run build && npm test -- --watch=false` inside `frontend/`. If either step exits non-zero, it immediately executes `git checkout package.json package-lock.json` and skips that package, leaving the branch clean:

```python
# scripts/dependabot-vapt/auto-fix-npm.py
if not run_cmd("npm install", cwd="frontend"):
    print(f"Skipping {pkg} due to install failure.")
    run_cmd("git checkout package.json", cwd="frontend")
    return False

if not run_cmd("npm run build && npm test -- --watch=false", cwd="frontend"):
    print(f"Skipping {pkg} due to test/build failure.")
    run_cmd("git checkout package.json package-lock.json", cwd="frontend")
    return False
```

## Step 4: Route Maven CVEs Through the Agentic `mvn test` Gate

Backend vulnerabilities in `pom.xml` (such as Spring Boot starters or transitive Netty/Jackson advisories) stay in `agent-queue.json`. `fix-alerts.py` auto-detects the verification command for Maven/frontend repos and gates every AI-assisted patch before committing:

```python
# scripts/dependabot-vapt/fix-alerts.py
if os.path.exists("frontend/package.json"):
    verify_cmd = "npm --prefix frontend ci && npm --prefix frontend run build && npm --prefix frontend test -- --watch=false"
elif os.path.exists("pom.xml"):
    verify_cmd = "./mvnw -B verify"
```

## Lessons & Trade-offs

- **Separate deterministic from judgment calls:** 80% of frontend CVEs are safe transitive overrides; automating those with build/test rollbacks frees time for the 20% of backend upgrades that actually need engineering judgment.
- **Audit trail:** Keeping `alerts.json` and generated PDF/HTML reports gives an instant compliance snapshot after every patch cycle.
