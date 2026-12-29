---
title: 'AWS SES Billing Circuit Breakers and Non-Blocking Async Notifications'
date: '2026-10-28'
tags:
  - AWS
  - FinOps
  - Spring Boot
  - Architecture
summary: >-
  Protecting transactional email with SPF/DKIM/DMARC alignment and an automated
  AWS Budgets + SNS + Lambda SES kill-switch, paired with non-blocking @Async
  alert retries.
draft: false
---

Transactional email and support alerts are easy to overlook until an abuse spike burns through cloud quota or blocks API request threads. SpeakIT separates email deliverability, cost protection, and real-time support alerts into resilient, decoupled paths.

## Email deliverability: SPF, DKIM, and DMARC alignment

To keep OTPs and billing receipts out of spam folders, DNS records are aligned across the sending domain:

- **Easy DKIM:** Three CNAME records authorize Amazon SES to sign outbound messages.
- **Custom `MAIL FROM`:** Aligns the envelope sender (`mail.example.com`) with the header `From` domain for strict DMARC pass.
- **Merged SPF record:** Authorizes both Cloudflare email routing and Amazon SES in a single TXT record:

```text
v=spf1 include:_spf.mx.cloudflare.net include:amazonses.com ~all
```

- **DMARC policy:**

```text
v=DMARC1; p=quarantine; pct=100; rua=mailto:dmarc-reports@example.com; adkim=s; aspf=s;
```

## Automated SES billing circuit breaker

If an endpoint is abused to trigger outbound emails at scale, billing alerts alone arrive too late. An automated circuit breaker cuts off sending as soon as spend crosses a threshold:

1. **AWS Budgets (`us-east-1`):** Watches monthly spend against a `$20.00` threshold.
2. **Amazon SNS (`us-east-1`):** Budgets publishes an alert to `SES-Billing-Circuit-Breaker-Topic`.
3. **AWS Lambda (`us-east-1`):** Invoked by SNS, a Python Lambda executes `ses.update_account_sending_enabled(Enabled=False)` against the production region (`ap-south-1`).
4. **Graceful degradation:** The Spring Boot backend catches the resulting `AccessDeniedException` and degrades cleanly (returning `503 Service Unavailable`) instead of crashing request workers.

## Non-blocking `@Async` support alerts with backoff

When a user submits a contact form, the API should return `200 OK` immediately without waiting on third-party chat webhooks:

- **Async execution:** `TelegramService` runs on a dedicated Spring `@Async` executor so slow or failing external calls never block HTTP threads.
- **Strict timeouts:** Uses `JdkClientHttpRequestFactory` with `5s` connection and read timeouts.
- **Safe escaping:** Escapes `MarkdownV2` special characters (`_`, `*`, `[`, `]`, `.`, `!`) before dispatch to prevent malformed-payload rejections.
- **Exponential backoff:** Retries failed HTTP calls up to 3 times with doubling delays (`1s` → `2s` → `4s`) before logging the final failure.
