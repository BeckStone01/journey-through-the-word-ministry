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

## Prayer screening and link alerts

The prayer form remains a Netlify Form. The screening function reads its verified
queue, moves clear advertising to Netlify Spam and returns only approved IDs and
timestamps. The ministry Gmail runs scripts/prayer-alerts.gs using MailApp. That
script sends dashboard links to itself and reads no mailbox data.

Use these production settings to activate the route:

- PRAYER_NETLIFY_ACCESS_TOKEN in Netlify. Use an approved account credential with
  access to this project and permission to mark prayer submissions as spam.
- PRAYER_ALERT_SHARED_SECRET in Netlify and Apps Script Properties. Use a
  randomly generated shared secret of at least 32 bytes in Base64URL format with
  no padding. Keep both credentials in the services' private settings.
- PRAYER_SCREENING_START_UTC in Netlify. Set the cutover time in ISO UTC format.
  Records created earlier stay out of the email workflow.
- ENABLE_SCREENED_ALERTS in Apps Script Properties. Set this to true when the
  cutover is ready.

Create a private Apps Script project under beyondsundayjourney@gmail.com and
paste in scripts/prayer-alerts.gs. Run sendScreeningSetupTest and check for the
test email in that mailbox. Install a time-driven trigger for
deliverScreenedPrayerAlerts every 15 minutes. The trigger is idle until enabled.
After the send test, coordinate the production cutoff, enabling the new relay,
and disabling only the native prayer-request email rule. Reconcile the verified
queue during that window before considering delivery switched. To restore native
delivery, first turn off the new Gmail trigger and then restore the original
Netlify prayer notification.

Run npm run verify for local screening tests and the static publish build.
Netlify serves dist, which contains the public pages and media. Screening code
and Apps Script source sit outside that directory.

If an Apps Script execution reports an uncertain send, search Sent mail for the
submission ID. Add PRAYER_ALERT_RESOLUTION to Script Properties with the ID
followed by :sent once delivery is confirmed, or :retry once the owner has
confirmed that the alert did not send. Run reconcilePrayerAlert. Leave the
original Netlify entry available for review throughout reconciliation.
