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
  let channelPlaylists = {};   // channel id -> [{ id, title, count }] from data/channel-playlists.json
  let gridSeq = 0;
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
      const cpRes = await fetch('data/channel-playlists.json?t=' + Date.now());
      if (cpRes.ok) {
        const cpJson = await cpRes.json();
        channelPlaylists = (cpJson && cpJson.playlists && typeof cpJson.playlists === 'object') ? cpJson.playlists : {};
      }
    } catch (e) { channelPlaylists = {}; }

    channels.forEach(c => chById.set(c.id, c));
    feed = feed.map(v => Object.assign({ type: 'video' }, v));

    window.addEventListener('hashchange', route);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && modal) closeModal();
    });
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
    else if (page === 'portal') renderPortals();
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
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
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

  /* Loads the video list of every playlist the first time a playlist opens. */
  let playlistsLoaded = false;
  let playlistsPromise = null;
  function ensurePlaylists() {
    if (playlistsLoaded) return Promise.resolve();
    if (!playlistsPromise) {
      playlistsPromise = fetch('data/playlists.json?t=' + Date.now())
        .then(r => (r.ok ? r.json() : null))
        .then(pJson => {
          playlistsMap = (pJson && pJson.playlists && typeof pJson.playlists === 'object') ? pJson.playlists : {};
          playlistsLoaded = true;
        })
        .catch(() => { playlistsPromise = null; });
    }
    return playlistsPromise;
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

  async function openPlayer(v) {
    closeModal(true);
    const genre = D.genreById(v.genre);
    const isPlaylist = v.type === 'playlist';
    if (isPlaylist) await ensurePlaylists();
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
            '<p class="muted">KooBits, myON, eZhishi, SLS, Spotify, Roblox, YouTube Kids, YouTube, Chess.com and ChessKid open in a new tab. Roblox, YouTube Kids, YouTube, Chess.com and ChessKid count toward the daily limit; the timer pauses for the school pages and Spotify.</p></div>' +
          '<a class="btn primary" href="#/portals">Open school pages</a>' +
        '</div>' +
      '</section>';

    bindVideoCards();
  }

  /* ---------- Videos ---------- */

  const FIRST_BATCH = 12;
  const MORE_BATCH = 24;

  /* Shows a few cards, then a "Show more" button for the rest. */
  function pagedGrid(items, showNew) {
    const id = 'vg-' + (++gridSeq);
    const html = '<div class="video-grid" id="' + id + '">' +
      items.slice(0, FIRST_BATCH).map(v => videoCard(v, showNew ? showNew(v) : false)).join('') + '</div>' +
      (items.length > FIRST_BATCH
        ? '<div class="more-wrap"><button class="btn ghost" type="button" data-more="' + id + '">Show more (' + (items.length - FIRST_BATCH) + ' left)</button></div>'
        : '');
    return { html: html, id: id, items: items };
  }

  function bindPagedGrids(container, grids) {
    container.querySelectorAll('[data-more]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-more');
        const grid = container.querySelector('#' + id);
        const items = grids[id] || [];
        if (!grid) return;
        const shown = grid.querySelectorAll('.video-card').length;
        const next = items.slice(shown, shown + MORE_BATCH);
        if (next.length) {
          grid.insertAdjacentHTML('beforeend', next.map(v => videoCard(v, false)).join(''));
          bindVideoCards(grid);
        }
        const left = items.length - shown - next.length;
        if (left > 0) btn.textContent = 'Show more (' + left + ' left)';
        else if (btn.parentElement) btn.parentElement.remove();
      });
    });
  }

  /* Playlists of one channel, as cards. */
  function channelPlaylistCards(cid) {
    const c = chById.get(cid);
    const raw = channelPlaylists[cid] || [];
    return raw.map(p => ({
      type: 'playlist', id: p.id, title: p.title || 'Playlist',
      channel: c ? c.name : '', channelId: cid, genre: c ? c.genre : ''
    }));
  }

  /* Everything in one genre: channel playlists, hand-picked videos and every channel video. */
  function genreItems(gid) {
    const out = [];
    const seen = new Set();
    const add = v => { if (!v || !v.id || seen.has(v.id)) return; seen.add(v.id); out.push(v); };
    channels.forEach(c => { if (c.genre === gid) channelPlaylistCards(c.id).forEach(add); });
    curated.filter(v => v.genre === gid).forEach(v => add(Object.assign({ type: v.type || 'video' }, v)));
    feed.filter(v => v.genre === gid).forEach(add);
    return out;
  }

  function renderVideos() {
    let filter = 'all';

    function draw() {
      const chips = ['<button class="chip' + (filter === 'all' ? ' active' : '') + '" type="button" data-filter="all">All</button>']
        .concat(D.GENRES.map(g => {
          const n = genreItems(g.id).length;
          return n ? '<button class="chip' + (filter === g.id ? ' active' : '') + '" type="button" data-filter="' + g.id + '">' + g.emoji + ' ' + esc(g.name) + ' (' + n + ')</button>' : '';
        })).join('');

      const fresh = feed.filter(v => v.new);
      const newSection = fresh.length && filter === 'all'
        ? '<section class="section new-section">' +
            '<div class="section-head"><h2>🆕 New from your channels <span class="count">' + fresh.length + '</span></h2>' +
              '<p class="muted">Latest uploads found on YouTube' + (feedUpdatedAt ? ' · checked ' + esc(fmtWhen(feedUpdatedAt)) : '') + '. Every video and playlist is in the genre lists below.</p></div>' +
            '<div class="video-grid">' + fresh.slice(0, 12).map(v => videoCard(v, true)).join('') + '</div>' +
          '</section>'
        : '';

      const grids = {};
      const sections = D.GENRES.map(g => {
        if (filter !== 'all' && filter !== g.id) return '';
        const list = genreItems(g.id);
        if (!list.length) return '';
        const pg = pagedGrid(list, v => !!v.new);
        grids[pg.id] = pg.items;
        const plCount = list.filter(v => v.type === 'playlist').length;
        return '' +
          '<section class="section genre-section" id="genre-' + g.id + '">' +
            '<div class="section-head"><h2>' + g.emoji + ' ' + esc(g.name) + ' <span class="count">' + list.length + '</span></h2>' +
              '<p class="muted">' + esc(g.blurb) + (plCount ? ' Includes ' + plCount + ' playlists.' : '') + '</p></div>' +
            pg.html +
          '</section>';
      }).join('');

      viewEl.innerHTML = '' +
        '<div class="page-head">' +
          '<p class="eyebrow">Video library</p>' +
          '<h1>Watch and learn</h1>' +
          '<p>Pick a genre, then press play. All videos and playlists from the channels are sorted by genre. Videos open inside this page.</p>' +
        '</div>' +
        '<div class="chips" role="group" aria-label="Filter by genre">' + chips + '</div>' +
        newSection +
        (sections || '<div class="panel"><p>No videos in this genre yet.</p></div>');

      bindVideoCards();
      bindPagedGrids(viewEl, grids);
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
    const curatedHere = curated.filter(v => v.channelId === c.id).map(v => Object.assign({ type: v.type || 'video' }, v));

    const grids = {};
    const seen = new Set();
    const pls = [];
    const vids = [];
    const addPl = p => { if (!p || !p.id || seen.has(p.id)) return; seen.add(p.id); pls.push(p); };
    const addVid = v => { if (!v || !v.id || seen.has(v.id)) return; seen.add(v.id); vids.push(v); };
    channelPlaylistCards(c.id).forEach(addPl);
    curatedHere.filter(v => v.type === 'playlist').forEach(addPl);
    feedHere.forEach(v => addVid(Object.assign({ type: 'video' }, v)));
    curatedHere.filter(v => v.type !== 'playlist').forEach(addVid);

    let videosHtml = '';
    if (isExternal) {
      videosHtml = '' +
        '<section class="section"><div class="panel">' +
          '<h2>🎙️ This one is a podcast</h2>' +
          '<p>Brains On! is a science podcast for kids. Listen to it on the podcast website.</p>' +
          '<a class="btn primary" href="' + esc(c.url) + '" target="_blank" rel="noopener">Open the podcast site ↗</a>' +
        '</div></section>';
    } else {
      let plHtml = '';
      if (pls.length) {
        const pgP = pagedGrid(pls, null);
        grids[pgP.id] = pgP.items;
        plHtml = '' +
          '<section class="section">' +
            '<div class="section-head"><h2>🎞️ Playlists from ' + esc(c.name) + ' <span class="count">' + pls.length + '</span></h2>' +
              '<p class="muted">All playlists on the channel. Tap one to play it here.</p></div>' +
            pgP.html +
          '</section>';
      }
      const pgV = pagedGrid(vids, v => !!v.new);
      if (vids.length) grids[pgV.id] = pgV.items;
      videosHtml = plHtml +
        '<section class="section">' +
          '<div class="section-head"><h2>▶ Videos from ' + esc(c.name) + ' <span class="count">' + vids.length + '</span></h2>' +
            '<p class="muted">All videos on the channel, newest first. Genre: ' + esc(g.name) + '.</p></div>' +
          (vids.length
            ? pgV.html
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
    bindPagedGrids(viewEl, grids);
  }

  /* ---------- School portals ---------- */

  function renderPortals() {
    viewEl.innerHTML = '' +
      '<div class="page-head">' +
        '<p class="eyebrow">School &amp; music</p>' +
        '<h1>Open your school pages</h1>' +
        '<p>Each page opens in a new tab. Roblox, YouTube Kids, YouTube, Chess.com and ChessKid have screen limits. The timer pauses for the school pages and Spotify.</p>' +
      '</div>' +
      '<div class="notice">' +
        '<strong>How time works on these pages</strong>' +
        '<ul>' +
          '<li>Tap a card to open the page or app in a <b>new tab</b>.</li>' +
          '<li><b>Roblox, YouTube Kids, YouTube, Chess.com and ChessKid:</b> time counts toward the same daily limit. The rest break, the time-up lock and downtime also work on them. When the time is up, the page closes and Aero Academy locks.</li>' +
          '<li><b>School pages and Spotify:</b> the Aero Academy timer <b>pauses</b> while the new tab is in front. Time there does not count toward the time limit.</li>' +
          '<li>Time on school pages and Spotify is not added to the <a href="#/stats">stats</a>. Time on the limited apps is added.</li>' +
        '</ul>' +
      '</div>' +
      '<div class="portal-grid">' + D.PORTALS.map(p => '' +
        '<a class="portal-card" href="' + esc(p.url) + '" target="_blank" rel="noopener" data-portal-name="' + esc(p.name) + '"' + (p.timed ? ' data-timed="1"' : '') + '>' +
          '<span class="portal-emoji" aria-hidden="true">' + p.emoji + '</span>' +
          '<div>' +
            '<h3>' + esc(p.name) + '</h3>' +
            '<p>' + esc(p.desc) + '</p>' +
            '<div class="portal-badges">' +
              (p.timed
                ? '<span class="badge warn">Counts to limit</span><span class="badge">Screen limits</span>'
                : '<span class="badge ok">Timer pauses</span>') +
              '<span class="badge">New tab</span>' +
            '</div>' +
            '<span class="link">' + (p.timed ? 'Open ' + esc(p.name) + ' ↗' : 'Open in a new tab ↗') + '</span>' +
          '</div>' +
        '</a>').join('') +
      '</div>';

    viewEl.querySelectorAll('.portal-card').forEach(a => {
      const p = D.PORTALS.find(x => x.name === a.getAttribute('data-portal-name'));
      a.addEventListener('click', e => {
        if (p && p.timed) {
          e.preventDefault();
          const win = window.open(p.url, '_blank');
          const ok = window.Guard.startTimed(p.name, { category: p.category, site: p.id }, win);
          if (!ok && win) { try { win.close(); } catch (err) { /* ignore */ } }
          return;
        }
        window.Guard.pauseFor(a.getAttribute('data-portal-name') || 'portal');
      });
    });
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
