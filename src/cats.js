// Cat photos from cataas.com: which photo for which date,
// and loading (with a localStorage cache) the list of funny/weird-cat ids. No DOM here.

export const CAT_BASE = 'https://cataas.com';
export const CATS_CACHE_KEY = 'conges-planner:cats:v2';

// Meme-ish tags on cataas (one request each: the API ANDs comma-separated tags).
export const FUNNY_TAGS = ['funny', 'silly', 'meme', 'blep', 'fail', 'loaf', 'confused', 'shocked', 'stupid', 'derp', 'crazy'];
// Photos carrying any of these tags are skipped (costumes, hearts, too sweet).
const EXCLUDED_TAGS = new Set(['heart', 'hearts', 'love', 'valentine', 'costume', 'dress', 'dressed']);

const STILL_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// Keeps only still images (jpeg/png/webp) with a string id; returns their ids.
export function parseCatList(json) {
  if (!Array.isArray(json)) return [];
  return json
    .filter((c) => c && typeof c.id === 'string' && /^[A-Za-z0-9_-]+$/.test(c.id) && STILL_TYPES.has(c.mimetype))
    .filter((c) => !(Array.isArray(c.tags) && c.tags.some((t) => EXCLUDED_TAGS.has(String(t).toLowerCase()))))
    .map((c) => c.id);
}

// FNV-1a 32-bit hash.
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// Same key, same cat.
export function pickCat(ids, key) {
  if (!ids.length) return null;
  return ids[hash(String(key)) % ids.length];
}

export function catUrl(id, width) {
  return `${CAT_BASE}/cat/${encodeURIComponent(id)}?width=${width}`;
}

const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

function readCache(storage) {
  try {
    const data = JSON.parse(storage.getItem(CATS_CACHE_KEY));
    if (!data || typeof data.fetchedAt !== 'number' || !Array.isArray(data.ids)) return null;
    const ids = data.ids.filter((id) => typeof id === 'string' && id);
    return ids.length ? { fetchedAt: data.fetchedAt, ids } : null;
  } catch {
    return null;
  }
}

// Loads funny-cat ids: a cache under 7 days old, else the API (then cached), else a stale
// cache, else []. Never rejects.
export async function loadCatIds({ fetch, storage, now = Date.now(), timeoutMs = 5000 }) {
  const cache = readCache(storage);
  if (cache && now - cache.fetchedAt < CACHE_MAX_AGE) return cache.ids;

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const lists = await Promise.all(FUNNY_TAGS.map(async (tag) => {
      try {
        const res = await fetch(`${CAT_BASE}/api/cats?tags=${tag}&limit=100`, {
          signal: controller?.signal,
          referrerPolicy: 'no-referrer',
        });
        return res.ok ? parseCatList(await res.json()) : [];
      } catch {
        return [];
      }
    }));
    const ids = [...new Set(lists.flat())];
    if (!ids.length) throw new Error('empty cat list');
    try {
      storage.setItem(CATS_CACHE_KEY, JSON.stringify({ fetchedAt: now, ids }));
    } catch {
      // Cache is optional.
    }
    return ids;
  } catch {
    return cache ? cache.ids : [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}
