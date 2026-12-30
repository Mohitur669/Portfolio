# Evidence Ledger (Portfolio SpeakIt Posts)

Every technical claim about SpeakIt in `src/content/blog/` traces to verified files or commits in `/Users/mohitur/Desktop/git-projects/speakit`:

- `speakit-five-schema-monolith`: `backend/pom.xml`, `V3__schema_segregation_and_soft_delete.sql`, `graphify-out/GRAPH_REPORT.md`, commits `02a7e8a`, `d0a579f`, `c8226d9`.
- `redis-free-jwt-revocation-and-staged-signup` / `auth-staged-signup-otp-spring-boot` / `jwt-invalidation-without-redis`: `AuthService.java`, `JwtService.java`, `UserSessionCacheService.java`, `JwtAuthenticationFilter.java`.
- `composite-rate-limiting-bucket4j-aop` / `multi-layer-rate-limiting-spring-boot` / `hardening-public-contact-form-spring-boot`: `RateLimitAspect.java`, `ContactController.java`, `ContactService.java`.
- `multi-provider-tts-router-and-live-flags` / `speech-provider-strategy-router` / `dynamic-runtime-feature-flags-postgresql`: `TtsService.java`, `SubscriptionService.java`, `SystemParameterService.java`, `UsageLedgerProjection.java`, commit `cb7f25a`.
- `streaming-stt-websocket-proxy-and-webhooks` / `stt-live-websocket-and-provider-abstraction` / `webhook-idempotency-subscription-flow`: `LiveSttWebSocketHandler.java`, `SttService.java`, `WebhookService.java`, commit `c58d505`.
- `dpdp-account-deletion-and-post-commit-r2-purge` / `user-avatar-r2-storage-and-usage-ledger`: `AccountMaintenanceService.java`, `AvatarStorageService.java`, `UsageLedgerProjection.java`.
- `automated-vapt-and-postman-load-testing` / `automated-vapt-dependency-remediation-pipeline` / `solo-devsecops-pipeline-ai-agents` / `cloudflare-edge-security-auditor-scripts` / `sonarqube-issues-exporter-automation` / `postman-driven-load-tester-and-voice-verification`: `.github/scripts/dependabot_report.py`, `scripts/dependabot-vapt/auto-fix-npm.py`, `scripts/speakit-application/api-load-tester.py`, `voice-module-tester.py`, `manage-users.py`, `scripts/cloudflare-scan/`, `scripts/sonarqube/sonar-issues-export.py`, commit `24af18a`.
- `zero-pii-structured-logging-spring-boot` / `ses-billing-circuit-breaker-and-async-alerts` / `ios-avfoundation-audio-streaming-storekit2` / `cloudflare-anycast-hikaricp-latency-forensics`: `RequestLoggingFilter.java`, `LogMaskingAppender.java`, `ResendOtpEmailSender.java`, `TelegramService.java`, `KeychainHelper.swift`, `AudioPlayerManager.swift`, `AppleVerificationRequest.java`.
