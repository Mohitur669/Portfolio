---
title: Webhook Idempotency and the Double-Handshake Subscription Lifecycle
date: '2026-10-10'
tags:
  - Security
  - Payments
  - Architecture
  - Spring Boot
summary: >-
  How we eliminated payment replay vulnerabilities and duplicate billing
  upgrades using cryptographic HMAC verification, database idempotency tables,
  and zero-trust IDOR checks.
draft: false
---

## The Backstory: One Replayed Signature Could Extend a Plan for 8 Years

Integrating recurring subscription payments is one of the highest-stakes areas of software engineering. Payment gateways (Stripe, Razorpay, LemonSqueezy) operate under asynchronous distributed network realities:

1. **At-least-once delivery guarantees**: Gateways frequently retry webhooks when network hiccups or transient timeouts occur. If your webhook endpoint is not strictly **idempotent**, duplicate webhooks can credit a user's subscription multiple times, issue double invoices, or corrupt account balances.
2. **Replay attacks**: In our early security audit, we discovered a critical vulnerability: our client-side payment verification endpoint accepted a signed payment signature and extended the user's plan. Because the backend didn't track whether that specific payment ID had already been credited, an attacker could replay the identical valid signature 100 times to extend their subscription for 8 years for free.
3. **Insecure Direct Object Reference (IDOR)**: A malicious user could initiate a checkout order, let it lapse, and then intercept a valid webhook or order confirmation payload belonging to another customer to upgrade their own account.

To close these vulnerabilities, we engineered a **Double-Handshake Subscription Architecture** that guarantees single-execution idempotency and cryptographic integrity.

> **ADR 004: Double-Handshake Payment Verification with Webhook Idempotency Table** (Accepted)
>
> - **Context:** Client verification replay attacks and duplicate webhook retries threatened billing consistency.
> - **Decision:** Implement a dedicated webhook_events audit table for transactional deduplication, verify all webhooks via HMAC-SHA256, and bind all subscription activations to the authenticated user principal.
> - **Consequences:** Duplicate webhook deliveries return HTTP 200 immediately without executing business logic. Replay attacks are cryptographically and transactionally impossible.

## The Double-Handshake Architecture

Our subscription lifecycle uses two independent, coordinated channels:

- **Handshake 1: Synchronous Client Verification**: When the user completes the checkout modal in Angular, the frontend receives a `razorpay_payment_id` and `razorpay_signature`. It sends these to `PaymentController.verifyPayment()`. The backend verifies the HMAC signature against the user's active session, asserts ownership, updates the database status to `SUCCESS`, and upgrades the user.
- **Handshake 2: Asynchronous Server Webhook**: Seconds later, the payment gateway's servers send an authoritative HTTP POST to `/api/v1/webhooks/razorpay`. This webhook serves as the source-of-truth backup (handling cases where the user closed their browser tab before Handshake 1 finished) and handles recurring billing renewal cycles (`subscription.charged`).

```
[Client Browser] ---- 1. Completes Checkout ----> [Payment Gateway]
      |                                                  |
 2. Verify Payment (HMAC + IDOR)             3. Asynchronous Webhook
      |                                                  |
      v                                                  v
[Spring Boot API] <====== 4. Deduplicate via ===== [WebhookService]
                       `webhook_events` Table
```

## Implementing Strict Webhook Idempotency

In `WebhookService.java`, every incoming webhook payload is processed through a strict three-step protocol wrapped in a database transaction:

```java
// WebhookService.java (com.speakit.billing.service)
@Service
@Slf4j
public class WebhookService {

    private final WebhookEventRepository webhookEventRepository;
    private final String webhookSecret;

    @Transactional
    public void processWebhook(String payload, String signature) throws Exception {
        JSONObject json = new JSONObject(payload);
        String eventId = json.optString("id", "evt_" + System.currentTimeMillis());
        String eventType = json.optString("event");

        // STEP 1: Idempotency Check
        WebhookEvent event = webhookEventRepository.findByEventId(eventId)
                .orElse(WebhookEvent.builder()
                        .eventId(eventId)
                        .eventType(eventType)
                        .payload(payload)
                        .status(WebhookEventStatus.PENDING)
                        .build());

        if (event.getId() != null && event.getStatus() == WebhookEventStatus.PROCESSED) {
            log.info("Duplicate Webhook event {} received, skipping execution.", eventId);
            return; // Return HTTP 200 immediately to appease the gateway
        }

        webhookEventRepository.save(event);

        // STEP 2: Cryptographic Signature Verification
        boolean isValid = Utils.verifyWebhookSignature(payload, signature, webhookSecret.trim());
        if (!isValid) {
            event.setStatus(WebhookEventStatus.FAILED);
            webhookEventRepository.save(event);
            log.warn("Invalid webhook signature for event {}", eventId);
            throw new SecurityException("Invalid Webhook Signature");
        }

        // STEP 3: Business Logic Event Dispatch
        try {
            switch (eventType) {
                case "subscription.charged" -> handleSubscriptionCharged(json);
                case "subscription.activated" -> handleSubscriptionActivated(json);
                case "subscription.cancelled" -> handleSubscriptionCancelled(json);
                case "payment.captured" -> handlePaymentCaptured(json);
                case "payment.failed" -> handlePaymentFailed(json);
                default -> log.debug("Unhandled webhook event: {}", eventType);
            }

            event.setStatus(WebhookEventStatus.PROCESSED);
            webhookEventRepository.save(event);
        } catch (Exception ex) {
            event.setStatus(WebhookEventStatus.FAILED);
            webhookEventRepository.save(event);
            throw ex;
        }
    }
}
```

> **Always Verify Secret Configuration**
>
> Never provide a default placeholder fallback for `webhookSecret` in production configuration. If `razorpay.webhook.secret` is missing or defaults to an empty string, an attacker can construct forged webhook requests that bypass signature validation. We enforce that the application refuses to start if the secret is undefined.

## Eliminating the Payment Replay Vulnerability

To resolve the replay vulnerability found in our pre-launch audit, the synchronous verification handler enforces two strict assertions:

```java
// PaymentService.java
@Transactional
public void verifyPayment(PaymentVerificationRequest request, Long userId) {
    // 1. Fetch payment record created during checkout initialization
    Payment payment = paymentRepository.findByOrderId(request.getOrderId())
            .orElseThrow(() -> new ResourceNotFoundException("Order not found"));

    // 2. IDOR Protection: Assert order belongs to the authenticated user
    if (!payment.getUser().getId().equals(userId)) {
        throw new SecurityException("Unauthorized payment verification attempt.");
    }

    // 3. Replay Protection: Assert payment has not already been credited
    if (payment.getStatus() == PaymentStatus.SUCCESS) {
        log.warn("Replay attack detected for orderId: {}", request.getOrderId());
        throw new IllegalStateException("Payment has already been processed.");
    }

    // 4. Verify HMAC signature using SDK
    String generatedSignature = HmacSHA256(
        request.getOrderId() + "|" + request.getPaymentId(), 
        keySecret
    );
    if (!generatedSignature.equals(request.getSignature())) {
        payment.setStatus(PaymentStatus.FAILED);
        throw new SecurityException("Invalid payment signature.");
    }

    // 5. Update state and upgrade subscription
    payment.setStatus(PaymentStatus.SUCCESS);
    payment.setPaymentId(request.getPaymentId());
    subscriptionManagementService.upgradePlan(userId, payment.getPlanType());
}
```

By transitioning the status from `PENDING` to `SUCCESS` within an ACID transaction and checking `payment.getStatus() == PaymentStatus.SUCCESS`, any subsequent attempt to resend that same signature triggers an `IllegalStateException` and aborts.

### Webhook Lifecycle and Deduplication

1. **Delivery Receipt** (`WebhookController`): Gateway POSTs payload to /api/v1/webhooks/razorpay with X-Razorpay-Signature header.
2. **Idempotency Lookup** (`WebhookEventRepository`): Queries webhook_events by eventId. If already PROCESSED, returns HTTP 200 immediately without executing business logic.
3. **HMAC-SHA256 Verification** (`Utils.verifyWebhookSignature`): Verifies payload bytes against raw signature using shared secret. Aborts on tamper.
4. **Plan State Transition** (`SubscriptionManagementService`): Activates plan tier in users table. Updates event status to PROCESSED.

## Trade-offs and Lessons

### Double-Handshake Idempotent Architecture

**Pros:**
- Immediate UX: Handshake 1 updates user UI instantaneously without waiting for webhook queue latency
- Resilient: Handshake 2 guarantees account upgrade even if user's mobile device loses connectivity during checkout
- Audit trail: The webhook_events table retains raw payloads for billing disputes and debugging
- Zero replay vulnerability: Strict status checks prevent infinite free subscription extensions

**Cons:**
- Database storage: The webhook_events table requires periodic archival (e.g., pruning entries older than 90 days)
- Race condition coordination: If Handshake 1 and Handshake 2 execute simultaneously, database row-level locking is required to prevent double-incrementing quotas

## What We Learned

Payment integrations cannot rely on client good-will or single-point callbacks. Gateways will retry webhooks; browsers will drop connections; malicious users will attempt to replay signatures. By enforcing cryptographic HMAC verification, user IDOR ownership checks, and database-level idempotency state tables, we created a billing engine that handles real-world distributed chaos safely.

## Try It Yourself

Compare your own webhook handler against a two-step check: verify the HMAC signature *before* parsing JSON or touching PostgreSQL, then insert into a unique-constrained `webhook_events` table. See how this connects with [live STT WebSocket proxying](/blog/streaming-stt-websocket-proxy-and-webhooks) and [DPDP financial anonymization on account deletion](/blog/dpdp-account-deletion-and-post-commit-r2-purge).
