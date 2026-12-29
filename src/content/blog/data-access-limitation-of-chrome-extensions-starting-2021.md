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

Browser extensions add useful capabilities, but third-party extensions have historically requested broad permissions—often gaining read and write access to every website you visit by default. Google announced a set of 2021 platform and policy updates to tighten how Chrome extensions access user data.

## Per-site data access controls

Previously, right-clicking an extension icon in Chrome's toolbar showed **This can read and change site data** with three options:

- **When you click the extension**
- **On this specific site**
- **On all sites** (which most extensions claimed automatically upon install)

Under Google's planned changes, Chrome shifts toward giving users explicit control over **which websites an extension can access**, saving per-domain preferences instead of silently granting blanket access across all sites by default.

## Mandatory privacy disclosures and policy limits

Alongside runtime permission controls, Google updated Chrome Web Store developer policies (effective January 18, 2021):

- **Privacy practice badges:** Every extension must publicly display clear, standardized summaries explaining what data it collects and how it is used.
- **Usage restrictions:** Developers face tighter rules prohibiting secondary sale or unrelated use of collected browsing data.
- **Enhanced Safe Browsing:** Additional download-time checks to flag potentially abusive or risky extensions before installation.
