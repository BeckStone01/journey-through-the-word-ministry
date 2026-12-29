import assert from 'node:assert/strict';
import test from 'node:test';
import { isClearSpam, screenPrayerRequests } from '../netlify/functions/prayer-screen/index.mjs';

const siteId = '66709bab-e448-4b7e-98a3-08a2c241fb08';
const form = '6a27037f3b75d60008988698';
const date = '2026-12-29T17:30:00Z';
const context = { site: { id: siteId }, deploy: { context: 'production', published: true } };
const base = 'https://journeythroughthewordministry.org/.netlify/functions/prayer-screen';
const secret = 'x'.repeat(43);
const id = n => n.toString(16).padStart(24, '0');

function post(query, token = secret) {
  return new Request(base + '?' + query, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token }
  });
}

function deps({ secondLink, putFails = false } = {}) {
  const markers = new Map([[ 'marked-spam/' + id(5), 'yes' ]]);
  const calls = [];
  const spam = 'Welcome bonus at our casino. Play now!';
  const row = (number, message, created_at = date) => ({
    id: id(number), created_at, data: { message, email: 'sender@example.invalid' }
  });
  const pages = [
    [row(1, 'Please pray for a relative with a gambling problem.'), row(2, spam), row(3, '')],
    [row(4, 'Our old synthetic request.', '2026-12-01T00:00:00Z'), row(5, spam)]
  ];

  return {
    markers,
    calls,
    options: {
      env: key => ({
        PRAYER_ALERT_SHARED_SECRET: secret,
        PRAYER_NETLIFY_ACCESS_TOKEN: 'private-test-placeholder',
        PRAYER_SCREENING_START_UTC: '2026-12-26T00:00:00Z'
      }[key]),
      clock: () => Date.parse('2026-12-29T18:00:00Z'),
      openStore: () => ({
        get: async key => markers.get(key),
        set: async (key, value) => markers.set(key, value)
      }),
      fetcher: async (url, init) => {
        calls.push({ pathname: url.pathname, method: init.method, origin: url.origin });
        if (init.method === 'PUT') return new Response(null, { status: putFails ? 500 : 200 });
        const first = !url.searchParams.has('page');
        const headers = first
          ? { Link: secondLink || '<https://api.netlify.com/api/v1/forms/' + form + '/submissions?page=2>; rel="next"' }
          : {};
        return Response.json(pages[first ? 0 : 1], { headers });
      }
    }
  };
}

test('filters confirmed promotions without losing a prayer about scams or gambling', () => {
  assert.equal(isClearSpam('Welcome bonus at the casino, play now!'), true);
  assert.equal(isClearSpam('Check out my web-site: https://example.invalid/sale'), true);
  assert.equal(isClearSpam('Я рекламирую онлайн казино и бонусы.'), true);
  assert.equal(isClearSpam('Please pray for my child who was tricked by a casino: https://example.invalid'), false);
  assert.equal(isClearSpam('Pray for my family in Korea.'), false);
  assert.equal(isClearSpam('Could someone contact me?'), false);
  assert.equal(isClearSpam('My niece received a message offering a welcome bonus at a casino and has lost her savings. Our family is scared.'), false);
  assert.equal(isClearSpam('Please help my brother stop gambling. Here is the casino link he keeps revisiting https://example.invalid/'), false);
  assert.equal(isClearSpam('Lord, comfort me after this surgery. I shared the details on my blog https://example.invalid/'), false);
  assert.equal(isClearSpam('A casino scam targeted me and I need advice. This is the link https://example.invalid/'), false);
  assert.equal(isClearSpam('A parts listing has the model number. My blog: <a href="https://example.invalid/">Bigxon WooCommerce theme</a>'), true);
  assert.equal(isClearSpam('출금을 취소했습니다. My blog post <a href="https://example.invalid/">먹튀퀵</a>'), true);
});

test('screens all pages and passes only opaque metadata to Gmail', async () => {
  const { options, calls, markers } = deps();
  const response = await screenPrayerRequests(post('mode=screen'), context, options);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result.approved.map(r => r.id), [id(1)]);
  for (const row of result.approved) assert.deepEqual(Object.keys(row), ['id', 'createdAt']);
  assert.equal(calls.filter(call => call.method === 'GET').length, 2);
  assert.deepEqual(calls.filter(call => call.method === 'PUT').map(call => call.pathname), [
    '/api/v1/submissions/' + id(2) + '/spam'
  ]);
  assert.equal(markers.get('marked-spam/' + id(2)), 'yes');
});

test('requires authorization and production context before contacting Netlify', async () => {
  const { options, calls } = deps();
  assert.equal((await screenPrayerRequests(post('mode=screen', 'wrong'), context, options)).status, 401);
  const preview = { ...context, deploy: { context: 'deploy-preview' } };
  assert.equal((await screenPrayerRequests(post('mode=screen'), preview, options)).status, 503);
  const unpublished = { ...context, deploy: { context: 'production', published: false } };
  assert.equal((await screenPrayerRequests(post('mode=screen'), unpublished, options)).status, 503);
  const permalink = new Request('https://old-version--ministry.netlify.app/.netlify/functions/prayer-screen?mode=screen', {
    method: 'POST', headers: { Authorization: 'Bearer ' + secret }
  });
  assert.equal((await screenPrayerRequests(permalink, context, options)).status, 503);
  assert.deepEqual(calls, []);
});

test('checks API and storage readiness without marking or exposing submissions', async () => {
  const { options, calls } = deps();
  const response = await screenPrayerRequests(post('mode=check'), context, options);
  assert.deepEqual(await response.json(), { status: 'ready' });
  assert.deepEqual(calls.map(call => call.method), ['GET']);
});

test('holds only the failed moderation record and never follows another origin', async () => {
  const ordinaryFailure = deps({ putFails: true });
  const result = await screenPrayerRequests(post('mode=screen'), context, ordinaryFailure.options);
  assert.equal(result.status, 200);
  const output = await result.json();
  assert.equal(output.moderationFailures, 1);
  assert.deepEqual(output.approved.map(entry => entry.id), [id(1)]);
  assert.equal(ordinaryFailure.markers.has('marked-spam/' + id(2)), false);
  const foreignLink = deps({ secondLink: '<https://example.invalid/submit>; rel=next' });
  assert.equal((await screenPrayerRequests(post('mode=screen'), context, foreignLink.options)).status, 503);
  assert.equal(foreignLink.calls.length, 1);
});
