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

HackTheBox is an online cybersecurity training platform for practicing penetration testing and Capture The Flag (CTF) challenges. Back in 2020, even creating an account required solving a quick web challenge on the `/invite` page to prove basic familiarity with browser developer tools, JavaScript, and HTTP requests.

## Step 1: Inspect the page source

Opening **Inspect Element** (DevTools) on the invite page revealed an interesting script reference in the HTML:

```text
/js/inviteapi.min.js
```

## Step 2: Deobfuscate `inviteapi.min.js`

Fetching `https://www.hackthebox.eu/js/inviteapi.min.js` and formatting it with a JS beautifier exposed an obfuscated helper function named `makeInviteCode()`:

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

## Step 3: Call `makeInviteCode()` in the Web Console

Running `makeInviteCode()` in the browser DevTools Console returned a JSON response containing an encoded hint:

```json
{
  "0": 200,
  "success": 1,
  "data": {
    "data": "SW4gb3JkZXIgdG8gZ2VuZXJhdGUgdGhlIGludml0ZSBjb2RlLCBtYWtlIGEgUE9TVCByZXF1ZXN0IHRvIC9hcGkvaW52aXRlL2dlbmVyYXRl",
    "enctype": "BASE64"
  },
  "hint": "Data is encrypted ... We should probably check the encryption type in order to decrypt it..."
}
```

## Step 4: Decode the Base64 instruction

Since `enctype` is `BASE64`, decoding the `data` string reveals:

```text
In order to generate the invite code, make a POST request to /api/invite/generate
```

## Step 5: Request the invite code via `curl`

Sending a `POST` request to the endpoint from the terminal returns another Base64-encoded string:

```bash
curl -X POST https://www.hackthebox.eu/api/invite/generate
```

Decoding that Base64 payload gives the final invite code, which can be pasted into the registration form to unlock account creation.
