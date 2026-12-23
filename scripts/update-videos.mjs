#!/usr/bin/env node
/* Reads every video and every playlist of each YouTube channel in data/channels.json.
 * Data comes from each channel's public YouTube pages (no API key needed).
 * Writes data/videos.json (every video, newest first per channel) and data/channel-playlists.json (playlist lists).
 * Run by .github/workflows/update-videos.yml.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const channelsPath = path.join(root, 'data', 'channels.json');
const videosPath = path.join(root, 'data', 'videos.json');
const curatedPath = path.join(root, 'data', 'curated.json');
const channelPlaylistsPath = path.join(root, 'data', 'channel-playlists.json');

const MAX_VIDEOS_PER_CHANNEL = 3000;
const MAX_VIDEO_PAGES = 120;
const MAX_PLAYLISTS_PER_CHANNEL = 300;
const MAX_PLAYLIST_PAGES = 25;
const DELAY_MS = 180;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchText(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8' },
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

function extractInitialData(html) {
  const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (e) { return null; }
}

function clientInfo(html) {
  return {
    key: (html.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1] || '',
    version: (html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/) || [])[1] || '2.20240101.00.00'
  };
}

function findKey(o, key, out = []) {
  if (!o || typeof o !== 'object') return out;
  if (Array.isArray(o)) { o.forEach(x => findKey(x, key, out)); return out; }
  if (o[key]) out.push(o[key]);
  for (const k of Object.keys(o)) findKey(o[k], key, out);
  return out;
}

function cleanText(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
}

/* Reads video cards from a channel page or a continuation response. */
function collectVideoItems(data) {
  const out = [];
  const seen = new Set();
  const push = (id, title) => {
    id = String(id || '').trim();
    title = cleanText(title);
    if (!/^[A-Za-z0-9_-]{11}$/.test(id) || !title || seen.has(id)) return;
    seen.add(id);
    out.push({ id, title });
  };

  for (const lv of findKey(data, 'lockupViewModel')) {
    if (lv.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO' || !lv.contentId) continue;
    const md = lv.metadata && lv.metadata.lockupMetadataViewModel;
    const title = md && md.title && md.title.content;
    push(lv.contentId, title);
  }
  /* Older YouTube page layout. */
  for (const r of findKey(data, 'videoRenderer')) {
    if (!r.videoId) continue;
    const title = r.title && (r.title.simpleText || (r.title.runs || []).map(x => x.text || '').join(''));
    push(r.videoId, title);
  }
  return out;
}

/* Reads playlist cards from the channel playlists tab. */
function collectPlaylistItems(data) {
  const out = [];
  const seen = new Set();
  for (const lv of findKey(data, 'lockupViewModel')) {
    if (lv.contentType !== 'LOCKUP_CONTENT_TYPE_PLAYLIST' || !lv.contentId || seen.has(lv.contentId)) continue;
    const md = lv.metadata && lv.metadata.lockupMetadataViewModel;
    let title = cleanText(md && md.title && md.title.content);
    title = title.replace(/\s*\|\s*Playlist$/i, '').trim();
    if (!title) continue;
    let count = 0;
    const s = JSON.stringify(lv.contentImage || {});
    const m = s.match(/(\d+)\s+videos?/i);
    if (m) count = parseInt(m[1], 10) || 0;
    seen.add(lv.contentId);
    out.push({ id: lv.contentId, title, count });
  }
  return out;
}

function nextTokens(data) {
  return findKey(data, 'continuationCommand').map(c => c.token).filter(t => typeof t === 'string' && t);
}

async function browse(apiKey, ctx, token) {
  const res = await fetch('https://www.youtube.com/youtubei/v1/browse?key=' + encodeURIComponent(apiKey) + '&prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
    body: JSON.stringify({ context: { client: ctx }, continuation: token }),
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return await res.json();
}

/* Reads all videos of a channel. Stops early when it reaches videos already stored. */
async function scrapeVideos(baseUrl, knownIds, knownCount) {
  const html = await fetchText(baseUrl + '/videos');
  const data = extractInitialData(html);
  if (!data) throw new Error('channel video data not found');
  const { key, version } = clientInfo(html);
  const ctx = { clientName: 'WEB', clientVersion: version, hl: 'en', gl: 'US' };

  const items = [];
  const seen = new Set();
  let stoppedEarly = false;
  const add = list => {
    let hitKnown = false;
    for (const it of list) {
      if (seen.has(it.id)) continue;
      if (knownIds.has(it.id)) hitKnown = true;
      seen.add(it.id);
      items.push(it);
    }
    return hitKnown;
  };

  add(collectVideoItems(data));
  if (knownCount >= 30 && items.some(it => knownIds.has(it.id))) stoppedEarly = true;

  let tokens = nextTokens(data);
  let token = tokens[0] || null;
  let pages = 0;
  while (!stoppedEarly && token && pages < MAX_VIDEO_PAGES && items.length < MAX_VIDEOS_PER_CHANNEL) {
    pages++;
    const res = await browse(key, ctx, token);
    const pageItems = collectVideoItems(res);
    const hitKnown = add(pageItems);
    await sleep(DELAY_MS);
    if (hitKnown && knownCount >= 30) { stoppedEarly = true; break; }
    const next = nextTokens(res).find(t => t && t !== token);
    if (!next && !pageItems.length) break;
    token = next || null;
  }
  return { items, stoppedEarly, complete: !stoppedEarly && !token };
}

/* Reads all playlists of a channel. */
async function scrapePlaylists(baseUrl) {
  const html = await fetchText(baseUrl + '/playlists');
  const data = extractInitialData(html);
  if (!data) throw new Error('channel playlist data not found');
  const { key, version } = clientInfo(html);
  const ctx = { clientName: 'WEB', clientVersion: version, hl: 'en', gl: 'US' };

  const items = [];
  const seen = new Set();
  const add = list => {
    for (const it of list) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      items.push(it);
    }
  };

  add(collectPlaylistItems(data));
  let token = nextTokens(data)[0] || null;
  let pages = 0;
  while (token && pages < MAX_PLAYLIST_PAGES && items.length < MAX_PLAYLISTS_PER_CHANNEL) {
    pages++;
    const res = await browse(key, ctx, token);
    add(collectPlaylistItems(res));
    await sleep(DELAY_MS);
    const next = nextTokens(res).find(t => t && t !== token);
    if (!next) break;
    token = next;
  }
  return items.slice(0, MAX_PLAYLISTS_PER_CHANNEL);
}

async function resolveChannelId(handle) {
  if (!handle) return '';
  try {
    const html = await fetchText('https://www.youtube.com/@' + handle, 2);
    const canonical = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[0-9A-Za-z_-]{22})"/);
    if (canonical) return canonical[1];
    const any = html.match(/"externalId":"(UC[0-9A-Za-z_-]{22})"/);
    if (any) return any[1];
  } catch (e) { /* ignore */ }
  return '';
}

async function main() {
  const channels = JSON.parse(await readFile(channelsPath, 'utf8'));
  const curated = JSON.parse(await readFile(curatedPath, 'utf8'));
  const curatedIds = new Set(curated.map(v => v.id));

  let existing = { updatedAt: null, videos: [] };
  try { existing = JSON.parse(await readFile(videosPath, 'utf8')); } catch (e) { /* first run */ }
  const previousByChannel = new Map();
  (existing.videos || []).forEach(v => {
    if (!v || !v.id || !v.channelId) return;
    if (!previousByChannel.has(v.channelId)) previousByChannel.set(v.channelId, []);
    previousByChannel.get(v.channelId).push(v);
  });

  let existingPlaylists = { updatedAt: null, playlists: {} };
  try { existingPlaylists = JSON.parse(await readFile(channelPlaylistsPath, 'utf8')); } catch (e) { /* first run */ }
  const prevPlaylists = (existingPlaylists && existingPlaylists.playlists) || {};
  const nextPlaylists = {};

  const only = process.env.ONLY_CHANNELS ? process.env.ONLY_CHANNELS.split(',').map(s => s.trim()).filter(Boolean) : null;
  const now = new Date().toISOString();
  const outVideos = [];
  let channelsChanged = false;
  let failed = 0;

  for (const ch of channels) {
    if (ch.type !== 'youtube') continue;
    if (only && !only.includes(ch.id)) {
      (previousByChannel.get(ch.id) || []).forEach(v => outVideos.push(v));
      if (prevPlaylists[ch.id]) nextPlaylists[ch.id] = prevPlaylists[ch.id];
      continue;
    }

    if (!ch.channelId && ch.handle) {
      const resolved = await resolveChannelId(ch.handle);
      if (resolved) {
        ch.channelId = resolved;
        channelsChanged = true;
        console.log(`  resolved ${ch.name} -> ${resolved}`);
      }
    }
    const baseUrl = ch.handle
      ? 'https://www.youtube.com/@' + ch.handle
      : 'https://www.youtube.com/channel/' + ch.channelId;

    const prev = previousByChannel.get(ch.id) || [];
    const knownIds = new Set(prev.map(v => v.id));
    let merged = null;

    try {
      const res = await scrapeVideos(baseUrl, knownIds, prev.length);
      const scraped = res.items.filter(it => !curatedIds.has(it.id));
      const seen = new Set(scraped.map(v => v.id));
      if (res.complete) {
        merged = scraped;
      } else {
        merged = scraped.concat(prev.filter(v => !seen.has(v.id)));
      }
      console.log(`${ch.name}: ${res.items.length} videos read${res.complete ? ' (all)' : ' (new ones)'} -> ${merged.length} stored`);
    } catch (e) {
      console.log(`${ch.name}: video read failed (${e.message})${prev.length ? ' - kept earlier list' : ''}`);
      merged = prev;
      failed++;
    }
    await sleep(DELAY_MS);

    const list = (merged || []).slice(0, MAX_VIDEOS_PER_CHANNEL).map((v, i) => {
      const out = {
        id: v.id,
        title: v.title,
        channel: ch.name,
        channelId: ch.id,
        genre: ch.genre
      };
      if (i < 6) out.new = true;
      return out;
    });
    list.forEach(v => outVideos.push(v));

    try {
      const pls = await scrapePlaylists(baseUrl);
      nextPlaylists[ch.id] = pls;
      console.log(`${ch.name}: ${pls.length} playlists read`);
    } catch (e) {
      console.log(`${ch.name}: playlist read failed (${e.message})${prevPlaylists[ch.id] ? ' - kept earlier list' : ''}`);
      if (prevPlaylists[ch.id]) nextPlaylists[ch.id] = prevPlaylists[ch.id];
      failed++;
    }
    await sleep(DELAY_MS);
  }

  const changed = JSON.stringify(outVideos) !== JSON.stringify(existing.videos || []) || !existing.updatedAt;
  if (changed) {
    await writeFile(videosPath, JSON.stringify({ updatedAt: now, videos: outVideos }) + '\n');
    console.log(`videos.json updated: ${outVideos.length} videos`);
  } else {
    console.log('videos.json already up to date');
  }

  const plChanged = JSON.stringify(nextPlaylists) !== JSON.stringify(prevPlaylists) || !existingPlaylists.updatedAt;
  if (plChanged) {
    await writeFile(channelPlaylistsPath, JSON.stringify({ updatedAt: now, playlists: nextPlaylists }) + '\n');
    console.log(`channel-playlists.json updated: ${Object.values(nextPlaylists).reduce((n, a) => n + a.length, 0)} playlists`);
  } else {
    console.log('channel-playlists.json already up to date');
  }

  if (channelsChanged) {
    await writeFile(channelsPath, JSON.stringify(channels, null, 2) + '\n');
    console.log('channels.json updated (channel IDs resolved)');
  }
  if (failed && !outVideos.length) process.exit(1);
}

main().catch(err => {
  console.error('update-videos failed:', err);
  process.exit(1);
});
