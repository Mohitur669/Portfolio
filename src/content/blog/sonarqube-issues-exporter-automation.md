---
title: "Automating SonarQube Issue Triage: Paginated Exports and Clean Audit Workbooks"
date: 2026-11-08
tags:
  - Python
  - DevSecOps
  - SonarQube
  - Automation
summary: "Why clicking through SonarQube's web UI slows down release triage—and how scripts/sonarqube/sonar-issues-export.py exports paginated issues with retry backoff into Excel and CSV workbooks."
draft: false
---

## The Backstory: Outgrowing the SonarQube Web UI

SonarQube is great at surfacing bugs, code smells, and security hotspots during CI, and its web UI works fine when you are inspecting one rule violation at a time. Once a growing full-stack codebase accumulates dozens of open issues across backend services and frontend components, however, clicking through paginated web tables becomes painful. You cannot easily pivot by severity, group related rule keys across modules, or hand a clean, offline-filterable checklist to a release review or remediation script.

To turn SonarQube findings into an actionable engineering artifact, we wrote `scripts/sonarqube/sonar-issues-export.py`—a resilient CLI exporter that pulls paginated open issues and compiles them into formatted `.xlsx` and `.csv` reports.

## Step 1: Load Credentials Cleanly Without Overwriting Shell State

`sonar-issues-export.py` resolves repository paths relative to its own directory and reads SonarQube tokens and project configuration from `backend/.env` (or `scripts/sonarqube/.env`). Crucially, it only populates keys that are *not* already present in `os.environ`:

```python
# scripts/sonarqube/sonar-issues-export.py
def _parse_env_line(line: str):
    line = line.strip()
    if not line or line.startswith('#') or '=' not in line:
        return None, None
    key, val = line.split('=', 1)
    return key.strip(), val.strip().strip("'\"")

def _read_env_file(path: Path):
    if not path.is_file():
        return
    with open(path, 'r', encoding='utf-8') as f:
        for line in f:
            key, val = _parse_env_line(line)
            if key and val and key not in os.environ:
                os.environ[key] = val
```

That precedence rule ensures local runs work out of the box with `backend/.env`, while CI pipelines can override credentials cleanly via environment variables.

## Step 2: Validate Dependencies and Configure Retry Backoff

Before hitting the API, the script checks for `requests`, `pandas`, and `openpyxl`—printing `pip install -r scripts/sonarqube/requirements.txt` if anything is missing so teammates never stare at raw `ModuleNotFoundError` traces. It mounts `urllib3.util.Retry` onto an `HTTPAdapter` so transient 5xx responses or rate limits during large paginated fetches retry automatically instead of dropping partial results.

## Step 3: Stream Paginated Issues and Flatten Nested JSON

SonarQube's `/api/issues/search` endpoint returns nested structures (`textRange`, `flows`, `tags`, `impacts`, `effort`) that are awkward to analyze raw. `sonar-issues-export.py` pages through issues with optional `tqdm` progress bars, flattens nested attributes into clean columns, and writes timestamped diagnostics to `reports/sonarqube/logs/sonar-export-<timestamp>.log` alongside stdout.

## Step 4: Emit Triage-Ready Excel Workbooks and CSVs

By default, the script writes `reports/sonarqube/sonarqube-issues.xlsx` (or `.csv` via CLI flags) using `pandas` and `openpyxl`, producing a repeatable audit workbook that teams can filter by severity, rule key, or file path during sprint cleanup.

## Lessons & Trade-offs

- **Spreadsheet triage scales better:** Exporting to `.xlsx` makes bulk grouping and prioritization dramatically faster than clicking through web pagination.
- **Keep exports read-only:** Separating extraction (`sonar-issues-export.py`) from remediation keeps audit reporting safe to run at any time without mutating code or SonarQube state.
