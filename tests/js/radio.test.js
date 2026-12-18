import test from 'node:test';
import assert from 'node:assert/strict';
import { createStation, noteStart, noteSkip, nextSeed, pickFresh, titleKey } from '../../src/lib/radio.js';

const t = (videoId, artist, title = videoId) => ({ videoId, artist, title });

test('drops played, queued and duplicate uploads of the same song', () => {
  const st = createStation(t('seed', 'Burna Boy', 'Last Last'));
  noteStart(st, t('p1', 'Wizkid', 'Essence'));
  const got = pickFresh(st, [
    t('seed', 'Burna Boy', 'Last Last'),
    t('dup', 'Burna Boy', 'Last Last (Official Video)'),
    t('p1', 'Wizkid', 'Essence'),
    t('q1', 'Rema', 'Calm Down'),
    t('n1', 'Tems', 'Free Mind'),
  ], [t('q1', 'Rema', 'Calm Down')]);
  assert.deepEqual(got.map((x) => x.videoId), ['n1']);
});

test('never the same artist twice in a row, at most two per batch', () => {
  const st = createStation(t('seed', 'X'));
  const got = pickFresh(st, [t('a1', 'A'), t('a2', 'A'), t('a3', 'A'), t('b1', 'B'), t('c1', 'C')], [t('last', 'A')]);
  const artists = got.map((x) => x.artist);
  for (let i = 1; i < artists.length; i++) assert.notEqual(artists[i], artists[i - 1]);
  assert.notEqual(artists[0], 'A');
  assert.ok(artists.filter((a) => a === 'A').length <= 2);
});

test('an early skip rests the artist for a while', () => {
  const st = createStation(t('seed', 'Seed'));
  noteSkip(st, t('s1', 'Skipped'), 8);
  assert.equal(pickFresh(st, [t('s2', 'Skipped')]).length, 0);
  for (let i = 0; i < 15; i++) noteStart(st, t('x' + i, 'Other' + i));
  assert.equal(pickFresh(st, [t('s2', 'Skipped')]).length, 1);
  // A late skip doesn't count, and the seed artist is never rested.
  noteSkip(st, t('l1', 'Late'), 95);
  noteSkip(st, t('s3', 'Seed'), 3);
  assert.equal(pickFresh(st, [t('l2', 'Late'), t('s4', 'Seed', 'Another')]).length, 2);
});

test('seeds rotate: liked songs, the current song, and back to the original', () => {
  const st = createStation(t('seed', 'S'));
  noteStart(st, t('liked1', 'L'));
  const liked = new Set(['liked1']);
  assert.equal(nextSeed(st, t('now', 'N'), liked), 'liked1');
  assert.equal(nextSeed(st, t('now', 'N'), liked), 'now');
  assert.equal(nextSeed(st, t('now', 'N'), liked), 'seed');
});

test('title key ignores upload noise', () => {
  assert.equal(titleKey({ title: 'Calm Down (Official Music Video) [HD]' }), titleKey({ title: 'calm down' }));
});
