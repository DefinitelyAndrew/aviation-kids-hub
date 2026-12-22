#!/usr/bin/env node
/* Finds new uploads on the YouTube channels in data/channels.json and writes them to data/videos.json.
 * Uses each channel's public RSS feed (no API key needed). Run by .github/workflows/update-videos.yml.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const channelsPath = path.join(root, 'data', 'channels.json');
const videosPath = path.join(root, 'data', 'videos.json');
const curatedPath = path.join(root, 'data', 'curated.json');

const MAX_PER_CHANNEL = 6;
const MAX_TOTAL = 150;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchText(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', 'Accept': 'application/atom+xml,text/xml,text/html;q=0.9,*/*;q=0.8' },
        signal: AbortSignal.timeout(25000)
      });
      if (res.ok) return await res.text();
      lastErr = new Error('HTTP ' + res.status);
      if (res.status === 404) break;
      if (res.status === 429 || res.status === 503) await sleep(5000 * (i + 1));
    } catch (e) { lastErr = e; }
    if (i < tries - 1) await sleep(1500 * (i + 1));
  }
  throw lastErr || new Error('fetch failed');
}

function decodeXml(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function nameMatches(feedTitle, channelName) {
  const a = norm(feedTitle), b = norm(channelName);
  if (!a || !b) return false;
  if (a === b) return true;
  const ta = a.split(' '), tb = new Set(b.split(' '));
  const shared = ta.filter(t => tb.has(t) && t.length > 1).length;
  const longest = Math.max(ta.length, tb.size);
  return shared >= 2 || shared / longest >= 0.5;
}

async function resolveChannelId(handle) {
  if (!handle) return '';
  const urls = [
    'https://www.youtube.com/@' + handle,
    'https://www.youtube.com/@' + handle + '/videos'
  ];
  for (const url of urls) {
    try {
      const html = await fetchText(url, 2);
      const canonical = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[0-9A-Za-z_-]{22})"/);
      if (canonical) return canonical[1];
      const meta = html.match(/<meta property="og:url" content="https:\/\/www\.youtube\.com\/channel\/(UC[0-9A-Za-z_-]{22})"/);
      if (meta) return meta[1];
      const any = html.match(/"externalId":"(UC[0-9A-Za-z_-]{22})"/);
      if (any) return any[1];
    } catch (e) { /* try next */ }
    await sleep(800);
  }
  return '';
}

async function fetchFeed(channelId) {
  const xml = await fetchText('https://www.youtube.com/feeds/videos.xml?channel_id=' + encodeURIComponent(channelId), 4);
  const titleMatch = xml.match(/<feed[^>]*>[\s\S]*?<title>([\s\S]*?)<\/title>/);
  const entries = [];
  const re = /<entry>([\s\S]*?)<\/entry>/g;
  let m;
  while ((m = re.exec(xml))) {
    const block = m[1];
    const id = (block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
    const title = (block.match(/<title>([\s\S]*?)<\/title>/) || [])[1];
    const published = (block.match(/<published>([^<]+)<\/published>/) || [])[1];
    if (!id || !title) continue;
    entries.push({ id: id.trim(), title: decodeXml(title).replace(/\s+/g, ' ').trim(), published: published || '' });
  }
  return { feedTitle: titleMatch ? decodeXml(titleMatch[1]).trim() : '', entries };
}

async function main() {
  const channels = JSON.parse(await readFile(channelsPath, 'utf8'));
  const curated = JSON.parse(await readFile(curatedPath, 'utf8'));
  let existing = { updatedAt: null, videos: [] };
  try {
    existing = JSON.parse(await readFile(videosPath, 'utf8'));
  } catch (e) { /* first run */ }

  const curatedIds = new Set(curated.map(v => v.id));
  const previous = new Map();
  (existing.videos || []).forEach(v => { if (v && v.id) previous.set(v.id, v); });

  const now = new Date().toISOString();
  const found = [];
  let resolvedCount = 0;
  let channelsChanged = false;

  for (const ch of channels) {
    if (ch.type !== 'youtube') continue;

    const candidates = [];
    if (ch.channelId) candidates.push(ch.channelId);

    async function tryId(id) {
      if (!id || candidatesTried.has(id)) return null;
      candidatesTried.add(id);
      try {
        const feed = await fetchFeed(id);
        if (feed.feedTitle && nameMatches(feed.feedTitle, ch.name)) return { id, feed };
        console.log(`  skip ${ch.name}: id ${id} belongs to "${feed.feedTitle || 'unknown'}"`);
      } catch (e) {
        console.log(`  feed error for ${ch.name} (${id}): ${e.message}`);
      }
      return null;
    }
    const candidatesTried = new Set();
    let match = null;
    for (const id of candidates) {
      match = await tryId(id);
      if (match) break;
    }
    if (!match && ch.handle) {
      const resolved = await resolveChannelId(ch.handle);
      if (resolved) {
        /* The channel page canonical link is reliable, so keep the ID even if the feed is busy. */
        if (ch.channelId !== resolved) {
          ch.channelId = resolved;
          channelsChanged = true;
          resolvedCount++;
          console.log(`  resolved ${ch.name} -> ${resolved}`);
        }
        match = await tryId(resolved);
      } else {
        console.log(`  could not resolve @${ch.handle} for ${ch.name}`);
      }
    }
    if (!match) {
      console.log(`  no matching feed for ${ch.name}`);
      await sleep(500);
      continue;
    }

    const fresh = match.feed.entries
      .filter(e => !curatedIds.has(e.id))
      .slice(0, MAX_PER_CHANNEL);

    for (const e of fresh) {
      found.push({
        id: e.id,
        title: e.title,
        channel: ch.name,
        channelId: ch.id,
        ytChannelId: match.id,
        genre: ch.genre,
        published: e.published,
        thumb: 'https://i.ytimg.com/vi/' + e.id + '/hqdefault.jpg'
      });
    }
    console.log(`${ch.name}: ${fresh.length} latest videos`);
    await sleep(1800);
  }

  /* Merge: new feed items first, then older stored feed items (keep order by published date). */
  const merged = new Map();
  found.forEach(v => merged.set(v.id, v));
  previous.forEach((v, id) => {
    if (merged.has(id)) return;
    const ch = channels.find(c => c.id === v.channelId);
    if (ch) merged.set(id, v);
  });

  const videos = Array.from(merged.values())
    .sort((a, b) => String(b.published || '').localeCompare(String(a.published || '')))
    .slice(0, MAX_TOTAL);

  /* Keep at most MAX_PER_CHANNEL videos per channel in the stored feed list. */
  const perChannel = new Map();
  const capped = videos.filter(v => {
    const n = (perChannel.get(v.channelId) || 0) + 1;
    perChannel.set(v.channelId, n);
    return n <= MAX_PER_CHANNEL;
  });

  const changed = JSON.stringify(capped) !== JSON.stringify(existing.videos || []) || !existing.updatedAt;
  if (changed) {
    await writeFile(videosPath, JSON.stringify({ updatedAt: now, videos: capped }, null, 2) + '\n');
    console.log(`videos.json updated: ${capped.length} videos`);
  } else {
    console.log('videos.json already up to date');
  }
  if (channelsChanged) {
    await writeFile(channelsPath, JSON.stringify(channels, null, 2) + '\n');
    console.log(`channels.json updated (${resolvedCount} channel IDs resolved)`);
  }
}

main().catch(err => {
  console.error('update-videos failed:', err);
  process.exit(1);
});
