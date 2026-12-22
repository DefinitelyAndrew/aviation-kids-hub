/* Aero Academy app: routing, video library, channels, portals and stats views. */
(function () {
  'use strict';

  const D = window.APP_DATA;
  const viewEl = document.getElementById('view');
  const BROWSE_CTX = { category: 'browse', site: 'browse', channel: null, portal: false };

  let channels = [];
  let curated = [];
  let feed = [];              // auto-updated newest uploads from data/videos.json
  let feedUpdatedAt = null;
  let playlistsMap = {};       // playlist id -> { id, title, items[] } from data/playlists.json
  let playerMode = null;       // state of an open playlist player
  const chById = new Map();
  let modal = null;
  let blocked = false;
  let statsTimer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtWhen(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString('en-SG', {
        timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }) + ' SGT';
    } catch (e) { return ''; }
  }

  /* ---------- Start ---------- */

  async function boot() {
    try {
      const bust = '?t=' + Date.now();
      const [chRes, curRes] = await Promise.all([
        fetch('data/channels.json' + bust),
        fetch('data/curated.json' + bust)
      ]);
      if (!chRes.ok || !curRes.ok) throw new Error('data');
      channels = await chRes.json();
      curated = await curRes.json();
    } catch (e) {
      viewEl.innerHTML = '<div class="panel"><h2>Could not load the site data</h2><p>Open the site from its GitHub Pages address so the data files can load.</p></div>';
      return;
    }
    try {
      const fRes = await fetch('data/videos.json?t=' + Date.now());
      if (fRes.ok) {
        const fJson = await fRes.json();
        feed = Array.isArray(fJson.videos) ? fJson.videos : [];
        feedUpdatedAt = fJson.updatedAt || null;
      }
    } catch (e) { feed = []; }
    try {
      const pRes = await fetch('data/playlists.json?t=' + Date.now());
      if (pRes.ok) {
        const pJson = await pRes.json();
        playlistsMap = (pJson && pJson.playlists && typeof pJson.playlists === 'object') ? pJson.playlists : {};
      }
    } catch (e) { playlistsMap = {}; }

    channels.forEach(c => chById.set(c.id, c));
    feed = feed.map(v => Object.assign({ type: 'video' }, v));

    window.addEventListener('hashchange', route);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && modal) closeModal();
    });
    document.addEventListener('fullscreenchange', syncPortalFullscreen);
    document.addEventListener('webkitfullscreenchange', syncPortalFullscreen);
    window.Guard.onScreenChange(onGuardScreen);
    window.Guard.start();
    route();
  }

  /* ---------- Routing ---------- */

  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const parts = raw.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p); } catch (e) { return p; } });
    return { page: parts[0] || 'home', param: parts[1] || '' };
  }

  function currentContext() {
    const { page, param } = parseHash();
    if (page === 'channel') {
      const c = chById.get(param);
      if (c) {
        if (c.type === 'external') return { category: c.genre, site: 'browse', channel: null, portal: false };
        return { category: c.genre, site: 'youtube', channel: c.name, portal: false };
      }
    }
    if (page === 'portal') {
      const p = D.PORTALS.find(x => x.id === param);
      if (p) return { category: p.category, site: p.id, channel: null, portal: !!p.bypass };
    }
    if (page === 'quiz') return { category: 'quiz', site: 'browse', channel: null, portal: false };
    return BROWSE_CTX;
  }

  function setActiveNav(page) {
    let key = page;
    if (page === 'channel') key = 'channels';
    if (page === 'portal') key = 'portals';
    if (['home', 'videos', 'channels', 'quiz', 'portals', 'stats'].indexOf(key) === -1) key = 'home';
    document.querySelectorAll('[data-nav]').forEach(a => {
      const on = a.getAttribute('data-nav') === key;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  function route() {
    exitFullscreen();
    closeModal(true);
    clearStatsTimer();
    const { page, param } = parseHash();
    setActiveNav(page);
    window.Guard.setContext(currentContext());
    window.scrollTo(0, 0);

    if (page === 'videos') renderVideos();
    else if (page === 'channels') renderChannels();
    else if (page === 'channel') renderChannel(param);
    else if (page === 'quiz') window.Quiz.mount(viewEl);
    else if (page === 'portals') renderPortals();
    else if (page === 'portal') renderPortal(param);
    else if (page === 'stats') renderStats();
    else renderHome();
  }

  function clearStatsTimer() {
    if (statsTimer) { clearInterval(statsTimer); statsTimer = null; }
  }

  /* ---------- Shared pieces ---------- */

  function videoCard(v, showNew) {
    const type = v.type === 'playlist' ? 'playlist' : 'video';
    const thumb = type === 'playlist'
      ? '<span class="thumb-playlist">▶<span>Playlist</span></span>'
      : '<img loading="lazy" src="https://i.ytimg.com/vi/' + encodeURIComponent(v.id) + '/hqdefault.jpg" alt="" onerror="this.style.visibility=\'hidden\'">';
    const genre = v.genre ? D.genreById(v.genre) : null;
    return '' +
      '<button class="video-card" type="button"' +
        ' data-vid="' + esc(v.id) + '" data-vtype="' + type + '"' +
        ' data-vtitle="' + esc(v.title) + '" data-vchannel="' + esc(v.channel || '') + '"' +
        ' data-vgenre="' + esc(v.genre || 'browse') + '">' +
        '<span class="thumb">' + thumb + '<span class="play-badge" aria-hidden="true">▶</span>' +
          (showNew ? '<span class="new-badge">NEW</span>' : '') + '</span>' +
        '<span class="v-info">' +
          '<strong class="v-title">' + esc(v.title) + '</strong>' +
          '<span class="v-meta">' + esc(v.channel || '') + (genre ? ' · ' + esc(genre.name) : '') + '</span>' +
        '</span>' +
      '</button>';
  }

  function bindVideoCards(scope) {
    (scope || viewEl).querySelectorAll('.video-card').forEach(btn => {
      btn.addEventListener('click', () => {
        openPlayer({
          id: btn.getAttribute('data-vid'),
          type: btn.getAttribute('data-vtype'),
          title: btn.getAttribute('data-vtitle'),
          channel: btn.getAttribute('data-vchannel'),
          genre: btn.getAttribute('data-vgenre')
        });
      });
    });
  }

  function playlistItemHtml(it, i, playing) {
    const sub = [it.channel, it.length].filter(Boolean).map(esc).join(' · ');
    return '' +
      '<li>' +
        '<button type="button" class="pl-item' + (playing ? ' playing' : '') + '" data-index="' + i + '" title="' + esc(it.title) + '">' +
          '<span class="pl-num" aria-hidden="true">' + (playing ? '▶' : (i + 1)) + '</span>' +
          '<span class="pl-thumb"><img loading="lazy" src="https://i.ytimg.com/vi/' + encodeURIComponent(it.id) + '/mqdefault.jpg" alt="" onerror="this.style.visibility=\'hidden\'"></span>' +
          '<span class="pl-text"><span class="pl-title">' + esc(it.title) + '</span>' +
          (sub ? '<span class="pl-sub">' + sub + '</span>' : '') + '</span>' +
        '</button>' +
      '</li>';
  }

  function playlistEmbedUrl(videoId, listId) {
    return 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(videoId) +
      '?list=' + encodeURIComponent(listId) + '&rel=0&modestbranding=1&playsinline=1';
  }

  function playPlaylistItem(i) {
    if (!modal || !playerMode || playerMode.type !== 'playlist') return;
    const it = playerMode.items[i];
    if (!it) return;
    playerMode.current = i;

    const frame = modal.querySelector('#pm-frame');
    if (frame) frame.src = playlistEmbedUrl(it.id, playerMode.playlistId);

    const title = modal.querySelector('#pm-title');
    if (title) title.textContent = it.title;
    const sub = modal.querySelector('#pm-sub');
    const genre = D.genreById(playerMode.genre);
    if (sub) sub.textContent = (it.channel || playerMode.channel || '') + (playerMode.genre ? ' · ' + genre.name : '');
    const link = modal.querySelector('#pm-link');
    if (link) link.href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(it.id) + '&list=' + encodeURIComponent(playerMode.playlistId);

    modal.querySelectorAll('.pl-item').forEach((b, n) => {
      const on = n === i;
      b.classList.toggle('playing', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      const num = b.querySelector('.pl-num');
      if (num) num.textContent = on ? '▶' : String(n + 1);
    });
    const active = modal.querySelector('.pl-item.playing');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });

    window.Guard.setContext({ category: playerMode.genre || 'browse', site: 'youtube', channel: it.channel || playerMode.channel || null, portal: false });
  }

  function openPlayer(v) {
    closeModal(true);
    const genre = D.genreById(v.genre);
    const isPlaylist = v.type === 'playlist';
    const pl = isPlaylist ? playlistsMap[v.id] : null;
    const items = (pl && Array.isArray(pl.items)) ? pl.items.filter(it => it && it.id) : [];
    const subText = (v.channel || '') + (v.genre ? ' · ' + genre.name : '');

    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.id = 'player-modal';

    if (isPlaylist) {
      const first = items[0] || null;
      const src = first
        ? playlistEmbedUrl(first.id, v.id)
        : 'https://www.youtube-nocookie.com/embed/videoseries?list=' + encodeURIComponent(v.id) + '&rel=0&modestbranding=1';
      const ytUrl = first
        ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(first.id) + '&list=' + encodeURIComponent(v.id)
        : 'https://www.youtube.com/playlist?list=' + encodeURIComponent(v.id);
      const headTitle = first ? first.title : v.title;
      const headSub = first ? ((first.channel || v.channel || '') + (v.genre ? ' · ' + genre.name : '')) : subText;

      const listHtml = items.length
        ? '<ol class="playlist-items" id="pl-items">' + items.map((it, i) => playlistItemHtml(it, i, i === 0)).join('') + '</ol>'
        : '<p class="playlist-empty">The video list is not ready yet. <a href="https://www.youtube.com/playlist?list=' + encodeURIComponent(v.id) + '" target="_blank" rel="noopener">Open the playlist on YouTube ↗</a></p>';

      el.innerHTML = '' +
        '<div class="modal-card playlist-modal" role="dialog" aria-modal="true" aria-label="' + esc(v.title) + '">' +
          '<div class="player-col">' +
            '<div class="modal-head">' +
              '<div class="modal-title"><strong id="pm-title">' + esc(headTitle) + '</strong>' +
                '<span class="muted small" id="pm-sub">' + esc(headSub) + '</span></div>' +
              '<button class="icon-btn" type="button" data-close aria-label="Close player">✕</button>' +
            '</div>' +
            '<div class="ratio"><iframe id="pm-frame" src="' + src + '" title="' + esc(headTitle) + '"' +
              ' allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"' +
              ' referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>' +
            '<div class="modal-foot">' +
              '<a id="pm-link" href="' + ytUrl + '" target="_blank" rel="noopener">Open on YouTube ↗</a>' +
              '<span class="muted small">Watching inside Aero Academy counts toward your time.</span>' +
            '</div>' +
          '</div>' +
          '<aside class="playlist-side" aria-label="Videos in this playlist">' +
            '<div class="playlist-side-head">' +
              '<p class="eyebrow">Playlist</p>' +
              '<strong>' + esc((pl && pl.title) || v.title) + '</strong>' +
              '<span class="muted small">' + (items.length ? items.length + ' videos · tap one to play it' : 'Video list') + '</span>' +
            '</div>' +
            listHtml +
          '</aside>' +
        '</div>';
      playerMode = { type: 'playlist', playlistId: v.id, items: items, current: 0, channel: v.channel || '', genre: v.genre || 'browse', title: v.title };
    } else {
      const src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(v.id) + '?rel=0&modestbranding=1&playsinline=1';
      const ytUrl = 'https://www.youtube.com/watch?v=' + encodeURIComponent(v.id);
      el.innerHTML = '' +
        '<div class="modal-card" role="dialog" aria-modal="true" aria-label="' + esc(v.title) + '">' +
          '<div class="modal-head">' +
            '<div class="modal-title"><strong>' + esc(v.title) + '</strong>' +
              '<span class="muted small">' + esc(subText) + '</span></div>' +
            '<button class="icon-btn" type="button" data-close aria-label="Close player">✕</button>' +
          '</div>' +
          '<div class="ratio"><iframe src="' + src + '" title="' + esc(v.title) + '"' +
            ' allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"' +
            ' referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>' +
          '<div class="modal-foot">' +
            '<a href="' + ytUrl + '" target="_blank" rel="noopener">Open on YouTube ↗</a>' +
            '<span class="muted small">Watching inside Aero Academy counts toward your time.</span>' +
          '</div>' +
        '</div>';
      playerMode = null;
    }

    el.addEventListener('click', e => {
      if (e.target === el || (e.target.closest && e.target.closest('[data-close]'))) { closeModal(); return; }
      const plBtn = e.target.closest && e.target.closest('.pl-item');
      if (plBtn) playPlaylistItem(Number(plBtn.getAttribute('data-index')));
    });
    document.body.appendChild(el);
    modal = el;

    const firstItem = (playerMode && playerMode.type === 'playlist') ? playerMode.items[0] : null;
    window.Guard.setContext({ category: v.genre || 'browse', site: 'youtube', channel: (firstItem && firstItem.channel) || v.channel || null, portal: false });
  }

  function closeModal(silent) {
    if (!modal) return;
    const old = modal;
    modal = null;
    playerMode = null;
    if (old.parentNode) old.parentNode.removeChild(old);
    if (!silent) window.Guard.setContext(currentContext());
  }

  function onGuardScreen(state) {
    blocked = state !== 'active';
    if (blocked) {
      exitFullscreen();
      closeModal(true);
      window.Guard.setContext(currentContext());
      viewEl.querySelectorAll('iframe').forEach(f => {
        if (f.dataset.src) return;
        f.dataset.src = f.src;
        f.src = 'about:blank';
      });
    } else {
      viewEl.querySelectorAll('iframe[data-src]').forEach(f => {
        const s = f.dataset.src;
        delete f.dataset.src;
        f.src = s;
      });
    }
  }

  function notFound(msg) {
    viewEl.innerHTML = '<div class="panel"><h2>Not found</h2><p>' + esc(msg) + '</p><p><a class="btn primary" href="#/home">Go home</a></p></div>';
  }

  /* ---------- Home ---------- */

  function renderHome() {
    const top = D.TOP5.map((t, i) => {
      const c = chById.get(t.channelId);
      if (!c) return '';
      const g = D.genreById(c.genre);
      return '' +
        '<a class="top-card" href="#/channel/' + esc(c.id) + '">' +
          '<span class="top-num">' + (i + 1) + '</span>' +
          '<span class="top-emoji" aria-hidden="true">' + c.emoji + '</span>' +
          '<h3>' + esc(c.name) + '</h3>' +
          '<p>' + esc(t.why) + '</p>' +
          '<span class="top-tag">' + g.emoji + ' ' + esc(g.name) + '</span>' +
        '</a>';
    }).join('');

    const latest = feed.slice(0, 4);

    viewEl.innerHTML = '' +
      '<section class="hero">' +
        '<div class="hero-sky" aria-hidden="true">' +
          '<span class="cloud c1"></span><span class="cloud c2"></span><span class="cloud c3"></span>' +
          '<span class="hero-plane">✈️</span>' +
        '</div>' +
        '<div class="hero-text">' +
          '<p class="eyebrow">Singapore · Aviation &amp; Learning Hub</p>' +
          '<h1>Take off, young pilot!</h1>' +
          '<p>Watch the best aviation channels, learn how planes fly, and open your school portals — all in one safe place.</p>' +
          '<div class="hero-actions">' +
            '<a class="btn primary" href="#/videos">Watch videos</a>' +
            '<a class="btn ghost" href="#/channels">Meet the channels</a>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="section-head"><h2>⭐ Start here: Top 5</h2><p class="muted">The best channels to begin with.</p></div>' +
        '<div class="top-grid">' + top + '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="quiz-promo">' +
          '<div>' +
            '<p class="eyebrow">Quiz challenge</p>' +
            '<h2>🧠 Answer quiz questions. Earn +2 minutes.</h2>' +
            '<p>Questions about the World Wars and aeroplanes, new every time. Every correct answer adds 2 minutes to today\'s time limit.</p>' +
          '</div>' +
          '<a class="btn primary" href="#/quiz">Start the quiz</a>' +
        '</div>' +
      '</section>' +

      (latest.length
        ? '<section class="section">' +
            '<div class="section-head"><h2>🆕 New from your channels</h2>' +
              '<p class="muted small">Latest uploads found on YouTube' + (feedUpdatedAt ? ' · checked ' + esc(fmtWhen(feedUpdatedAt)) : '') + '.</p></div>' +
            '<div class="video-grid">' + latest.map(v => videoCard(v, true)).join('') + '</div>' +
          '</section>'
        : '') +

      '<section class="section">' +
        '<div class="activity-grid">' +
          '<div class="activity-card">' +
            '<h2>🗣️ After a video, tell a grown-up</h2>' +
            '<ul class="q-list">' + D.ACTIVITY.questions.map(q => '<li>' + esc(q) + '</li>').join('') + '</ul>' +
          '</div>' +
          '<div class="activity-card challenge">' +
            '<h2>✏️ Try this challenge</h2>' +
            '<ol class="steps">' + D.ACTIVITY.steps.map(s => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
            '<p class="muted small">Turn your love for aeroplanes into science, English and independent learning!</p>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="portal-strip">' +
          '<div><h2>🏫 School portals &amp; music</h2>' +
            '<p class="muted">KooBits, myON, eZhishi and SLS do not use your time. Everything is in one place.</p></div>' +
          '<a class="btn primary" href="#/portals">Open school pages</a>' +
        '</div>' +
      '</section>';

    bindVideoCards();
  }

  /* ---------- Videos ---------- */

  function videosForGenre(gid) {
    const cur = curated.filter(v => v.genre === gid).map(v => Object.assign({ type: 'video' }, v));
    const seen = new Set(cur.map(v => v.id));
    const f = feed.filter(v => v.genre === gid && !seen.has(v.id));
    return f.concat(cur);
  }

  function renderVideos() {
    let filter = 'all';

    function draw() {
      const chips = ['<button class="chip' + (filter === 'all' ? ' active' : '') + '" type="button" data-filter="all">All</button>']
        .concat(D.GENRES.map(g => {
          const n = videosForGenre(g.id).length;
          return n ? '<button class="chip' + (filter === g.id ? ' active' : '') + '" type="button" data-filter="' + g.id + '">' + g.emoji + ' ' + esc(g.name) + ' (' + n + ')</button>' : '';
        })).join('');

      const newSection = feed.length && filter === 'all'
        ? '<section class="section new-section">' +
            '<div class="section-head"><h2>🆕 New from your channels <span class="count">' + feed.length + '</span></h2>' +
              '<p class="muted">New uploads found on YouTube' + (feedUpdatedAt ? ' · checked ' + esc(fmtWhen(feedUpdatedAt)) : '') + '.</p></div>' +
            '<div class="video-grid">' + feed.slice(0, 12).map(v => videoCard(v, true)).join('') + '</div>' +
          '</section>'
        : '';

      const sections = D.GENRES.map(g => {
        if (filter !== 'all' && filter !== g.id) return '';
        const list = videosForGenre(g.id);
        if (!list.length) return '';
        const feedIds = new Set(feed.map(v => v.id));
        return '' +
          '<section class="section genre-section" id="genre-' + g.id + '">' +
            '<div class="section-head"><h2>' + g.emoji + ' ' + esc(g.name) + ' <span class="count">' + list.length + '</span></h2>' +
              '<p class="muted">' + esc(g.blurb) + '</p></div>' +
            '<div class="video-grid">' + list.map(v => videoCard(v, feedIds.has(v.id))).join('') + '</div>' +
          '</section>';
      }).join('');

      viewEl.innerHTML = '' +
        '<div class="page-head">' +
          '<p class="eyebrow">Video library</p>' +
          '<h1>Watch and learn</h1>' +
          '<p>Pick a genre, then press play. Videos open inside this page.</p>' +
        '</div>' +
        '<div class="chips" role="group" aria-label="Filter by genre">' + chips + '</div>' +
        newSection +
        (sections || '<div class="panel"><p>No videos in this genre yet.</p></div>');

      bindVideoCards();
      viewEl.querySelectorAll('[data-filter]').forEach(btn => {
        btn.addEventListener('click', () => { filter = btn.getAttribute('data-filter'); draw(); });
      });
    }

    draw();
  }

  /* ---------- Channels ---------- */

  function channelCard(c) {
    const g = D.genreById(c.genre);
    return '' +
      '<a class="channel-card" href="#/channel/' + esc(c.id) + '">' +
        '<div class="ch-top">' +
          '<span class="ch-emoji" aria-hidden="true">' + c.emoji + '</span>' +
          (c.star ? '<span class="badge star">⭐ Top pick</span>' : '') +
          (c.type === 'external' ? '<span class="badge">Podcast</span>' : '') +
          '<span class="badge genre">' + g.emoji + ' ' + esc(g.name) + '</span>' +
        '</div>' +
        '<h3>' + esc(c.name) + '</h3>' +
        '<p class="ch-blurb">' + esc(c.blurb) + '</p>' +
        '<ul class="ch-points">' + c.points.slice(0, 4).map(p => '<li>' + esc(p) + '</li>').join('') + '</ul>' +
        (c.note ? '<p class="ch-note">ℹ️ ' + esc(c.note) + '</p>' : '') +
        '<span class="link">Open channel →</span>' +
      '</a>';
  }

  function renderChannels() {
    const html = D.GENRES.map(g => {
      const list = channels.filter(c => c.genre === g.id);
      if (!list.length) return '';
      return '' +
        '<section class="section" id="channels-' + g.id + '">' +
          '<div class="section-head"><h2>' + g.emoji + ' ' + esc(g.name) + ' <span class="count">' + list.length + '</span></h2>' +
            '<p class="muted">' + esc(g.blurb) + '</p></div>' +
          '<div class="channel-grid">' + list.map(channelCard).join('') + '</div>' +
        '</section>';
    }).join('');

    viewEl.innerHTML = '' +
      '<div class="page-head">' +
        '<p class="eyebrow">Recommended channels</p>' +
        '<h1>Channels, sorted by genre</h1>' +
        '<p>Safe, educational YouTube channels for a 7-year-old aviation fan. Some videos are for older viewers — parents should pick age-appropriate ones.</p>' +
      '</div>' +
      html;
  }

  function renderChannel(id) {
    const c = chById.get(id);
    if (!c) { notFound('That channel is not in the list.'); return; }
    const g = D.genreById(c.genre);
    const isExternal = c.type === 'external';

    const feedHere = feed.filter(v => v.channelId === c.id || v.channel === c.name);
    const feedIds = new Set(feedHere.map(v => v.id));
    const curatedHere = curated.filter(v => v.channelId === c.id).map(v => Object.assign({ type: 'video' }, v));
    const allVids = feedHere.concat(curatedHere.filter(v => !feedIds.has(v.id)));

    let videosHtml = '';
    if (isExternal) {
      videosHtml = '' +
        '<section class="section"><div class="panel">' +
          '<h2>🎙️ This one is a podcast</h2>' +
          '<p>Brains On! is a science podcast for kids. Listen to it on the podcast website.</p>' +
          '<a class="btn primary" href="' + esc(c.url) + '" target="_blank" rel="noopener">Open the podcast site ↗</a>' +
        '</div></section>';
    } else {
      videosHtml = '' +
        '<section class="section">' +
          '<div class="section-head"><h2>▶ Videos from ' + esc(c.name) + '</h2>' +
            '<p class="muted">Playlists and new uploads play inside this page.</p></div>' +
          (allVids.length
            ? '<div class="video-grid">' + allVids.map(v => videoCard(v, feedIds.has(v.id))).join('') + '</div>'
            : '<div class="panel"><p>No videos are listed here yet. New uploads appear here automatically after the next check.</p>' +
              '<p><a class="btn primary" href="' + esc(c.url) + '" target="_blank" rel="noopener">Open the channel on YouTube ↗</a></p></div>') +
        '</section>';
    }

    viewEl.innerHTML = '' +
      '<a class="back-link" href="#/channels">← All channels</a>' +
      '<section class="channel-hero">' +
        '<div class="ch-hero-main">' +
          '<span class="ch-emoji big" aria-hidden="true">' + c.emoji + '</span>' +
          '<div>' +
            '<div class="ch-badges">' +
              '<span class="badge genre">' + g.emoji + ' ' + esc(g.name) + '</span>' +
              (c.star ? '<span class="badge star">⭐ Top pick</span>' : '') +
            '</div>' +
            '<h1>' + esc(c.name) + '</h1>' +
            '<p class="lead">' + esc(c.blurb) + '</p>' +
            (c.note ? '<p class="ch-note">ℹ️ ' + esc(c.note) + '</p>' : '') +
            '<div class="hero-actions">' +
              '<a class="btn primary" href="' + esc(c.url) + '" target="_blank" rel="noopener">' + (isExternal ? 'Open the podcast site ↗' : 'Open on YouTube ↗') + '</a>' +
              '<a class="btn ghost" href="#/videos">More in ' + esc(g.name) + '</a>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<ul class="ch-points big">' + c.points.map(p => '<li>' + esc(p) + '</li>').join('') + '</ul>' +
      '</section>' +
      videosHtml;

    bindVideoCards();
  }

  /* ---------- School portals ---------- */

  function renderPortals() {
    viewEl.innerHTML = '' +
      '<div class="page-head">' +
        '<p class="eyebrow">School &amp; music</p>' +
        '<h1>Open your school pages</h1>' +
        '<p>Log in safely, inside Aero Academy.</p>' +
      '</div>' +
      '<div class="notice">' +
        '<strong>How time works on these pages</strong>' +
        '<ul>' +
          '<li><b>KooBits, myON, eZhishi and SLS</b> do not count toward the time limit. The 10-minute break and the time-up lock skip these 4 portals.</li>' +
          '<li><b>Spotify</b> counts toward the time limit, like the rest of the site.</li>' +
          '<li>Portal time is still recorded in the <a href="#/stats">stats</a> ("not counted" for the 4 school portals).</li>' +
          '<li><b>Downtime</b> (11:00 pm – 8:00 am, Singapore time) closes everything, including these pages.</li>' +
        '</ul>' +
      '</div>' +
      '<div class="portal-grid">' + D.PORTALS.map(p => '' +
        '<a class="portal-card" href="#/portal/' + esc(p.id) + '">' +
          '<span class="portal-emoji" aria-hidden="true">' + p.emoji + '</span>' +
          '<div>' +
            '<h3>' + esc(p.name) + '</h3>' +
            '<p>' + esc(p.desc) + '</p>' +
            '<div class="portal-badges">' +
              (p.bypass ? '<span class="badge ok">No time limit</span>' : '<span class="badge warn">Counts as time</span>') +
              (p.bypass ? '<span class="badge">Recorded in stats</span>' : '') +
            '</div>' +
            '<span class="link">Open page →</span>' +
          '</div>' +
        '</a>').join('') +
      '</div>';
  }

  /* ---------- Full screen for embedded websites ---------- */

  function fullscreenEl() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function exitFullscreen() {
    if (!fullscreenEl()) return;
    const ex = document.exitFullscreen || document.webkitExitFullscreen;
    if (!ex) return;
    try {
      const r = ex.call(document);
      if (r && r.catch) r.catch(() => {});
    } catch (e) { /* ignore */ }
  }

  function syncPortalFullscreen() {
    const wrap = viewEl.querySelector('.portal-frame-wrap');
    const btn = viewEl.querySelector('#portal-fs-btn');
    if (!btn || !wrap) return;
    const on = fullscreenEl() === wrap;
    btn.textContent = on ? '✕ Exit full screen' : '⛶ Full screen';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function renderPortal(id) {
    const p = D.PORTALS.find(x => x.id === id);
    if (!p) { notFound('That page is not in the list.'); return; }

    viewEl.innerHTML = '' +
      '<a class="back-link" href="#/portals">← School &amp; music</a>' +
      '<div class="portal-bar">' +
        '<div class="portal-title">' +
          '<span class="portal-emoji" aria-hidden="true">' + p.emoji + '</span>' +
          '<div><h1>' + esc(p.name) + '</h1><p class="muted small">' + esc(p.tip) + '</p></div>' +
        '</div>' +
        '<div class="portal-actions">' +
          (p.bypass
            ? '<span class="badge ok">Timer paused · not counted</span>'
            : '<span class="badge warn">Counts toward the time limit</span>') +
          '<button class="btn ghost" type="button" id="portal-fs-btn" aria-pressed="false">⛶ Full screen</button>' +
          '<a class="btn primary" href="' + esc(p.url) + '" target="_blank" rel="noopener">Open in new tab ↗</a>' +
        '</div>' +
      '</div>' +
      '<div class="portal-frame-wrap">' +
        '<div class="portal-fs-bar">' +
          '<span class="portal-fs-name">' + p.emoji + ' ' + esc(p.name) + '</span>' +
          (p.bypass ? '<span class="badge ok">Not counted</span>' : '<span class="badge warn">Counts as time</span>') +
          '<button class="btn ghost btn-sm" type="button" data-portal-fs-exit>Exit full screen ✕</button>' +
        '</div>' +
        '<div class="portal-hint">Page not showing? Some school sites do not allow themselves to be shown inside another page. Tap <b>Open in new tab</b> to use it there.</div>' +
        '<iframe class="portal-frame" src="' + esc(p.url) + '" title="' + esc(p.name) + '"' +
          ' referrerpolicy="no-referrer-when-downgrade" allowfullscreen' +
          ' allow="fullscreen; clipboard-read; clipboard-write"></iframe>' +
      '</div>';

    const wrap = viewEl.querySelector('.portal-frame-wrap');
    const fsBtn = viewEl.querySelector('#portal-fs-btn');
    const exitBtn = viewEl.querySelector('[data-portal-fs-exit]');

    const toggleFs = () => {
      if (!wrap) return;
      if (fullscreenEl() === wrap) { exitFullscreen(); return; }
      const req = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
      if (!req) return;
      try {
        const r = req.call(wrap);
        if (r && r.catch) r.catch(() => {});
      } catch (e) { /* ignore */ }
    };
    if (fsBtn) fsBtn.addEventListener('click', toggleFs);
    if (exitBtn) exitBtn.addEventListener('click', exitFullscreen);
    syncPortalFullscreen();
  }

  /* ---------- Stats ---------- */

  function renderStats() {
    viewEl.innerHTML = '' +
      '<div class="page-head">' +
        '<p class="eyebrow">Parents &amp; progress</p>' +
        '<h1>Time &amp; stats</h1>' +
        '<p>Today\'s time, how it compares with earlier days, and where the time goes.</p>' +
      '</div>' +
      '<div class="panel stats-panel">' + window.StatsUI.renderHtml() + '</div>';

    clearStatsTimer();
    statsTimer = setInterval(() => {
      if (blocked || parseHash().page !== 'stats') return;
      const panel = viewEl.querySelector('.stats-panel');
      if (panel) panel.innerHTML = window.StatsUI.renderHtml();
    }, 15000);
  }

  /* ---------- Go ---------- */

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
