---
title: "Zero-PII Structured Logging: Custom MDC Request Tracing and Logback Masking Appenders"
date: 2026-10-06
tags:
  - Observability
  - Logging
  - Security
  - Spring Boot
  - Java
summary: "Why ad-hoc log masking always leaks during incidents—and how SpeakIT correlates every HTTP request via MDC while scrubbing PII centrally in LogMaskingAppender.java."
draft: false
---

## The Backstory: The Incident-Debugging Dilemma

Production logs sit at the center of an uncomfortable tug-of-war. When a payment webhook fails or an upstream TTS request times out, you need every log line from that request—controller entry, service validation, upstream HTTP call, and exception stack—tied together cleanly so you can trace what happened in seconds.

At the same time, logging raw user emails, JWTs, phone numbers, or API keys turns stdout and log archives into a security and compliance liability. Early on, we tried the usual discipline-based rule: *"just remember to call `maskEmail()` before logging."* That rule works fine until a stressful production hotfix, when someone logs a raw DTO or exception message and accidentally ships plaintext PII to disk.

We realized masking could not be a per-developer habit—it had to be enforced once at the logging pipeline boundary. Meanwhile, request correlation had to happen automatically at the servlet edge. That led to `RequestLoggingFilter.java` and `LogMaskingAppender.java`.

## Step 1: Bind `requestId` and `Server-Timing` in `RequestLoggingFilter.java`

`RequestLoggingFilter.java` runs as a servlet `Filter` wrapping every incoming HTTP request. It reads an incoming `X-Request-ID` header (or generates an 8-character UUID prefix), stores it in SLF4J's `MDC`, and echoes both `X-Request-ID` and `Server-Timing` back on the HTTP response:

```java
// RequestLoggingFilter.java
@Override
public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
        throws IOException, ServletException {
    HttpServletRequest httpRequest = (HttpServletRequest) request;
    HttpServletResponse httpResponse = (HttpServletResponse) response;

    String requestId = httpRequest.getHeader(REQUEST_ID_HEADER);
    if (requestId == null || requestId.isEmpty()) {
        requestId = UUID.randomUUID().toString().substring(0, 8);
    }

    long startTime = System.currentTimeMillis();
    try {
        MDC.put(REQUEST_ID_KEY, requestId);
        httpResponse.setHeader(REQUEST_ID_HEADER, requestId);
        chain.doFilter(request, response);
    } finally {
        long duration = System.currentTimeMillis() - startTime;
        if (!httpResponse.isCommitted()) {
            httpResponse.setHeader(SERVER_TIMING_HEADER, "app;dur=" + duration);
        }
        MDC.remove(REQUEST_ID_KEY);
    }
}
```

Three small details make this filter reliable in production:
1. Every log line emitted anywhere in that request thread automatically includes `[%X{requestId}]`, linking controller, service, and async/webhook diagnostics.
2. Returning `X-Request-ID` and `Server-Timing: app;dur=<ms>` in response headers lets browser DevTools and support tickets reference the exact server trace ID and backend execution time.
3. Calling `MDC.remove(REQUEST_ID_KEY)` inside `finally` prevents Tomcat's pooled worker threads from leaking a previous user's `requestId` onto the next request.

## Step 2: Scrub PII Centrally Inside `LogMaskingAppender.java`

Rather than hoping every `log.info(...)` call remembers to redact sensitive fields, `LogMaskingAppender.java` extends Logback's `AppenderBase<ILoggingEvent>` and implements `AppenderAttachable<ILoggingEvent>` so it acts as a filtering proxy in front of every downstream appender:

```java
// LogMaskingAppender.java
@Override
protected void append(ILoggingEvent event) {
    if (event == null) return;

    String originalMsg = event.getMessage();
    String originalFormattedMsg = event.getFormattedMessage();

    String maskedMsg = PiiScrubber.scrub(originalMsg);
    String maskedFormattedMsg = PiiScrubber.scrub(originalFormattedMsg);

    MaskedLoggingEvent maskedEvent = new MaskedLoggingEvent(event, maskedMsg, maskedFormattedMsg);
    aai.appendLoopOnAppenders(maskedEvent);
}
```

Scrubbing both `getMessage()` and `getFormattedMessage()` ensures parameterized SLF4J calls (`log.info("User {} failed", email)`) and pre-formatted exception strings are both sanitized before `MaskedLoggingEvent` reaches `AppenderAttachableImpl.appendLoopOnAppenders(...)`.

## Step 3: Route Root Appenders Through `LogMaskingAppender` in `logback-spring.xml`

In `logback-spring.xml`, console and rolling-file appenders are nested inside `LogMaskingAppender` instead of attached directly to `<root>`:

```xml
<!-- backend/src/main/resources/logback-spring.xml -->
<appender name="SECURE_CONSOLE" class="com.speakit.shared.util.LogMaskingAppender">
    <appender-ref ref="RAW_CONSOLE" />
</appender>
<appender name="SECURE_FILE" class="com.speakit.shared.util.LogMaskingAppender">
    <appender-ref ref="RAW_FILE" />
</appender>
<root level="INFO">
    <appender-ref ref="SECURE_CONSOLE" />
    <appender-ref ref="SECURE_FILE" />
</root>
```

Because `PiiScrubber.scrub(...)` executes centrally before any child appender writes a byte, sensitive patterns are redacted before touching stdout, local log files, or external log shippers.

## Lessons & Trade-offs

- **Central enforcement beats code review:** Putting `PiiScrubber` inside a Logback appender guarantees even third-party library logs and unexpected exception messages are scrubbed automatically.
- **Keep regexes fast:** Because `append()` runs synchronously on the logging path, `PiiScrubber` patterns must stay linear-time and bounded to avoid slowing down burst error logging.
