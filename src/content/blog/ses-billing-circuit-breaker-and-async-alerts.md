---
title: 'AWS SES Billing Circuit Breakers and Non-Blocking Async Notifications'
date: '2026-10-28'
tags:
  - AWS
  - FinOps
  - Spring Boot
  - Architecture
summary: >-
  How an unthrottled email loop can turn transactional OTPs into a surprise cloud bill—and how SpeakIT combines SPF/DKIM/DMARC alignment, an AWS Budgets SES kill-switch, and non-blocking @Async alerts.
draft: false
---

## The Backstory: Two Ways Email Breaks in Production

Transactional email and support alerts look boring on an architecture diagram—right up until they fail in public. In SpeakIT, every signup, email change, password reset, and support ticket triggers an outbound message. Early on, we ran into two classic production traps:

1. **Silent spam-folder drops:** Even when Amazon SES accepted an OTP request with `200 OK`, strict consumer inboxes quarantined messages whenever the envelope `MAIL FROM` domain did not match the header `From` domain.
2. **Runaway billing & thread starvation:** If an attacker scripts a signup or contact-form flood—or if a retry bug loops against an external email/chat API—synchronous HTTP calls tie up Tomcat worker threads while outbound email spend climbs unattended overnight.

Receiving a billing alert email *after* a $500 spike is already too late. We needed email deliverability that passed strict DMARC alignment, an automated AWS kill-switch that cuts sending before a budget explodes, and non-blocking `@Async` notification workers that never stall user-facing API requests.

## Step 1: Align SPF, DKIM, and DMARC Across Domains

Deliverability starts in DNS before a single line of Java runs. To ensure OTPs and billing receipts pass strict DMARC (`adkim=s; aspf=s`), we aligned every authentication signal across the sending domain:

- **Easy DKIM:** Three CNAME records authorize Amazon SES to sign outbound payloads cryptographically.
- **Custom `MAIL FROM`:** Setting the envelope sender to `mail.example.com` aligns `Return-Path` with the header `From` domain instead of defaulting to `amazonses.com`.
- **Merged SPF record:** Because DNS allows only one SPF TXT record per domain, Cloudflare email routing and Amazon SES share a single entry:

```text
v=spf1 include:_spf.mx.cloudflare.net include:amazonses.com ~all
```

- **Strict DMARC enforcement:**

```text
v=DMARC1; p=quarantine; pct=100; rua=mailto:dmarc-reports@example.com; adkim=s; aspf=s;
```

## Step 2: Wire an Automated AWS SES Billing Circuit Breaker

Rate limiting at the application layer is our first line of defense, but FinOps safety requires an independent circuit breaker at the cloud provider boundary. If outbound email volume ever spikes past our monthly threshold, AWS shuts off SES automatically without waiting for a human to wake up:

1. **AWS Budgets (`us-east-1`):** Continuously monitors monthly SES spend against a configured monthly spend ceiling.
2. **Amazon SNS (`us-east-1`):** When projected or actual spend crosses the threshold, Budgets publishes an event to `SES-Billing-Circuit-Breaker-Topic`.
3. **AWS Lambda (`us-east-1`):** Subscribed to the SNS topic, a Python Lambda disables account-wide sending in our production region (`ap-south-1`):

```python
# Illustrative Lambda handler (not from SpeakIt repo)
import boto3

def lambda_handler(event, context):
    ses = boto3.client("sesv2", region_name="ap-south-1")
    ses.put_account_suppression_attributes(SuppressedReasons=["BOUNCE", "COMPLAINT"])
    boto3.client("ses", region_name="ap-south-1").update_account_sending_enabled(Enabled=False)
    return {"status": "SES_DISABLED"}
```

4. **Graceful backend degradation:** Rather than crashing request workers with unhandled SDK exceptions, the Spring Boot backend catches `AccessDeniedException` from SES and degrades cleanly to `503 Service Unavailable`.

## Step 3: Decouple OTP Delivery Behind `@Async` (`ResendOtpEmailSender`)

When a user clicks **Register** or **Resend Code**, they should not sit staring at a spinner for 800ms while a third-party email API completes TLS negotiation. `ResendOtpEmailSender` implements our `OtpEmailSender` interface behind `@ConditionalOnProperty(name = "app.otp.provider", havingValue = "resend", matchIfMissing = true)` and executes on Spring's `@Async` thread pool.

Using Java's built-in `HttpClient` with a `10s` timeout keeps dependencies minimal while bounding hung sockets, and `maskEmail(to)` ensures raw email addresses never appear in application logs:

```java
@Async
@Override
public void sendOtpEmail(String to, String username, String otpCode, int expiryMinutes) {
    HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create("https://api.resend.com/emails"))
            .timeout(Duration.ofSeconds(10))
            .header("Authorization", "Bearer " + apiKey)
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(jsonPayload))
            .build();

    HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
    if (response.statusCode() >= 200 && response.statusCode() < 300) {
        log.info("Successfully sent OTP email via Resend API to: {}", maskEmail(to));
    }
}
```

## Step 4: Escape `MarkdownV2` and Retry Support Alerts (`TelegramService`)

Support form submissions and operational alerts route asynchronously to Telegram and Discord. Early tests taught us two painful lessons about Telegram's Bot API: an unescaped `.` or `_` in a user's email or message causes Telegram to reject the entire `MarkdownV2` payload with `400 Bad Request`, and transient network blips drop alerts silently without retries.

`TelegramService` solves both by configuring Spring's `RestClient` with `JdkClientHttpRequestFactory` (`Duration.ofSeconds(5)` read timeout), escaping all `MarkdownV2` reserved characters (`_`, `*`, `[`, `]`, `(`, `)`, `.`, `!`), and wrapping delivery in exponential backoff (`1s` → `2s` → `4s`):

```java
private void executeWithRetry(Runnable action) {
    int maxRetries = 3;
    long backoffMs = 1000;

    for (int i = 0; i < maxRetries; i++) {
        try {
            action.run();
            return;
        } catch (Exception e) {
            if (i == maxRetries - 1) {
                log.error("Telegram notification failed after all retries.");
                return;
            }
            Thread.sleep(backoffMs);
            backoffMs *= 2;
        }
    }
}
```

## Lessons & Trade-offs

- **Defense in depth for FinOps:** Application [composite rate limits](/blog/composite-rate-limiting-bucket4j-aop) catch abuse bursts; the AWS Budgets Lambda guarantees a hard ceiling even if an API key leaks or a retry bug slips into production.
- **Fire-and-forget vs. durability:** `@Async` keeps HTTP p95 latency flat, at the cost of losing in-flight alerts if the JVM restarts mid-backoff—an acceptable trade-off for support notifications, though billing receipts still rely on persistent database records.

## Try It Yourself

Test `MarkdownV2` escaping in a quick Java snippet (illustrative) before sending user-supplied text to Telegram's Bot API, then see how we pair async alerts with [hardening public contact forms](/blog/hardening-public-contact-form-spring-boot).
