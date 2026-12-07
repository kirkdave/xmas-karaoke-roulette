export const STORAGE_KEY = 'xmas-karaoke-roulette-v1';

const validText = (value) => typeof value === 'string' && value.trim().length > 0;

export function songLink(value) {
  if (!validText(value)) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const host = url.hostname;
    if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com')) {
      return { url: url.href, service: 'YouTube' };
    }
    if (host === 'open.spotify.com' || host === 'spotify.link') {
      return { url: url.href, service: 'Spotify' };
    }
  } catch { /* Invalid optional links never make an otherwise valid song unplayable. */ }
  return null;
}

export function validateCatalogue(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.genres)) {
    throw new Error('Expected an object containing a "genres" array in public/data/songs.json.');
  }
  const warnings = [];
  const genreIds = new Set();
  const songIds = new Set();
  const genres = [];
  for (const [index, raw] of data.genres.entries()) {
    if (!raw || !validText(raw.id) || !validText(raw.name) || !Array.isArray(raw.songs)) {
      warnings.push(`Genre ${index + 1} is invalid and was skipped.`);
      continue;
    }
    const id = raw.id.trim();
    if (genreIds.has(id)) { warnings.push(`Duplicate genre ID "${id}" was skipped; the first entry wins.`); continue; }
    genreIds.add(id);
    const songs = [];
    for (const song of raw.songs) {
      if (!song || ![song.id, song.title, song.artist].every(validText)) {
        warnings.push(`An invalid song in "${raw.name}" was skipped.`);
        continue;
      }
      const songId = song.id.trim();
      if (songIds.has(songId)) { warnings.push(`Duplicate song ID "${songId}" was skipped; the first valid entry wins.`); continue; }
      songIds.add(songId);
      const entry = { id: songId, title: song.title.trim(), artist: song.artist.trim() };
      const link = songLink(song.url);
      if (link) entry.url = link.url;
      else if (song.url !== undefined && !(typeof song.url === 'string' && !song.url.trim())) {
        warnings.push(`Song "${entry.title}" has an invalid link; use an HTTPS YouTube or Spotify URL. The song is still available.`);
      }
      songs.push(entry);
    }
    if (songs.length) genres.push({ id, name: raw.name.trim(), songs });
    else warnings.push(`Genre "${raw.name}" has no valid songs and was skipped.`);
  }
  return { genres, warnings };
}

export const allSongs = (genres) => genres.flatMap(genre => genre.songs);
export const remainingSongs = (genre, used) => genre.songs.filter(song => !used.has(song.id));
export const eligibleGenres = (genres, used) => genres.filter(genre => remainingSongs(genre, used).length);

export function pick(items, random = Math.random) {
  if (!items.length) return null;
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw new Error('Random value must be between 0 (inclusive) and 1 (exclusive).');
  return items[Math.floor(value * items.length)];
}

export function selectRound(genres, used, random = Math.random) {
  const genre = pick(eligibleGenres(genres, used), random);
  return genre ? { genre, song: pick(remainingSongs(genre, used), random) } : null;
}

// Wedges begin at 12 o'clock, clockwise. Land the centre of a wedge at the pointer.
export function targetRotation(current, index, count, turns = 5) {
  const desired = ((360 - (index + 0.5) * 360 / count) % 360 + 360) % 360;
  const normalised = ((current % 360) + 360) % 360;
  return current + turns * 360 + ((desired - normalised + 360) % 360);
}

export function genreAtPointer(rotation, count) {
  const angle = ((-rotation % 360) + 360) % 360;
  return Math.min(count - 1, Math.floor(angle / (360 / count)));
}

export function reconcileProgress(raw, genres) {
  const empty = { used: new Set(), history: [] };
  if (!raw || raw.version !== 1 || !Array.isArray(raw.history)) return empty;
  const catalogue = new Map(genres.flatMap(genre => genre.songs.map(song => [song.id, { song, genre }])));
  const used = new Set();
  const history = [];
  // Completed history is the source of truth for used IDs. Pending selections are never saved.
  for (const entry of raw.history) {
    if (!entry || typeof entry.songId !== 'string' || used.has(entry.songId)) continue;
    const current = catalogue.get(entry.songId);
    if (!current) continue;
    used.add(entry.songId);
    history.push({ songId: entry.songId, ...current });
  }
  return { used, history };
}

export function loadProgress(storage, genres) {
  try {
    const value = storage.getItem(STORAGE_KEY);
    if (!value) return { ...reconcileProgress(null, genres), warning: '' };
    const parsed = JSON.parse(value);
    const compatible = parsed?.version === 1 && Array.isArray(parsed.history);
    return { ...reconcileProgress(parsed, genres), warning: compatible ? '' : 'Saved progress was incompatible. A fresh game is ready.' };
  } catch {
    return { ...reconcileProgress(null, genres), warning: 'Saved progress could not be read. You can still play during this visit.' };
  }
}

export function saveProgress(storage, history) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, history: history.map(entry => ({ songId: entry.songId })) }));
    return true;
  } catch { return false; }
}

export class Game {
  constructor(genres, progress = reconcileProgress(null, genres), random = Math.random) {
    this.genres = genres;
    this.used = new Set(progress.used);
    this.history = [...progress.history];
    this.random = random;
    this.pending = null;
    this.state = eligibleGenres(genres, this.used).length ? 'ready' : 'exhausted';
  }
  spin() {
    if (this.state !== 'ready') return null;
    this.pending = selectRound(this.genres, this.used, this.random);
    if (!this.pending) { this.state = 'exhausted'; return null; }
    this.state = 'spinning';
    return this.pending;
  }
  finishSpin() {
    if (this.state !== 'spinning') return false;
    this.state = 'genre';
    return true;
  }
  reveal() {
    if (this.state !== 'genre') return false;
    this.state = 'revealing';
    return true;
  }
  finishReveal() {
    if (this.state !== 'revealing') return false;
    const { genre, song } = this.pending;
    this.used.add(song.id);
    this.history.unshift({ songId: song.id, song, genre });
    this.state = 'result';
    return true;
  }
  next() {
    if (this.state !== 'result') return false;
    this.pending = null;
    this.state = eligibleGenres(this.genres, this.used).length ? 'ready' : 'exhausted';
    return true;
  }
  reset() {
    this.used.clear();
    this.history = [];
    this.pending = null;
    this.state = this.genres.length ? 'ready' : 'exhausted';
  }
}
