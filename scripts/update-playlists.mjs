#!/usr/bin/env node
/* Reads the videos in each playlist (curated playlists and every channel playlist)
 * and saves them to data/playlists.json for the playlist side panel. No API key is needed.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const curatedPath = path.join(root, 'data', 'curated.json');
const channelPlaylistsPath = path.join(root, 'data', 'channel-playlists.json');
const playlistsPath = path.join(root, 'data', 'playlists.json');

const MAX_ITEMS = 100;
const DELAY_MS = 220;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchText(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
        signal: AbortSignal.timeout(20000)
      });
      if (res.ok) return await res.text();
      lastErr = new Error('HTTP ' + res.status);
      if (res.status === 404) break;
      if (res.status === 429 || res.status === 503) await sleep(3000 * (i + 1));
    } catch (e) { lastErr = e; }
    if (i < tries - 1) await sleep(1000 * (i + 1));
  }
  throw lastErr || new Error('fetch failed');
}

function decodeHtml(s) {
  return String(s || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function extractInitialData(html) {
  const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (e) { return null; }
}

/* Supports the older playlistVideoRenderer layout and the newer lockupViewModel layout. */
function collectItems(data) {
  const items = [];
  const seen = new Set();

  function push(it) {
    const id = String(it.id || '').trim();
    const title = String(it.title || '').replace(/\s+/g, ' ').trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(id) || !title || seen.has(id)) return;
    seen.add(id);
    const out = { id, title };
    const channel = String(it.channel || '').replace(/\s+/g, ' ').trim();
    const length = String(it.length || '').trim();
    if (channel) out.channel = channel;
    if (length) out.length = length;
    items.push(out);
  }

  function walk(o) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }

    if (o.playlistVideoRenderer) {
      const r = o.playlistVideoRenderer;
      const title = r.title && (r.title.simpleText || (r.title.runs || []).map(x => x.text || '').join(''));
      const byline = r.shortBylineText || r.ownerText || r.longBylineText;
      const channel = byline && byline.runs && byline.runs[0] && byline.runs[0].text;
      push({
        id: r.videoId,
        title: title,
        channel: channel,
        length: r.lengthText && r.lengthText.simpleText
      });
    }

    if (o.lockupViewModel) {
      const lv = o.lockupViewModel;
      if (lv.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' && lv.contentId) {
        const md = lv.metadata && lv.metadata.lockupMetadataViewModel;
        const title = md && md.title && md.title.content;
        let channel = '', length = '';
        const rows = md && md.metadata && md.metadata.contentMetadataViewModel && md.metadata.contentMetadataViewModel.metadataRows;
        if (rows && rows[0] && rows[0].metadataParts && rows[0].metadataParts[0] && rows[0].metadataParts[0].text) {
          channel = rows[0].metadataParts[0].text.content || '';
        }
        const overlays = lv.contentImage && lv.contentImage.thumbnailViewModel && lv.contentImage.thumbnailViewModel.overlays;
        if (Array.isArray(overlays)) {
          for (const ov of overlays) {
            const badges = ov && ov.thumbnailBottomOverlayViewModel && ov.thumbnailBottomOverlayViewModel.badges;
            if (badges && badges[0] && badges[0].thumbnailBadgeViewModel && badges[0].thumbnailBadgeViewModel.text) {
              length = badges[0].thumbnailBadgeViewModel.text;
              break;
            }
          }
        }
        push({ id: lv.contentId, title: title, channel: channel, length: length });
      }
    }

    for (const k of Object.keys(o)) walk(o[k]);
  }

  walk(data);
  return items;
}

async function fetchPlaylist(id, prev, fallbackTitle) {
  const html = await fetchText('https://www.youtube.com/playlist?list=' + encodeURIComponent(id));
  const data = extractInitialData(html);
  if (!data) throw new Error('playlist data not found in page');
  const items = collectItems(data).slice(0, MAX_ITEMS);
  if (!items.length) throw new Error('no videos found');
  let title = (prev && prev.title) || '';
  if (!title) {
    const tm = html.match(/<title>([\s\S]*?)<\/title>/);
    if (tm) title = decodeHtml(tm[1]).replace(/\s*-\s*YouTube\s*$/, '').trim();
  }
  if (fallbackTitle) title = fallbackTitle;
  return { id, title: title || 'Playlist', items };
}

async function main() {
  const curated = JSON.parse(await readFile(curatedPath, 'utf8'));
  let channelData = { playlists: {} };
  try { channelData = JSON.parse(await readFile(channelPlaylistsPath, 'utf8')); } catch (e) { /* no channel playlists yet */ }

  let existing = { updatedAt: null, playlists: {} };
  try { existing = JSON.parse(await readFile(playlistsPath, 'utf8')); } catch (e) { /* first run */ }
  const previous = (existing && existing.playlists) || {};

  /* Build the full list of playlists: id -> { title, curated } */
  const wanted = new Map();
  curated.filter(v => v.type === 'playlist').forEach(v => wanted.set(v.id, { title: v.title || '', curated: true }));
  Object.values(channelData.playlists || {}).forEach(list => {
    (list || []).forEach(p => {
      if (!p || !p.id) return;
      if (!wanted.has(p.id)) wanted.set(p.id, { title: p.title || '', curated: false });
    });
  });

  const out = {};
  const force = process.env.REFRESH === '1';
  let fetched = 0, kept = 0, failed = 0;

  for (const [id, info] of wanted) {
    const prev = previous[id];
    const hasItems = prev && Array.isArray(prev.items) && prev.items.length > 0;
    /* Refresh curated playlists and new playlists. Keep earlier channel playlists (fast and safe). */
    if (hasItems && !info.curated && !force) {
      out[id] = { id, title: info.title || prev.title || 'Playlist', items: prev.items };
      kept++;
      continue;
    }
    try {
      const pl = await fetchPlaylist(id, prev, info.curated ? (info.title || (prev && prev.title)) : info.title);
      out[id] = pl;
      fetched++;
      if (fetched % 25 === 0) console.log(`  fetched ${fetched} playlists...`);
    } catch (e) {
      failed++;
      if (hasItems) out[id] = { id, title: (prev && prev.title) || info.title || 'Playlist', items: prev.items };
      else console.log(`${id}: failed (${e.message})`);
    }
    await sleep(DELAY_MS);
  }

  const changed = JSON.stringify(out) !== JSON.stringify(previous) || !existing.updatedAt;
  if (changed) {
    await writeFile(playlistsPath, JSON.stringify({ updatedAt: new Date().toISOString(), playlists: out }) + '\n');
    console.log(`playlists.json updated: ${Object.keys(out).length} playlists (fetched ${fetched}, kept ${kept}, failed ${failed})`);
  } else {
    console.log('playlists.json already up to date');
  }
}

main().catch(err => {
  console.error('update-playlists failed:', err);
  process.exit(1);
});
