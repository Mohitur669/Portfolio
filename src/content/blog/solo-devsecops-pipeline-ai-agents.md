---
title: >-
  DevSecOps for Solo Developers: Automating Vulnerability Triage with CodeQL,
  Dependabot, and AI Agents
date: '2026-09-28'
tags:
  - DevSecOps
  - Security
  - AI
  - Automation
  - CI/CD
summary: >-
  How we built a pragmatic, automated security pipeline that aggregates SAST/SCA
  alerts into structured agent briefs, auto-generates verified dependency fixes,
  and enforces CI gates without a dedicated security team.
draft: false
---

## The Problem and Constraints

As an independent software engineer running a full-stack SaaS like SpeakIT, security is non-negotiable. Modern full-stack applications pull in hundreds of transitive dependencies across frontend (`npm`) and backend (`Maven/Gradle`), alongside intricate custom business logic dealing with authentication, file uploads, and payment webhooks.

Security scanners like GitHub CodeQL (Static Application Security Testing - SAST) and Dependabot (Software Composition Analysis - SCA) are phenomenal at finding vulnerabilities. The challenge is **triage fatigue**:

1. **Volume**: A single scanner run can generate 25 Dependabot alerts and 10 CodeQL findings (e.g. potential taint flows, unvalidated input, or vulnerable nested subdependencies).
2. **Context Switching**: For a solo engineer, stopping feature development to manually inspect every CVE advisory, edit `package.json` overrides, upgrade versions, test for breaking changes, and craft PRs consumes entire weekends.
3. **The AI Slop Trap**: Simply piping raw CVE descriptions to an unconstrained LLM generates superficial or broken code fixes that fail compilation, break existing APIs, or introduce new regressions.

We needed an **automated, self-healing DevSecOps loop**: a pipeline that fetches alerts via the GitHub REST API, synthesizes them into prioritized "agent fix briefs", executes automated remediation scripts, verifies fixes via local unit and integration test suites, and gates pull requests with strict validation.

> **ADR 006: Automated DevSecOps Pipeline with Structured AI Agent Briefs** (Accepted)
>
> - **Context:** Manual vulnerability triage and SCA dependency upgrades overwhelmed solo engineering bandwidth.
> - **Decision:** Build a Python-driven VAPT pipeline that exports GitHub CodeQL/Dependabot alerts into structured agent briefs, auto-resolves npm/Maven overrides, and executes fixes in isolated git worktrees verified by local test suites.
> - **Consequences:** Reduced vulnerability remediation time from days to minutes. AI agent modifications are strictly bounded by automated compiler and test suite assertions.

## Architecture of the Self-Healing Pipeline

The pipeline is split into three coordinated stages:

```
[GitHub Security API]
       |
       v (1. Ingestion)
[export-dependabot-alerts.py / export-code-scanning-alerts.py]
       |
       v (2. Synthesis)
[generate-vapt-reports.sh] ===> Creates `agent-queue.json` & Fix Briefs
       |
       v (3. Automated Remediation)
[auto-fix-npm.py] ---------> Upgrades package overrides & validates `npm test`
[fix-alerts.py (Agentic)] -> Pipes brief to AI agent (Antigravity/Claude Code)
       |
       v (4. Verification Gate)
[Test Runner (Vitest / Maven)] -> Passes? Merge commit. Fails? Automatic Rollback.
```

## Stage 1: API Alert Ingestion & Prioritization

Instead of parsing messy browser dashboards, our Python scripts query the GitHub Security REST API using authenticated GitHub CLI credentials:

```python
# export-dependabot-alerts.py (speakit/scripts/dependency-vapt-pipeline)
import subprocess, json, csv

def fetch_alerts(repo):
    cmd = ["gh", "api", "--paginate", f"/repos/{repo}/dependabot/alerts?state=open"]
    result = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(result.stdout)

def sort_by_severity(alerts):
    weights = {"critical": 4, "high": 3, "medium": 2, "low": 1}
    return sorted(alerts, key=lambda a: weights.get(a["security_advisory"]["severity"], 0), reverse=True)
```

The script categorizes alerts into:
- **Direct Dependencies**: Upgrade immediately in root manifests.
- **Transitive / Nested Dependencies**: Handled via npm `overrides` or Maven `<dependencyManagement>`.

## Stage 2: Automated Fast-Track for NPM

For standard frontend dependency vulnerabilities that have patched versions available, running an AI model is unnecessary. We built `auto-fix-npm.py` to handle these deterministically:

```python
# auto-fix-npm.py (speakit/scripts/dependency-vapt-pipeline)
for pkg in queued_packages:
    # 1. Update override version in package.json
    apply_package_override(pkg.name, pkg.patched_version)
    
    # 2. Re-lock dependencies cleanly
    run_command("npm install --package-lock-only")
    
    # 3. VERIFICATION GATE: Run build and unit test suite
    test_result = subprocess.run("npm run build && npm test", shell=True)
    
    if test_result.returncode == 0:
        # Success: Create standardized commit
        commit_fix(pkg.name, pkg.patched_version, pkg.alert_id)
        print(f"✅ Successfully patched and verified {pkg.name}")
    else:
        # Failure: Roll back changes immediately
        subprocess.run("git checkout package.json package-lock.json", shell=True)
        print(f"❌ Rollback: Version {pkg.patched_version} broke test assertions.")
```

If a patch breaks backward compatibility, the script automatically rolls back git state and moves the issue to the human/agent review queue.

## Stage 3: The Structured Agent Fix Brief

For complex CodeQL SAST findings (e.g. taint flow from request inputs to an unescaped DOM sink or SQL statement), simple version bumps are insufficient. The code itself must be refactored.

Instead of asking an AI to "fix the security bug", the pipeline generates a self-contained **Fix Brief Markdown Document**:

```markdown
# Agent Fix Brief: ALERT-SAST-42
- **Rule ID**: java/taint-analysis-xss
- **Target File**: `com/speakit/tts/controller/TtsController.java`
- **Line Range**: 112–148
- **Severity**: HIGH

## Vulnerability Context
User input `voiceId` is concatenated directly into downstream REST client URL path without sanitization.

## Remediation Guardrails
1. Do NOT alter the public REST endpoint contract.
2. Add regex validation: `voiceId.matches("^[a-zA-Z0-9_-]+$")`.
3. Return HTTP 400 with `ApiErrorResponse` on invalid characters.
4. Run `mvn test -Dtest=TtsControllerTest` to verify that all 12 tests pass.
```

The orchestrator script (`fix-alerts.py`) feeds this brief to the agent CLI (such as Google Antigravity `agy` or Claude Code) via standard input.

The agent works in an isolated git worktree, applies the targeted change, runs the Maven compiler, executes the test suite, and only presents a proposed commit when all unit and integration tests pass.

### Automated DevSecOps Remediation Loop

1. **Vulnerability Ingestion** (`GitHub Security API`): Pulls open Dependabot and CodeQL alerts. Sorts by severity weight (Critical down to Low).
2. **Queue Formulation** (`generate-vapt-reports.sh`): Generates prioritized agent-queue.json and structured markdown fix briefs.
3. **Isolated Remediation** (`AI Agent (Antigravity / CLI)`): Agent receives isolated brief with strict constraints. Applies fix in scratch worktree.
4. **Automated Test Gate** (`Maven / Vitest CI Gate`): Executes unit and integration test suites. Merges only if test suite exits with code 0.

## Trade-offs and Lessons

### Automated Agentic DevSecOps

**Pros:**
- Drastic reduction in MTTR (Mean Time to Remediation): critical CVEs patched in under 15 minutes
- High confidence: Zero fixes are committed without passing full unit and regression test suites
- Context preservation: Deterministic scripts handle routine version bumps, reserving AI tokens for complex code refactoring
- Audit compliance: Every automated commit references the specific GitHub alert ID and advisory URL

**Cons:**
- Requires high test coverage: If test suites lack assertion depth, subtle breaking changes can slip through
- Rate limits on third-party security APIs require caching and paginated backoff

## What We Learned

Security at small scale is an operational challenge, not an intellectual one. By replacing manual dashboard triage with automated GitHub API ingestion, structured prompt briefs, and automated test-gated execution, a solo software engineer can maintain a DevSecOps posture that rivals full security operations teams.
