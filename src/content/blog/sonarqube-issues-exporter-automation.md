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

Before hitting the API, the script checks for `requests`, `pandas`, and `openpyxl`, and mounts `urllib3.util.Retry` onto an `HTTPAdapter` so transient 5xx or `429` responses during large paginated fetches retry automatically:

```python
# scripts/sonarqube/sonar-issues-export.py
session = requests.Session()
retry_strategy = Retry(
    total=3,
    backoff_factor=1,
    status_forcelist=[429, 500, 502, 503, 504],
    allowed_methods=["GET"]
)
adapter = HTTPAdapter(max_retries=retry_strategy)
session.mount("http://", adapter)
session.mount("https://", adapter)
```

## Step 3: Stream Paginated Issues and Flatten Nested JSON

SonarQube's `/api/issues/search` endpoint returns nested structures (`textRange`, `flows`, `tags`, `impacts`, `effort`). `flatten_issue` extracts and flattens those attributes into clean tabular columns:

```python
# scripts/sonarqube/sonar-issues-export.py
def flatten_issue(issue, pull_request=None):
    text_range = issue.get('textRange', {})
    tags = issue.get('tags', [])
    flows = issue.get('flows', [])
    return {
        'pullRequest': f"PR #{pull_request}" if pull_request else "Main",
        'key': issue.get('key'),
        'rule': issue.get('rule'),
        'severity': issue.get('severity'),
        'component': issue.get('component'),
        'line': issue.get('line') or text_range.get('startLine'),
        'tags': ', '.join(tags) if isinstance(tags, list) else str(tags or ''),
        'flows': sum(len(f.get('locations', [])) for f in flows if isinstance(f, dict)),
    }
```

## Step 4: Emit Triage-Ready Excel Workbooks and CSVs

`write_chunk_to_csv` appends normalized chunks incrementally to keep memory flat before converting to `reports/sonarqube/sonarqube-issues.xlsx`:

```python
# scripts/sonarqube/sonar-issues-export.py
def write_chunk_to_csv(csv_file, issue_rows, mode='a'):
    if not issue_rows:
        return
    df_chunk = pd.DataFrame(issue_rows)
    header = (mode == 'w' or not os.path.exists(csv_file))
    df_chunk.to_csv(csv_file, mode=mode, header=header, index=False, encoding='utf-8')
```

## Lessons & Trade-offs

- **Spreadsheet triage scales better:** Exporting to `.xlsx` makes bulk grouping and prioritization dramatically faster than clicking through web pagination.
- **Keep exports read-only:** Separating extraction (`sonar-issues-export.py`) from remediation keeps audit reporting safe to run at any time without mutating code or SonarQube state.
