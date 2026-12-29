import { timingSafeEqual } from 'node:crypto';
import { getStore } from '@netlify/blobs';

const siteId = '66709bab-e448-4b7e-98a3-08a2c241fb08';
const formId = '6a27037f3b75d60008988698';
const apiOrigin = 'https://api.netlify.com';
const submissionsPath = '/api/v1/forms/' + formId + '/submissions';
const idPattern = /^[a-f0-9]{24}$/i;

const siteOrigin = 'https://journeythroughthewordministry.org';
const prayerContext = /\b(?:please (?:pray|help)|pray for|prayer (?:for|request|needed)|in your prayers|asking for prayer|keep .{1,50} in prayer|lord[,!]\s|heavenly father\b|help (?:my|our) (?:mother|father|son|daughter|relative|friend|sister|brother|family)\b)\b|(?:молитесь за|помолитесь за|기도해 주세요|기도해주시|دعا کنید|oren por|oraci[oó]n por)/iu;
const reportedHarm = /\b(?:received (?:a|an|this) (?:message|text|email|offer|link)|(?:was|were|been|got) (?:scammed|tricked|defrauded)|lost (?:my|your|our|his|her|their) (?:savings|money|job)|(?:our|my) family is (?:scared|worried)|asking for (?:help|support))\b/iu;
const backlink = /(?:https?:\/\/|www\.|(?:&lt;|<)\s*a\b|\[url[=\]])/iu;
const trafficPitch = /(?:\b(?:visit|review|check out|surf to|see|read|look at)\s+(?:to\s+)?(?:my|our)\s+(?:blog|site|website|web-site|homepage)\b|\balso visit my\b)/iu;
const commercial = /(?:\b(?:casino|sportsbook|pokies|backlinks?|woocommerce theme|seo services?|slot bonuses?|affiliate program|english language school)\b|(?:казино|букмекер|игровые автоматы|먹튀검증|먹튀퀵|구매하기|خرید بک[‌\s-]*لینک|تعمیر(?:ات)? مایکروفر|сервисный центр|ремонт бытовой техники))/iu;
const salesPitch = /(?:\b(?:welcome bonus|play now|limited offer|sign up now|coupon code|fast withdrawal|cashback|buy now|lock in.{0,45}best value)\b|(?:добро пожаловать|доступ к|бонус|выигрыш|промокод|가입 보너스))/iu;
const linkedPromotion = /(?:\b(?:woocommerce theme|buy backlinks?|seo services?|fast withdrawal pokies)\b|(?:먹튀퀵|خرید بک[‌\s-]*لینک|ремонт бытовой техники))/iu;

export function isClearSpam(body) {
  const text = body.normalize('NFKC');
  if (prayerContext.test(text) || reportedHarm.test(text)) return false;
  return (backlink.test(text) && (trafficPitch.test(text) || linkedPromotion.test(text))) ||
    (commercial.test(text) && salesPitch.test(text));
}

function reply(status, data) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function isAuthorized(header, secret) {
  if (!secret || !/^[A-Za-z0-9_-]{43,128}$/.test(secret)) return false;
  const supplied = Buffer.from(header || '', 'utf8');
  const expected = Buffer.from('Bearer ' + secret, 'utf8');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function nextPage(link) {
  if (!link) return null;
  const entry = link.split(',').find(part => /;\s*rel="?next"?\s*(?:;|$)/i.test(part));
  if (!entry) return null;
  const url = new URL(entry.match(/<([^>]+)>/)?.[1] || '', apiOrigin);
  if (url.origin !== apiOrigin || url.pathname !== submissionsPath) throw Error('unexpected_page');
  return url;
}

function requestNetlify(fetcher, token, signal) {
  return async (url, method = 'GET') => {
    const response = await fetcher(url, {
      method, signal, redirect: 'error', headers: { Authorization: 'Bearer ' + token }
    });
    if (!response.ok) throw Error('netlify_request_failed');
    return response;
  };
}

async function loadVerified(ask, since, now) {
  let url = new URL(submissionsPath + '?per_page=100', apiOrigin);
  const visited = new Set();
  const results = new Map();
  while (url) {
    if (visited.has(url.href)) throw Error('repeated_page');
    visited.add(url.href);
    const response = await ask(url);
    const submissions = await response.json();
    if (!Array.isArray(submissions)) throw Error('unexpected_response');
    for (const row of submissions) {
      const date = Date.parse(row.created_at);
      if (!idPattern.test(row.id ?? '') || !Number.isFinite(date)) throw Error('invalid_submission');
      if (date >= since && date <= now) results.set(row.id, { row, date });
    }
    url = nextPage(response.headers.get('Link'));
  }
  return [...results.values()].sort((a, b) => a.date - b.date);
}

export async function screenPrayerRequests(request, context, { env, fetcher, openStore, clock }) {
  if (request.method !== 'POST') return reply(405, { status: 'method_not_allowed' });
  if (new URL(request.url).origin !== siteOrigin || context.site?.id !== siteId ||
      context.deploy?.context !== 'production' || context.deploy?.published !== true) {
    return reply(503, { status: 'screening_unavailable' });
  }
  if (!isAuthorized(request.headers.get('Authorization'), env('PRAYER_ALERT_SHARED_SECRET'))) {
    return reply(401, { status: 'unauthorized' });
  }
  const token = env('PRAYER_NETLIFY_ACCESS_TOKEN');
  if (!token) return reply(503, { status: 'screening_unavailable' });

  const query = new URL(request.url).searchParams;
  const mode = query.get('mode');
  const ask = requestNetlify(fetcher, token, AbortSignal.timeout(25_000));
  try {
    const store = openStore();
    if (mode === 'check') {
      const response = await ask(new URL(submissionsPath + '?per_page=1', apiOrigin));
      if (!Array.isArray(await response.json())) throw Error('unexpected_response');
      await store.get('health-check');
      return reply(200, { status: 'ready' });
    }
    if (mode !== 'screen') return reply(400, { status: 'invalid_operation' });

    const start = Date.parse(env('PRAYER_SCREENING_START_UTC') || '');
    const requested = query.has('since') ? Date.parse(query.get('since')) : start;
    const now = clock();
    if (!Number.isFinite(start) || start > now) return reply(503, { status: 'screening_inactive' });
    if (!Number.isFinite(requested) || requested > now) return reply(400, { status: 'invalid_date' });

    const submissions = await loadVerified(ask, Math.max(requested, start), now);
    const approved = [];
    let moderationFailures = 0;
    for (const { row, date } of submissions) {
      const message = row.data?.message ?? row.body;
      if (typeof message !== 'string' || !message.trim()) continue;
      if (isClearSpam(message)) {
        const key = 'marked-spam/' + row.id;
        // Previously moved entries remain available for manual review if restored in Netlify.
        try {
          if (await store.get(key) !== 'yes') {
            await ask(new URL('/api/v1/submissions/' + row.id + '/spam', apiOrigin), 'PUT');
            await store.set(key, 'yes');
          }
        } catch {
          // A failed moderation action must hold this ad without blocking other requests.
          moderationFailures += 1;
        }
        continue;
      }
      approved.push({ id: row.id, createdAt: new Date(date).toISOString() });
    }
    return reply(200, { status: 'ready', checkedThrough: new Date(now).toISOString(), approved, moderationFailures });
  } catch {
    // API errors and submission bodies can contain personal details.
    return reply(503, { status: 'screening_temporarily_unavailable' });
  }
}

export default (request, context) => screenPrayerRequests(request, context, {
  env: name => Netlify.env.get(name),
  fetcher: fetch,
  openStore: () => getStore({ name: 'prayer-screening', consistency: 'strong' }),
  clock: Date.now
});
