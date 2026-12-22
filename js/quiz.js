/* Quiz: WW1, WW2 and aeroplane questions. New questions come from Groq AI when a parent adds a free key.
 * Without a key (or when Groq is busy), questions come from the built-in bank. Each correct answer adds +2 minutes. */
(function () {
  'use strict';

  const D = window.APP_DATA;
  const Q = D.QUIZ;
  const KEY = 'aero.quiz.key';
  const LEVEL_KEY = 'aero.quiz.level';
  const PROGRESS = 'aero.quiz.v1';
  const FILE_KEY = (typeof window.AERO_QUIZ_KEY === 'string' ? window.AERO_QUIZ_KEY : '').trim();
  const LEVELS = Q.levels;
  const LEVEL_PROMPT = {
    'super-easy': 'SUPER EASY (for a 6-year-old). Ask one-step questions about the most famous, basic facts. Use very short, simple words. The 3 wrong answers must be clearly wrong and easy to spot.',
    'easy': 'EASY (for a 7-year-old). Ask simple questions about well-known facts. Use short, simple words. The wrong answers must be clearly wrong but believable.',
    'medium': 'MEDIUM (for an 8-year-old). Ask about basic facts and simple ideas. The wrong answers must be believable, so the child has to think.',
    'hard': 'HARD (for a 9-year-old). Ask questions that need some thinking or comparing two facts. The wrong answers must be close, but only one is clearly right.',
    'super-hard': 'SUPER HARD (for a 10-year-old). Ask challenging questions that need two steps of thinking or careful comparing. The wrong answers must be very close, but not tricks and not unfair. Use simple English only.'
  };

  const TOPIC_NAME = { ww1: 'First World War', ww2: 'Second World War', planes: 'Aeroplanes', mixed: 'Mixed' };
  const TOPIC_EMOJI = { ww1: '🪖', ww2: '🎖️', planes: '🛩️', mixed: '🎲' };

  /* Built-in question bank (used when no Groq key is set or Groq fails). */
  const BANK = [
    /* ---- First World War ---- */
    { topic: 'ww1', question: 'In which year did the First World War begin?', options: ['1914', '1918', '1939', '1900'], answer: 0, fact: 'The First World War started in 1914 and ended in 1918.', level: 1 },
    { topic: 'ww1', question: 'In which year did the First World War end?', options: ['1918', '1914', '1920', '1945'], answer: 0, fact: 'The fighting stopped on 11 November 1918.', level: 2 },
    { topic: 'ww1', question: 'What does "armistice" mean?', options: ['An agreement to stop fighting', 'A type of tank', 'A big battle', 'A kind of helmet'], answer: 0, fact: 'The Armistice was the agreement that stopped the fighting in 1918.', level: 4 },
    { topic: 'ww1', question: 'At the start of WW1, what were aeroplanes mostly used for?', options: ['Looking at enemy places from the sky', 'Carrying passengers on holiday', 'Racing for prizes', 'Posting letters abroad'], answer: 0, fact: 'Aeroplanes were new then. Armies used them mostly to watch the enemy.', level: 2 },
    { topic: 'ww1', question: 'What is a long, deep ditch that soldiers fought from called?', options: ['A trench', 'A tunnel', 'A tower', 'A bridge'], answer: 0, fact: 'Soldiers lived and fought in trenches.', level: 1 },
    { topic: 'ww1', question: 'Which animals carried secret messages in WW1?', options: ['Carrier pigeons', 'Penguins', 'Sharks', 'Whales'], answer: 0, fact: 'Carrier pigeons flew messages across the battle lines.', level: 2 },
    { topic: 'ww1', question: 'Which famous pilot flew a bright red plane in WW1?', options: ['The Red Baron', 'Amelia Earhart', 'The Wright brothers', 'Neil Armstrong'], answer: 0, fact: 'The Red Baron was a German pilot called Manfred von Richthofen.', level: 3 },
    { topic: 'ww1', question: 'During WW1, many women took new jobs. What did they do?', options: ['Worked in factories and as nurses', 'Only stayed at home', 'Became kings', 'Built castles'], answer: 0, fact: 'Women made shells, built planes and worked as nurses.', level: 3 },

    /* ---- Second World War ---- */
    { topic: 'ww2', question: 'In which year did the Second World War begin?', options: ['1939', '1914', '1945', '1925'], answer: 0, fact: 'The Second World War started in 1939 and ended in 1945.', level: 1 },
    { topic: 'ww2', question: 'In which year did the Second World War end?', options: ['1945', '1939', '1918', '1950'], answer: 0, fact: 'The war in Europe ended in May 1945. Japan surrendered in August 1945.', level: 2 },
    { topic: 'ww2', question: 'Which machine did Germany use to send secret coded messages?', options: ['Enigma', 'Spitfire', 'Radar', 'Jeep'], answer: 0, fact: 'Codebreakers at Bletchley Park cracked the Enigma code.', level: 3 },
    { topic: 'ww2', question: 'Which famous British fighter plane flew in the Battle of Britain?', options: ['The Spitfire', 'The Titanic', 'The Rocket', 'The Tram'], answer: 0, fact: 'The Spitfire was a fast and famous fighter plane.', level: 2 },
    { topic: 'ww2', question: 'What was D-Day?', options: ['The day Allied soldiers landed in Normandy, France', 'The first day of WW1', 'A pilot\'s birthday', 'A type of radar'], answer: 0, fact: 'D-Day was 6 June 1944.', level: 3 },
    { topic: 'ww2', question: 'What is radar used for?', options: ['Finding planes and ships with radio waves', 'Cooking food', 'Sending letters', 'Washing clothes'], answer: 0, fact: 'Radar sends out radio waves. The waves bounce off planes and ships.', level: 3 },
    { topic: 'ww2', question: 'Why did many children carry gas masks in WW2?', options: ['To stay safe during air raids', 'For a school photo', 'To keep warm', 'To play music'], answer: 0, fact: 'People carried gas masks in case of a gas attack.', level: 3 },
    { topic: 'ww2', question: 'Who was the British Prime Minister during most of WW2?', options: ['Winston Churchill', 'Roald Dahl', 'Captain Cook', 'Neil Armstrong'], answer: 0, fact: 'Winston Churchill gave famous speeches to keep people hopeful.', level: 4 },
    { topic: 'ww2', question: 'What were air-raid shelters for?', options: ['Safe places to wait during bombing', 'Places to buy sweets', 'Bus stations', 'Airplane factories'], answer: 0, fact: 'Families went to shelters when enemy planes flew overhead.', level: 2 },

    /* ---- Aeroplanes ---- */
    { topic: 'planes', question: 'What are the four forces of flight?', options: ['Lift, weight, thrust and drag', 'Wind, rain, sun and snow', 'Push, pull, jump and run', 'Speed, colour, size and shape'], answer: 0, fact: 'Lift goes up, weight goes down, thrust goes forward and drag pulls back.', level: 3 },
    { topic: 'planes', question: 'What part of an aeroplane pushes it forward?', options: ['The engines', 'The tail fin', 'The windows', 'The seats'], answer: 0, fact: 'Jet engines push air backwards. That thrust moves the plane forward.', level: 1 },
    { topic: 'planes', question: 'Why is a wing curved on top?', options: ['It helps make lift', 'It makes the plane heavier', 'It only makes the plane quieter', 'It helps the plane stop'], answer: 0, fact: 'Air flows faster over the curved top of a wing. This helps lift the plane.', level: 4 },
    { topic: 'planes', question: 'What is the cockpit?', options: ['The place where the pilot sits and flies the plane', 'The luggage room', 'The engine room', 'The kitchen'], answer: 0, fact: 'The pilot flies the plane from the cockpit.', level: 1 },
    { topic: 'planes', question: 'Who made the first successful powered aeroplane flight?', options: ['The Wright brothers', 'The Red Baron', 'Amelia Earhart', 'Winston Churchill'], answer: 0, fact: 'The Wright brothers flew their plane in 1903 in the USA.', level: 2 },
    { topic: 'planes', question: 'What does the fan at the front of a jet engine do?', options: ['Sucks in air', 'Makes the runway longer', 'Turns on the lights', 'Lowers the wheels'], answer: 0, fact: 'A jet engine pulls in air, squeezes it, burns fuel and pushes gas out fast.', level: 3 },
    { topic: 'planes', question: 'Why do high-flying planes keep the cabin pressurised?', options: ['So people have enough air to breathe', 'To make the plane heavier', 'To help the plane fly backwards', 'To keep the food cold'], answer: 0, fact: 'The air is very thin high up. Pressurising the cabin gives people enough air.', level: 5 },
    { topic: 'planes', question: 'What do flaps on a wing do for take-off and landing?', options: ['Give more lift at slower speeds', 'Make the plane lighter', 'Stop the radio', 'Clean the windows'], answer: 0, fact: 'Flaps move out to help the plane fly slowly without falling.', level: 4 },
    { topic: 'planes', question: 'What does air traffic control do?', options: ['Guides planes safely in the sky and on the ground', 'Sells plane tickets', 'Paints aeroplanes', 'Bakes bread for pilots'], answer: 0, fact: 'Air traffic controllers tell pilots when to land and take off.', level: 2 },
    { topic: 'planes', question: 'What is the tail fin for?', options: ['Keeping the plane steady and pointing the right way', 'Holding the passengers', 'Making the plane go faster uphill', 'Storing bags'], answer: 0, fact: 'The vertical tail fin keeps the plane straight. The tail also helps control up and down.', level: 4 }
  ];

  let root = null;
  let phase = 'home';       // home | loading | question | result
  let topic = 'mixed';
  let round = [];
  let idx = 0;
  let answered = false;
  let chosen = -1;
  let score = 0;
  let review = [];
  let roundBonus = 0;
  let source = 'local';     // 'ai' | 'local'
  let aiError = '';
  let loadingMsg = '';
  let settingsOpen = false;
  let keyMsg = '';
  let level = 'easy';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function norm(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function localKey() {
    try { return (localStorage.getItem(KEY) || '').trim(); } catch (e) { return ''; }
  }

  function getKey() { return localKey() || FILE_KEY; }

  function levelIndex() {
    const i = LEVELS.findIndex(l => l.id === level);
    return i < 0 ? 1 : i;
  }

  function levelNumber() { return levelIndex() + 1; }

  function levelLabel() { return LEVELS[levelIndex()] || LEVELS[1]; }

  function loadLevel() {
    try {
      const v = localStorage.getItem(LEVEL_KEY);
      if (v && LEVELS.some(l => l.id === v)) return v;
    } catch (e) { /* ignore */ }
    return 'easy';
  }

  function setLevel(v) {
    level = v;
    try { localStorage.setItem(LEVEL_KEY, v); } catch (e) { /* ignore */ }
  }

  function setKey(k) {
    try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  }

  function todayKey() { return window.StatsUI.partsOf(new Date()).key; }

  function loadProgress() {
    let p = null;
    try { p = JSON.parse(localStorage.getItem(PROGRESS) || 'null'); } catch (e) { p = null; }
    if (!p || typeof p !== 'object') p = {};
    if (p.day !== todayKey()) { p.day = todayKey(); p.correct = 0; p.bonusMin = 0; }
    p.correct = +p.correct || 0;
    p.bonusMin = +p.bonusMin || 0;
    p.recent = Array.isArray(p.recent) ? p.recent : [];
    return p;
  }

  function saveProgress(p) {
    try { localStorage.setItem(PROGRESS, JSON.stringify(p)); } catch (e) { /* ignore */ }
  }

  function limitInfo() {
    if (window.Guard && window.Guard.getLimit) return window.Guard.getLimit();
    return { used: 0, lockEnd: 90 * 60000, unlimited: false };
  }

  /* ---------- Question makers ---------- */

  function localRound(t, count, avoidSet) {
    const pool = BANK.filter(q => t === 'mixed' || q.topic === t);
    let fresh = pool.filter(q => !avoidSet.has(norm(q.question)));
    if (fresh.length < count) fresh = pool;
    /* Prefer questions near the chosen difficulty. Fall back to all if too few. */
    const target = levelNumber();
    const near = fresh.filter(q => Math.abs((q.level || 3) - target) <= 1);
    if (near.length >= count) fresh = near;
    return shuffle(fresh).slice(0, count).map(q => {
      const correct = q.options[q.answer];
      const mixed = shuffle(q.options);
      return {
        topic: q.topic,
        question: q.question,
        options: mixed,
        answer: mixed.indexOf(correct),
        fact: q.fact
      };
    });
  }

  function cleanAI(list, wantedTopic, avoidSet) {
    const out = [];
    if (!Array.isArray(list)) return out;
    for (let n = 0; n < list.length; n++) {
      const raw = list[n];
      if (!raw || typeof raw !== 'object') continue;
      const question = String(raw.question || '').trim();
      if (!question) continue;
      if (avoidSet.has(norm(question))) continue;
      if (out.some(q => norm(q.question) === norm(question))) continue;

      let opts = Array.isArray(raw.options) ? raw.options.map(o => String(o == null ? '' : o).trim()).filter(Boolean) : [];
      if (opts.length < 4) continue;
      opts = opts.slice(0, 4);

      let ans = raw.answer;
      if (typeof ans === 'string') {
        const txt = ans.trim();
        if (/^[0-3]$/.test(txt)) ans = parseInt(txt, 10);
        else if (/^[a-d]$/i.test(txt)) ans = 'abcd'.indexOf(txt.toLowerCase());
        else ans = opts.findIndex(o => norm(o) === norm(txt));
      }
      ans = Number(ans);
      if (!Number.isInteger(ans) || ans < 0 || ans >= 4) continue;

      const correct = opts[ans];
      const mixed = shuffle(opts);
      const newAns = mixed.indexOf(correct);
      if (newAns < 0) continue;

      let t2 = wantedTopic;
      if (wantedTopic === 'mixed') {
        const qt = String(raw.topic || '').toLowerCase();
        if (qt.indexOf('ww1') >= 0 || qt.indexOf('first') >= 0) t2 = 'ww1';
        else if (qt.indexOf('ww2') >= 0 || qt.indexOf('second') >= 0) t2 = 'ww2';
        else t2 = 'planes';
      }

      out.push({
        topic: t2,
        question: question,
        options: mixed,
        answer: newAns,
        fact: String(raw.fact || '').trim().slice(0, 260)
      });
    }
    return out;
  }

  async function fetchAI(t, count, avoidList) {
    const key = getKey();
    if (!key) throw new Error('No API key.');

    const topicText = t === 'mixed'
      ? 'a mix of the First World War (WW1), the Second World War (WW2) and aeroplanes/aviation'
      : t === 'ww1'
        ? 'the First World War (WW1)'
        : t === 'ww2'
          ? 'the Second World War (WW2)'
          : 'aeroplanes and aviation';
    const avoidText = avoidList.slice(-25).join(' | ') || 'none';

    const body = {
      model: Q.model,
      temperature: 0.9,
      max_completion_tokens: 2200,
      reasoning_effort: 'low',
      reasoning_format: 'hidden',
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You write short, accurate, child-friendly multiple-choice quiz questions for children aged 6 to 10 who love aeroplanes. Use simple English. Use only well-known, simple facts from primary-school level history and science. Never include scary or violent details. Return JSON only.'
        },
        {
          role: 'user',
          content: 'Create ' + count + ' brand-new questions about ' + topicText + '. ' +
            'Difficulty: ' + (LEVEL_PROMPT[level] || LEVEL_PROMPT.easy) + ' ' +
            'The questions must suit the chosen difficulty. They must be fair, and never scary. ' +
            'Vary where the correct answer sits. Do not use "all of the above" or "none of the above". ' +
            'Do not repeat any of these earlier questions: ' + avoidText + '. ' +
            'Return JSON with this exact shape: {"questions":[{"topic":"ww1 or ww2 or planes","question":"...","options":["...","...","...","..."],"answer":0,"fact":"one short fun fact that explains the answer"}]}. ' +
            'Keep each question under 130 characters, each option under 60 characters and each fact under 120 characters.'
        }
      ]
    };

    const res = await fetch(Q.groqUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      if (res.status === 401) throw new Error('Groq did not accept the API key.');
      if (res.status === 429) throw new Error('Groq is busy (rate limit). Try again in a minute.');
      throw new Error('Groq returned an error (' + res.status + ').');
    }
    const data = await res.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    let parsed;
    try { parsed = JSON.parse(content); } catch (e) { throw new Error('Groq sent an answer that was not valid JSON.'); }
    const list = cleanAI(parsed && parsed.questions, t, new Set(avoidList.map(norm)));
    if (list.length < 3) throw new Error('Groq sent too few usable questions.');
    return list.slice(0, count);
  }

  /* ---------- Game flow ---------- */

  async function startQuiz() {
    settingsOpen = false;
    keyMsg = '';
    aiError = '';
    const count = Q.questionsPerRound;
    const progress = loadProgress();
    const avoidSet = new Set(progress.recent.map(norm));
    const avoidList = progress.recent.slice();
    const key = getKey();

    source = 'local';
    phase = 'loading';
    loadingMsg = key ? 'Asking Groq for fresh questions…' : 'Picking questions from the built-in bank…';
    render();

    let qs = null;
    if (key) {
      try {
        qs = await fetchAI(topic, count, avoidList);
        if (qs && qs.length) source = 'ai';
      } catch (e) {
        aiError = (e && e.message) ? e.message : 'Groq is not available.';
        qs = null;
      }
    }
    if (!qs || !qs.length) {
      qs = localRound(topic, count, avoidSet);
      source = 'local';
    }

    round = qs;
    idx = 0;
    answered = false;
    chosen = -1;
    score = 0;
    roundBonus = 0;
    review = [];
    phase = 'question';
    render();
  }

  function answer(choice) {
    if (answered) return;
    const q = round[idx];
    if (!q) return;
    answered = true;
    chosen = choice;
    const correct = choice === q.answer;

    if (correct) {
      score += 1;
      roundBonus += Q.bonusMinutes;
      const prog = loadProgress();
      prog.correct += 1;
      prog.bonusMin += Q.bonusMinutes;
      prog.recent.push(norm(q.question));
      prog.recent = prog.recent.slice(-60);
      saveProgress(prog);
      if (window.Guard && window.Guard.addBonus) window.Guard.addBonus(Q.bonusMinutes);
    }
    review.push({ q: q, chosen: choice });
    render();
  }

  function nextQuestion() {
    if (idx + 1 < round.length) {
      idx += 1;
      answered = false;
      chosen = -1;
      render();
    } else {
      phase = 'result';
      render();
    }
  }

  /* ---------- Views ---------- */

  function render() {
    if (!root) return;
    if (phase === 'loading') renderLoading();
    else if (phase === 'question') renderQuestion();
    else if (phase === 'result') renderResult();
    else renderHome();
  }

  function settingsHtml(key) {
    const fileOn = !!FILE_KEY;
    const hasLocal = !!localKey();
    const msg = keyMsg || (key
      ? (hasLocal ? 'AI quizzes are on. Each round asks Groq for new questions.' : 'AI quizzes are on with the key from js/quiz-key.js.')
      : 'Without a key, the quiz uses the built-in question bank.');
    return '' +
      '<div class="quiz-settings">' +
        '<p><b>For parents.</b> Aero Academy asks Groq for fresh quiz questions. Groq needs a free API key. ' +
        (fileOn
          ? 'A key is already set in <code>js/quiz-key.js</code>, so every device uses it. A key saved below replaces it on this browser only.'
          : 'Put the key in <code>js/quiz-key.js</code> to use it on every device, or save it below in this browser only.') + '</p>' +
        '<ol>' +
          '<li>Open <a href="https://console.groq.com/keys" target="_blank" rel="noopener">console.groq.com/keys</a> and make a free account.</li>' +
          '<li>Click <b>Create API Key</b>, then copy the key. It starts with <code>gsk_</code>.</li>' +
          '<li>Paste the key into <code>js/quiz-key.js</code> and push it to GitHub, or paste it below and press <b>Save</b>.</li>' +
        '</ol>' +
        '<p class="small"><b>Note:</b> this website repo is public. A key in <code>js/quiz-key.js</code> can be read by anyone. If the key leaks, delete it at console.groq.com and make a new one.</p>' +
        '<div class="custom-row">' +
          '<input id="quiz-key" type="password" autocomplete="off" spellcheck="false" placeholder="' +
            (key ? 'Key saved ✓ — paste a new key to change it' : 'Paste your Groq key (gsk_…)') + '">' +
          '<button class="btn primary" type="button" id="quiz-key-save">Save</button>' +
          (hasLocal ? '<button class="btn ghost" type="button" id="quiz-key-remove">Remove saved key</button>' : '') +
        '</div>' +
        '<p class="muted small" id="quiz-key-msg">' + esc(msg) + '</p>' +
      '</div>';
  }

  function bindSettings() {
    const save = root.querySelector('#quiz-key-save');
    const input = root.querySelector('#quiz-key');
    const doSave = () => {
      const k = (input && input.value || '').trim();
      if (k.length < 20) {
        keyMsg = 'That key looks too short. Copy the whole key from Groq and try again.';
        render();
        return;
      }
      setKey(k);
      settingsOpen = false;
      keyMsg = '';
      render();
    };
    if (save) save.addEventListener('click', doSave);
    if (input) input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSave(); } });
    const rem = root.querySelector('#quiz-key-remove');
    if (rem) rem.addEventListener('click', () => {
      setKey('');
      settingsOpen = false;
      keyMsg = '';
      render();
    });
  }

  function renderHome() {
    const key = getKey();
    const prog = loadProgress();
    const lim = limitInfo();
    const limitText = lim.unlimited ? 'Rest of the day' : window.StatsUI.fmtDur(lim.lockEnd);

    root.innerHTML = '' +
      '<div class="page-head">' +
        '<p class="eyebrow">Quiz challenge</p>' +
        '<h1>Quiz: earn +2 minutes! 🧠</h1>' +
        '<p>Answer questions about the First World War, the Second World War and aeroplanes. ' +
        'Every correct answer adds <b>2 minutes</b> to today\'s time limit.</p>' +
      '</div>' +
      '<div class="quiz-card">' +
        '<div class="quiz-status-row">' +
          (key ? '<span class="badge ok">✨ AI quizzes on · Groq</span>' : '<span class="badge">Built-in questions</span>') +
          '<button class="btn ghost btn-sm" type="button" id="quiz-settings-toggle">⚙️ AI settings</button>' +
        '</div>' +
        (settingsOpen ? settingsHtml(key) : '') +
        '<h2>Pick a topic</h2>' +
        '<div class="chips quiz-topics">' +
          Q.topics.map(t => '<button class="chip' + (topic === t.id ? ' active' : '') + '" type="button" data-topic="' + t.id + '">' + t.emoji + ' ' + esc(t.label) + '</button>').join('') +
        '</div>' +
        '<h2>Pick a difficulty</h2>' +
        '<div class="chips quiz-topics quiz-levels">' +
          LEVELS.map(l => '<button class="chip' + (level === l.id ? ' active' : '') + '" type="button" data-level="' + l.id + '">' + l.emoji + ' ' + esc(l.label) + '</button>').join('') +
        '</div>' +
        '<p class="muted small quiz-level-hint">' + esc(levelLabel().hint) + '</p>' +
        '<div class="quiz-start-row">' +
          '<button class="btn primary btn-big" type="button" id="quiz-start">Start quiz ▶</button>' +
          '<span class="muted small">' + Q.questionsPerRound + ' questions in a round · new questions every time</span>' +
        '</div>' +
        '<p class="muted small">' +
          (key
            ? 'Groq makes fresh questions for every round at the difficulty you pick. If Groq is busy, built-in questions are used instead.'
            : 'Want new AI questions every time? A parent can put a free Groq API key in <code>js/quiz-key.js</code>, or add it in <b>AI settings</b>.') +
        '</p>' +
      '</div>' +
      '<div class="quiz-stats-row">' +
        '<div class="quiz-stat"><span>Correct answers today</span><strong>' + prog.correct + '</strong></div>' +
        '<div class="quiz-stat"><span>Bonus earned today</span><strong>+' + prog.bonusMin + ' min</strong></div>' +
        '<div class="quiz-stat"><span>Time limit today</span><strong>' + esc(limitText) + '</strong></div>' +
      '</div>';

    root.querySelector('#quiz-settings-toggle').addEventListener('click', () => {
      settingsOpen = !settingsOpen;
      keyMsg = '';
      render();
    });
    root.querySelectorAll('[data-topic]').forEach(b => {
      b.addEventListener('click', () => { topic = b.getAttribute('data-topic'); render(); });
    });
    root.querySelectorAll('[data-level]').forEach(b => {
      b.addEventListener('click', () => { setLevel(b.getAttribute('data-level')); render(); });
    });
    root.querySelector('#quiz-start').addEventListener('click', startQuiz);
    if (settingsOpen) bindSettings();
  }

  function renderLoading() {
    root.innerHTML = '' +
      '<div class="quiz-card quiz-loading">' +
        '<div class="spinner" aria-hidden="true"></div>' +
        '<h2>' + esc(loadingMsg) + '</h2>' +
        '<p class="muted small">' + (getKey() ? 'Groq is making new questions for you.' : 'This is quick.') + '</p>' +
      '</div>';
  }

  function renderQuestion() {
    const q = round[idx];
    if (!q) { phase = 'home'; render(); return; }
    const letters = ['A', 'B', 'C', 'D'];
    const pct = Math.round((idx / round.length) * 100);
    const done = answered ? Math.round(((idx + 1) / round.length) * 100) : pct;

    const optionsHtml = q.options.map((opt, i) => {
      let cls = 'quiz-option';
      if (answered) {
        if (i === q.answer) cls += ' correct';
        else if (i === chosen) cls += ' wrong';
        else cls += ' dim';
      }
      return '<button class="' + cls + '" type="button" data-opt="' + i + '"' + (answered ? ' disabled' : '') + '>' +
        '<span class="opt-letter">' + (letters[i] || '?') + '</span>' +
        '<span class="opt-text">' + esc(opt) + '</span>' +
      '</button>';
    }).join('');

    let feedback = '';
    if (answered) {
      const ok = chosen === q.answer;
      const lim = limitInfo();
      const limitLine = lim.unlimited
        ? 'The rest of today is already unlocked.'
        : 'Today\'s time limit is now ' + window.StatsUI.fmtDur(lim.lockEnd) + '.';
      feedback = '' +
        '<div class="quiz-feedback ' + (ok ? 'ok' : 'bad') + '" role="status">' +
          '<strong>' + (ok ? '✅ Correct! +' + Q.bonusMinutes + ' minutes added 🎉' : '❌ Not quite.') + '</strong>' +
          (ok ? '' : '<p>The right answer is <b>' + esc(q.options[q.answer]) + '</b>.</p>') +
          (q.fact ? '<p>' + esc(q.fact) + '</p>' : '') +
          (ok ? '<p class="small">' + esc(limitLine) + '</p>' : '') +
        '</div>' +
        '<div class="quiz-next-row">' +
          '<button class="btn primary" type="button" id="quiz-next">' +
            (idx + 1 < round.length ? 'Next question →' : 'See my score →') +
          '</button>' +
        '</div>';
    }

    root.innerHTML = '' +
      '<div class="quiz-topline">' +
        '<span class="badge">' + (TOPIC_EMOJI[topic] || '🎲') + ' ' + esc(TOPIC_NAME[topic] || 'Mixed') + '</span>' +
        '<span class="badge">' + levelLabel().emoji + ' ' + esc(levelLabel().label) + '</span>' +
        '<span class="muted small">' + (source === 'ai' ? '✨ Questions by Groq AI' : 'Built-in question bank') + '</span>' +
        '<span class="quiz-progress-text">Question ' + (idx + 1) + ' of ' + round.length + ' · Score ' + score + '</span>' +
      '</div>' +
      '<div class="quiz-progress"><i style="width:' + done + '%"></i></div>' +
      '<div class="quiz-card quiz-question-card">' +
        '<p class="quiz-topic">' + (TOPIC_EMOJI[q.topic] || '❓') + ' ' + esc(TOPIC_NAME[q.topic] || 'Quiz') + '</p>' +
        '<h2 class="quiz-question">' + esc(q.question) + '</h2>' +
        '<div class="quiz-options">' + optionsHtml + '</div>' +
        feedback +
      '</div>';

    if (!answered) {
      root.querySelectorAll('[data-opt]').forEach(b => {
        b.addEventListener('click', () => answer(Number(b.getAttribute('data-opt'))));
      });
    } else {
      const nb = root.querySelector('#quiz-next');
      if (nb) { nb.addEventListener('click', nextQuestion); nb.focus(); }
    }
  }

  function renderResult() {
    const total = round.length;
    const perfect = score === total;
    const title = perfect ? '🏆 Perfect score!' : score >= 3 ? '🎉 Great job!' : '💪 Good try!';
    const prog = loadProgress();
    const lim = limitInfo();
    const limitLine = lim.unlimited
      ? 'Rest of today is already unlocked.'
      : 'Today\'s time limit is now ' + window.StatsUI.fmtDur(lim.lockEnd) + '.';
    let note = source === 'ai' ? 'These questions were made by Groq AI.' : 'These questions came from the built-in question bank.';
    if (aiError) note = 'Groq could not be used (' + aiError.replace(/\.\s*$/, '') + '). Built-in questions were used instead.';

    const reviewHtml = review
      .filter(r => r.chosen !== r.q.answer)
      .map(r => '<li><span>' + esc(r.q.question) + '</span><em>Right answer: ' + esc(r.q.options[r.q.answer]) + '</em></li>')
      .join('');

    root.innerHTML = '' +
      '<div class="quiz-card quiz-result-card">' +
        '<div class="big-emoji" aria-hidden="true">' + (perfect ? '🏆' : score >= 3 ? '🎉' : '💪') + '</div>' +
        '<h2>' + title + '</h2>' +
        '<p class="quiz-score-line">You got <b>' + score + ' of ' + total + '</b> right.</p>' +
        '<p class="quiz-bonus-big">+' + roundBonus + ' minutes added to today\'s time limit</p>' +
        '<p class="small muted">' + esc(limitLine) + ' Bonus earned today: +' + prog.bonusMin + ' min.</p>' +
        '<p class="small muted">' + esc(note) + '</p>' +
        '<div class="hero-actions center">' +
          '<button class="btn primary" type="button" id="quiz-again">New quiz with new questions ▶</button>' +
          '<button class="btn ghost" type="button" id="quiz-home">Back to quiz home</button>' +
        '</div>' +
      '</div>' +
      (reviewHtml
        ? '<div class="quiz-card quiz-review"><h3>Let\'s review the ones to practise</h3><ul>' + reviewHtml + '</ul></div>'
        : '');

    root.querySelector('#quiz-again').addEventListener('click', startQuiz);
    root.querySelector('#quiz-home').addEventListener('click', () => { phase = 'home'; render(); });
  }

  function mount(container) {
    root = container;
    level = loadLevel();
    phase = 'home';
    settingsOpen = false;
    keyMsg = '';
    aiError = '';
    render();
  }

  window.Quiz = { mount };
})();
