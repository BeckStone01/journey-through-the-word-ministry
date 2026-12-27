# Beacon Light Bible Church Global Ministries

Netlify-ready one-page static website for Beacon Light Bible Church Global Ministries.

## Deploy

Upload this folder to Netlify or connect it as the site root:

```text
journey-through-the-word-ministry-netlify
```

The prayer form uses Netlify Forms and will be detected after the first deploy. Giving uses the ministry's Pushpay link, and privacy content is included on the homepage.

## Content Security Policy

Netlify enforces the policy in `netlify.toml`. If you edit `script.js`, update its SHA-256 Base64 digest in both the homepage `integrity` attribute and `script-src`. Hash the deployed file bytes. For inline scripts and styles, hash the exact text between the tags, including whitespace and with LF line endings.

The inline script hashes follow the homepage script hash in this order. Author page, giving redirect, privacy redirect. The style hashes are for the author and prayer confirmation pages, in that order.

## Edit Before Launch

- Confirm whether the public domain should show Beacon Light Bible Church Global Ministries as the primary name everywhere.
- Confirm Sunday Zoom access, Tuesday conference call details, and the best public ministry contact number.
- Confirm the preferred phone number and physical mailing address.
- Replace stock imagery with real ministry photos when available.
