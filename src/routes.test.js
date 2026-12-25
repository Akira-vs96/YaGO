import test from 'node:test';
import assert from 'node:assert/strict';
import { pathFromTab, tabFromPath, VALID_TABS } from './routes.js';

test('tabFromPath maps root to taxi', () => {
  assert.deepEqual(tabFromPath('/'), { found: true, tab: 'taxi' });
});

test('tabFromPath resolves all known tabs with optional trailing slash', () => {
  for (const tab of VALID_TABS) {
    assert.deepEqual(tabFromPath(`/${tab}`), { found: true, tab });
    assert.deepEqual(tabFromPath(`/${tab}/`), { found: true, tab });
  }
});

test('tabFromPath returns not found for unknown routes', () => {
  assert.deepEqual(tabFromPath('/missing-route'), { found: false, tab: null });
  assert.deepEqual(tabFromPath('/taxi/extra'), { found: false, tab: null });
});

test('pathFromTab maps taxi to root and others to slug paths', () => {
  assert.equal(pathFromTab('taxi'), '/');
  assert.equal(pathFromTab('food'), '/food');
  assert.equal(pathFromTab('office'), '/office');
});
