import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STORAGE_KEY, load, save, toJson, fromJson } from '../src/store.js';

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const LEAVES = { '2026-12-21': 'full', '2026-12-22': 'am', '2027-01-04': 'pm' };

test('save then load returns the same leaves', () => {
  const storage = fakeStorage();
  save(storage, LEAVES);
  assert.deepEqual(load(storage), LEAVES);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).version, 1);
});

test('load returns {} for empty or corrupt storage', () => {
  assert.deepEqual(load(fakeStorage()), {});
  assert.deepEqual(load(fakeStorage({ [STORAGE_KEY]: '{not json' })), {});
  assert.deepEqual(load(fakeStorage({ [STORAGE_KEY]: '{"version":1,"leaves":{"x":"full"}}' })), {});
});

test('toJson and fromJson round-trip', () => {
  assert.deepEqual(fromJson(toJson(LEAVES)), LEAVES);
});

test('fromJson rejects invalid input with an Error', () => {
  assert.throws(() => fromJson('{oops'), Error);
  assert.throws(() => fromJson('{"version":2,"leaves":{}}'), Error);
  assert.throws(() => fromJson('{"version":1,"leaves":{"2026-12-21":"evening"}}'), Error);
  assert.throws(() => fromJson('{"version":1,"leaves":{"21/12/2026":"full"}}'), Error);
  assert.throws(() => fromJson('{"version":1,"leaves":{"2026-02-30":"full"}}'), Error);
});

const throwingStorage = {
  getItem() { throw new Error('SecurityError'); },
  setItem() { throw new Error('QuotaExceededError'); },
};

test('load returns {} when storage access throws', () => {
  assert.deepEqual(load(throwingStorage), {});
});

test('save reports success, and returns false instead of throwing when storage fails', () => {
  assert.equal(save(fakeStorage(), LEAVES), true);
  assert.equal(save(throwingStorage, LEAVES), false);
});

test('load keeps valid entries and skips invalid ones', () => {
  const stored = JSON.stringify({
    version: 1,
    leaves: { '2026-12-21': 'full', '2026-12-22': 'soir', '21/12/2026': 'am', '2027-01-04': 'pm' },
  });
  assert.deepEqual(load(fakeStorage({ [STORAGE_KEY]: stored })), { '2026-12-21': 'full', '2027-01-04': 'pm' });
});
