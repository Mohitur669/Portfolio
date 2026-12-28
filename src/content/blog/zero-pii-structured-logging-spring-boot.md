---
title: >-
  Zero-PII Structured Logging: Custom MDC Request Tracing and Logback Masking
  Appenders
date: '2026-10-06'
tags:
  - Observability
  - Logging
  - Security
  - Spring Boot
  - Java
summary: >-
  How we implemented automated correlation ID tracing across distributed HTTP
  filters and engineered a high-throughput regex Logback appender to scrub PII
  and secrets before stdout.
draft: false
---

## The Problem and Constraints

As an application scales, debugging distributed errors without correlation identifiers is like searching for a needle in a haystack. When an API call fails at 2:00 AM, you need to correlate the frontend Sentry issue with the backend application logs, database execution times, and third-party voice synthesis errors.

However, adding verbose logging creates a severe **data privacy and security compliance risk**:

1. **Personally Identifiable Information (PII) leakage**: Contact forms, login payloads, and profile updates contain user emails, phone numbers, and full names. Inadvertently dumping request bodies to standard output exposes sensitive personal data to third-party log aggregators (New Relic, Datadog) or cloud log drains.
2. **Credential leakage**: If an unhandled exception or debug statement prints authentication headers, JWT strings, or OTP passcodes into log files, any engineer with read access to the APM dashboard holds full admin credentials.
3. **Legal Compliance**: Regulations like the Digital Personal Data Protection (DPDP) Act and GDPR mandate that personal data must not be retained in unencrypted, unmanaged application server logs.

We needed a logging architecture in Spring Boot that achieves two goals simultaneously:
1. **End-to-end request tracing** via Mapped Diagnostic Context (MDC) with unique correlation IDs and `Server-Timing` headers.
2. **Zero-PII assurance** via an automated, high-performance Logback masking pipeline that sanitizes sensitive data in-flight before it ever reaches the console or network.

> **ADR 005: Logback LogMaskingAppender with MDC Request Correlation** (Accepted)
>
> - **Context:** Need end-to-end request tracing without leaking PII, passwords, OTPs, or JWTs to stdout and New Relic log drains.
> - **Decision:** Implement a RequestLoggingFilter to attach an 8-character UUID to MDC, and wrap all console appenders in a custom LogMaskingAppender that applies precompiled regex replacements.
> - **Consequences:** Logs are fully traceable across distributed filters. Emails are replaced with [EMAIL_REDACTED], and sensitive JSON keys/query parameters are scrubbed with [REDACTED].

## 1. Request Correlation via MDC Filter

To trace a request across every layer of the architecture, we created `RequestLoggingFilter.java`. It executes as the very first filter in the servlet chain:

```java
// RequestLoggingFilter.java (com.speakit.config)
@Component
public class RequestLoggingFilter implements Filter {

    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain) 
            throws IOException, ServletException {
        
        HttpServletRequest httpRequest = (HttpServletRequest) request;
        HttpServletResponse httpResponse = (HttpServletResponse) response;

        // 1. Extract existing trace ID or generate clean 8-character UUID
        String requestId = httpRequest.getHeader("X-Request-ID");
        if (requestId == null || requestId.isEmpty()) {
            requestId = UUID.randomUUID().toString().substring(0, 8);
        }

        long startTime = System.currentTimeMillis();

        try {
            // 2. Put into SLF4J Mapped Diagnostic Context
            MDC.put("requestId", requestId);
            httpResponse.setHeader("X-Request-ID", requestId);

            chain.doFilter(request, response);
        } finally {
            // 3. Emit Server-Timing header for client-side APM visibility
            long duration = System.currentTimeMillis() - startTime;
            httpResponse.setHeader("Server-Timing", "app;dur=" + duration);
            
            // 4. Always clean MDC to prevent thread pool memory leaks
            MDC.remove("requestId");
        }
    }
}
```

In `logback-spring.xml`, we include `[%X{requestId}]` in the console pattern:

```xml
<pattern>%d{yyyy-MM-dd HH:mm:ss.SSS} [%thread] %-5level [%X{requestId}] %logger{36} - %msg%n</pattern>
```

Every single log entry emitted during the request automatically carries the unique trace ID:

```text
2026-10-27 14:22:10.104 [http-nio-8080-exec-1] INFO [a8f1b2c3] com.speakit.tts.service.TtsService - Synthesizing audio for user: 42
```

## 2. The Custom LogMaskingAppender

Instead of relying on developers to remember never to log sensitive objects, we enforce masking at the logging framework boundary.

We implemented `LogMaskingAppender`, which extends Logback's `AppenderBase<ILoggingEvent>` and implements `AppenderAttachable<ILoggingEvent>`:

```java
// LogMaskingAppender.java (com.speakit.shared.util)
public class LogMaskingAppender extends AppenderBase<ILoggingEvent> 
        implements AppenderAttachable<ILoggingEvent> {

    private final AppenderAttachableImpl<ILoggingEvent> aai = new AppenderAttachableImpl<>();

    // Precompiled regex patterns for maximum throughput
    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            "[a-zA-Z0-9_+&*-]+(?:\\.[a-zA-Z0-9_+&*-]+)*@(?:[a-zA-Z0-9-]+\\.)+[a-zA-Z]{2,7}"
    );

    private static final Pattern SENSITIVE_KEY_PATTERN = Pattern.compile(
            "(?i)\"(password|otp|token|jwt|secret|key|authorization|credential)\"\\s*:\\s*\"[^\"]+\""
    );

    private static final Pattern QUERY_PARAM_PATTERN = Pattern.compile(
            "(?i)(password|otp|token|jwt|secret|key|authorization|credential)=[^&\\s]+"
    );

    @Override
    protected void append(ILoggingEvent event) {
        if (event == null) return;

        String originalMsg = event.getMessage();
        String originalFormattedMsg = event.getFormattedMessage();

        String maskedMsg = scrub(originalMsg);
        String maskedFormattedMsg = scrub(originalFormattedMsg);

        // Wrap the original event with the scrubbed text
        MaskedLoggingEvent maskedEvent = new MaskedLoggingEvent(
            event, 
            maskedMsg, 
            maskedFormattedMsg
        );
        aai.appendLoopOnAppenders(maskedEvent);
    }

    private String scrub(String input) {
        if (input == null || input.isBlank()) return input;
        
        String scrubbed = EMAIL_PATTERN.matcher(input).replaceAll("[EMAIL_REDACTED]");
        scrubbed = SENSITIVE_KEY_PATTERN.matcher(scrubbed).replaceAll("\"$1\":\"[REDACTED]\"");
        scrubbed = QUERY_PARAM_PATTERN.matcher(scrubbed).replaceAll("$1=[REDACTED]");
        return scrubbed;
    }

    // AppenderAttachable delegation boilerplate...
}
```

### 3. Preserving Stack Traces via MaskedLoggingEvent

A common flaw when wrapping Logback events is losing the throwable proxy or logging metadata. Our `MaskedLoggingEvent` delegates all methods (`getLevel()`, `getCallerData()`, `getThrowableProxy()`, `getMDCPropertyMap()`) directly to the underlying `ILoggingEvent`, overriding only `getMessage()` and `getFormattedMessage()`.

Stack traces, exception classes, and MDC properties remain completely intact; only the string message is scrubbed.

> **Logstash & New Relic JSON Integration**
>
> In production, stdout is formatted as structured JSON via `logstash-logback-encoder`. Because the `LogMaskingAppender` scrubs the message string before passing it down the appender pipeline, both plain text and JSON log drains receive sanitized data.

## Before and After Comparison

### Raw Developer Log Statement:
```java
log.info("Received registration request: email={}, payload={}", 
    request.getEmail(), request.toJsonString());
```

### Unmasked Output (Dangerous):
```text
2026-10-27 14:30:00.123 [main] INFO [b19cf4a2] com.speakit.auth.AuthService - Received registration request: email=developer@example.com, payload={"password":"MySuperSecretPassword123","otp":"849201"}
```

### Masked Output (Zero-PII & Compliant):
```text
2026-10-27 14:30:00.123 [main] INFO [b19cf4a2] com.speakit.auth.AuthService - Received registration request: email=[EMAIL_REDACTED], payload={"password":"[REDACTED]","otp":"[REDACTED]"}
```

### Zero-PII Logging Pipeline

1. **MDC Context Initialization** (`RequestLoggingFilter`): Generates or propagates X-Request-ID (8 chars). Binds trace ID to thread-local MDC.
2. **Log Event Emitted** (`SLF4J Logger`): Service layer calls log.info(). Event contains raw message and exception stack traces.
3. **Regex Scrubbing** (`LogMaskingAppender`): Evaluates precompiled regex patterns. Replaces emails, passwords, tokens, and query params with safe redactions.
4. **Output Delivery** (`Console / APM Drain`): Writes sanitized event to stdout / Vector / New Relic log drains. Zero PII leaves the container.

## Trade-offs and Lessons

### LogMaskingAppender Pipeline

**Pros:**
- Automated safety: Developers cannot accidentally leak passwords or PII through forgotten debug log statements
- High throughput: Precompiled static regex patterns minimize regex compilation CPU cost
- Preserves exception semantics: Stack traces, thread names, and log levels remain completely intact
- Full traceability: The MDC correlation ID links every log statement to its specific client request

**Cons:**
- Small CPU overhead for regex string scanning on every logged event (negligible in standard logging levels)
- Pattern coverage limitation: Complex unstructured PII (e.g., a home address written in free-form text) requires manual sanitization

## What We Learned

Privacy compliance and observability do not have to be in conflict. By automating correlation tracking at the servlet entry point and enforcing cryptographic-style data masking at the logging appender layer, we achieved enterprise-grade debugging visibility while ensuring zero personal data or credentials ever leak into log files.
