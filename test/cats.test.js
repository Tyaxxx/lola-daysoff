import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAT_BASE, CATS_CACHE_KEY, FUNNY_TAGS, parseCatList, pickCat, catUrl, loadCatIds,
} from '../src/cats.js';

test('parseCatList keeps still images with a string id', () => {
  const json = [
    { id: 'a1', mimetype: 'image/jpeg' },
    { id: 'b2', mimetype: 'image/png' },
    { id: 'c3', mimetype: 'image/webp' },
    { id: 'd4', mimetype: 'image/gif' },
    { mimetype: 'image/jpeg' },
    { id: 42, mimetype: 'image/jpeg' },
    null,
    'nope',
  ];
  assert.deepEqual(parseCatList(json), ['a1', 'b2', 'c3']);
});

test('parseCatList skips heart/costume photos and odd ids', () => {
  const json = [
    { id: 'ok1', mimetype: 'image/jpeg', tags: ['funny', 'loaf'] },
    { id: 'heart1', mimetype: 'image/jpeg', tags: ['cute', 'Heart'] },
    { id: 'dress1', mimetype: 'image/jpeg', tags: ['costume'] },
    { id: '..', mimetype: 'image/jpeg' },
    { id: 'a/b', mimetype: 'image/jpeg' },
  ];
  assert.deepEqual(parseCatList(json), ['ok1']);
});

test('parseCatList returns [] for garbage', () => {
  assert.deepEqual(parseCatList(null), []);
  assert.deepEqual(parseCatList({ id: 'x' }), []);
  assert.deepEqual(parseCatList('[]'), []);
  assert.deepEqual(parseCatList(undefined), []);
});

test('pickCat is deterministic for a key and spreads keys over the list', () => {
  const ids = Array.from({ length: 10 }, (_, i) => `cat${i}`);
  assert.equal(pickCat(ids, '2026-12-21'), pickCat(ids, '2026-12-21'));
  assert.ok(ids.includes(pickCat(ids, '2026-12-21')));
  const picks = new Set();
  for (let d = 1; d <= 31; d++) picks.add(pickCat(ids, `2026-12-${String(d).padStart(2, '0')}`));
  assert.ok(picks.size > 1);
});

test('pickCat returns null for an empty list', () => {
  assert.equal(pickCat([], 'x'), null);
});

test('catUrl builds cataas urls', () => {
  assert.equal(CAT_BASE, 'https://cataas.com');
  assert.equal(catUrl('abc', 64), 'https://cataas.com/cat/abc?width=64');
  assert.equal(catUrl('a/b?c', 64), 'https://cataas.com/cat/a%2Fb%3Fc?width=64');
});

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 13);
const API_JSON = [{ id: 'x1', mimetype: 'image/jpeg' }, { id: 'x2', mimetype: 'image/gif' }, { id: 'x3', mimetype: 'image/png' }];

function fakeFetch(response) {
  const calls = [];
  const fn = async (url, opts) => {
    calls.push({ url, opts });
    if (response instanceof Error) throw response;
    return response;
  };
  fn.calls = calls;
  return fn;
}

const okResponse = (json) => ({ ok: true, json: async () => json });
const cached = (ids, age) => ({ [CATS_CACHE_KEY]: JSON.stringify({ fetchedAt: NOW - age, ids }) });

test('loadCatIds uses a fresh cache without fetching', async () => {
  const fetch = fakeFetch(okResponse(API_JSON));
  const ids = await loadCatIds({ fetch, storage: fakeStorage(cached(['c1', 'c2'], 2 * DAY)), now: NOW });
  assert.deepEqual(ids, ['c1', 'c2']);
  assert.equal(fetch.calls.length, 0);
});

test('loadCatIds fetches, parses and saves when there is no cache', async () => {
  const fetch = fakeFetch(okResponse(API_JSON));
  const storage = fakeStorage();
  const ids = await loadCatIds({ fetch, storage, now: NOW });
  assert.deepEqual(ids, ['x1', 'x3']);
  assert.deepEqual(fetch.calls.map((c) => c.url), FUNNY_TAGS.map((t) => `https://cataas.com/api/cats?tags=${t}&limit=100`));
  assert.equal(fetch.calls[0].opts.referrerPolicy, 'no-referrer');
  assert.deepEqual(JSON.parse(storage.getItem(CATS_CACHE_KEY)), { fetchedAt: NOW, ids: ['x1', 'x3'] });
});

test('loadCatIds refetches when the cache is stale', async () => {
  const fetch = fakeFetch(okResponse(API_JSON));
  const ids = await loadCatIds({ fetch, storage: fakeStorage(cached(['old'], 8 * DAY)), now: NOW });
  assert.deepEqual(ids, ['x1', 'x3']);
  assert.equal(fetch.calls.length, FUNNY_TAGS.length);
});

test('loadCatIds falls back to a stale cache when the fetch fails', async () => {
  const fetch = fakeFetch(new Error('offline'));
  const ids = await loadCatIds({ fetch, storage: fakeStorage(cached(['old'], 30 * DAY)), now: NOW });
  assert.deepEqual(ids, ['old']);
});

test('loadCatIds resolves [] on any failure without a cache', async () => {
  const storage = () => fakeStorage({ [CATS_CACHE_KEY]: '{broken' });
  assert.deepEqual(await loadCatIds({ fetch: fakeFetch(new Error('offline')), storage: storage(), now: NOW }), []);
  assert.deepEqual(await loadCatIds({ fetch: fakeFetch({ ok: false, json: async () => API_JSON }), storage: storage(), now: NOW }), []);
  const badJson = { ok: true, json: async () => { throw new SyntaxError('bad'); } };
  assert.deepEqual(await loadCatIds({ fetch: fakeFetch(badJson), storage: storage(), now: NOW }), []);
});

test('loadCatIds still returns ids when saving the cache throws', async () => {
  const storage = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  const ids = await loadCatIds({ fetch: fakeFetch(okResponse(API_JSON)), storage, now: NOW });
  assert.deepEqual(ids, ['x1', 'x3']);
});
