import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../scripts/prayer-alerts.gs', import.meta.url), 'utf8');
const recordId = 'abcdef0123456789abcdef01';
const time = '2026-12-29T17:00:00.000Z';
const owner = 'beyondsundayjourney@gmail.com';

function setup(email = owner, { failReceipt = false, moderationFailures = 0 } = {}) {
  const state = new Map([['PRAYER_ALERT_SHARED_SECRET', 'a'.repeat(43)]]);
  const messages = [];
  const polls = [];
  const properties = {
    getProperty: key => state.get(key),
    setProperty: (key, value) => {
      if (failReceipt && key.startsWith('sent:') && !value.startsWith('pending:')) {
        failReceipt = false;
        throw new Error('Simulated receipt failure');
      }
      state.set(key, value);
    },
    getProperties: () => Object.fromEntries(state),
    deleteProperty: key => state.delete(key)
  };
  const scope = vm.createContext({
    Session: { getEffectiveUser: () => ({ getEmail: () => email }) },
    PropertiesService: { getScriptProperties: () => properties },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    MailApp: { sendEmail: message => messages.push(message), getRemainingDailyQuota: () => 100 },
    UrlFetchApp: { fetch: (url, options) => {
      polls.push({ url, options });
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          status: 'ready', moderationFailures, checkedThrough: time, approved: [{ id: recordId, createdAt: time }]
        })
      };
    } }
  });
  vm.runInContext(source, scope);
  return { scope, state, messages, polls };
}

test('stays idle until activation and rejects an unrelated sending account', () => {
  const waiting = setup();
  waiting.scope.deliverScreenedPrayerAlerts();
  assert.deepEqual(waiting.polls, []);
  const wrong = setup('other@example.invalid');
  assert.throws(() => wrong.scope.sendScreeningSetupTest(), /ministry Gmail/);
  assert.deepEqual(wrong.messages, []);
});

test('sends the approved link once across consecutive polls', () => {
  const { scope, state, messages, polls } = setup();
  state.set('ENABLE_SCREENED_ALERTS', 'true');
  scope.deliverScreenedPrayerAlerts();
  scope.deliverScreenedPrayerAlerts();
  assert.equal(polls.length, 2);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, owner);
  assert.match(messages[0].body, /#item-abcdef0123456789abcdef01$/);
  assert.equal(state.get('lastCompleteCheck'), time);
  assert.equal(polls[0].options.followRedirects, false);
});

test('setup test exercises only the link and unmutating health check', () => {
  const { scope, state, messages, polls } = setup();
  scope.sendScreeningSetupTest();
  assert.match(polls[0].url, /mode=check$/);
  assert.match(messages[0].subject, /^Setup test:/);
  assert.equal(messages[0].body.includes('#item-'), false);
  assert.equal(state.has('lastCompleteCheck'), false);
});

test('holds an uncertain send for owner reconciliation without duplicating mail', () => {
  const { scope, state, messages } = setup(owner, { failReceipt: true });
  state.set('ENABLE_SCREENED_ALERTS', 'true');
  assert.throws(() => scope.deliverScreenedPrayerAlerts(), /Simulated receipt failure/);
  assert.throws(() => scope.deliverScreenedPrayerAlerts(), /Check Sent mail/);
  assert.equal(messages.length, 1);
  assert.equal(state.has('lastCompleteCheck'), false);
  state.set('PRAYER_ALERT_RESOLUTION', recordId + ':sent');
  scope.reconcilePrayerAlert();
  scope.deliverScreenedPrayerAlerts();
  assert.equal(messages.length, 1);
  assert.equal(state.get('lastCompleteCheck'), time);
});

test('sends genuine links while preserving the checkpoint for failed moderation', () => {
  const { scope, state, messages } = setup(owner, { moderationFailures: 1 });
  state.set('ENABLE_SCREENED_ALERTS', 'true');
  assert.throws(() => scope.deliverScreenedPrayerAlerts(), /retry moderation/);
  assert.throws(() => scope.deliverScreenedPrayerAlerts(), /retry moderation/);
  assert.equal(messages.length, 1);
  assert.equal(state.has('lastCompleteCheck'), false);
});
