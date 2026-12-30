---
title: HackTheBox Invite Challenge !! Very Easy
date: '2020-12-12'
tags:
  - LearnWeb
  - Security
summary: >-
  Walkthrough of the classic HackTheBox registration invite challenge: inspecting
  inviteapi.min.js, calling makeInviteCode(), decoding Base64 hints, and POSTing
  to /api/invite/generate.
draft: false
---

## The Backstory: Before You Could Even Sign Up, You Had to Hack the Sign-Up Page

When I first tried creating a HackTheBox account in 2020, there wasn't a normal "Sign Up" form waiting for me. Instead, `/invite` asked for an invite code—with no obvious button to request one. That tiny gate was intentional: HackTheBox used its own registration flow as a warm-up web CTF to test whether you knew how to read browser DevTools, JavaScript, and raw HTTP `POST` requests.

## Why the Obvious Fix Fails

Guessing random invite codes or searching for leaked codes online misses the point—and doesn't work. Everything needed to generate a fresh code was sitting right inside the page's own client-side JavaScript.

## Step 1: Inspect the Page Source

Opening **Inspect Element** (DevTools) on the invite page revealed a custom script reference in the HTML:

```text
/js/inviteapi.min.js
```

## Step 2: Deobfuscate `inviteapi.min.js`

Fetching `https://www.hackthebox.eu/js/inviteapi.min.js` and running it through a JS beautifier uncovered a helper function named `makeInviteCode()`:

```js
function makeInviteCode() {
  $.ajax({
    type: 'POST',
    dataType: 'json',
    url: '/api/invite/how/to/generate',
    success: function (a) {
      console.log(a);
    },
    error: function (a) {
      console.log(a);
    },
  });
}
```

## Step 3: Call `makeInviteCode()` and Decode Base64

Running `makeInviteCode()` in the DevTools Console returned a JSON payload with `enctype: "BASE64"` and an encoded instruction:

```json
{
  "0": 200,
  "success": 1,
  "data": {
    "data": "SW4gb3JkZXIgdG8gZ2VuZXJhdGUgdGhlIGludml0ZSBjb2RlLCBtYWtlIGEgUE9TVCByZXF1ZXN0IHRvIC9hcGkvaW52aXRlL2dlbmVyYXRl",
    "enctype": "BASE64"
  }
}
```

Decoding that Base64 string revealed the next step: `In order to generate the invite code, make a POST request to /api/invite/generate`.

## Step 4: Send the `POST` Request via `curl`

```bash
curl -X POST https://www.hackthebox.eu/api/invite/generate
```

Decoding the returned Base64 payload yielded a valid registration invite code.

## The Twist

While HackTheBox later retired this invite gate for standard registration, the underlying lesson is timeless: **minified or obfuscated client JavaScript is never secret**. Anything shipped to the browser—API routes, encoding schemes, or keys—can be inspected in seconds, which is exactly why production systems must keep [API keys behind a backend proxy](/blog/streaming-stt-websocket-proxy-and-webhooks) and [understand HTTP request tampering](/blog/learn-how-hyper-text-transfer-protocol-works).

## Payoff

Learning to trace client JS to backend endpoints with DevTools and `curl` is the fastest way to level up both web debugging and security auditing.

## Try It Yourself

Decode the Base64 string from Step 3 locally in your terminal:

```bash
echo "SW4gb3JkZXIgdG8gZ2VuZXJhdGUgdGhlIGludml0ZSBjb2RlLCBtYWtlIGEgUE9TVCByZXF1ZXN0IHRvIC9hcGkvaW52aXRlL2dlbmVyYXRl" | base64 -d
```
