---
title: Data Access Limitation of Chrome Extensions Starting 2021
date: '2020-12-10'
tags:
  - TechTalk
  - Security
summary: >-
  Google announced changes for Chrome extensions in 2021 to let users restrict
  site data access per domain by default, alongside mandatory privacy practice
  disclosures.
draft: false
---

## The Backstory: Installing a Dark-Mode Extension Shouldn't Mean Giving It Your Bank Pages

Back in late 2020, installing almost any third-party Chrome extension came with an uncomfortable permission prompt: *"Read and change all your data on the websites you visit."* A simple color-picker or grammar helper ended up holding blanket read/write access to banking portals, webmail, and internal dashboards. Google's 2021 Chrome extension platform and policy update targeted that exact over-privilege problem.

## Why the Obvious Fix Fails

Asking non-technical users to manually inspect `manifest.json` permissions—or trusting every extension developer not to monetize browsing telemetry—never worked in practice. Blanket `<all_urls>` access at install time meant one compromised extension update could silently harvest cookies or DOM data across every open tab.

## Step 1: Move From Blanket Access to Per-Site Controls

Previously, right-clicking an extension icon in Chrome's toolbar offered three options under **This can read and change site data**:

- **When you click the extension**
- **On this specific site**
- **On all sites** (claimed automatically by most extensions on install)

Under Google's 2021 changes, Chrome shifted toward letting users restrict **which websites an extension can access**, persisting per-domain preferences instead of granting silent all-site access by default.

## Step 2: Pair Runtime Permissions With Store Privacy Policies

Alongside runtime host controls, Google rolled out Chrome Web Store developer policy updates (effective January 18, 2021):

1. **Privacy practice badges:** Extensions had to declare clearly what data they collect and how it is used.
2. **Usage restrictions:** Tighter rules barred selling or repurposing collected browsing data for unrelated products.
3. **Enhanced Safe Browsing:** Extra download-time checks to flag risky or abusive extensions before install.

## The Twist

Even with per-site toggles, users still tend to click "Allow" out of habit when an extension asks for broader host access—just like over-permissive OAuth scopes in web apps. Least privilege only works when the default stays narrow.

## Payoff

Shifting Chrome extensions toward explicit per-domain consent and mandatory privacy disclosures raised the bar against silent data harvesting—the same least-privilege principle we apply to [public API endpoints](/blog/hardening-public-contact-form-spring-boot) and [iOS Keychain storage](/blog/ios-avfoundation-audio-streaming-storekit2).

## Try It Yourself

Open `chrome://extensions` in your browser, click **Details** on any installed extension, and switch **Site access** from *On all sites* to *On click* or *On specific sites*.
