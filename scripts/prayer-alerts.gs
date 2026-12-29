const MINISTRY_GMAIL = 'beyondsundayjourney@gmail.com';
const SCREENING_URL = 'https://journeythroughthewordministry.org/.netlify/functions/prayer-screen';
const ADMIN_FORM_URL = 'https://app.netlify.com/projects/journey-through-the-word-ministry/forms/6a27037f3b75d60008988698';
const REVIEW_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
const MAX_PER_RUN = 10;
const MAIL_SUBJECT = 'Ministry prayer request';

function assertMinistryAccount_() {
  if (Session.getEffectiveUser().getEmail().toLowerCase() !== MINISTRY_GMAIL) {
    throw new Error('Authorize this script with the ministry Gmail account.');
  }
}

function callScreening_(properties, mode, since) {
  const secret = properties.getProperty('PRAYER_ALERT_SHARED_SECRET');
  if (!secret || !/^[A-Za-z0-9_-]{43,128}$/.test(secret)) {
    throw new Error('Set the shared screening secret in Script Properties.');
  }
  const url = SCREENING_URL + '?mode=' + mode + (since ? '&since=' + encodeURIComponent(since) : '');
  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    headers: { Authorization: 'Bearer ' + secret },
    followRedirects: false,
    muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) {
    throw new Error('Netlify screening returned HTTP ' + response.getResponseCode() + '.');
  }
  const data = JSON.parse(response.getContentText());
  if (data.status !== 'ready') throw new Error('Netlify screening is unavailable.');
  return data;
}

function sendPrayerAlert_(subject, link) {
  MailApp.sendEmail({
    to: MINISTRY_GMAIL,
    subject: subject,
    body: 'Sign in to Netlify to open the prayer form.\n\n' + link,
    name: 'Beyond Sunday Journey'
  });
}

function sendScreeningSetupTest() {
  assertMinistryAccount_();
  callScreening_(PropertiesService.getScriptProperties(), 'check');
  sendPrayerAlert_('Setup test: screened ministry prayer alerts', ADMIN_FORM_URL);
}

function deliverScreenedPrayerAlerts() {
  assertMinistryAccount_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;

  try {
    const properties = PropertiesService.getScriptProperties();
    if (properties.getProperty('ENABLE_SCREENED_ALERTS') !== 'true') return;
    const checkedAt = Date.parse(properties.getProperty('lastCompleteCheck') || '');
    const since = Number.isFinite(checkedAt) ? new Date(checkedAt - REVIEW_WINDOW_MS).toISOString() : '';
    const result = callScreening_(properties, 'screen', since);
    const watermark = Date.parse(result.checkedThrough);
    if (!Number.isFinite(watermark) || !Array.isArray(result.approved)) {
      throw new Error('Netlify returned an invalid screening result.');
    }

    const pending = result.approved.filter(record => {
      if (!/^[a-f0-9]{24}$/i.test(record.id) || !Number.isFinite(Date.parse(record.createdAt))) {
        throw new Error('Netlify returned an invalid submission reference.');
      }
      return !properties.getProperty('sent:' + record.id);
    });

    const batchSize = Math.min(MAX_PER_RUN, MailApp.getRemainingDailyQuota());
    for (const record of pending.slice(0, batchSize)) {
      sendPrayerAlert_(MAIL_SUBJECT, ADMIN_FORM_URL + '#item-' + record.id);
      properties.setProperty('sent:' + record.id, record.createdAt);
    }
    if (pending.length > batchSize) return;

    properties.setProperty('lastCompleteCheck', result.checkedThrough);
    for (const [key, sentAt] of Object.entries(properties.getProperties())) {
      if (key.startsWith('sent:') && Date.parse(sentAt) < watermark - REVIEW_WINDOW_MS) {
        properties.deleteProperty(key);
      }
    }
  } finally {
    lock.releaseLock();
  }
}
