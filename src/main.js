import './style.css';
import { Game, validateCatalogue, songLink, allSongs, remainingSongs, eligibleGenres, targetRotation, loadProgress, saveProgress } from './game.js';

const $ = (id) => document.getElementById(id);
const colours = ['#b44650', '#d9b56c', '#426e61', '#c47a57', '#547682', '#8c6277', '#8d9566', '#735a50'];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let game;
let rotation = 0;
let generation = 0;
let celebrationTimer;
let storage;
try { storage = window.localStorage; } catch { storage = null; }
const announce = (message) => { $('announcer').textContent = message; };
const wait = (duration) => new Promise(resolve => setTimeout(resolve, duration));

function notice(message) {
  if (!message) return;
  $('notice').textContent = [$('notice').textContent, message].filter(Boolean).join(' ');
  $('notice').hidden = false;
}

function persist() {
  if (!saveProgress(storage, game.history) && !$('notice').textContent.includes('automatically')) {
    notice('Progress cannot be saved automatically in this browser. You can still play during this visit.');
  }
}

async function load() {
  $('loading').hidden = false;
  $('error').hidden = true;
  $('game').hidden = true;
  $('notice').hidden = true;
  $('notice').textContent = '';
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/songs.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`The song file returned HTTP ${response.status}. Check public/data/songs.json and try again.`);
    let data;
    try { data = await response.json(); }
    catch { throw new Error('The song file is not valid JSON. Check public/data/songs.json for missing commas or quotation marks.'); }
    const { genres, warnings } = validateCatalogue(data);
    if (!genres.length) {
      showError('The songbook is empty', 'Add at least one genre with a valid song to public/data/songs.json, then try again.');
      if (warnings.length) notice(warnings.join(' '));
      return;
    }
    const progress = loadProgress(storage, genres);
    game = new Game(genres, progress);
    if (warnings.length) notice(`Songbook note: ${warnings.join(' ')}`);
    notice(progress.warning);
    rotation = 0;
    drawWheel();
    render();
    $('game').hidden = false;
  } catch (error) {
    showError('The songbook couldn’t load', error instanceof TypeError ? 'Could not reach data/songs.json. Make sure the app is running through a web server, then try again.' : error.message);
  } finally { $('loading').hidden = true; }
}

function showError(title, message) {
  $('error-title').textContent = title;
  $('error-message').textContent = message;
  $('error').hidden = false;
}

function svgElement(name, attributes = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function drawWheel() {
  const count = game.genres.length;
  const svg = svgElement('svg', { viewBox: '0 0 500 500', 'aria-hidden': 'true' });
  const point = (angle, radius = 238) => [250 + Math.sin(angle) * radius, 250 - Math.cos(angle) * radius];
  game.genres.forEach((genre, index) => {
    const empty = !remainingSongs(genre, game.used).length;
    const start = index / count * Math.PI * 2;
    const end = (index + 1) / count * Math.PI * 2;
    const mid = (start + end) / 2;
    const colour = empty ? '#3d4b43' : colours[index % colours.length];
    if (count === 1) svg.append(svgElement('circle', { cx: 250, cy: 250, r: 238, fill: colour }));
    else {
      const [x1, y1] = point(start);
      const [x2, y2] = point(end);
      svg.append(svgElement('path', { d: `M250 250 L${x1} ${y1} A238 238 0 ${count === 2 ? 0 : Number(end - start > Math.PI)} 1 ${x2} ${y2} Z`, fill: colour, stroke: '#e9c985', 'stroke-width': 1.3, 'stroke-opacity': '.65' }));
    }
    const [x, y] = point(mid, count > 12 ? 195 : 164);
    const ink = [1, 3, 6].includes(index % colours.length) && !empty ? '#10291f' : '#fff8e8';
    const label = svgElement('text', { x, y, fill: ink, transform: `rotate(${-rotation} ${x} ${y})`, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': count > 12 ? 19 : 17, 'font-weight': 650, 'font-family': 'system-ui, sans-serif' });
    // The numbered legend keeps long names and unusually large catalogues readable.
    const words = genre.name.split(/\s+/);
    if (count > 10 || genre.name.length > 19 || words.some(word => word.length > 12)) label.textContent = `${index + 1}${empty ? ' · ✓' : ''}`;
    else {
      const lines = genre.name.length > 10 && words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [genre.name];
      lines.forEach((line, lineIndex) => {
        const span = svgElement('tspan', { x, dy: lineIndex === 0 ? (lines.length === 2 ? '-.55em' : '0') : '1.25em' });
        span.textContent = line;
        label.append(span);
      });
    }
    label.setAttribute('opacity', empty ? '.5' : '1');
    if (count <= 24) svg.append(label);
  });
  svg.append(svgElement('circle', { cx: 250, cy: 250, r: 242, fill: 'none', stroke: '#e7c789', 'stroke-width': 7 }));
  svg.append(svgElement('circle', { cx: 250, cy: 250, r: 248, fill: 'none', stroke: '#917243', 'stroke-width': 3 }));
  $('wheel').replaceChildren(svg);
  $('wheel').style.transform = `rotate(${rotation}deg)`;
  $('wheel').setAttribute('aria-label', `Genre roulette wheel. ${eligibleGenres(game.genres, game.used).length} of ${count} genres available.`);
  const items = game.genres.map((genre, index) => {
    const remaining = remainingSongs(genre, game.used).length;
    const li = document.createElement('li');
    li.className = remaining ? '' : 'exhausted';
    const dot = document.createElement('span');
    dot.className = 'legend-dot';
    dot.style.backgroundColor = colours[index % colours.length];
    const name = document.createElement('span');
    name.textContent = `${index + 1}. ${genre.name}`;
    const number = document.createElement('span');
    number.className = 'legend-count';
    number.textContent = remaining ? String(remaining) : 'Played';
    li.setAttribute('aria-label', `${genre.name}: ${remaining ? `${remaining} songs remaining` : 'all songs played'}`);
    li.append(dot, name, number);
    return li;
  });
  $('legend').replaceChildren(...items);
  $('available-count').textContent = `${eligibleGenres(game.genres, game.used).length} GENRES IN PLAY`;
}

function render() {
  const { state, pending } = game;
  const busy = ['spinning', 'revealing'].includes(state);
  const isFinal = !eligibleGenres(game.genres, game.used).length;
  $('main-action').disabled = busy;
  $('reset').disabled = busy;
  $('round-content').className = `round-content ${state}`;
  $('genre-badge').hidden = !['revealing', 'result'].includes(state);
  $('genre-badge').textContent = pending?.genre.name ?? '';
  const link = state === 'result' ? songLink(pending?.song.url) : null;
  $('song-link').hidden = !link;
  if (link) {
    $('song-link').href = link.url;
    $('song-link').textContent = `Open on ${link.service} ↗`;
    $('song-link').setAttribute('aria-label', `Open ${pending.song.title} on ${link.service} (opens in a new tab)`);
  } else {
    $('song-link').removeAttribute('href');
    $('song-link').removeAttribute('aria-label');
    $('song-link').textContent = '';
  }
  $('round-icon').textContent = state === 'result' ? '✴' : state === 'exhausted' ? '✧' : '✦';
  const content = {
    ready: ['THE SPOTLIGHT IS YOURS', 'What will you\nbe singing?', 'Leave the song choice to a little Christmas magic.', 'Spin for a genre', 'One spin. One song. Your moment.'],
    spinning: ['A LITTLE CHRISTMAS MAGIC…', 'Let fate\ntake a turn.', 'Your genre is on its way.', 'Spinning…', 'The anticipation is part of the fun.'],
    genre: ['YOUR GENRE IS', pending?.genre.name, 'The genre is set. Time to find your festive party piece.', 'Reveal my song', 'Ready for your moment in the spotlight?'],
    revealing: ['AND YOUR SONG IS…', 'Finding your\nshowstopper…', 'The songbook has something just for you.', 'Revealing…', 'Get that imaginary microphone ready.'],
    result: ['ALL EYES ON YOU', pending?.song.title, pending?.song.artist, 'Next round', isFinal ? 'That’s the last song in the songbook!' : 'Find your track on Spotify or YouTube.'],
    exhausted: ['WHAT A NIGHT', 'All songs\nplayed', `${game.used.size} songs. A whole lot of Christmas spirit. Ready for an encore?`, 'Start a fresh game', 'A fresh game clears the setlist and restores every song.'],
  }[state];
  $('round-eyebrow').textContent = content[0];
  $('round-title').textContent = content[1];
  $('round-description').textContent = content[2];
  $('main-action').textContent = content[3];
  $('action-hint').textContent = content[4];
  ['step-1', 'step-2', 'step-3'].forEach((id, index) => {
    const step = ['ready', 'spinning'].includes(state) ? 0 : ['genre', 'revealing'].includes(state) ? 1 : 2;
    $(id).className = index === step ? 'active' : index < step ? 'complete' : '';
    if (index === step) $(id).setAttribute('aria-current', 'step');
    else $(id).removeAttribute('aria-current');
  });
  $('progress').textContent = `${game.used.size} / ${allSongs(game.genres).length} SONGS PLAYED`;
  $('history-empty').hidden = !!game.history.length;
  $('history').replaceChildren(...game.history.slice(0, 6).map((entry, index) => {
    const item = document.createElement('li');
    const number = document.createElement('span');
    number.className = 'history-number';
    number.textContent = String(game.history.length - index).padStart(2, '0');
    const details = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = entry.song.title;
    const artist = document.createElement('span');
    artist.textContent = entry.song.artist;
    const historyLink = songLink(entry.song.url);
    if (historyLink) {
      const anchor = document.createElement('a');
      anchor.className = 'history-song-link';
      anchor.href = historyLink.url;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.setAttribute('aria-label', `${entry.song.title} — open on ${historyLink.service} (opens in a new tab)`);
      anchor.append(title);
      details.append(anchor, artist);
    } else details.append(title, artist);
    const badge = document.createElement('span');
    badge.className = 'history-genre';
    badge.textContent = entry.genre.name;
    item.append(number, details, badge);
    return item;
  }));
}

async function spin() {
  const selection = game.spin();
  if (!selection) return;
  const token = ++generation;
  render();
  const target = targetRotation(rotation, game.genres.indexOf(selection.genre), game.genres.length);
  const duration = motion.matches ? 1 : 4400;
  const animation = $('wheel').animate([{ transform: `rotate(${rotation}deg)` }, { transform: `rotate(${target}deg)` }], { duration, easing: 'cubic-bezier(.12,.72,.12,1)', fill: 'forwards' });
  // React immediately when reduced motion is enabled during an animation.
  const finish = () => { if (motion.matches) animation.finish(); };
  motion.addEventListener('change', finish);
  try { await animation.finished; } catch { return; }
  finally { motion.removeEventListener('change', finish); }
  if (token !== generation) return;
  rotation = target;
  $('wheel').style.transform = `rotate(${rotation}deg)`;
  animation.cancel();
  if (game.finishSpin()) {
    drawWheel();
    render();
    announce(`Your genre is ${selection.genre.name}. Reveal your song when you’re ready.`);
  }
}

async function reveal() {
  if (!game.reveal()) return;
  const token = ++generation;
  render();
  // Only this display cycles; the selected song is already fixed.
  const candidates = remainingSongs(game.pending.genre, game.used);
  const started = performance.now();
  let frame = 0;
  while (!motion.matches && performance.now() - started < 2400) {
    if (token !== generation) return;
    const song = candidates[frame++ % candidates.length];
    $('round-title').textContent = song.title;
    $('round-description').textContent = song.artist;
    await wait(100 + Math.min(250, frame * 18));
  }
  if (token !== generation || !game.finishReveal()) return;
  persist();
  drawWheel();
  render();
  announce(`${game.pending.song.title} by ${game.pending.song.artist}. Genre: ${game.pending.genre.name}. ${eligibleGenres(game.genres, game.used).length ? 'Your stage awaits.' : 'All songs have now been played.'}`);
  celebrate();
}

function celebrate() {
  if (motion.matches) return;
  clearTimeout(celebrationTimer);
  const fragments = Array.from({ length: 36 }, (_, index) => {
    const fragment = document.createElement('i');
    fragment.style.cssText = `--x:${8 + Math.random() * 84}%;--delay:${Math.random() * .4}s;--drift:${Math.random() * 220 - 110}px;--r:${Math.random() * 600}deg;background:${colours[index % colours.length]}`;
    return fragment;
  });
  $('confetti').replaceChildren(...fragments);
  celebrationTimer = setTimeout(() => $('confetti').replaceChildren(), 2400);
}

function reset() {
  generation++;
  game.reset();
  persist();
  clearTimeout(celebrationTimer);
  $('confetti').replaceChildren();
  drawWheel();
  render();
  announce('Fresh game ready. Every song is available again.');
  $('main-action').focus();
}

$('main-action').addEventListener('click', () => {
  if (!game) return;
  if (game.state === 'ready') void spin();
  else if (game.state === 'genre') void reveal();
  else if (game.state === 'result') {
    game.next();
    render();
    if (game.state === 'exhausted') announce('All songs played. Start a fresh game for an encore.');
  } else if (game.state === 'exhausted') reset();
});
$('retry').addEventListener('click', () => void load());
$('reset').addEventListener('click', () => $('reset-dialog').showModal());
$('reset-dialog').addEventListener('close', () => { if ($('reset-dialog').returnValue === 'reset') reset(); });
if (document.fullscreenEnabled) {
  $('fullscreen').hidden = false;
  $('fullscreen').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { notice('Fullscreen is unavailable in this browser. You can use the browser’s fullscreen control instead.'); }
  });
  document.addEventListener('fullscreenchange', () => { $('fullscreen-label').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'; });
}
motion.addEventListener('change', () => { if (motion.matches) $('confetti').replaceChildren(); });
void load();
