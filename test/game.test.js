import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Game, validateCatalogue, songLink, eligibleGenres, remainingSongs, selectRound, pick, targetRotation, genreAtPointer, reconcileProgress, loadProgress, saveProgress } from '../src/game.js';

const song = (id) => ({ id, title: `Song ${id}`, artist: 'Artist' });
const genres = [
  { id: 'a', name: 'A', songs: [song('one'), song('two'), song('three')] },
  { id: 'b', name: 'B', songs: [song('four')] },
];
const completeRound = game => {
  const selection = game.spin();
  assert.ok(selection);
  assert.ok(game.finishSpin());
  assert.ok(game.reveal());
  assert.ok(game.finishReveal());
  return selection;
};

test('optional song links accept YouTube and Spotify HTTPS URLs and reject unsafe or unrelated destinations', () => {
  for (const url of ['https://www.youtube.com/watch?v=example', 'https://youtu.be/example', 'https://music.youtube.com/watch?v=example', 'https://m.youtube.com/watch?v=example']) {
    assert.equal(songLink(` ${url} `).service, 'YouTube');
    assert.equal(songLink(url).url, url);
  }
  for (const url of ['https://open.spotify.com/track/example?si=test', 'https://spotify.link/example']) {
    assert.equal(songLink(url).service, 'Spotify');
  }
  for (const url of [undefined, null, '', ' ', 123, {}, 'not a URL', '/relative', 'javascript:alert(1)', 'data:text/html,hello', 'http://youtube.com/watch?v=example', 'https://youtube.com.evil.test/', 'https://notyoutube.com/', 'https://example.com', 'https://user:password@youtube.com/', 'https://youtube.com:8443/']) {
    assert.equal(songLink(url), null);
  }
});

test('invalid optional links keep songs playable and catalogue edits update links in saved history', () => {
  const linked = { ...song('linked'), url: ' https://youtu.be/example ' };
  const parsed = validateCatalogue({ genres: [{ id: 'links', name: 'Links', songs: [linked, song('missing'), { ...song('blank'), url: '' }, { ...song('bad'), url: 'javascript:alert(1)' }] }] });
  assert.equal(parsed.genres[0].songs.length, 4);
  assert.equal(parsed.warnings.length, 1);
  assert.equal(parsed.genres[0].songs[0].url, 'https://youtu.be/example');
  assert.equal(parsed.genres[0].songs[3].url, undefined);
  const saved = { version: 1, history: [{ songId: 'linked' }] };
  const restored = reconcileProgress(saved, parsed.genres);
  assert.equal(restored.history[0].song.url, 'https://youtu.be/example');
  linked.url = 'https://open.spotify.com/track/new';
  const edited = validateCatalogue({ genres: [{ id: 'links', name: 'Links', songs: [linked] }] });
  assert.equal(reconcileProgress(saved, edited.genres).history[0].song.url, linked.url);
  delete linked.url;
  const removed = validateCatalogue({ genres: [{ id: 'links', name: 'Links', songs: [linked] }] });
  assert.equal(reconcileProgress(saved, removed.genres).history[0].song.url, undefined);
});

test('sample catalogue has eight valid genres, at least six songs each, and unique IDs', async () => {
  const raw = JSON.parse(await readFile(new URL('../public/data/songs.json', import.meta.url), 'utf8'));
  const parsed = validateCatalogue(raw);
  assert.deepEqual(parsed.warnings, []);
  assert.equal(parsed.genres.length, 8);
  assert.ok(parsed.genres.every(genre => genre.songs.length >= 6));
});

test('validation rejects invalid structure and skips malformed and duplicate entries deterministically', () => {
  for (const value of [null, [], {}, { genres: {} }, 'bad']) assert.throws(() => validateCatalogue(value), /genres/);
  const parsed = validateCatalogue({ genres: [
    null,
    { id: 'bad', name: '', songs: [] },
    { id: 'a', name: 'A', songs: [null, song('same'), { ...song('empty'), artist: ' ' }, song('same')] },
    { id: 'a', name: 'Duplicate', songs: [song('ignored')] },
    { id: 'b', name: 'B', songs: [song('same'), song('other')] },
    { id: 'empty', name: 'Empty', songs: [] },
  ] });
  assert.deepEqual(parsed.genres.map(genre => genre.songs.map(song => song.id)), [['same'], ['other']]);
  assert.ok(parsed.warnings.some(w => w.includes('first valid entry wins')));
  assert.ok(parsed.warnings.some(w => w.includes('Duplicate genre')));
  assert.deepEqual(validateCatalogue({ genres: [] }).genres, []);
});

test('selection gives each eligible genre equal range regardless of song count', () => {
  for (const [value, expected] of [[0, 'a'], [.49999, 'a'], [.5, 'b'], [.99999, 'b']]) {
    assert.equal(selectRound(genres, new Set(), () => value).genre.id, expected);
  }
  for (const [value, expected] of [[0, 'one'], [1 / 3, 'two'], [2 / 3, 'three'], [.99999, 'three']]) {
    const rolls = [0, value];
    assert.equal(selectRound(genres, new Set(), () => rolls.shift()).song.id, expected);
  }
  assert.equal(pick([]), null);
  assert.throws(() => pick([1], () => 1));
});

test('songs cannot repeat, exhausted genres are excluded, and catalogue does not silently reset', () => {
  const game = new Game(genres, undefined, () => 0);
  const played = [];
  for (let i = 0; i < 4; i++) {
    const selection = completeRound(game);
    played.push(selection.song.id);
    if (i === 2) assert.deepEqual(eligibleGenres(genres, game.used).map(g => g.id), ['b']);
    game.next();
  }
  assert.equal(new Set(played).size, 4);
  assert.equal(game.state, 'exhausted');
  assert.equal(game.spin(), null);
  assert.equal(game.used.size, 4);
  assert.equal(selectRound(genres, game.used), null);
  game.reset();
  assert.equal(game.state, 'ready');
  assert.equal(game.used.size, 0);
  assert.deepEqual(game.history, []);
  assert.equal(remainingSongs(genres[0], game.used).length, 3);
});

test('explicit states block overlapping clicks and completion, and only final reveals use songs', () => {
  const game = new Game(genres);
  assert.equal(game.reveal(), false);
  assert.equal(game.finishReveal(), false);
  game.spin();
  for (let i = 0; i < 30; i++) {
    assert.equal(game.spin(), null);
    assert.equal(game.reveal(), false);
    assert.equal(game.next(), false);
  }
  assert.equal(game.used.size, 0);
  game.finishSpin();
  game.reveal();
  assert.equal(game.used.size, 0);
  assert.equal(game.reveal(), false);
  game.finishReveal();
  assert.equal(game.finishReveal(), false);
  assert.equal(game.history.length, 1);
  assert.equal(game.used.size, 1);
  game.next();
  game.spin();
  game.reset();
  assert.equal(game.pending, null);
  assert.equal(game.finishSpin(), false);
  assert.equal(game.finishReveal(), false);
});

test('single-genre/single-song and empty catalogues behave correctly', () => {
  const game = new Game([{ id: 'solo', name: 'Solo', songs: [song('only')] }]);
  assert.equal(completeRound(game).song.id, 'only');
  game.next();
  assert.equal(game.state, 'exhausted');
  assert.equal(new Game([]).state, 'exhausted');
});

test('wheel pointer matches chosen index across many repeated spins and genre counts', () => {
  for (const count of [1, 2, 3, 5, 8, 11, 24, 64]) {
    let rotation = 0;
    for (let round = 0; round < 30; round++) {
      for (let index = 0; index < count; index++) {
        const target = targetRotation(rotation, index, count);
        assert.ok(target >= rotation + 1800);
        assert.equal(genreAtPointer(target, count), index);
        rotation = target;
      }
    }
  }
});

test('progress preserves completed rounds newest first and reconciles catalogue edits', () => {
  const game = new Game(genres, undefined, () => 0);
  completeRound(game); game.next(); completeRound(game);
  let value;
  const storage = { setItem: (key, raw) => { value = raw; }, getItem: () => value };
  assert.equal(saveProgress(storage, game.history), true);
  const restored = loadProgress(storage, genres);
  assert.deepEqual([...restored.used], ['two', 'one']);
  assert.deepEqual(restored.history.map(h => h.songId), ['two', 'one']);
  const changed = [{ id: 'renamed', name: 'New name', songs: [{ id: 'two', title: 'New title', artist: 'New artist' }, song('new')] }];
  const reconciled = loadProgress(storage, changed);
  assert.deepEqual([...reconciled.used], ['two']);
  assert.equal(reconciled.history[0].song.title, 'New title');
  assert.equal(reconciled.history[0].genre.name, 'New name');
  assert.deepEqual(remainingSongs(changed[0], reconciled.used).map(s => s.id), ['new']);
});

test('pending rounds are not saved, malformed progress is safe, and unavailable storage does not break play', () => {
  const game = new Game(genres);
  game.spin(); game.finishSpin(); game.reveal();
  let value;
  const storage = { setItem: (key, raw) => { value = raw; }, getItem: () => value };
  saveProgress(storage, game.history);
  assert.equal(loadProgress(storage, genres).used.size, 0);
  for (const raw of ['{', 'null', '[]', '{"version":2,"history":[]}', '{"version":1,"history":{}}']) {
    const restored = loadProgress({ getItem: () => raw }, genres);
    assert.equal(restored.used.size, 0);
    assert.ok(restored.warning);
  }
  const messy = reconcileProgress({ version: 1, history: [null, {}, { songId: 'one' }, { songId: 'one' }, { songId: 'removed' }] }, genres);
  assert.equal(messy.history.length, 1);
  const blocked = { getItem: () => { throw Error(); }, setItem: () => { throw Error(); } };
  assert.equal(loadProgress(blocked, genres).used.size, 0);
  assert.equal(saveProgress(blocked, []), false);
  assert.equal(saveProgress(null, []), false);
});
