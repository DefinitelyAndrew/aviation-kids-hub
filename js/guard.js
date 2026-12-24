/* Screen-time guard: downtime (23:00-08:00 SGT), 10-minute rest after 1 hour, password lock at 1 h 30 m. */
(function () {
  'use strict';

  const MIN = 60000;
  const REST_AT = 60 * MIN;      // first rest after 1 hour of counted use
  const REST_MS = 10 * MIN;      // rest lasts 10 minutes
  const LOCK_AT = 90 * MIN;      // password lock after 1 h 30 m of counted use
  const NIGHT_START = 23 * 60;   // 11:00 pm SGT
  const NIGHT_END = 8 * 60;      // 8:00 am SGT
  const DAY_END = 1e15;          // "rest of the day": only downtime can stop the site
  const KEY_STATE = 'aero.state.v1';
  const PW_SHA256 = '20a9c1921b7456d81541107978c934b72f1a99a3110939b0be571d6fcc78d240';
  const PW_FNV = 'bb6f1c37';

  let ctx = null;
  let portalPause = null;    // name of a page opened in a new tab: timer stays paused
  let session = null;        // timed page (Roblox): { name, ctx } — time still counts while away
  let popupWin = null;       // window handle of the timed page, to close it when time is up
  let listeners = [];
  let screen = '';
  let lastTick = Date.now();
  let root = null;
  let appEl = null;
  let unlockStage = false;
  let started = false;

  function readJSON(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || 'null');
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full or disabled */ }
  }

  function freshState(day) {
    return { day: day, used: 0, restDone: false, restUntil: 0, lockEnd: LOCK_AT };
  }

  function loadState(day) {
    const s = readJSON(KEY_STATE, null);
    if (!s || s.day !== day) return freshState(day);
    s.used = +s.used || 0;
    s.restDone = !!s.restDone;
    s.restUntil = +s.restUntil || 0;
    s.lockEnd = +s.lockEnd || LOCK_AT;
    if (s.lockEnd < LOCK_AT) s.lockEnd = LOCK_AT;
    return s;
  }

  function saveState(s) { writeJSON(KEY_STATE, s); }

  function bump(obj, key, ms) {
    if (!key) return;
    obj[key] = (+obj[key] || 0) + ms;
  }

  function addTime(c, dt, day, st) {
    const all = readJSON(KEY_STATS_KEY, {});
    const s = all[day] || (all[day] = { total: 0, portal: 0, all: 0, byCat: {}, bySite: {}, byChannel: {} });
    if (!s.byCat) s.byCat = {};
    if (!s.bySite) s.bySite = {};
    if (!s.byChannel) s.byChannel = {};
    s.total = +s.total || 0;
    s.portal = +s.portal || 0;
    s.all = +s.all || 0;

    if (c.portal) {
      s.portal += dt;            // bypass portal: counted in stats only
    } else {
      s.total += dt;
      st.used += dt;             // counted toward the limit
    }
    s.all += dt;
    bump(s.byCat, c.category, dt);
    bump(s.bySite, c.site, dt);
    if (c.channel) bump(s.byChannel, c.channel, dt);

    writeJSON(KEY_STATS_KEY, all);
    saveState(st);
  }

  const KEY_STATS_KEY = 'aero.stats.v1';

  function pad(n) { return String(n).padStart(2, '0'); }

  function updateHud(st) {
    const clockEl = document.getElementById('hud-clock');
    const usedEl = document.getElementById('hud-used');
    const barEl = document.getElementById('hud-bar');
    const sg = window.StatsUI.partsOf(new Date());
    if (clockEl) clockEl.textContent = pad(sg.h) + ':' + pad(sg.m) + ' SGT';
    if (usedEl) {
      if (session) {
        usedEl.textContent = 'On ' + session.name + ' · timer running';
      } else if (portalPause) {
        usedEl.textContent = 'Timer paused · ' + portalPause;
      } else if (ctx && ctx.portal) {
        usedEl.textContent = 'Portal time · timer paused';
      } else if (document.visibilityState === 'visible' && !onPage()) {
        usedEl.textContent = 'Timer paused · come back to this page';
      } else {
        usedEl.textContent = 'Today: ' + window.StatsUI.fmtDur(st.used);
      }
    }
    if (barEl) {
      const cap = Math.min(st.lockEnd, 24 * 60 * MIN);
      const pct = Math.max(0, Math.min(100, (st.used / cap) * 100));
      barEl.style.width = pct.toFixed(1) + '%';
      const wrap = barEl.parentElement;
      if (wrap) wrap.classList.toggle('portal', !!(ctx && ctx.portal) || !!portalPause);
    }
  }

  /* True when this app is open in a home screen app (iPad app mode). */
  function isStandalone() {
    if (navigator.standalone === true) return true;
    return typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  }

  /* True only when the page is in front and, in a browser, the window has focus. */
  function onPage() {
    if (document.visibilityState !== 'visible') return false;
    if (isStandalone()) return true;
    return document.hasFocus();
  }

  function loop() {
    const now = Date.now();
    const sg = window.StatsUI.partsOf(new Date(now));
    const st = loadState(sg.key);
    const night = sg.mins >= NIGHT_START || sg.mins < NIGHT_END;
    let next = 'active';

    if (night) {
      next = 'downtime';
    } else if (st.restUntil && now < st.restUntil) {
      next = 'rest';
    } else {
      if (st.restUntil && now >= st.restUntil) {
        st.restUntil = 0;
        st.restDone = true;
        saveState(st);
      }
      if (st.used >= st.lockEnd) {
        next = 'lock';
      } else if (!st.restDone && st.used >= REST_AT) {
        st.restUntil = now + REST_MS;
        saveState(st);
        next = 'rest';
      }
    }

    if (next !== 'active' && session) endSession(false);

    if (next === 'active' && !portalPause && (session || (ctx && onPage()))) {
      let dt;
      if (session) {
        // Timed page (Roblox): count the real time away, up to the limit.
        dt = Math.min(Math.max(now - lastTick, 0), Math.max(0, st.lockEnd - st.used));
      } else {
        dt = Math.min(Math.max(now - lastTick, 0), 1500);
      }
      if (dt > 0) addTime(session ? session.ctx : ctx, dt, sg.key, st);
      if (session) {
        if (st.used >= st.lockEnd) {
          endSession(false);
          next = 'lock';
        } else if (!st.restDone && st.used >= REST_AT) {
          st.restUntil = now + REST_MS;
          saveState(st);
          endSession(false);
          next = 'rest';
        }
      }
    }
    lastTick = now;

    if (next !== screen) {
      if (next !== 'lock') unlockStage = false;
      screen = next;
      renderScreen(st, sg, now);
    } else if (next !== 'active') {
      updateTimers(st, sg, now);
    }
    updateHud(st);
  }

  function notify(state) {
    listeners.forEach(fn => { try { fn(state); } catch (e) { /* ignore */ } });
  }

  function renderScreen(st, sg, now) {
    if (!root) root = document.getElementById('guard-root');
    if (!appEl) appEl = document.getElementById('app');
    if (screen === 'active') {
      if (root) root.innerHTML = '';
      document.body.classList.remove('guard-on');
      if (appEl) appEl.inert = false;
      notify('active');
      return;
    }

    document.body.classList.add('guard-on');
    if (appEl) appEl.inert = true;

    if (screen === 'downtime') {
      root.innerHTML = '' +
        '<div class="guard-screen guard-downtime" role="alertdialog" aria-modal="true" aria-label="Downtime">' +
          '<div class="guard-inner">' +
            '<div class="dt-hero">' +
              '<div class="moon" aria-hidden="true">🌙</div>' +
              '<p class="eyebrow">Singapore time · <span id="dt-clock">--:--</span></p>' +
              '<h1>Downtime</h1>' +
              '<p class="guard-lead">Aero Academy is closed from <b>11:00 pm</b> to <b>8:00 am</b>. Rest well, young pilot! The site opens again in <b id="dt-countdown">…</b>.</p>' +
            '</div>' +
            '<div class="dt-stats">' + window.StatsUI.renderHtml() + '</div>' +
          '</div>' +
        '</div>';
      updateTimers(st, sg, now);
    } else if (screen === 'rest') {
      root.innerHTML = '' +
        '<div class="guard-screen guard-rest" role="alertdialog" aria-modal="true" aria-label="Break time">' +
          '<div class="guard-card guard-rest-card">' +
            '<div class="big-emoji" aria-hidden="true">😌 ✈️</div>' +
            '<h1>Break time!</h1>' +
            '<p class="guard-lead">You have used Aero Academy for 1 hour. Everything is blocked for 10 minutes. Rest your eyes and stretch.</p>' +
            '<div class="big-countdown" id="rest-countdown">10:00</div>' +
            '<p class="used-line">Total used today: <b>' + window.StatsUI.fmtDur(st.used) + '</b></p>' +
            '<p class="muted small">This page will open by itself when the break is over. The break does not count as use.</p>' +
          '</div>' +
        '</div>';
      updateTimers(st, sg, now);
    } else if (screen === 'lock') {
      renderLock(st);
    }
    notify(screen);
  }

  function renderLock(st) {
    const usedTxt = window.StatsUI.fmtDur(st.used);
    if (unlockStage) {
      root.innerHTML = '' +
        '<div class="guard-screen guard-lock" role="alertdialog" aria-modal="true" aria-label="Time is up">' +
          '<div class="guard-card guard-lock-card">' +
            '<div class="big-emoji" aria-hidden="true">🔓</div>' +
            '<h1>How much more time?</h1>' +
            '<p class="used-line">Total used today: <b>' + usedTxt + '</b></p>' +
            '<div class="grant-grid">' +
              '<button class="btn primary" type="button" data-grant="30">30 minutes</button>' +
              '<button class="btn primary" type="button" data-grant="60">1 hour</button>' +
              '<button class="btn primary" type="button" data-grant="day">Rest of the day</button>' +
            '</div>' +
            '<form id="custom-form" class="custom-form" autocomplete="off">' +
              '<label for="custom-min">Custom time</label>' +
              '<div class="custom-row">' +
                '<input id="custom-min" type="number" min="1" max="600" step="1" inputmode="numeric" placeholder="Minutes" required>' +
                '<span>minutes</span>' +
                '<button class="btn" type="submit">Enable</button>' +
              '</div>' +
            '</form>' +
            '<p class="muted small">When the extra time ends, the site locks again and asks for the password.</p>' +
          '</div>' +
        '</div>';
      root.querySelectorAll('[data-grant]').forEach(btn => {
        btn.addEventListener('click', () => grant(btn.getAttribute('data-grant')));
      });
      const cf = root.querySelector('#custom-form');
      if (cf) {
        cf.addEventListener('submit', e => {
          e.preventDefault();
          const input = root.querySelector('#custom-min');
          const v = parseInt(input && input.value, 10);
          if (!v || v < 1) { if (input) input.focus(); return; }
          grant(String(Math.min(v, 600)));
        });
      }
      const first = root.querySelector('[data-grant]');
      if (first) first.focus();
      return;
    }

    root.innerHTML = '' +
      '<div class="guard-screen guard-lock" role="alertdialog" aria-modal="true" aria-label="Time is up">' +
        '<div class="guard-card guard-lock-card">' +
          '<div class="big-emoji" aria-hidden="true">🔒</div>' +
          '<h1>Time is up for now</h1>' +
          '<p class="guard-lead">Your time is up for now. Ask a parent to unlock more time.</p>' +
          '<p class="used-line">Total used today: <b>' + usedTxt + '</b></p>' +
          '<form id="lock-form" class="lock-form" autocomplete="off">' +
            '<label for="lock-pw">Parent password</label>' +
            '<div class="custom-row">' +
              '<input id="lock-pw" type="password" inputmode="numeric" autocomplete="off" placeholder="Enter password" required>' +
              '<button class="btn primary" type="submit">Unlock</button>' +
            '</div>' +
            '<p class="lock-error" id="lock-error" role="alert" hidden>Wrong password. The site is still locked.</p>' +
          '</form>' +
          '<p class="muted small">The site stays locked until the correct password is entered.</p>' +
        '</div>' +
      '</div>';

    const form = root.querySelector('#lock-form');
    if (form) {
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const input = root.querySelector('#lock-pw');
        const val = (input && input.value || '').trim();
        const ok = await checkPw(val);
        if (ok) {
          unlockStage = true;
          const sg = window.StatsUI.partsOf(new Date());
          renderLock(loadState(sg.key));
        } else {
          const err = root.querySelector('#lock-error');
          if (err) err.hidden = false;
          const card = root.querySelector('.guard-lock-card');
          if (card) {
            card.classList.remove('shake');
            void card.offsetWidth;
            card.classList.add('shake');
          }
          if (input) { input.value = ''; input.focus(); }
        }
      });
      const pw = root.querySelector('#lock-pw');
      if (pw) pw.focus();
    }
  }

  function updateTimers(st, sg, now) {
    if (screen === 'downtime') {
      const clock = document.getElementById('dt-clock');
      const cd = document.getElementById('dt-countdown');
      if (clock) clock.textContent = pad(sg.h) + ':' + pad(sg.m);
      if (cd) {
        const secLeft = sg.mins >= NIGHT_START
          ? (24 * 60 - sg.mins) * 60 - sg.s + NIGHT_END * 60
          : NIGHT_END * 60 - sg.mins * 60 - sg.s;
        const total = Math.max(0, secLeft);
        const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60);
        cd.textContent = (h ? h + ' h ' : '') + m + ' m';
      }
    } else if (screen === 'rest') {
      const cd = document.getElementById('rest-countdown');
      if (cd) {
        const left = Math.max(0, st.restUntil - now);
        const total = Math.ceil(left / 1000);
        cd.textContent = pad(Math.floor(total / 60)) + ':' + pad(total % 60);
      }
    }
  }

  function fnv(s) {
    let x = 2166136261;
    for (let i = 0; i < s.length; i++) {
      x ^= s.charCodeAt(i);
      x = Math.imul(x, 16777619) >>> 0;
    }
    return x.toString(16);
  }

  async function checkPw(v) {
    if (!v) return false;
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      try {
        const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
        const hex = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
        return hex === PW_SHA256;
      } catch (e) { /* fall through */ }
    }
    return fnv(v) === PW_FNV;
  }

  function grant(value) {
    const now = Date.now();
    const sg = window.StatsUI.partsOf(new Date(now));
    const st = loadState(sg.key);
    st.restDone = true;
    st.lockEnd = value === 'day' ? DAY_END : st.used + Number(value) * MIN;
    saveState(st);
    unlockStage = false;
    screen = '';
    loop();
  }

  /* Adds the time since the last tick for a timed page (Roblox), then stops the session. */
  function flushSession() {
    if (!session) return;
    const now = Date.now();
    const sg = window.StatsUI.partsOf(new Date(now));
    const st = loadState(sg.key);
    const night = sg.mins >= NIGHT_START || sg.mins < NIGHT_END;
    if (!night) {
      const dt = Math.min(Math.max(now - lastTick, 0), Math.max(0, st.lockEnd - st.used));
      if (dt > 0) addTime(session.ctx, dt, sg.key, st);
    }
    lastTick = now;
  }

  /* Ends the timed page session. Set flush=true to add the time that just passed. */
  function endSession(flush) {
    if (flush) flushSession();
    session = null;
    portalPause = null;
    if (popupWin) {
      try { if (!popupWin.closed) popupWin.close(); } catch (e) { /* ignore */ }
      popupWin = null;
    }
    lastTick = Date.now();
  }

  function start() {
    if (started) return;
    started = true;
    root = document.getElementById('guard-root');
    appEl = document.getElementById('app');
    lastTick = Date.now();
    document.addEventListener('visibilitychange', () => {
      const back = document.visibilityState === 'visible';
      if (!back) { lastTick = Date.now(); return; }
      // Page is becoming visible again.
      lastTick = Date.now();
      if (session) {
        // Roblox (or another timed page) was running — flush its time and re-evaluate.
        endSession(true);
        loop();
        return;
      }
      portalPause = null;
      loop();
      // If a guard screen should be showing but its DOM was cleared (e.g. iOS memory
      // pressure or a service-worker update while the page was hidden), re-render it.
      // Only do this if loop() didn't already render (guard-root is empty or missing
      // the guard-screen element).
      if (screen && screen !== 'active') {
        if (!root) root = document.getElementById('guard-root');
        if (root && !root.querySelector('.guard-screen')) {
          const sg = window.StatsUI.partsOf(new Date());
          const st = loadState(sg.key);
          renderScreen(st, sg, Date.now());
        }
      }
    });
    window.addEventListener('focus', () => { lastTick = Date.now(); });
    window.addEventListener('blur', () => { lastTick = Date.now(); });
    const resume = () => {
      if (session) endSession(true);
      if (portalPause) portalPause = null;
      lastTick = Date.now();
    };
    const resumeAndUpdate = () => { resume(); if (screen === 'active') loop(); };
    document.addEventListener('pointerdown', resumeAndUpdate, true);
    document.addEventListener('keydown', resumeAndUpdate, true);
    window.addEventListener('storage', () => { lastTick = Date.now(); });
    loop();
    setInterval(loop, 1000);
  }

  function getLimit() {
    const sg = window.StatsUI.partsOf(new Date());
    const st = loadState(sg.key);
    return { used: st.used, lockEnd: st.lockEnd, unlimited: st.lockEnd >= DAY_END / 2 };
  }

  /* Pauses the timer while a school page or Spotify is open in another tab. */
  function pauseFor(name) {
    portalPause = name || 'portal';
    lastTick = Date.now();
    loop();
  }

  /* Starts a timed page (Roblox): time counts toward the limit, break and lock while it is open. */
  function startTimed(name, opts, win) {
    if (screen && screen !== 'active') return false;
    if (session) endSession(true);
    const o = opts || {};
    session = {
      name: name || 'Roblox',
      ctx: { category: o.category || 'roblox', site: o.site || 'roblox', channel: null, portal: false }
    };
    popupWin = win || null;
    portalPause = null;
    lastTick = Date.now();
    loop();
    return true;
  }

  function inSession() { return !!session; }

  /* Adds extra minutes to today's time limit (used by the quiz: +2 minutes per correct answer). */
  function addBonus(minutes) {
    const m = Number(minutes);
    if (!isFinite(m) || m <= 0) return getLimit();
    const sg = window.StatsUI.partsOf(new Date());
    const st = loadState(sg.key);
    st.lockEnd += m * MIN;
    saveState(st);
    loop();
    return getLimit();
  }

  window.Guard = {
    start,
    setContext(c) { ctx = c; },
    onScreenChange(fn) { listeners.push(fn); },
    getScreen() { return screen; },
    pauseFor,
    startTimed,
    inSession,
    getLimit,
    addBonus
  };
})();
