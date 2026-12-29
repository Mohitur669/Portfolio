---
title: 'Automated VAPT & Dependency Remediation: Bridging Dependabot with AI Agents'
date: '2026-10-30'
tags:
  - DevSecOps
  - Security
  - AI
  - Automation
summary: >-
  A three-phase VAPT pipeline that aggregates Dependabot CVEs by CVSS/EPSS,
  fast-tracks safe npm bumps automatically, and hands complex Maven upgrades to
  a test-gated AI agent.
draft: false
---

Managing dependency vulnerabilities across a polyglot codebase (Java/Maven backend + TypeScript/Angular frontend) quickly becomes noisy if every Dependabot alert requires manual triage. SpeakIT uses a three-phase **Vulnerability Assessment and Penetration Testing (VAPT)** pipeline that separates trivial version bumps from breaking backend upgrades.

## Phase 1: Vulnerability aggregation (Python)

A scheduled GitHub Actions workflow (`.github/workflows/dependabot-report.yml`) invokes `dependabot_report.py` to pull paginated Dependabot alerts from the GitHub Security API:

- Normalizes nested advisory metadata and extracts **CVSS** and **EPSS** scores.
- Deduplicates overlapping alerts for the same package by computing the highest required patched version.
- Emits three artifacts:
  - `agent-queue.json` (severity-ordered remediation queue)
  - `fix-vapt-alerts.md` (consolidated remediation brief)
  - Human-readable HTML/PDF audit reports.

## Phase 2: Local orchestration & npm fast-track (Bash + Python)

`generate-vapt-reports.sh` acts as the local entry point—provisioning a Python virtualenv, verifying `gh` CLI token scopes, and running Phase 1.

Immediately afterward, `auto-fix-npm.py` handles straightforward frontend updates:

1. Filters `agent-queue.json` for safe `npm` dependency bumps.
2. Updates `package.json` / lockfiles, runs `npm ci` and the frontend test suite.
3. Commits verified fixes onto a dedicated `vapt-fix` branch without manual intervention.

## Phase 3: Test-gated AI remediation for backend dependencies

Complex backend alerts (such as `pom.xml` upgrades in Spring Boot or transitive Jackson/Netty CVEs) bypass the fast-track and are handed off to an AI agent via `fix-vapt-alerts.md`:

- Workspace governance rules restrict the agent to reading the consolidated queue and running build verification.
- For each queued CVE, the agent updates `pom.xml`, runs `mvn clean compile test`, and only marks the item resolved once the full JVM test suite passes.

By automating the 80% of repetitive `npm` bumps and gating complex Java upgrades behind deterministic `mvn test` checks, security maintenance stays predictable without slowing down feature work.
