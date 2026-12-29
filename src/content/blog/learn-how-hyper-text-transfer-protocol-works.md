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

Every time you open a website in a browser, your **client** communicates with a **web server** using **HTTP (Hypertext Transfer Protocol)**. Understanding how URLs, requests, and responses work is foundational for web development and security.

## Anatomy of a URL

A URL (Uniform Resource Locator) tells the browser which protocol to use, which server to contact, and which resource to request:

```text
http://www.demosite.com/members/register.php
```

- **`http:`** — The protocol (or `https:` for encrypted communication over TLS/SSL).
- **`www.demosite.com`** — The domain name (or `localhost:8080` when specifying a custom port).
- **`/members`** — The directory / route prefix on the server.
- **`/register.php`** — The specific resource path.

## Request / Response flow and statelessness

HTTP is a text-based **application-layer protocol** built on a request/response cycle:

1. You enter a URL and the browser constructs an HTTP request containing the method (`GET`, `POST`, `PUT`, `DELETE`, `HEAD`, etc.), target path, and headers.
2. The request travels over TCP/IP (default port **80** for HTTP, **443** for HTTPS) through any firewalls or Web Application Firewalls (WAFs) to the server.
3. The server processes the request and returns a status code (such as `200 OK`, `404 Not Found`, or `500 Internal Server Error`) along with HTML, CSS, JavaScript, JSON, or media.

Crucially, **HTTP is stateless**: each request is independent and the server does not automatically remember previous requests unless state is layered on top via cookies, sessions, or tokens.

## Client-side vs. Server-side

- **Client-side:** Runs inside the user's browser (HTML, CSS, JavaScript, DOM). Because users control their own browser and network traffic, **client-side validation can always be bypassed** by intercepting or tampering with HTTP parameters.
- **Server-side:** Runs on infrastructure you control—handling authentication, authorization, business logic, database queries, and integrations. All security checks and input validation must be enforced on the server.
