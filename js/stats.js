/* Time statistics: today's use, comparisons and breakdowns. Shared by the app and the guard screens. */
(function () {
  'use strict';

  const SG_TZ = 'Asia/Singapore';
  const KEY_STATS = 'aero.stats.v1';
  const DAY = 86400000;
  let fmt = null;

  function partsOf(d) {
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: SG_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
      });
    }
    const p = {};
    fmt.formatToParts(d).forEach(x => { p[x.type] = x.value; });
    const h = +p.hour, m = +p.minute, s = +p.second;
    return { key: p.year + '-' + p.month + '-' + p.day, h, m, s, mins: h * 60 + m };
  }

  function shiftKey(key, delta) {
    const parts = key.split('-').map(Number);
    const t = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]) + delta * DAY);
    return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0') + '-' + String(t.getUTCDate()).padStart(2, '0');
  }

  function loadStats() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY_STATS) || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch (e) { return {}; }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtDur(ms) {
    if (!ms || ms < 60000) return ms > 0 ? '<1 m' : '0 m';
    const tm = Math.floor(ms / 60000);
    const h = Math.floor(tm / 60), m = tm % 60;
    if (h && m) return h + ' h ' + m + ' m';
    if (h) return h + ' h';
    return m + ' m';
  }

  function emptyDay() {
    return { total: 0, portal: 0, all: 0, byCat: {}, bySite: {}, byChannel: {} };
  }

  function dayOf(stats, key) {
    const raw = stats[key];
    const d = emptyDay();
    if (!raw || typeof raw !== 'object') return d;
    d.total = +raw.total || 0;
    d.portal = +raw.portal || 0;
    d.all = raw.all != null ? (+raw.all || 0) : d.total + d.portal;
    ['byCat', 'bySite', 'byChannel'].forEach(k => {
      d[k] = (raw[k] && typeof raw[k] === 'object') ? raw[k] : {};
    });
    return d;
  }

  function sumDays(stats, keys) {
    let total = 0, portal = 0, any = false;
    keys.forEach(k => {
      if (stats[k]) { any = true; const d = dayOf(stats, k); total += d.total; portal += d.portal; }
    });
    return { total, portal, any };
  }

  function parseLocal(key) {
    const p = key.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }

  function weekdayLabel(key) {
    try {
      return parseLocal(key).toLocaleDateString('en-GB', { weekday: 'short' });
    } catch (e) { return ''; }
  }

  function deltaText(today, ref, refLabel, hasRef) {
    if (!hasRef) {
      return today > 0
        ? { cls: 'more', text: fmtDur(today) + ' today. No earlier data to compare yet.' }
        : { cls: 'same', text: 'No time recorded yet.' };
    }
    const diff = today - ref;
    if (Math.abs(diff) < 60000) return { cls: 'same', text: 'About the same as ' + refLabel + '.' };
    return diff > 0
      ? { cls: 'more', text: fmtDur(diff) + ' more than ' + refLabel + '.' }
      : { cls: 'less', text: fmtDur(-diff) + ' less than ' + refLabel + '.' };
  }

  function rowsFrom(obj, labelFn, tagFn) {
    const out = [];
    Object.keys(obj || {}).forEach(k => {
      const ms = +obj[k] || 0;
      if (ms > 0) out.push({ key: k, ms, label: labelFn ? labelFn(k) : k, tag: tagFn ? tagFn(k) : '' });
    });
    out.sort((a, b) => b.ms - a.ms);
    return out;
  }

  function tableHtml(rows, emptyMsg) {
    if (!rows.length) return '<p class="muted small">' + esc(emptyMsg) + '</p>';
    const max = rows[0].ms || 1;
    return '<div class="stat-table">' + rows.map(r =>
      '<div class="stat-row">' +
        '<span class="stat-label">' + esc(r.label) + (r.tag ? ' <span class="tag">' + esc(r.tag) + '</span>' : '') + '</span>' +
        '<span class="stat-bar"><i style="width:' + Math.max(2, Math.round(r.ms / max * 100)) + '%"></i></span>' +
        '<span class="stat-val">' + fmtDur(r.ms) + '</span>' +
      '</div>'
    ).join('') + '</div>';
  }

  function renderHtml() {
    const D = window.APP_DATA;
    const stats = loadStats();
    const todayKey = partsOf(new Date()).key;
    const today = dayOf(stats, todayKey);

    const yKey = shiftKey(todayKey, -1);
    const yData = dayOf(stats, yKey);
    const hasYesterday = !!stats[yKey];

    const keys7 = [], keys30 = [];
    for (let i = 1; i <= 30; i++) keys30.push(shiftKey(todayKey, -i));
    for (let i = 1; i <= 7; i++) keys7.push(shiftKey(todayKey, -i));
    const w = sumDays(stats, keys7);
    const m = sumDays(stats, keys30);
    const avg7 = w.total / 7;
    const avg30 = m.total / 30;

    const dY = deltaText(today.total, yData.total, 'yesterday', hasYesterday);
    const d7 = deltaText(today.total, avg7, 'the last 7 days (daily average)', w.any);
    const d30 = deltaText(today.total, avg30, 'the last 30 days (daily average)', m.any);

    const catRows = rowsFrom(today.byCat,
      k => D.categoryName ? D.categoryName(k) : k,
      k => (k === 'portals' ? 'not counted' : ''));
    const siteRows = rowsFrom(today.bySite, k => (D.siteName ? D.siteName(k) : k));
    const channelRows = rowsFrom(today.byChannel);

    const lim = (window.Guard && window.Guard.getLimit) ? window.Guard.getLimit() : null;
    const leftTxt = lim ? (lim.unlimited ? 'Rest of the day' : fmtDur(Math.max(0, lim.lockEnd - lim.used))) : '—';

    const weekRange = w.any ? 'Last 7 days: ' + fmtDur(w.total) + ' in total (' + fmtDur(avg7) + ' per day)' : 'No use in the last 7 days.';
    const monthRange = m.any ? 'Last 30 days: ' + fmtDur(m.total) + ' in total (' + fmtDur(avg30) + ' per day)' : 'No use in the last 30 days.';

    return '' +
      '<div class="stats">' +
        '<div class="today-grid">' +
          '<div class="today-card primary">' +
            '<span class="tc-label">Time used today</span>' +
            '<strong class="tc-value">' + fmtDur(today.total) + '</strong>' +
            '<span class="tc-sub">Counts toward the time limit</span>' +
          '</div>' +
          '<div class="today-card">' +
            '<span class="tc-label">Time left today</span>' +
            '<strong class="tc-value">' + esc(leftTxt) + '</strong>' +
            '<span class="tc-sub">Before the time-up lock · quiz answers add 2 min each</span>' +
          '</div>' +
          '<div class="today-card">' +
            '<span class="tc-label">All activity today</span>' +
            '<strong class="tc-value">' + fmtDur(today.all) + '</strong>' +
            '<span class="tc-sub">Counted time on Aero Academy</span>' +
          '</div>' +
        '</div>' +

        '<div class="compare-grid">' +
          '<div class="compare-card ' + dY.cls + '">' +
            '<span class="cc-label">Compared with yesterday</span>' +
            '<strong class="cc-value">' + (hasYesterday ? 'Yesterday (' + weekdayLabel(yKey) + '): ' + fmtDur(yData.total) : 'No use yesterday') + '</strong>' +
            '<span class="cc-delta">' + esc(dY.text) + '</span>' +
          '</div>' +
          '<div class="compare-card ' + d7.cls + '">' +
            '<span class="cc-label">Compared with last week</span>' +
            '<strong class="cc-value">' + esc(weekRange) + '</strong>' +
            '<span class="cc-delta">' + esc(d7.text) + '</span>' +
          '</div>' +
          '<div class="compare-card ' + d30.cls + '">' +
            '<span class="cc-label">Compared with last month</span>' +
            '<strong class="cc-value">' + esc(monthRange) + '</strong>' +
            '<span class="cc-delta">' + esc(d30.text) + '</span>' +
          '</div>' +
        '</div>' +

        '<div class="stat-section"><h3>By category</h3>' + tableHtml(catRows, 'No category time yet today.') + '</div>' +
        '<div class="stat-section"><h3>By website</h3>' + tableHtml(siteRows, 'No website time yet today.') + '</div>' +
        '<div class="stat-section"><h3>By channel</h3>' + tableHtml(channelRows, 'No channel time yet today.') + '</div>' +
        '<p class="stats-note">Times use Singapore time and reset at midnight. Rest breaks do not count toward the limit. KooBits, myON, eZhishi, SLS and Spotify open in a new tab and are not timed, so that time is not in these stats. The 7-day and 30-day averages compare today with the daily average of earlier days.</p>' +
      '</div>';
  }

  window.StatsUI = { renderHtml, fmtDur, loadStats, partsOf, shiftKey };
})();
