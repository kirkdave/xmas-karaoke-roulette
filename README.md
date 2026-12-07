# Xmas Karaoke Roulette

A Christmas party game: spin for a genre, reveal a song, and take the spotlight. Built with vanilla JavaScript, CSS, SVG, and Vite. No accounts, music playback, external fonts, or backend. Play the chosen track separately on Spotify or YouTube.

## Run locally

Requires Node.js 20.19+ or 22.12+ (Node 24 recommended) and npm.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Use a web server; opening `index.html` directly will not load the app or song file. The development server also prints a network URL for another device on the same Wi-Fi, subject to your firewall.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server, available on the local network |
| `npm test` | Core logic tests using Node’s built-in test runner |
| `npm run build` | Create the production site in `dist/` |
| `npm run preview` | Serve the production build locally |

## Edit the songbook

Edit **`public/data/songs.json`**. The supplied catalogue has 8 genres and 56 songs. Keep the same structure; for example:

```json
{
  "genres": [
    {
      "id": "christmas-classics",
      "name": "Christmas Classics",
      "songs": [
        {
          "id": "christmas-wham-last-christmas",
          "title": "Last Christmas",
          "artist": "Wham!",
          "url": "https://www.youtube.com/watch?v=YOUR_VIDEO_ID"
        }
      ]
    }
  ]
}
```

The `url` field is optional: paste a full HTTPS YouTube or Spotify link, replacing the example placeholder above with your chosen video or track. The sample catalogue includes a blank `"url": ""` on every song ready to fill in. You can also omit the field. Supported hosts are `youtube.com` (including `www`, `m`, and `music` subdomains), `youtu.be`, `open.spotify.com`, and `spotify.link`.

Once a linked song is revealed, **Open on YouTube** or **Open on Spotify** opens it in a new tab, keeping your game in place. Its title in the setlist is also clickable. Songs without links work as before. Invalid links are ignored with a songbook note; the song stays playable. Editing a link also updates saved setlist entries when the page reloads.

All other fields shown are required nonempty strings. Give every genre a unique, stable ID, and every song an ID unique across the whole file. Keep IDs unchanged when renaming songs, artists, or genres so progress remains associated with the right song. Use a new ID for a different song. Do not add lyrics.

Invalid entries and genres without playable songs are skipped with a visible songbook note. For duplicate genre IDs, the first structurally valid genre wins; for duplicate song IDs, the first valid song wins. Whitespace around fields is trimmed before duplicate detection. A malformed file or invalid top-level structure shows an error with **Try again**; an empty catalogue shows instructions rather than a wheel. There is no hidden fallback songbook.

The numbered colour legend shows every genre and remaining song count. Exhausted genres stay on the wheel, marked as played in the legend, but cannot be selected. Long genre names and catalogues with more than ten genres use legend numbers on the wheel to keep it legible. With more than 24 genres, labels appear in the legend only. Wheel labels return upright after each spin.

## Rounds and saved progress

Each eligible genre has the same chance regardless of song count. A song is then picked uniformly from that genre’s unplayed songs. A full round has about 7 seconds of animation; reduced motion makes it near-instant. Outcomes are selected before animation, and the wheel lands with the chosen wedge centred under its fixed pointer.

Only a completed song reveal counts as played. Completed rounds are saved in localStorage; the most recent six appear in the setlist. Refreshing discards an unfinished round but preserves completed rounds. Removed song IDs are ignored, new songs become available, and history uses the latest song and genre details. Malformed or incompatible saved progress safely starts fresh with a note. If storage is blocked or full, play continues for the current visit.

There are no song repeats until the songbook is exhausted. The last result leads to an explicit **All songs played** screen. **Start a fresh game** restores all songs and clears the setlist. **Reset game** does the same with a confirmation dialog; it is disabled during animation. Nothing resets silently.

Phones, TVs, different browser profiles, and different site addresses have separate saved progress unless they display the same browser session (for example, by screen mirroring). This app does not synchronise devices. Use **Fullscreen** where supported, or the browser’s fullscreen option.

## Static deployment

Run `npm run build`, then publish the contents of `dist/` to any static host. Vite uses `base: './'`, so assets and the songbook resolve beneath either a domain root or a subdirectory such as `/christmas/`. Keep the whole output together, including `assets/` and `data/songs.json`. No server-side routing or secrets are needed. You can edit `dist/data/songs.json` directly on a static host, but retain your source edits in `public/data/songs.json` for the next build.

## Implementation and verification

`src/game.js` contains catalogue validation, random selection, wheel geometry, progress reconciliation, and the explicit game state machine. `src/main.js` handles DOM rendering, loading, storage, and animation. Catalogue text is rendered using `textContent` or SVG text nodes.

`npm test` covers selection boundaries, unequal genre sizes, exhaustion, no repeats, reset, invalid entries, duplicate IDs, empty/single-song catalogues, repeated pointer alignment, blocked actions, pending rounds, reloads, changed catalogues, and broken/unavailable storage. Production builds can be checked with `npm run build` and `npm run preview`.

Implementation verification passed all 11 core tests and the production build. Chromium browser checks exercised full rounds, a measured 7.1-second normal-motion round, rapid clicks, resizing mid-spin, reduced motion, reset confirmation and cancellation, reload persistence, unavailable storage, malformed data, failed fetch/retry, long titles, and catalogue sizes from 1 to 32 genres. Layouts were inspected at 320px, 390px, 1440px, and 1920px. The production build also completed full rounds beneath `/christmas/`, with correct asset paths, pointer alignment, and upright wheel labels. Song-link checks verified YouTube and Spotify result/setlist links opening new tabs without losing the game, phone layout, updated links after reload, and safe handling of absent/invalid URLs; external pages were mocked during these checks. Physical phone/TV hardware and other browsers were not tested.

If a managed Node runtime reports `ERR_DLOPEN_FAILED` or a native-module code-signature error, use a standard Node installation on your `PATH`. On the development workstation, verification used the installed Node 26.7.0 runtime because the default Codex Node shim could not load Rollup’s native module.
