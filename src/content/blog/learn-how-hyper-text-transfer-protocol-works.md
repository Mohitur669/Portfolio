---
title: Learn How Hyper Text Transfer Protocol Works
date: '2020-11-03'
tags:
  - LearnWeb
  - Networking
summary: >-
  An introduction to HTTP: URL anatomy, request/response flow, statelessness,
  common HTTP methods, ports 80 and 443, and the roles of client and server.
draft: false
---

## The Backstory: Why Knowing What Happens Behind a URL Changes How You Debug

When I first started learning web development and security in 2020, typing a URL into Chrome felt like magic: press Enter and a page appears. The moment you try to debug a failing form submission, a CORS error, or an authentication bug, that abstraction breaks down. Everything on the web—from static HTML to AI audio APIs—comes down to plain **HTTP (Hypertext Transfer Protocol)** messages between a client and a server.

## Why the Obvious Fix Fails

Many beginners assume security rules live in the browser ("my JavaScript disabled the button, so the user can't submit it"). Because HTTP is just text (or framed binary in HTTP/2+) sent over TCP/IP, anyone can bypass browser UI entirely with `curl` or a proxy and craft raw HTTP requests directly against your server.

## Step 1: Break Down the Anatomy of a URL

A URL (Uniform Resource Locator) tells the client which protocol to speak, which host to reach, and which path to request:

```text
http://www.demosite.com/members/register.php
```

- **`http:`** — The application protocol (`https:` adds TLS encryption over port **443** instead of plaintext port **80**).
- **`www.demosite.com`** — The domain name (resolved via DNS to an IP, or `localhost:8080` locally).
- **`/members`** — The route prefix or directory on the server.
- **`/register.php`** — The target resource path.

## Step 2: Follow the Request / Response Cycle

HTTP is an **application-layer protocol** built on a simple request/response loop:

1. Your browser opens a TCP connection (plus a TLS handshake for `https:`) and sends an HTTP request with a method (`GET`, `POST`, `PUT`, `DELETE`, `HEAD`), path, and headers.
2. Any intermediate firewall, CDN, or Web Application Firewall (WAF) inspects and forwards the request.
3. The origin server returns a status code (`200 OK`, `404 Not Found`, `429 Too Many Requests`, `500 Internal Server Error`) plus response headers and a body.

## Step 3: Separate Client-Side From Server-Side Responsibility

Because **HTTP is stateless**, each request is independent unless state is layered on top using cookies, `Authorization` headers, or signed tokens:

- **Client-side (HTML/CSS/JS):** Runs on hardware the user controls. Treat client checks as UX helpers only—never as security boundaries.
- **Server-side:** Runs on infrastructure you control. Authentication, authorization, input sanitization, and rate limits must always be enforced here.

## The Twist

HTTP's simplicity is also why network handshakes dominate latency in modern cloud apps: a fresh HTTPS connection pays DNS, TCP, and TLS round-trips before a single byte of JSON moves—something we measured directly years later in [Cloudflare Anycast & TLS latency forensics](/blog/cloudflare-anycast-hikaricp-latency-forensics).

## Payoff

Understanding URLs, statelessness, and client-vs-server trust boundaries gives you the mental model behind every REST API, [JWT auth filter](/blog/redis-free-jwt-revocation-and-staged-signup), and security audit.

## Try It Yourself

Run `curl -I https://example.com` in your terminal to inspect the raw HTTP status line and response headers without a browser rendering anything.
