/* Static site configuration: genres, learning portals, top picks and activities. */
(function () {
  'use strict';

  const GENRES = [
    { id: 'aviation',    name: 'Aviation & Flight',              emoji: '✈️', blurb: 'How planes fly, how jet engines work, and what pilots do.' },
    { id: 'airports',    name: 'Airports',                       emoji: '🛫', blurb: 'Behind the scenes at big airports like Changi and Heathrow.' },
    { id: 'documentary', name: 'Documentaries & Engineering',    emoji: '🎥', blurb: 'Real machines, real factories and real stories.' },
    { id: 'animals',     name: 'Animals & Nature',               emoji: '🐾', blurb: 'Wild animals, oceans and the natural world.' },
    { id: 'science',     name: 'Science & the Human Body',       emoji: '🔬', blurb: 'How the world and our bodies work.' },
    { id: 'maths',       name: 'Maths & Numbers',                emoji: '🔢', blurb: 'Numbers, counting and problem solving.' },
    { id: 'art',         name: 'Art & Craft',                    emoji: '🎨', blurb: 'Draw, make and create.' },
    { id: 'stories',     name: 'Stories & Shows',                emoji: '🎭', blurb: 'Fun shows, cartoons and read-alongs.' },
    { id: 'english',     name: 'English',                        emoji: '📖', blurb: 'Learn English with fun videos.' }
  ];

  /* Extra categories used only in the time statistics. */
  const EXTRA_CATEGORIES = {
    portals: 'Learning portals',
    music: 'Music',
    roblox: 'Roblox',
    ytkids: 'YouTube Kids',
    yt: 'YouTube',
    chess: 'Chess.com',
    chesskid: 'ChessKid',
    browse: 'Browsing this site',
    quiz: 'Quiz'
  };

  /* Quiz settings. Each correct answer adds bonusMinutes to today's time limit. */
  const QUIZ = {
    groqUrl: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'openai/gpt-oss-20b',
    questionsPerRound: 5,
    bonusMinutes: 2,
    topics: [
      { id: 'mixed', label: 'Mixed', emoji: '🎲' },
      { id: 'ww1', label: 'First World War', emoji: '🪖' },
      { id: 'ww2', label: 'Second World War', emoji: '🎖️' },
      { id: 'planes', label: 'Aeroplanes', emoji: '🛩️' }
    ],
    levels: [
      { id: 'super-easy', label: 'Super easy', emoji: '🐣', hint: 'For age 6. Very simple questions.' },
      { id: 'easy', label: 'Easy', emoji: '🙂', hint: 'For age 7. Simple facts.' },
      { id: 'medium', label: 'Medium', emoji: '🤔', hint: 'For age 8. A bit more thinking.' },
      { id: 'hard', label: 'Hard', emoji: '😅', hint: 'For age 9. The wrong answers look close.' },
      { id: 'super-hard', label: 'Super hard', emoji: '🔥', hint: 'For age 10. A big brain challenge!' }
    ]
  };

  const PORTALS = [
    {
      id: 'koobits', name: 'KooBits', emoji: '🧮', url: 'https://www.koobits.com/',
      desc: 'Fun maths practice for primary school.', category: 'portals',
      tip: 'Log in with your school account.'
    },
    {
      id: 'myon', name: 'myON', emoji: '📚', url: 'https://www.myon.com/',
      desc: 'Read digital books from the myON library.', category: 'portals',
      tip: 'Log in with your school account.'
    },
    {
      id: 'ezhishi', name: 'eZhishi', emoji: '🈶', url: 'https://www.ezhishi.com/',
      desc: 'Chinese language practice and reading.', category: 'portals',
      tip: 'Log in with your school account.'
    },
    {
      id: 'sls', name: 'SLS – Student Learning Space', emoji: '🏫', url: 'https://vle.learning.moe.edu.sg/',
      desc: 'Singapore MOE Student Learning Space.', category: 'portals',
      tip: 'Log in with your MIMS or SLS username.'
    },
    {
      id: 'spotify', name: 'Spotify', emoji: '🎧', url: 'https://open.spotify.com/',
      desc: 'Music and stories.', category: 'music',
      tip: 'Ask a parent before you log in.'
    },
    {
      id: 'roblox', name: 'Roblox', emoji: '🎮', url: 'https://www.roblox.com/',
      desc: 'Play Roblox games. Time on Roblox counts toward the same daily limit.', category: 'roblox',
      tip: 'Ask a parent before you log in.', timed: true
    },
    {
      id: 'ytkids', name: 'YouTube Kids', emoji: '🧸', url: 'https://www.youtubekids.com/',
      desc: 'Kid-friendly videos. Time on YouTube Kids counts toward the same daily limit.', category: 'ytkids',
      tip: 'Ask a parent before you change any settings.', timed: true
    },
    {
      id: 'yt', name: 'YouTube', emoji: '📺', url: 'https://www.youtube.com/',
      desc: 'Videos and channels. Time on YouTube counts toward the same daily limit.', category: 'yt',
      tip: 'Ask a parent before you log in.', timed: true
    },
    {
      id: 'chess', name: 'Chess.com', emoji: '♟️', url: 'https://www.chess.com/',
      desc: 'Play chess and solve puzzles. Time on Chess.com counts toward the same daily limit.', category: 'chess',
      tip: 'Ask a parent before you log in.', timed: true
    },
    {
      id: 'chesskid', name: 'ChessKid', emoji: '🧩', url: 'https://www.chesskid.com/',
      desc: 'Chess for kids. Time on ChessKid counts toward the same daily limit.', category: 'chesskid',
      tip: 'Log in with your own ChessKid account.', timed: true
    }
  ];

  const TOP5 = [
    { channelId: 'scishowkids', why: 'Understanding how aeroplanes fly.' },
    { channelId: 'braincandytv', why: 'Learning about aircraft parts.' },
    { channelId: 'animagraffs', why: 'Understanding how jet engines work.' },
    { channelId: 'changiairport', why: 'Discovering how airports operate.' },
    { channelId: 'teded', why: 'Exploring the science of flight.' }
  ];

  const ACTIVITY = {
    questions: [
      'What did you learn?',
      'How does an aeroplane fly?',
      'How does a jet engine work?',
      'What happens before an aeroplane takes off?',
      'What is the most interesting thing you discovered?'
    ],
    steps: [
      'Draw an aeroplane, a jet engine or an airport.',
      'Label its parts: wings, tail, cockpit, engine, wheels.',
      'Explain what you learned in English, using your own words.'
    ]
  };

  const SITE_LABELS = {
    youtube: 'YouTube videos (embedded)',
    browse: 'Aero Academy (browsing)',
    koobits: 'KooBits',
    myon: 'myON',
    ezhishi: 'eZhishi',
    sls: 'SLS',
    spotify: 'Spotify',
    roblox: 'Roblox',
    ytkids: 'YouTube Kids',
    yt: 'YouTube',
    chess: 'Chess.com',
    chesskid: 'ChessKid'
  };

  window.APP_DATA = {
    GENRES,
    EXTRA_CATEGORIES,
    QUIZ,
    PORTALS,
    TOP5,
    ACTIVITY,
    SITE_LABELS,
    genreById(id) { return GENRES.find(g => g.id === id) || { id, name: EXTRA_CATEGORIES[id] || id, emoji: '📊', blurb: '' }; },
    categoryName(id) { const g = GENRES.find(x => x.id === id); return g ? g.name : (EXTRA_CATEGORIES[id] || id); },
    siteName(id) { return SITE_LABELS[id] || id; }
  };
})();
