const appRoot = document.getElementById('app');
const API_BASE = String(window.CAMPORA_API_BASE || '').replace(/\/$/, '');
const firebaseConfig = window.CAMPORA_FIREBASE_CONFIG;
const firebaseConfigured = Boolean(firebaseConfig?.apiKey && firebaseConfig?.projectId && firebaseConfig?.appId && !String(firebaseConfig.apiKey).includes('YOUR_'));
let firebaseService = null;
let firebaseInitError = '';
if (firebaseConfigured) {
  window.CAMPORA_FIREBASE_ENABLED = true;
  try {
    const { connectFirebase } = await import('./firebase-cloud.js');
    firebaseService = connectFirebase(firebaseConfig);
  } catch (error) {
    firebaseInitError = error?.message || 'Firebase could not initialize.';
    console.error('Campora Firebase initialization failed:', error);
  }
} else {
  window.CAMPORA_FIREBASE_ENABLED = false;
}

const iconPaths = {
  leaf: '<path d="M20 4c-8.5 0-14 4.4-14 11a5 5 0 0 0 5 5c6.6 0 9-7.5 9-16Z"/><path d="M5 20c2.5-5 6-8 11-11"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.7"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.7"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.7"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.7"/>',
  megaphone: '<path d="m3 11 18-5v12L3 13v-2Z"/><path d="M11.6 15.4 13 20H9l-1-5.7M5 13v5"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21V5.5Z"/><path d="M4 17a2 2 0 0 1 2-2h14M8 7h8M8 10h6"/>',
  utensils: '<path d="M7 3v7M4 3v4a3 3 0 0 0 6 0V3M7 10v11M16 3c-2 2-3 5-3 8h4v10M17 3v8"/>',
  sparkles: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15ZM5 2l.7 1.8L7.5 4.5l-1.8.7L5 7l-.7-1.8-1.8-.7 1.8-.7L5 2Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
  chart: '<path d="M4 19V5M4 19h17"/><path d="m7 15 3-4 3 2 5-7"/><path d="M18 6h2v2"/>',
  bolt: '<path d="m13 2-3 8h7l-6 12 1-9H6l7-11Z"/>',
  drop: '<path d="M12 3c-3 4-6.5 7.4-6.5 11a6.5 6.5 0 0 0 13 0C18.5 10.4 15 7 12 3Z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
  recycle: '<path d="m7 7 2-3h4l2 3M5 10l-2 4 2 3h4M16 17l2 3h3l2-4-2-3"/><path d="m7 7-2 3 4 1M17 7l3 1-1 4M9 17l-1 3 4 1"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15m6-12v15"/>',
  mapPin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  heart: '<path d="M20.8 8.7c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11A4.7 4.7 0 0 1 12 6.1a4.7 4.7 0 0 1 8.8 2.6Z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 8v6m3-3h-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
  mic: '<rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M9 21.5h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="m18 6-12 12M6 6l12 12"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  bookmark: '<path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z"/>',
  bookOpen: '<path d="M12 7v14M3 18V5a2 2 0 0 1 2-2h2a5 5 0 0 1 5 5 5 5 0 0 1 5-5h2a2 2 0 0 1 2 2v13h-4a5 5 0 0 0-5 3 5 5 0 0 0-5-3H3Z"/>',
  graduation: '<path d="m2 10 10-5 10 5-10 5-10-5Z"/><path d="M6 12v5c3.5 3 8.5 3 12 0v-5m4-2v6"/>',
  briefcase: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18m-11 0v2h4v-2"/>',
  gift: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8H7.5a2.5 2.5 0 1 1 2.5-2.5V8Zm0 0h4.5A2.5 2.5 0 1 0 14 5.5V8Z"/>',
  coffee: '<path d="M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8ZM17 10h2a2 2 0 0 1 0 4h-2M7 3v2m4-2v2m4-2v2"/>',
  apple: '<path d="M12 7c-2-3-6-2-7 1-2 7 2 13 5 13 1 0 1.5-.5 2-.5s1 .5 2 .5c3 0 7-6 5-13-1-3-5-4-7-1ZM12 7c0-3 2-5 5-5-1 3-2 4-5 5Z"/>',
  box: '<path d="m3 7 9-4 9 4-9 4-9-4Z"/><path d="M3 7v10l9 4 9-4V7m-9 4v10"/>',
  pin: '<path d="m16 3 5 5-4 1-4 4-1 4-2 2-1-5-5-1 2-2 4-1 4-4 2-3Z"/><path d="m3 21 6-6"/>',
  flame: '<path d="M12 22a7 7 0 0 0 7-7c0-4-3-6-3-10-2 2-3 4-3 6-3-1-3-5-3-7-3 3-6 7-6 11a8 8 0 0 0 8 7Z"/><path d="M12 22a4 4 0 0 0 4-4c0-2-1-3-2-4-.5 2-2 2-2 4a2 2 0 0 1-2-2c-1 1-2 2-2 3a4 4 0 0 0 4 3Z"/>',
  wind: '<path d="M3 8h12a3 3 0 1 0-3-3M2 12h17a3 3 0 1 1-3 3M4 16h7a3 3 0 1 1-3 3"/>',
  water: '<path d="M12 3c-3 4-6.5 7.4-6.5 11a6.5 6.5 0 0 0 13 0C18.5 10.4 15 7 12 3Z"/><path d="M8 14a4 4 0 0 0 4 4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.7-1.4-2.4 1.4-1.1a8 8 0 0 1 0-1.9l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 1.9Z"/>',
  send: '<path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/>',
  volume: '<path d="M11 5 6 9H3v6h3l5 4V5ZM15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13"/>',
  volumeOff: '<path d="M11 5 6 9H3v6h3l5 4V5ZM17 9l5 6m0-6-5 6"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sunMedium: '<circle cx="12" cy="12" r="4"/><path d="M12 2v1m0 18v1M4.93 4.93l.7.7m12.74 12.74.7.7M2 12h1m18 0h1M4.93 19.07l.7-.7M18.37 5.63l.7-.7"/>',
  circleHelp: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 4.4 1.6c-.9.9-2 1.1-2 2.9M12 17h.01"/>',
  external: '<path d="M14 3h7v7m-1-6-9 9"/><path d="M19 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6"/>',
};
const icon = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || iconPaths.sparkles}</svg>`;
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const NAV_ITEMS = [
  { id: 'overview', label: 'Home dashboard', icon: 'grid' },
  { id: 'updates', label: 'Campus updates', icon: 'megaphone' },
  { id: 'sharing', label: 'Study & reuse', icon: 'book' },
  { id: 'food', label: 'Food Rescue', icon: 'utensils' },
  { id: 'skills', label: 'SkillBridge', icon: 'sparkles' },
  { id: 'climate', label: 'CoolBlock', icon: 'sun' },
  { id: 'pulse', label: 'CampusPulse', icon: 'chart' },
];

function readPreference(key, fallback) { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } }
const state = {
  user: null,
  serverError: '',
  view: 'overview',
  authMode: 'signin',
  assistantName: readPreference('camporaAssistantWakeName', readPreference('campusCommonsWakeName', 'Jarvis')),
  voiceLocale: readPreference('camporaAssistantLanguage', 'hi-IN'),
  assistantOpen: false,
  assistantSettingsOpen: false,
  voiceOutput: true,
  listening: false,
  voiceEnabled: false,
  autoWakeEnabled: readPreference('camporaAssistantAutoWake', 'true') !== 'false',
  voicePermissionNeeded: false,
  voiceUnavailable: false,
  voiceError: '',
  speaking: false,
  awaitingCommand: false,
  lastVoiceTranscript: '',
  voiceDraft: null,
  selectedNoteId: null,
  mobileNavOpen: false,
  profileOpen: false,
  modalOpen: false,
  modalMode: 'post',
  defaultPostType: 'study',
  updateFilter: 'All updates',
  sharingFilter: 'All',
  studyDepartmentFilter: 'All departments',
  studySubjectFilter: 'All subjects',
  studyUnitFilter: 'All units',
  skillFilter: 'All opportunities',
  searchQuery: '',
  searchResults: [],
  messages: [],
  savedSkills: new Set(),
  claimedFood: new Set(),
  updates: [],
  sharingItems: [],
  foodItems: [],
  skills: [],
  locations: [],
  counts: { updates: 0, shares: 0, foodListings: 0, opportunities: 0, users: 0 },
  pulse: { metrics: {}, energy: [], labels: [], sample: false },
  weatherLocation: readPreference('camporaWeatherLocation', ''),
  weatherData: null,
  weatherLoading: false,
  weatherError: '',
};
let recognition = null;
let recognitionRestart = null;
let voiceStartTimeout = null;
let speechSequence = 0;
let weatherRequestSequence = 0;

async function apiRequest(path, options = {}) {
  if (firebaseConfigured) {
    if (firebaseService) return firebaseService.request(path, options);
    throw new Error(firebaseInitError || 'Firebase is configured but the SDK could not start.');
  }
  const headers = new Headers(options.headers || {});
  let body = options.body;
  if (body && typeof body !== 'string' && !(body instanceof FormData)) {
    body = JSON.stringify(body);
    headers.set('Content-Type', 'application/json');
  } else if (typeof body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers, body, credentials: 'include' });
  let payload = {};
  try { payload = await response.json(); } catch { payload = {}; }
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload;
}

async function refreshData() {
  const data = await apiRequest('/api/bootstrap');
  state.user = data.user;
  state.updates = data.updates || [];
  state.sharingItems = data.sharingItems || [];
  state.foodItems = data.foodItems || [];
  state.skills = data.skills || [];
  state.locations = data.locations || [];
  state.claimedFood = new Set(data.claimedFood || []);
  state.savedSkills = new Set(data.savedSkills || []);
  state.counts = data.counts || state.counts;
  state.pulse = data.pulse || state.pulse;
}

async function boot() {
  try {
    const session = await apiRequest('/api/session');
    if (session.user) {
      state.user = session.user;
      await refreshData();
    }
  } catch (error) {
    state.user = null;
    state.serverError = error.message || 'The Campora server is not responding.';
  }
  render();
  ensureAutoWake();
  if (state.serverError) toast(`Could not reach Campora’s API: ${state.serverError}`, 'error');
}

function render() {
  if (state.user) renderApp();
  else renderAuth();
}

function renderAuth() {
  const isSignup = state.authMode === 'signup';
  appRoot.innerHTML = `
    <main class="auth-page">
      <section class="auth-story" aria-label="Campora introduction">
        <div class="auth-brand"><div class="brand-mark">${icon('leaf')}</div><div><div class="brand-name">Campora</div><div class="brand-tag">Campus life, connected</div></div></div>
        <div class="auth-story-main">
          <div class="auth-kicker"><span></span> YOUR CAMPUS, CONNECTED</div>
          <h1>Good things grow when we <em>share.</em></h1>
          <p>One welcoming space for campus updates, shared study resources, food rescue, skills, and everyday climate action.</p>
          <div class="auth-feature-row">
            <span class="auth-feature">${icon('bookOpen')} Notes & reuse</span>
            <span class="auth-feature">${icon('utensils')} Food rescue</span>
            <span class="auth-feature">${icon('sparkles')} Skills & mentors</span>
            <span class="auth-feature">${icon('leaf')} Climate ready</span>
          </div>
        </div>
        <div class="auth-story-foot"><span>Built for every corner of campus</span><div class="auth-avatar-stack" aria-label="A campus community"><span>AR</span><span>MK</span><span>NS</span><span>+4k</span></div></div>
      </section>
      <section class="auth-form-side">
        <div class="auth-form-wrap">
          <div class="auth-form-brand"><div class="brand-mark">${icon('leaf')}</div><div class="brand-name">Campora</div></div>
          <div class="eyebrow"><span class="eyebrow-dot"></span> YOUR CAMPUS, YOUR SPACE</div>
          <h2>${isSignup ? 'Join your campus' : 'Welcome back'}</h2>
          <p class="auth-intro">${isSignup ? 'Create an account and start exploring your campus community.' : 'Sign in to pick up where your campus community left off.'}</p>
          <div class="auth-tabs" role="tablist" aria-label="Account options">
            <button class="auth-tab ${!isSignup ? 'active' : ''}" type="button" role="tab" aria-selected="${!isSignup}" data-action="auth-mode" data-mode="signin">Sign in</button>
            <button class="auth-tab ${isSignup ? 'active' : ''}" type="button" role="tab" aria-selected="${isSignup}" data-action="auth-mode" data-mode="signup">Create account</button>
          </div>
          <form id="auth-form" class="auth-form">
            ${isSignup ? `<div><label class="field-label" for="auth-name">Your name</label><input class="text-field" id="auth-name" name="name" placeholder="e.g. Sam Rivera" autocomplete="name" required minlength="2" /></div>` : ''}
            <div><label class="field-label" for="auth-email">Campus email</label><input class="text-field" id="auth-email" name="email" type="email" placeholder="you@college.edu" autocomplete="email" required /></div>
            <div><label class="field-label" for="auth-password">Password</label><input class="text-field" id="auth-password" name="password" type="password" placeholder="${isSignup ? 'Use at least 10 characters' : 'Enter your password'}" autocomplete="${isSignup ? 'new-password' : 'current-password'}" required minlength="10" /></div>
            ${isSignup ? `<div><label class="field-label" for="auth-role">I’m here as</label><select class="select-field" id="auth-role" name="role"><option>Student</option><option>Faculty or staff</option><option>Campus partner</option><option>Alumni</option></select></div>` : ''}
            <button class="button button-primary" type="submit">${isSignup ? 'Create account' : 'Sign in to Campora'} ${icon('arrow')}</button>
          </form>
          <div class="auth-separator">or try the prototype</div>
          <button class="auth-demo" type="button" data-action="demo-login">Explore the shared preview</button>
          ${state.serverError ? `<div class="alert-banner" role="alert" style="margin-top:14px"><span class="alert-symbol">${icon('circleHelp')}</span><div class="alert-copy"><h3 class="alert-title">${firebaseConfigured ? 'Firebase connection issue' : 'API connection issue'}</h3><p class="alert-text">${escapeHtml(state.serverError)} ${firebaseConfigured ? 'Check the Firebase web configuration and deployed Firestore rules.' : 'Start the backend with the command in README.md.'}</p></div></div>` : ''}
          <p class="auth-note">${firebaseConfigured ? 'Email and password sign-in is handled by Firebase Authentication.' : 'Passwords are salted and hashed by the local API.'} College single sign-on is not connected.</p>
          <div class="auth-security">${icon('shield')} ${firebaseConfigured ? 'Firebase Authentication · Shared Cloud Firestore' : 'Local SQLite database · Secure session cookie'}</div>
        </div>
      </section>
    </main><div class="toast-region" id="toast-region" aria-live="polite"></div>`;
}

function initials(name = '') { return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'CC'; }
function greetName() { const value = (state.user?.name || 'friend').trim().split(/\s+/)[0]; return escapeHtml(value || 'friend'); }
function renderSidebar() {
  const name = escapeHtml(state.user?.name || 'Campus member');
  const guides = state.sharingItems.filter(item => item.tags?.includes('AI-generated'));
  const subjects = new Set(guides.map(item => item.tags.find(tag => tag.startsWith('Subject:'))).filter(Boolean));
  const departments = new Set(guides.map(item => item.tags.find(tag => tag.startsWith('Department:'))).filter(Boolean));
  return `<aside class="sidebar ${state.mobileNavOpen ? 'open' : ''}" aria-label="Main navigation">
    <div class="brand-lockup"><div class="brand-mark">${icon('leaf')}</div><div><div class="brand-name">Campora</div><div class="brand-tag">Campus life, connected</div></div></div>
    <div class="campus-switcher"><div class="campus-avatar">${icon('leaf')}</div><div class="campus-meta"><div class="campus-label">Shared space</div><div class="campus-name">Your campus community</div></div></div>
    <div class="nav-section-label">Your campus</div>
    <nav class="side-nav">${NAV_ITEMS.map(item => `<button class="nav-link ${state.view === item.id ? 'active' : ''}" type="button" data-view="${item.id}" ${state.view === item.id ? 'aria-current="page"' : ''}><span class="nav-icon">${icon(item.icon)}</span><span class="nav-label">${item.label}</span>${item.count ? `<span class="nav-count">${item.count}</span>` : ''}</button>`).join('')}</nav>
    <div class="sidebar-spacer"></div>
    <div class="sidebar-library"><div class="sidebar-library-title">${icon('bookOpen')} STUDY LIBRARY</div><div class="sidebar-library-count"><strong>${guides.length}</strong><span>starter guides</span></div><p>${subjects.size} subjects <span>·</span> ${departments.size} departments</p><button type="button" data-view="sharing">Browse unit notes ${icon('arrow')}</button></div>
    <div class="sidebar-user"><div class="user-avatar">${escapeHtml(initials(name))}</div><div class="sidebar-user-copy"><div class="sidebar-user-name">${name}</div><div class="sidebar-user-role">${escapeHtml(state.user?.role || 'Campus member')}</div></div><button class="user-menu-button" type="button" aria-label="Account menu" data-action="toggle-profile">${icon('down')}</button></div>
  </aside>`;
}
function renderTopbar() {
  const name = escapeHtml(state.user?.name || 'Campus member');
  return `<header class="topbar">
    <button class="mobile-menu-button" type="button" aria-label="Open navigation" data-action="toggle-sidebar">${icon('menu')}</button>
    <div class="crumb">Campora <span aria-hidden="true">/</span> <strong>${escapeHtml(NAV_ITEMS.find(item => item.id === state.view)?.label || (state.view === 'search' ? 'Search results' : 'Campora'))}</strong></div>
    <form class="global-search" id="global-search-form" role="search">
      ${icon('search', 'search-leading')}<label class="sr-only" for="global-search-input">Search campus or ask a question</label>
      <input id="global-search-input" name="query" type="search" placeholder="Search campus or ask ${escapeHtml(state.assistantName)}..." autocomplete="off" value="${state.view === 'search' ? escapeHtml(state.searchQuery) : ''}" />
      <span class="search-hint" aria-hidden="true">Enter</span>
      <button class="search-mic ${state.listening ? 'listening' : ''}" type="button" aria-label="${state.voiceEnabled ? 'Pause hands-free listening' : `Start hands-free ${escapeHtml(state.assistantName)} assistant`}" data-action="voice-toggle">${icon('mic')}</button>
    </form>
    <div class="top-actions"><button class="icon-button notification-button" type="button" aria-label="View campus updates" data-view="updates">${icon('bell')}<span class="notif-dot"></span></button><button class="top-user" type="button" aria-label="Account menu for ${name}" data-action="toggle-profile">${escapeHtml(initials(name))}</button></div>
  </header>`;
}
function renderAssistant() {
  const messages = state.messages.length ? state.messages : [{ role: 'assistant', text: `Hi, I’m ${state.assistantName}. Say “${state.assistantName}, add my biology notes” or “${state.assistantName}, open CoolBlock”. You can change my name in settings.` }];
  const voiceStatus = state.awaitingCommand ? `I’m listening for your request after ${escapeHtml(state.assistantName)}.`
    : state.speaking ? 'Speaking a response…'
      : state.listening ? `Listening for “${escapeHtml(state.assistantName)}”.`
        : state.lastVoiceTranscript ? `I heard “${escapeHtml(state.lastVoiceTranscript)}”. Say “${escapeHtml(state.assistantName)}” to wake me.`
        : state.voiceEnabled ? 'Starting microphone…'
          : state.voiceError || (state.voicePermissionNeeded ? 'Microphone access needs attention.' : 'Hands-free starts while Campora is open');
  return `<button class="assistant-launcher" type="button" aria-label="Open voice assistant" data-action="open-assistant">${icon('sparkles')}</button>
    <section class="assistant-panel" ${state.assistantOpen ? '' : 'hidden'} aria-label="Campora voice assistant">
      <div class="assistant-header"><div class="assistant-avatar">${icon('sparkles')}</div><div class="assistant-head-copy"><div class="assistant-name">${escapeHtml(state.assistantName)} · Campus assistant</div><div class="assistant-status"><span class="online-dot"></span><span data-role="assistant-status">${voiceStatus}</span></div></div>
        <button class="assistant-head-button" type="button" aria-label="${state.voiceOutput ? 'Mute spoken responses' : 'Enable spoken responses'}" data-action="toggle-voice-output">${icon(state.voiceOutput ? 'volume' : 'volumeOff')}</button>
        <button class="assistant-head-button" type="button" aria-label="Assistant settings" data-action="assistant-settings">${icon('settings')}</button>
        <button class="assistant-head-button" type="button" aria-label="Close assistant" data-action="close-assistant">${icon('close')}</button>
      </div>
      <form class="assistant-settings" id="wake-form" ${state.assistantSettingsOpen ? '' : 'hidden'}><div><label class="field-label" for="wake-name-input">Choose your wake word</label><input class="text-field" id="wake-name-input" name="wakeName" maxlength="20" minlength="2" value="${escapeHtml(state.assistantName)}" required /></div><div><label class="field-label" for="voice-language">Voice language</label><select class="select-field" id="voice-language" name="voiceLocale"><option value="hi-IN" ${state.voiceLocale === 'hi-IN' ? 'selected' : ''}>Hindi · India</option><option value="en-IN" ${state.voiceLocale === 'en-IN' ? 'selected' : ''}>English · India</option><option value="en-US" ${state.voiceLocale === 'en-US' ? 'selected' : ''}>English · US</option></select></div><button class="button button-primary button-small" type="submit">Save</button></form>
      <div class="assistant-messages" id="assistant-messages" aria-live="polite" aria-relevant="additions">${messages.map(message => `<div class="chat-message ${message.role === 'user' ? 'user' : ''} ${message.pendingId ? 'assistant-pending' : ''}" ${message.pendingId ? `data-pending-id="${escapeHtml(message.pendingId)}"` : ''}>${escapeHtml(message.text)}</div>`).join('')}</div>
      ${state.voiceDraft ? `<div class="voice-upload-card"><div><strong>${escapeHtml(state.voiceDraft.title)}</strong><p>${escapeHtml(state.voiceDraft.requiresFile ? 'Choose your notes or resource file. It will be attached and published to the matched dashboard.' : 'I matched this to the right campus space.')}</p></div><div class="voice-upload-actions"><button class="button button-primary button-small" type="button" data-action="voice-file-picker">${state.voiceDraft.requiresFile ? 'Choose file' : 'Attach file'}</button><button class="button button-small" type="button" data-action="voice-publish-text">${state.voiceDraft.requiresFile ? 'Publish text only' : 'Publish now'}</button><button class="assistant-head-button voice-cancel" type="button" aria-label="Cancel this post" data-action="voice-cancel-draft">${icon('close')}</button></div></div>` : ''}
      <div class="assistant-suggestions"><button class="suggestion-chip" type="button" data-action="command-suggestion" data-command="Find study notes">Find study notes</button><button class="suggestion-chip" type="button" data-action="command-suggestion" data-command="Open CoolBlock">Open CoolBlock</button><button class="suggestion-chip" type="button" data-action="test-voice">Test spoken reply</button></div>
      <form class="assistant-compose" id="assistant-compose-form"><label class="sr-only" for="assistant-input">Ask the campus assistant</label><input class="text-field" id="assistant-input" name="message" placeholder="Ask, add, or search campus..." autocomplete="off" required /><button class="assistant-voice ${state.listening ? 'listening' : ''}" type="button" aria-label="${state.voiceEnabled ? 'Pause hands-free listening' : `Start hands-free ${escapeHtml(state.assistantName)} assistant`}" data-action="voice-toggle">${icon('mic')}</button><button class="assistant-send" type="submit" aria-label="Send message">${icon('send')}</button></form>
      <div class="assistant-footnote">When Campora is open, say “${escapeHtml(state.assistantName)}” and your request. Use “Test spoken reply” to check sound. Voice input may need microphone permission once.</div>
    </section>`;
}
function renderProfileMenu() {
  return `<div class="profile-menu" ${state.profileOpen ? '' : 'hidden'}><button type="button" data-action="open-assistant-settings">${icon('sparkles')} Change assistant wake name</button><button type="button" data-action="signout">${icon('user')} Sign out</button></div>`;
}

function pageHeading(eyebrow, title, description, action = '') {
  return `<div class="page-heading"><div class="page-heading-copy"><div class="eyebrow"><span class="eyebrow-dot"></span>${escapeHtml(eyebrow)}</div><h1>${title}</h1><p class="page-description">${description}</p></div>${action ? `<div class="page-actions">${action}</div>` : ''}</div>`;
}
function starterBoard(tone, iconName, eyebrow, title, description, ideas, postType, actionLabel) {
  const action = postType === 'reading' ? 'open-reading' : 'open-create';
  const typeAttr = postType === 'reading' ? '' : `data-post-type="${postType}"`;
  return `<section class="starter-board starter-${tone}"><div class="starter-board-intro"><span class="starter-board-symbol">${icon(iconName)}</span><div class="eyebrow"><span class="eyebrow-dot"></span>${escapeHtml(eyebrow)}</div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p><button class="button button-primary" type="button" data-action="${action}" ${typeAttr}>${icon('plus')} ${escapeHtml(actionLabel)}</button></div><div class="starter-board-ideas">${ideas.map((idea, index) => `<div class="starter-board-idea"><span class="starter-board-number">0${index + 1}</span><div><strong>${escapeHtml(idea[0])}</strong><p>${escapeHtml(idea[1])}</p></div></div>`).join('')}</div></section>`;
}
function metricCard(label, value, unit, note, iconName, tone = '', trend = 'up') {
  return `<div class="metric-card"><div class="metric-top"><span class="metric-label">${label}</span><span class="metric-icon ${tone}">${icon(iconName)}</span></div><div class="metric-value">${value}${unit ? ` <span class="metric-unit">${unit}</span>` : ''}</div><div class="metric-foot"><span class="${trend === 'warn' ? 'trend-warn' : 'trend-up'}">${trend === 'warn' ? '●' : '↗'} ${note.split(' · ')[0]}</span>${note.includes(' · ') ? `<span>· ${note.split(' · ').slice(1).join(' · ')}</span>` : ''}</div></div>`;
}
function miniStat(label, value, foot) { return `<div class="mini-stat"><div class="mini-stat-label">${label}</div><div class="mini-stat-value">${value}</div><div class="mini-stat-foot">${foot}</div></div>`; }
function quickAction(label, iconName, view, tone = '') { return `<button class="quick-action" type="button" data-view="${view}"><span class="metric-icon ${tone}">${icon(iconName)}</span><span class="quick-action-label">${label}</span>${icon('arrow', 'quick-action-arrow')}</button>`; }
function attachmentAction(item, label = 'Open shared resource') {
  if (window.CAMPORA_FIREBASE_ENABLED && item.fileId) return `<button class="button button-quiet button-small" type="button" data-action="download-file" data-id="${escapeHtml(item.fileId)}" data-name="${escapeHtml(item.fileName || 'campus-resource')}">${icon('external')} Open ${escapeHtml(item.fileName || 'shared file')}</button>`;
  const url = item.materialLink || item.fileUrl;
  if (url) return `<a class="button button-quiet button-small" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" ${item.fileName ? 'download' : ''}>${icon('external')} ${item.fileName ? `Open ${escapeHtml(item.fileName)}` : label}</a>`;
  return item.fileName ? `<span class="pill neutral">${icon('book')} ${escapeHtml(item.fileName)} · this session</span>` : '';
}
function updateCard(item, compact = false) {
  return `<article class="feed-card"><div class="feed-icon ${escapeHtml(item.tone || 'green')}">${icon(item.icon || 'megaphone')}</div><div class="feed-content"><div class="feed-title-row"><h3 class="feed-title">${escapeHtml(item.title)}</h3><span class="pill ${item.category === 'Event' ? 'amber' : item.category === 'Opportunity' ? 'blue' : 'neutral'}">${escapeHtml(item.category)}</span></div><p class="feed-text">${escapeHtml(item.body)}</p><div class="feed-meta"><span>${escapeHtml(item.author)}</span><span class="meta-dot"></span><span>${escapeHtml(item.time)}</span></div>${!compact ? `<div class="inline-actions"><button class="button-text" type="button" data-action="open-view" data-view="updates">${escapeHtml(item.label || 'Read update')}</button><button class="button-text" type="button" data-action="share-update" data-id="${escapeHtml(item.id)}">Share</button>${attachmentAction(item)}</div>` : ''}</div></article>`;
}
function sharingCard(item) {
  const tags = item.tags || [];
  const generated = tags.includes('AI-generated');
  const title = item.kind === 'Study notes'
    ? `<button class="note-title-button" type="button" data-action="open-note-pdf" data-id="${escapeHtml(item.id)}">${escapeHtml(item.title)}</button>`
    : `<h3 class="feed-title">${escapeHtml(item.title)}</h3>`;
  return `<article class="feed-card"><div class="feed-icon ${escapeHtml(item.tone || 'green')}">${icon(item.icon || 'book')}</div><div class="feed-content"><div class="feed-title-row">${title}<span class="pill ${item.kind === 'Study notes' ? 'blue' : item.kind === 'Textbooks' ? 'amber' : 'green'}">${escapeHtml(item.kind)}</span>${generated ? '<span class="pill starter-pill">AI guide</span>' : ''}</div><p class="feed-text">${escapeHtml(item.body)}</p>${tags.length ? `<div class="study-tags">${tags.map(tag => `<span class="pill ${tag === 'AI-generated' ? 'starter-pill' : 'neutral'}">${escapeHtml(tag)}</span>`).join('')}</div>` : ''}<div class="feed-meta"><span>${escapeHtml(item.owner)}</span><span class="meta-dot"></span><span>${escapeHtml(item.time)}</span><span class="meta-dot"></span><span>${escapeHtml(item.quantity)}</span></div><div class="inline-actions">${generated ? '<span class="pill starter-pill">Open access</span>' : `<button class="button button-quiet button-small" type="button" data-action="request-share" data-id="${escapeHtml(item.id)}">${item.kind === 'Study notes' ? 'Get study material' : 'Request item'}</button>`}${attachmentAction(item, 'See curriculum reference')}<span class="action-meta">${escapeHtml(item.location)}</span></div></div></article>`;
}
function foodCard(item) {
  const claimed = state.claimedFood.has(item.id);
  return `<article class="food-card"><div class="food-art" aria-hidden="true">${escapeHtml(item.emoji || '🥬')}</div><div><h3 class="food-title">${escapeHtml(item.title)}</h3><div class="food-detail">${escapeHtml(item.org)} · ${escapeHtml(item.body)}</div><div class="food-quantity">${escapeHtml(item.quantity)} <span style="color:#a1aca4;font-weight:400">· ${escapeHtml(item.location)}</span></div></div><div class="food-side"><span class="pill ${item.tag === 'Ready now' ? 'amber' : 'neutral'}">${escapeHtml(item.tag || 'Available')}</span><span class="action-meta">${escapeHtml(item.time)}</span><button class="button ${claimed ? 'button-quiet' : 'button-primary'} button-small" type="button" data-action="claim-food" data-id="${escapeHtml(item.id)}" aria-pressed="${claimed}">${claimed ? `${icon('check')} Claimed` : 'Claim pickup'}</button>${attachmentAction(item, 'Details')}</div></article>`;
}
function skillCard(item) {
  const saved = state.savedSkills.has(item.id);
  return `<article class="opportunity-card"><div class="opportunity-header"><div class="opportunity-brand ${escapeHtml(item.tone || '')}">${icon(item.icon || 'sparkles')}</div><div class="opportunity-main"><h3 class="opportunity-title">${escapeHtml(item.title)}</h3><div class="opportunity-org">${escapeHtml(item.org)} · ${escapeHtml(item.category)}</div></div><button class="save-button ${saved ? 'saved' : ''}" type="button" aria-label="${saved ? 'Remove saved opportunity' : 'Save opportunity'}" aria-pressed="${saved}" data-action="save-skill" data-id="${escapeHtml(item.id)}">${icon('bookmark')}</button></div><p class="opportunity-description">${escapeHtml(item.body)}</p><div class="opportunity-tags">${item.tags.map((tag, index) => `<span class="pill ${index === 0 ? '' : 'neutral'}">${escapeHtml(tag)}</span>`).join('')}</div><div class="opportunity-footer"><span class="opportunity-deadline">${icon('clock')} ${escapeHtml(item.deadline)}</span><div class="inline-actions" style="margin-top:0">${attachmentAction(item, 'Open details')}<button class="button button-quiet button-small" type="button" data-action="join-skill" data-id="${escapeHtml(item.id)}">${escapeHtml(item.action)}</button></div></div></article>`;
}
function locationRow(item) {
  return `<div class="resource-location"><span class="location-symbol">${icon(item.icon)}</span><div class="location-copy"><div class="location-name">${escapeHtml(item.title)}</div><div class="location-detail">${escapeHtml(item.detail)}</div></div><span class="location-distance">${escapeHtml(item.distance)}</span></div>`;
}
function starterNotePreview(item) {
  const tags = item.tags || [];
  const department = tags.find(tag => tag.startsWith('Department:'))?.replace('Department:', '').trim() || 'Campus study guide';
  const subject = tags.find(tag => tag.startsWith('Subject:'))?.replace('Subject:', '').trim() || 'Study notes';
  const unit = tags.find(tag => tag.startsWith('Unit:'))?.replace('Unit:', '').trim() || '';
  return `<button class="featured-note-row" type="button" data-action="open-note-pdf" data-id="${escapeHtml(item.id)}" aria-label="Open topic-wise PDF for ${escapeHtml(subject)}: ${escapeHtml(item.title)}"><span class="featured-note-icon">${icon('bookOpen')}</span><span class="featured-note-copy"><small>${escapeHtml(department)} <span>·</span> ${escapeHtml(unit)}</small><strong>${escapeHtml(subject)}</strong><span>${escapeHtml(item.title)}</span></span>${icon('arrow', 'featured-note-arrow')}</button>`;
}
function pdfText(value) {
  const replacements = { 'λ': 'lambda', 'Σ': 'Sigma', 'μ': 'mu', 'µ': 'mu', 'θ': 'theta', '×': ' x ', '−': '-', '–': '-', '—': '-', '’': "'", '‘': "'", '“': '"', '”': '"', '·': ' - ', '½': '1/2', '→': ' -> ', '≤': '<=', '≥': '>=', '′': "'", '°': ' degrees' };
  return String(value || '').replace(/[λΣμµθ×−–—’‘“”·½→≤≥′°]/g, character => replacements[character]).normalize('NFKD').replace(/[^\x20-\x7E]/g, '');
}
function pdfLiteral(value) { return pdfText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/[\r\n]/g, ' '); }
function pdfWrap(value, limit = 94) {
  const words = pdfText(value).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  words.forEach(word => {
    if (line && `${line} ${word}`.length > limit) { lines.push(line); line = word; }
    else line = line ? `${line} ${word}` : word;
  });
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}
function pdfTopicTitle(sentence, fallback) {
  const verb = /\b(?:is|are|was|were|means?|measures?|stores?|describes?|shows?|includes?|affects?|depends?|uses?|follows?|gives?|produces?|creates?|forms?|occurs?|transfers?|moves?|states?|contains?|links?|records?|requires?|reduces?|increases?|provides?|determines?|keeps?|helps?|connects?|captures?|supports?|begins?|starts?|ends?|remains?|becomes?|represents?|indicates?|applies?|combines?|choose|check|draw|record|classify|compare|identify|solve|sketch|predict|trace|align|adapt|keep|use|apply|select|test|mark|name|write|calculate|explain|distinguish|consider|account|depend|vary|can|should)\b/i.exec(sentence);
  const prefix = verb ? sentence.slice(0, verb.index) : sentence.split(/[,;:]/, 1)[0];
  const words = prefix.match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*/g) || [];
  while (words.length && ['a', 'an', 'the', 'for', 'when', 'while', 'if'].includes(words[0].toLowerCase())) words.shift();
  if (!words.length) return fallback;
  return words.slice(0, 6).map(word => word.length <= 3 && word === word.toUpperCase() ? word : word[0].toUpperCase() + word.slice(1)).join(' ');
}
function makeSubjectNotesPdf(subject, department, chapters) {
  const pages = [];
  let commands = [];
  let y = 0;
  const textLine = (value, x, baseline, size = 10, bold = false, color = [0.16, 0.23, 0.20]) => {
    const font = bold ? 'F2' : 'F1';
    commands.push(`${color[0].toFixed(2)} ${color[1].toFixed(2)} ${color[2].toFixed(2)} rg BT /${font} ${size} Tf 1 0 0 1 ${x} ${baseline} Tm (${pdfLiteral(value)}) Tj ET`);
  };
  const rule = baseline => commands.push(`0.82 0.87 0.83 RG 0.7 w 48 ${baseline} m 547 ${baseline} l S`);
  const newPage = first => {
    commands = [];
    pages.push(commands);
    if (first) {
      textLine('CAMPORA STUDY LIBRARY', 48, 800, 9, true, [0.18, 0.42, 0.34]);
      textLine(subject, 48, 770, 22, true, [0.12, 0.22, 0.18]);
      textLine(department, 48, 749, 10, false, [0.37, 0.44, 0.40]);
      rule(733); y = 710;
    } else {
      textLine('CAMPORA STUDY LIBRARY', 48, 806, 8, true, [0.18, 0.42, 0.34]);
      textLine(subject, 48, 788, 9, false, [0.37, 0.44, 0.40]);
      rule(776); y = 750;
    }
  };
  newPage(true);
  pdfWrap("AI-created starter notes organized by unit and topic. Use your institution's official syllabus to confirm coverage and unit order.", 96).forEach(line => { textLine(line, 48, y, 9, false, [0.37, 0.44, 0.40]); y -= 14; });
  y -= 14;
  chapters.forEach((chapter, chapterIndex) => {
    if (y < 105) newPage(false);
    textLine(chapter.unit || `Topic set ${chapterIndex + 1}`, 48, y, 15, true, [0.13, 0.38, 0.30]);
    y -= 22;
    let body = String(chapter.body || '').trim();
    const practiceMatch = /\bPractice:\s*/i.exec(body);
    const practice = practiceMatch ? body.slice(practiceMatch.index + practiceMatch[0].length).trim() : '';
    if (practiceMatch) body = body.slice(0, practiceMatch.index).trim();
    const topics = body.split(/(?<=[.!?])\s+(?=[A-Z0-9])|;\s*/).map(text => text.trim()).filter(Boolean);
    const seenTitles = new Map();
    topics.forEach((topic, topicIndex) => {
      let title = pdfText(pdfTopicTitle(topic, `Topic ${topicIndex + 1}`));
      const count = (seenTitles.get(title) || 0) + 1;
      seenTitles.set(title, count);
      if (count > 1) title += ` (${count})`;
      if (y < 92) newPage(false);
      textLine(title, 54, y, 11, true, [0.18, 0.42, 0.34]); y -= 16;
      pdfWrap(topic).forEach(line => { if (y < 70) newPage(false); textLine(line, 54, y, 9); y -= 13; });
      y -= 5;
    });
    if (practice) {
      if (y < 92) newPage(false);
      textLine('Practice', 54, y, 11, true, [0.70, 0.38, 0.12]); y -= 16;
      pdfWrap(practice).forEach(line => { if (y < 70) newPage(false); textLine(line, 54, y, 9); y -= 13; });
    }
    y -= 22;
  });
  const totalPages = pages.length;
  pages.forEach((page, index) => {
    page.push('0.82 0.87 0.83 RG 0.7 w 48 56 m 547 56 l S');
    page.push('0.43 0.49 0.45 rg BT /F1 8 Tf 1 0 0 1 48 39 Tm (Campora AI study aid - confirm against your official syllabus) Tj ET');
    page.push(`0.43 0.49 0.45 rg BT /F1 8 Tf 1 0 0 1 512 39 Tm (Page ${index + 1} of ${totalPages}) Tj ET`);
  });
  const pageIds = pages.map((_, index) => 6 + 2 * index);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  pages.forEach((page, index) => {
    const stream = `${page.join('\n')}\n`;
    const streamId = 5 + 2 * index;
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>`);
  });
  let output = '%PDF-1.4\n% Campora\n';
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(output.length); output += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xrefOffset = output.length;
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([output], { type: 'application/pdf' });
}
function openNotePdf(noteId) {
  const selected = state.sharingItems.find(item => item.id === noteId && item.kind === 'Study notes');
  if (!selected) { toast('This study note is no longer available.', 'error'); return; }
  const tags = selected.tags || [];
  const subject = tags.find(tag => tag.startsWith('Subject:'))?.slice('Subject:'.length).trim() || selected.title.replace(/\s+notes?$/i, '').trim() || selected.title;
  const related = tags.some(tag => tag.startsWith('Subject:'))
    ? state.sharingItems.filter(item => item.kind === 'Study notes' && item.tags?.includes(`Subject: ${subject}`))
    : [selected];
  const department = related.flatMap(item => item.tags || []).find(tag => tag.startsWith('Department:'))?.slice('Department:'.length).trim() || 'General studies';
  const chapters = related.map(item => ({
    unit: item.tags?.find(tag => tag.startsWith('Unit:'))?.slice('Unit:'.length).trim() || item.title,
    body: item.body,
  })).sort((a, b) => {
    const unitNumber = value => Number(/\bUnit\s*(\d+)\b/i.exec(value)?.[1] || 999);
    return unitNumber(a.unit) - unitNumber(b.unit) || a.unit.localeCompare(b.unit);
  });
  const pdfUrl = URL.createObjectURL(makeSubjectNotesPdf(subject, department, chapters));
  const link = document.createElement('a');
  link.href = pdfUrl;
  link.target = '_blank';
  link.rel = 'noopener';
  link.setAttribute('aria-label', `Open ${subject} study notes as a PDF`);
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 60_000);
}
function bars(values, labels, tone = '') {
  return `<div class="bar-chart" role="img" aria-label="Bar chart showing daily campus resource use"><div class="sr-only">Daily values: ${values.map((value, i) => `${labels[i]} ${value}`).join(', ')}</div>${values.map((value, i) => `<div class="bar-item"><span class="bar-value">${value}</span><span class="bar-fill ${tone}" style="--bar-height:${Math.max(12, Math.min(100, value))}%;--delay:${i * .06}s"></span><span class="bar-label">${labels[i]}</span></div>`).join('')}</div>`;
}

function overviewPage() {
  const name = greetName();
  const sections = [
    ['updates', 'Campus updates', 'megaphone', 'Notices, events, and campus news', 'update', 'coral'],
    ['sharing', 'Study & reuse', 'bookOpen', 'Notes, books, and reusable supplies', 'study', 'lime'],
    ['food', 'Food Rescue', 'utensils', 'Share good food before it goes to waste', 'food', 'orange'],
    ['skills', 'SkillBridge', 'graduation', 'Mentors, courses, and opportunities', 'skill', 'violet'],
    ['climate', 'CoolBlock', 'sun', 'Verified heat and water support', 'update', 'sky'],
    ['pulse', 'CampusPulse', 'chart', 'Real campus energy and waste readings', 'reading', 'teal'],
  ];
  const counts = { updates: state.counts.updates, sharing: state.counts.shares, food: state.counts.foodListings, skills: state.counts.opportunities, climate: state.locations.length, pulse: state.pulse.energy?.length || 0 };
  const aiNotes = state.sharingItems.filter(item => item.tags?.includes('AI-generated'));
  const departments = new Set();
  const subjects = new Set();
  const starterNotesByDepartment = new Map();
  aiNotes.forEach(item => {
    const department = item.tags.find(tag => tag.startsWith('Department:')) || 'General studies';
    const subject = item.tags.find(tag => tag.startsWith('Subject:')) || '';
    departments.add(department);
    if (subject) subjects.add(subject);
    if (!starterNotesByDepartment.has(department)) starterNotesByDepartment.set(department, item);
  });
  const starterNotes = [...starterNotesByDepartment.values()].slice(0, 3);
  const recentShares = state.sharingItems.filter(item => !item.tags?.includes('AI-generated')).slice(0, 1);
  const recent = [...state.updates.slice(0, 2), ...recentShares];
  return `<div class="view-content">
    <section class="dashboard-hero"><div class="dashboard-hero-copy"><div class="hero-kicker"><span class="hero-pulse"></span> YOUR CAMPUS, CONNECTED</div><h1>Good morning, ${name}.<br /><em>Let good things grow.</em></h1><p>Share what you know. Find what you need. Make campus life a little lighter for everyone.</p><div class="hero-actions"><button class="button hero-button-primary" type="button" data-action="open-assistant-voice">${icon('mic')} Talk to ${escapeHtml(state.assistantName)}</button><button class="button hero-button-quiet" type="button" data-action="open-create" data-post-type="study">${icon('plus')} Share a note</button></div></div><div class="hero-orbit" aria-hidden="true"><div class="hero-orbit-ring ring-one"></div><div class="hero-orbit-ring ring-two"></div><div class="hero-stat"><strong>${aiNotes.length}</strong><span>starter study<br />guides</span></div><span class="hero-spark spark-one">✳</span><span class="hero-spark spark-two">✦</span>${icon('leaf', 'hero-leaf')}</div></section>
    <section class="library-snapshot" aria-label="Study library overview"><div class="snapshot-item"><strong>${aiNotes.length}</strong><span>unit-wise guides</span></div><div class="snapshot-item"><strong>${subjects.size}</strong><span>subjects</span></div><div class="snapshot-item"><strong>${departments.size}</strong><span>departments</span></div><div class="snapshot-note">${icon('users')} <span>Member posts are visible across the shared campus community.</span></div></section>
    <section class="space-directory"><div class="editorial-heading"><div><div class="eyebrow"><span class="eyebrow-dot"></span> SIX WAYS TO TAKE PART</div><h2>Explore your campus</h2><p>Pick a space and jump straight in.</p></div><span class="editorial-side-note">One community · many ways to help</span></div><div class="space-link-grid">${sections.map(([view, title, iconName, hint, type, tone]) => `<div class="space-link space-${tone}"><button class="space-link-open" type="button" data-view="${view}" aria-label="Open ${title}"><span class="space-link-icon">${icon(iconName)}</span><span class="space-link-copy"><strong>${title}</strong><small>${escapeHtml(hint)}</small></span><span class="space-link-meta">${counts[view] ? `${counts[view]} shared` : (view === 'sharing' ? 'Browse guides' : 'Start here')}</span>${icon('arrow', 'space-link-arrow')}</button><button class="space-link-add" type="button" data-action="${type === 'reading' ? 'open-reading' : 'open-create'}" ${type !== 'reading' ? `data-post-type="${type}"` : ''} aria-label="Add to ${title}">${icon('plus')}</button></div>`).join('')}</div></section>
    ${starterNotes.length ? `<section class="featured-notes"><div class="editorial-heading notes-heading"><div><div class="eyebrow"><span class="eyebrow-dot"></span> A GOOD PLACE TO START</div><h2>Study notes, ready to explore</h2><p>${subjects.size} subjects across ${departments.size} departments · two unit guides per subject.</p></div><button class="button-text" type="button" data-view="sharing">Browse all ${aiNotes.length} guides ${icon('arrow')}</button></div><div class="featured-note-list">${starterNotes.map(starterNotePreview).join('')}</div><p class="study-curriculum-note">Original AI-written starter notes; check your college syllabus for its exact unit order.</p></section>` : ''}
    ${recent.length ? `<section class="surface surface-pad recent-shares"><div class="section-heading"><div><h2>Recently shared</h2><p class="subtle">The newest member posts from the shared campus feed.</p></div></div><div class="feed-list">${state.updates.slice(0, 2).map(item => updateCard(item, true)).join('')}${recentShares.map(item => sharingCard(item)).join('')}</div></section>` : ''}
  </div>`;
}

function updatesPage() {
  const filters = ['All updates', 'Announcement', 'Event', 'Opportunity', 'Notice'];
  const visible = state.updateFilter === 'All updates' ? state.updates : state.updates.filter(item => item.category === state.updateFilter);
  const feed = visible.length ? `<section class="feed-list" aria-label="Campus updates">${visible.map(item => updateCard(item)).join('')}</section>` : state.updates.length
    ? `<div class="plain-empty">No updates in this category yet.</div>`
    : starterBoard('coral', 'megaphone', 'THE COMMUNITY NOTICEBOARD', 'Make the first update useful.', 'This shared space is ready for notices and events from your campus community.', [['Notice', 'A room change, service update, or deadline.'], ['Event', 'A club meetup, workshop, or campus activity.'], ['Opportunity', 'A volunteer request or a call for collaborators.']], 'update', 'Write an update');
  return `<div class="view-content">${pageHeading('CAMPUS COMMUNITY', 'What’s happening', 'Useful updates, events, and opportunities shared by your campus community.', `<button class="button button-primary" type="button" data-action="open-create" data-post-type="update">${icon('plus')} Share an update</button>`)}
    ${state.updates.length ? `<div class="filter-row" role="group" aria-label="Filter campus updates">${filters.map(filter => `<button class="filter-chip ${state.updateFilter === filter ? 'active' : ''}" type="button" data-action="update-filter" data-filter="${escapeHtml(filter)}" aria-pressed="${state.updateFilter === filter}">${escapeHtml(filter)}</button>`).join('')}</div>` : ''}
    ${feed}
  </div>`;
}

function sharingPage() {
  const filters = ['All', 'Study notes', 'Textbooks', 'Supplies', 'Equipment'];
  const noteItems = state.sharingItems.filter(item => item.kind === 'Study notes');
  const tagValue = (item, prefix) => (item.tags || []).find(tag => tag.startsWith(`${prefix}:`))?.slice(prefix.length + 1).trim() || '';
  const optionsFor = prefix => [...new Set(noteItems.filter(item => {
    if (prefix !== 'Department' && state.studyDepartmentFilter !== 'All departments' && tagValue(item, 'Department') !== state.studyDepartmentFilter) return false;
    if (prefix !== 'Subject' && state.studySubjectFilter !== 'All subjects' && tagValue(item, 'Subject') !== state.studySubjectFilter) return false;
    if (prefix !== 'Unit' && state.studyUnitFilter !== 'All units' && tagValue(item, 'Unit') !== state.studyUnitFilter) return false;
    return true;
  }).map(item => tagValue(item, prefix)).filter(Boolean))].sort();
  const departments = optionsFor('Department');
  const subjects = optionsFor('Subject');
  const units = optionsFor('Unit');
  const visible = state.sharingItems.filter(item => {
    if (state.sharingFilter !== 'All' && item.kind !== state.sharingFilter) return false;
    if (item.kind !== 'Study notes') return true;
    return (!state.studyDepartmentFilter || state.studyDepartmentFilter === 'All departments' || tagValue(item, 'Department') === state.studyDepartmentFilter)
      && (!state.studySubjectFilter || state.studySubjectFilter === 'All subjects' || tagValue(item, 'Subject') === state.studySubjectFilter)
      && (!state.studyUnitFilter || state.studyUnitFilter === 'All units' || tagValue(item, 'Unit') === state.studyUnitFilter);
  });
  const selectOptions = (label, values, selected) => `<option value="${label}" ${selected === label ? 'selected' : ''}>${label}</option>${values.map(value => `<option value="${escapeHtml(value)}" ${selected === value ? 'selected' : ''}>${escapeHtml(value)}</option>`).join('')}`;
  return `<div class="view-content">${pageHeading('SHARE WHAT YOU KNOW', 'Study & reuse', 'Pass notes, books, and useful materials from one student to another. Free things find a second life here.', `<button class="button button-primary" type="button" data-action="open-create" data-post-type="study">${icon('plus')} Share a resource</button>`)}
    ${noteItems.some(item => item.tags?.includes('AI-generated')) ? `<div class="study-guide-note"><span class="study-guide-icon">${icon('sparkles')}</span><p><strong>AI-created starter notes</strong> are grouped by department, subject, and unit. This is a broad starter library, not a complete course pack; compare unit order with your college syllabus.</p></div>` : ''}
    ${state.sharingItems.length ? `<div class="filter-row" role="group" aria-label="Filter shared resources">${filters.map(filter => `<button class="filter-chip ${state.sharingFilter === filter ? 'active' : ''}" type="button" data-action="sharing-filter" data-filter="${escapeHtml(filter)}" aria-pressed="${state.sharingFilter === filter}">${escapeHtml(filter)}</button>`).join('')}</div>` : ''}
    ${noteItems.length && (state.sharingFilter === 'All' || state.sharingFilter === 'Study notes') ? `<div class="study-filter-row" role="group" aria-label="Filter notes by department, subject, and unit"><label><span class="sr-only">Department</span><select class="select-field" id="study-department-filter">${selectOptions('All departments', departments, state.studyDepartmentFilter)}</select></label><label><span class="sr-only">Subject</span><select class="select-field" id="study-subject-filter">${selectOptions('All subjects', subjects, state.studySubjectFilter)}</select></label><label><span class="sr-only">Unit</span><select class="select-field" id="study-unit-filter">${selectOptions('All units', units, state.studyUnitFilter)}</select></label></div>` : ''}
    <section class="feed-list" aria-label="Study and reuse listings">${visible.length ? visible.map(sharingCard).join('') : `<div class="surface empty-state"><span class="empty-state-icon">${icon('bookOpen')}</span><h2>No resources match those filters</h2><p>Try a different department, subject, or unit.</p><button class="button button-quiet" type="button" data-action="clear-study-filters">Clear filters</button></div>`}</section>
  </div>`;
}

function foodPage() {
  const foodMetric = state.pulse.metrics?.food_rescued;
  return `<div class="view-content">${pageHeading('FOOD, SHARED IN TIME', 'Food Rescue', 'Help good food reach students and community groups before it goes to waste.', `<button class="button button-primary" type="button" data-action="open-create" data-post-type="food">${icon('plus')} Offer surplus food</button>`)}
    ${state.foodItems.length || state.claimedFood.size || foodMetric ? `<section class="stats-strip" style="margin-bottom:15px">${foodMetric ? miniStat('Food rescued', `${foodMetric.display} ${foodMetric.unit}`, 'Latest reported reading') : ''}${miniStat('Available listings', String(state.counts.foodListings || 0), 'Ready for pickup')}${miniStat('Your pickup claims', String(state.claimedFood.size), 'Across this account')}</section>` : ''}
    ${state.foodItems.length ? `<div class="dashboard-grid equal"><section class="surface surface-pad"><div class="section-heading"><div><h2>Available for pickup</h2><p class="subtle">Check the pickup time before claiming</p></div><span class="pill green">${state.foodItems.length} listings</span></div><div class="opportunity-list">${state.foodItems.map(foodCard).join('')}</div></section>
      <aside class="dashboard-stack"><section class="surface surface-pad"><div class="section-heading"><div><h2>How rescue works</h2><p class="subtle">A simple handoff keeps food useful</p></div>${icon('heart')}</div><div class="action-list"><div class="action-item"><span class="action-symbol">${icon('plus')}</span><div class="action-copy"><div class="action-title">1. A partner posts surplus</div><div class="action-meta">Include portions, pickup place, and a safe collection window.</div></div></div><div class="action-item"><span class="action-symbol">${icon('users')}</span><div class="action-copy"><div class="action-title">2. A student or group claims it</div><div class="action-meta">Claim only what you can collect and share responsibly.</div></div></div><div class="action-item"><span class="action-symbol">${icon('check')}</span><div class="action-copy"><div class="action-title">3. Confirm the pickup</div><div class="action-meta">Meet at the listed point before the pickup deadline.</div></div></div></div></section>
      <section class="insight-box"><p><strong>Food safety:</strong> Add allergen details, storage guidance, and a safe collection window when you post food.</p></section></aside>
    </div>` : starterBoard('orange', 'utensils', 'FOOD RESCUE PLAYBOOK', 'Help good food find a table.', 'No pickup is listed yet. A clear offer makes it easier for a student group to collect food safely.', [['Say what is available', 'Name the food and the number of portions or packs.'], ['Add safety details', 'List allergens and any storage or expiry guidance.'], ['Set a pickup window', 'Choose a place and a time people can realistically make.']], 'food', 'Offer surplus food')}
  </div>`;
}

function skillsPage() {
  const filters = ['All opportunities', 'Free courses', 'Mentors', 'Scholarships', 'Jobs'];
  const visible = state.skillFilter === 'All opportunities' ? state.skills : state.skills.filter(item => item.category === state.skillFilter);
  return `<div class="view-content">${pageHeading('YOUR NEXT STEP STARTS HERE', 'SkillBridge', 'Find free learning, welcoming mentors, scholarships, and work opportunities in one place.', `<button class="button" type="button" data-action="open-create" data-post-type="skill">${icon('plus')} Share an opportunity</button>`)}
    ${state.skills.length ? `<div class="filter-row" role="group" aria-label="Filter opportunities">${filters.map(filter => `<button class="filter-chip ${state.skillFilter === filter ? 'active' : ''}" type="button" data-action="skill-filter" data-filter="${escapeHtml(filter)}" aria-pressed="${state.skillFilter === filter}">${escapeHtml(filter)}</button>`).join('')}</div><section class="opportunity-list" aria-label="Skills, mentors, scholarships, and jobs">${visible.length ? visible.map(skillCard).join('') : `<div class="plain-empty">No matches in this category.</div>`}</section>` : starterBoard('violet', 'graduation', 'SKILLS & OPPORTUNITIES', 'Pass a good opportunity forward.', 'Share opportunities that are free or clearly explain their cost, eligibility, and next step.', [['Peer mentoring', 'Offer a subject study group or a short mentoring session.'], ['Free courses', 'Share the provider, course level, and enrollment link.'], ['Scholarships and work', 'Include eligibility, deadline, and an official source.']], 'skill', 'Share an opportunity')}
  </div>`;
}

function climatePage() {
  const weather = state.weatherData;
  const current = weather?.current;
  const daily = weather?.daily || [];
  const form = `<section class="weather-search-surface"><form id="weather-location-form"><label class="field-label" for="weather-location-input">Choose a location</label><div class="weather-search-row"><input class="text-field" id="weather-location-input" name="location" type="search" value="${escapeHtml(state.weatherLocation)}" placeholder="City, region, or country" minlength="2" maxlength="120" required /><button class="button button-primary" type="submit" ${state.weatherLoading ? 'disabled' : ''}>${state.weatherLoading ? 'Loading forecast…' : `${icon('search')} Get forecast`}</button></div><p class="form-help">Enter a city or add a region and country to narrow the match, for example “Pune, Maharashtra, India”.</p></form></section>`;
  const error = state.weatherError ? `<div class="weather-error" role="alert"><span>${escapeHtml(state.weatherError)}</span>${state.weatherLocation ? `<button class="button button-quiet button-small" type="button" data-action="weather-retry">Try again</button>` : ''}</div>` : '';
  const currentPanel = current ? `<section class="weather-current-card"><div class="weather-now-copy"><div class="weather-eyebrow"><span class="eyebrow-dot"></span> CURRENT WEATHER</div><h2>${escapeHtml(weather.location.label)}</h2><p class="weather-condition"><span class="weather-emoji" aria-hidden="true">${weatherEmoji(current.weatherCode, current.isDay)}</span>${escapeHtml(weatherDescription(current.weatherCode))}</p><p class="weather-updated">${current.time ? `Local time · ${escapeHtml(current.time.replace('T', ' '))}${weather.location.timezone ? ` · ${escapeHtml(weather.location.timezone)}` : ''}` : 'Latest available conditions'}</p></div><div class="weather-temperature">${Math.round(Number(current.temperature))}<span>${escapeHtml(current.temperatureUnit || '°C')}</span><small>Feels like ${Math.round(Number(current.feelsLike))}${escapeHtml(current.temperatureUnit || '°C')}</small></div></section>
    <section class="weather-facts" aria-label="Current weather details"><div class="weather-fact"><span>Humidity</span><strong>${weatherValue(current.humidity, '%')}</strong></div><div class="weather-fact"><span>Wind</span><strong>${weatherValue(current.windSpeed, ` ${current.windSpeedUnit || 'km/h'}`)}</strong></div><div class="weather-fact"><span>Precipitation</span><strong>${weatherValue(current.precipitation, ' mm')}</strong></div></section>
    <section class="weather-forecast-section"><div class="section-heading"><div><h2>5-day forecast</h2><p class="subtle">Daily conditions and temperature range for this location.</p></div></div><div class="weather-forecast-grid">${daily.map(day => `<article class="weather-day"><span class="weather-day-date">${escapeHtml(weatherDate(day.date))}</span><span class="weather-emoji weather-day-emoji" aria-hidden="true">${weatherEmoji(day.weatherCode, true)}</span><strong>${escapeHtml(weatherDescription(day.weatherCode))}</strong><div class="weather-day-temps"><span>${Math.round(Number(day.temperatureMax))}°</span><span>${Math.round(Number(day.temperatureMin))}°</span></div><span class="weather-rain">${icon('drop')} ${weatherValue(day.precipitationProbability, '%')} rain chance</span></article>`).join('')}</div></section>
    <p class="weather-attribution">Forecast data by <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo.com</a>. Forecasts are estimates and may change.</p>` : `<section class="weather-empty"><span class="weather-empty-icon">🌦️</span><h2>${state.weatherLoading ? 'Finding the forecast…' : 'Weather for your chosen place'}</h2><p>${state.weatherLoading ? 'Looking up current conditions and the five-day outlook.' : 'Enter a city above to see its current temperature, conditions, and five-day forecast.'}</p></section>`;
  return `<div class="view-content">${pageHeading('LOCAL WEATHER', 'CoolBlock', 'Current conditions and a five-day forecast for the location you choose.', '')}<div class="weather-dashboard">${form}${error}${currentPanel}</div></div>`;
}

function weatherValue(value, unit = '') {
  return value === null || value === undefined || value === '' ? '—' : `${escapeHtml(value)}${escapeHtml(unit)}`;
}
function weatherDescription(code) {
  const descriptions = { 0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Dense drizzle', 56: 'Light freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Light freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Light rain showers', 81: 'Rain showers', 82: 'Heavy rain showers', 85: 'Light snow showers', 86: 'Snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Heavy thunderstorm with hail' };
  return descriptions[Number(code)] || 'Weather conditions available';
}
function weatherEmoji(code, isDay = true) {
  const icons = { 0: isDay ? '☀️' : '🌙', 1: isDay ? '🌤️' : '☁️', 2: '⛅', 3: '☁️', 45: '🌫️', 48: '🌫️', 51: '🌦️', 53: '🌦️', 55: '🌧️', 56: '🌧️', 57: '🌧️', 61: '🌧️', 63: '🌧️', 65: '🌧️', 66: '🌧️', 67: '🌧️', 71: '🌨️', 73: '🌨️', 75: '❄️', 77: '🌨️', 80: '🌦️', 81: '🌧️', 82: '🌧️', 85: '🌨️', 86: '❄️', 95: '⛈️', 96: '⛈️', 99: '⛈️' };
  return icons[Number(code)] || '🌡️';
}
function weatherDate(value) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
}
async function loadWeatherForecast(location) {
  const query = String(location || '').trim();
  if (query.length < 2) return;
  const requestId = ++weatherRequestSequence;
  state.weatherLoading = true;
  state.weatherError = '';
  if (state.view === 'climate') renderApp();
  try {
    const data = await apiRequest(`/api/weather?location=${encodeURIComponent(query)}`);
    if (requestId !== weatherRequestSequence) return;
    state.weatherData = data;
    state.weatherLocation = query;
    try { localStorage.setItem('camporaWeatherLocation', query); } catch { /* Keep the location in memory for this session. */ }
  } catch (error) {
    if (requestId !== weatherRequestSequence) return;
    state.weatherError = error.message || 'Could not load the weather forecast.';
  } finally {
    if (requestId === weatherRequestSequence) {
      state.weatherLoading = false;
      if (state.view === 'climate') renderApp();
    }
  }
}

function pulsePage() {
  const resource = state.pulse.metrics || {};
  const metrics = [['energy', 'Energy use', 'bolt', 'amber'], ['water_saved', 'Water saved', 'drop', 'blue'], ['waste_diverted', 'Waste diverted', 'recycle', ''], ['reusables', 'Reusable items', 'coffee', 'rose'], ['food_rescued', 'Food rescued', 'utensils', 'amber']];
  const hasReadings = Object.keys(resource).length > 0 || (state.pulse.energy || []).length > 0;
  const metricCards = metrics.map(([key, label, iconName, tone]) => resource[key]
    ? metricCard(label, resource[key].display, resource[key].unit, `Reported · ${resource[key].source || 'campus member'}`, iconName, tone)
    : '').join('');
  const energyChart = state.pulse.energy?.length
    ? `<section class="surface surface-pad"><div class="section-heading"><div><h2>Reported energy readings</h2><p class="subtle">Recent member-submitted values.</p></div><span class="pill neutral">kWh</span></div><div class="bar-chart-wrap">${bars(state.pulse.energy, state.pulse.labels || [])}</div></section>`
    : '';
  const emptyState = starterBoard('teal', 'chart', 'MEASURE WHAT MATTERS', 'Give the dashboard its first real reading.', 'CampusPulse builds a record from readings people can verify. Add a value with its unit and date; no totals are guessed.', [['Energy', 'Electricity use in kWh from a meter or bill.'], ['Water and waste', 'Record the unit and how the value was measured.'], ['Reuse and food', 'Count reusable items or food rescued, with a clear period.']], 'reading', 'Record a reading');
  return `<div class="view-content">${pageHeading('A LIGHTER CAMPUS FOOTPRINT', 'CampusPulse', 'Record verified energy, water, waste, and reuse readings for your campus.', `<button class="button button-primary" type="button" data-action="open-reading">${icon('chart')} Record a reading</button>`)}
    ${hasReadings ? `<section class="metric-grid" aria-label="Resource metrics">${metricCards}</section>${energyChart}` : emptyState}
  </div>`;
}

function searchPage() {
  const results = state.searchResults || [];
  return `<div class="view-content">${pageHeading('CAMPUS-WIDE SEARCH', `Results for “${escapeHtml(state.searchQuery)}”`, 'Search notes, food pickups, campus updates, mentors, scholarships, and more.', '')}
    ${results.length ? `<section class="feed-list" aria-label="Search results">${results.map(result => `<article class="feed-card"><div class="feed-icon ${escapeHtml(result.tone || 'green')}">${icon(result.icon || 'search')}</div><div class="feed-content"><div class="feed-title-row"><h3 class="feed-title">${escapeHtml(result.title)}</h3><span class="pill neutral">${escapeHtml(result.type)}</span></div><p class="feed-text">${escapeHtml(result.body)}</p><div class="feed-meta"><span>${escapeHtml(result.meta || '')}</span></div><div class="inline-actions"><button class="button button-quiet button-small" type="button" data-view="${escapeHtml(result.view)}">Open ${escapeHtml(result.type)}</button></div></div></article>`).join('')}</section>` : `<section class="surface empty-state"><span class="empty-state-icon">${icon('search')}</span>No close matches yet. Try a course name, “study notes”, “food pickup”, “mentor”, or “cooling space”.</section>`}
  </div>`;
}

function renderView() {
  switch (state.view) {
    case 'updates': return updatesPage();
    case 'sharing': return sharingPage();
    case 'food': return foodPage();
    case 'skills': return skillsPage();
    case 'climate': return climatePage();
    case 'pulse': return pulsePage();
    case 'search': return searchPage();
    default: return overviewPage();
  }
}

function renderModal() {
  if (!state.modalOpen) return '<div class="modal-backdrop" hidden></div>';
  if (state.modalMode === 'note') {
    const note = state.sharingItems.find(item => item.id === state.selectedNoteId);
    if (!note) return '<div class="modal-backdrop" hidden></div>';
    const tags = note.tags || [];
    const department = tags.find(tag => tag.startsWith('Department:'))?.slice('Department:'.length).trim() || 'Campus study guide';
    const subject = tags.find(tag => tag.startsWith('Subject:'))?.slice('Subject:'.length).trim() || note.kind || 'Study notes';
    const unit = tags.find(tag => tag.startsWith('Unit:'))?.slice('Unit:'.length).trim() || '';
    const paragraphs = String(note.body || '').split(/\n{2,}/).filter(Boolean);
    return `<div class="modal-backdrop note-backdrop" role="presentation"><section class="modal note-detail-modal" role="dialog" aria-modal="true" aria-labelledby="note-detail-title"><div class="modal-head"><div><div class="eyebrow">${escapeHtml(department)}${unit ? ` · ${escapeHtml(unit)}` : ''}</div><h2 id="note-detail-title">${escapeHtml(note.title)}</h2><p>${escapeHtml(subject)}${unit ? ` · ${escapeHtml(unit)}` : ''}</p></div><button class="modal-close" type="button" aria-label="Close notes" data-action="close-modal">${icon('close')}</button></div><div class="note-detail-content"><div class="note-detail-badges"><span class="pill blue">${escapeHtml(subject)}</span>${unit ? `<span class="pill neutral">${escapeHtml(unit)}</span>` : ''}${tags.includes('AI-generated') ? '<span class="pill starter-pill">AI-created study aid</span>' : ''}</div><div class="note-detail-body">${paragraphs.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join('')}</div>${attachmentAction(note, 'Open attached study resource') ? `<div class="note-detail-attachment">${attachmentAction(note, 'Open attached study resource')}</div>` : ''}<div class="note-detail-footer"><span>${escapeHtml(note.owner)} · ${escapeHtml(note.time)}</span><button class="button button-quiet button-small" type="button" data-action="close-modal">Back to study notes</button></div></div></section></div>`;
  }
  if (state.modalMode === 'reading') return `<div class="modal-backdrop" role="presentation"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><div><h2 id="modal-title">Record a resource reading</h2><p>Add a campus reading to the shared database. Use a verified source where possible.</p></div><button class="modal-close" type="button" aria-label="Close form" data-action="close-modal">${icon('close')}</button></div><form class="modal-form" id="reading-form"><div class="form-field"><label class="field-label" for="reading-metric">Resource metric</label><select class="select-field" id="reading-metric" name="metric"><option value="energy">Energy use · kWh</option><option value="water_saved">Water saved · liters</option><option value="waste_diverted">Waste diverted · percent</option><option value="reusables">Reusable containers · items</option><option value="food_rescued">Food rescued · kilograms</option></select></div><div class="form-row"><div class="form-field"><label class="field-label" for="reading-value">Reading</label><input class="text-field" id="reading-value" name="value" type="number" min="0" step="0.001" required /></div><div class="form-field"><label class="field-label" for="reading-label">Date label</label><input class="text-field" id="reading-label" name="label" maxlength="30" placeholder="e.g. Mon or Nov 26" /></div></div><p class="form-help">This reading will replace the dashboard’s latest value for its metric. Entries are attributed to your Campora profile.</p><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Cancel</button><button class="button button-primary" type="submit">${icon('check')} Save reading</button></div></form></section></div>`;
  const titleMap = { study: 'Share study material or useful items', food: 'Offer surplus food', update: 'Share a campus update', skill: 'Share an opportunity' };
  const categoryChoices = {
    study: [['Study notes', 'Study notes'], ['Textbooks', 'Textbooks'], ['Supplies', 'Supplies'], ['Equipment', 'Equipment']],
    food: [['Prepared meals', 'Prepared meals'], ['Bakery', 'Bakery'], ['Produce', 'Produce'], ['Other food', 'Other']],
    update: [['Announcement', 'Announcement'], ['Event', 'Event'], ['Notice', 'Notice'], ['Opportunity', 'Opportunity']],
    skill: [['Free courses', 'Free courses'], ['Mentors', 'Mentors'], ['Scholarships', 'Scholarships'], ['Jobs', 'Jobs']],
  }[state.defaultPostType] || [['Study notes', 'Study notes']];
  const categoryLabel = { study: 'Resource type', food: 'Food type', update: 'Update type', skill: 'Opportunity type' }[state.defaultPostType] || 'Category';
  return `<div class="modal-backdrop" role="presentation"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><div><h2 id="modal-title">${titleMap[state.defaultPostType] || 'Share with campus'}</h2><p>Help another person find something useful. New posts are saved to Campora’s database.</p></div><button class="modal-close" type="button" aria-label="Close form" data-action="close-modal">${icon('close')}</button></div>
    <form class="modal-form" id="post-form"><div class="form-field"><label class="field-label" for="post-type">What are you sharing?</label><select class="select-field" id="post-type" name="type"><option value="study" ${state.defaultPostType === 'study' ? 'selected' : ''}>Study material or reusable item</option><option value="food" ${state.defaultPostType === 'food' ? 'selected' : ''}>Surplus food</option><option value="update" ${state.defaultPostType === 'update' ? 'selected' : ''}>Campus update or event</option><option value="skill" ${state.defaultPostType === 'skill' ? 'selected' : ''}>Skill, mentor, or opportunity</option></select></div>
    <div class="form-field"><label class="field-label" id="post-category-label" for="post-category">${categoryLabel}</label><select class="select-field" id="post-category" name="category">${categoryChoices.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></div>
    <div class="form-field"><label class="field-label" for="post-title">Title</label><input class="text-field" id="post-title" name="title" placeholder="Give it a clear, helpful title" required maxlength="90" /></div>
    <div class="form-field"><label class="field-label" for="post-body">Details</label><textarea class="textarea-field" id="post-body" name="body" placeholder="What should another student know?" required maxlength="420"></textarea></div>
    <div class="study-metadata" id="study-metadata" ${state.defaultPostType === 'study' ? '' : 'hidden'}><div class="form-field"><label class="field-label" for="post-department">Department</label><input class="text-field" id="post-department" name="department" placeholder="e.g. Life Sciences" maxlength="80" /></div><div class="form-field"><label class="field-label" for="post-subject">Subject</label><input class="text-field" id="post-subject" name="subject" placeholder="e.g. Cell Biology" maxlength="100" /></div><div class="form-field"><label class="field-label" for="post-unit">Unit</label><input class="text-field" id="post-unit" name="unit" placeholder="e.g. Unit 2 · Cell cycle" maxlength="100" /></div></div>
    <div class="form-row"><div class="form-field"><label class="field-label" for="post-quantity">Quantity or format</label><input class="text-field" id="post-quantity" name="quantity" placeholder="e.g. 1 copy, 8 meals, free course" /></div><div class="form-field"><label class="field-label" for="post-location">Pickup place</label><input class="text-field" id="post-location" name="location" placeholder="e.g. Student center or online" /></div></div>
    <div class="form-field"><label class="field-label" for="post-file">Attach notes or a resource (optional)</label><input class="text-field file-input" id="post-file" name="file" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.jpg,.jpeg,.png" /><p class="form-help">Or share a public link</p><input class="text-field" id="post-link" name="link" type="url" placeholder="https://..." /></div>
    <p class="form-help">${window.CAMPORA_FIREBASE_ENABLED ? 'Small attachments up to 450 KB are stored in Firestore so the project can stay on Firebase’s free plan. For larger files, add a public link. Avoid private information.' : 'Uploaded files are stored by the local server and can be downloaded by signed-in members. Avoid private information and follow campus safety guidance.'}</p><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Cancel</button><button class="button button-primary" type="submit">${icon('plus')} Publish to campus</button></div></form></section></div>`;
}
function renderApp() {
  appRoot.innerHTML = `<div class="app-shell">${renderSidebar()}<div class="main-column">${renderTopbar()}${renderVoiceSetupBanner()}<main class="content-wrap" id="main-content">${renderView()}</main></div></div><div class="mobile-scrim ${state.mobileNavOpen ? 'open' : ''}" data-action="close-sidebar"></div>${renderProfileMenu()}${renderAssistant()}<div class="toast-region" id="toast-region" aria-live="polite"></div>${renderModal()}`;
  syncVoiceButtons();
}

function renderVoiceSetupBanner() {
  if (!state.voicePermissionNeeded && !state.voiceError) return '';
  const content = state.voiceError || (state.voiceUnavailable
    ? 'Voice recognition is unavailable in this browser. Try a supported browser such as Chrome or Edge.'
    : `Allow microphone access once so ${escapeHtml(state.assistantName)} can listen while Campora is open.`);
  const canRetry = state.voicePermissionNeeded && !state.voiceUnavailable;
  return `<aside class="voice-setup-banner" role="alert"><span class="voice-setup-icon">${icon(state.voiceUnavailable ? 'circleHelp' : 'mic')}</span><p>${content}</p>${canRetry ? '<button class="button button-primary button-small" type="button" data-action="voice-enable">Enable or retry microphone</button>' : ''}<button class="voice-setup-dismiss" type="button" aria-label="Dismiss voice notice" data-action="voice-dismiss">${icon('close')}</button></aside>`;
}

function toast(message, tone = 'success') {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const item = document.createElement('div');
  item.className = `toast ${tone === 'error' ? 'error' : ''}`;
  item.innerHTML = `${icon(tone === 'error' ? 'circleHelp' : 'check')}<span>${escapeHtml(message)}</span>`;
  region.append(item);
  window.setTimeout(() => item.remove(), 4200);
}
function setView(view) {
  state.view = view;
  state.mobileNavOpen = false;
  state.profileOpen = false;
  renderApp();
  if (view === 'climate' && state.weatherLocation && !state.weatherData && !state.weatherLoading && !state.weatherError) {
    loadWeatherForecast(state.weatherLocation);
  }
  window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
async function renderSearch(query, existingResults = null) {
  state.searchQuery = query.trim();
  try {
    if (existingResults) state.searchResults = existingResults;
    else {
      const result = await apiRequest(`/api/search?q=${encodeURIComponent(state.searchQuery)}`);
      state.searchResults = result.results || [];
    }
    setView('search');
  } catch (error) {
    toast(error.message || 'Search is unavailable right now.', 'error');
  }
}

const routeAliases = {
  overview: ['home', 'overview', 'home dashboard', 'main dashboard'],
  updates: ['campus updates', 'campus updates dashboard', 'campus bulletin', 'updates', 'news', 'events', 'announcements'],
  sharing: ['study and reuse', 'study reuse', 'study and rescue', 'study notes dashboard', 'study dashboard', 'study library', 'notes', 'books', 'textbooks', 'study material', 'sharing', 'reuse'],
  food: ['food rescue', 'food rescue dashboard', 'foodloop', 'food loop', 'surplus food', 'food pickup', 'food'],
  skills: ['skillbridge', 'skill bridge', 'skill builder', 'skill builder bridge', 'skills dashboard', 'mentor', 'mentors', 'scholarship', 'scholarships', 'free courses', 'jobs', 'opportunities'],
  climate: ['coolblock', 'cool blocks', 'cool block', 'goal block', 'cold block', 'coolblock dashboard', 'cool block dashboard', 'climate dashboard', 'climate readiness', 'climate', 'heat', 'cooling', 'refill points', 'cool spaces'],
  pulse: ['campuspulse', 'campuspulse dashboard', 'campus pulse', 'campus pulse dashboard', 'resource dashboard', 'energy dashboard', 'energy', 'water use', 'waste dashboard'],
};
function routeFromCommand(text) {
  const normalized = text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [view, aliases] of Object.entries(routeAliases)) {
    if (aliases.some(alias => normalized === alias || normalized.includes(alias))) return view;
  }
  return null;
}
function interpretCommand(text) {
  const query = text.trim();
  const lower = query.toLowerCase();
  if (/\b(help|what can you do|commands)\b/.test(lower)) return { kind: 'reply', text: `I can open any campus dashboard, or search notes, events, food pickups, mentors, courses, scholarships, jobs, and climate resources. Say “Hey ${state.assistantName}, open CampusPulse” or “find biology notes”.` };
  const route = routeFromCommand(query);
  const hasSearchIntent = /\b(search|find|look for|locate|match me|show matching)\b/.test(lower);
  const hasNavigationIntent = /\b(open|switch|go|take me|navigate|change|show|display|view|bring up|dashboard|section|page|tab)\b/.test(lower);
  if (route && !hasSearchIntent && (hasNavigationIntent || Object.values(routeAliases).some(aliases => aliases.some(alias => lower.trim() === alias)))) {
    return { kind: 'navigate', view: route, text: `Opening ${NAV_ITEMS.find(item => item.id === route)?.label || 'Campora'}.` };
  }
  const cleaned = query.replace(/^(please\s+)?(can you\s+)?(search for|search|find|look for|locate|show matching|show me)\s+/i, '').trim();
  return { kind: 'search', query: cleaned || query, text: '' };
}
function appendMessage(role, text, pendingId = '') {
  state.messages.push({ role, text, ...(pendingId ? { pendingId } : {}) });
  if (state.messages.length > 24) state.messages = state.messages.slice(-24);
  const messages = document.getElementById('assistant-messages');
  if (messages) {
    const node = document.createElement('div');
    node.className = `chat-message ${role === 'user' ? 'user' : ''} ${pendingId ? 'assistant-pending' : ''}`;
    if (pendingId) node.dataset.pendingId = pendingId;
    node.textContent = text;
    messages.append(node);
    messages.scrollTop = messages.scrollHeight;
  }
}
function replacePendingMessage(pendingId, text) {
  const index = state.messages.findIndex(message => message.pendingId === pendingId);
  if (index >= 0) state.messages[index] = { role: 'assistant', text };
  const node = document.querySelector(`[data-pending-id="${pendingId}"]`);
  if (node) {
    node.textContent = text;
    node.classList.remove('assistant-pending');
    node.removeAttribute('data-pending-id');
  } else if (index < 0) appendMessage('assistant', text);
}
function searchLoadedCampusData(query) {
  const records = [];
  for (const item of state.updates) records.push({ title: item.title, body: item.body, type: 'Campus update', meta: item.category, icon: item.icon || 'megaphone', tone: item.tone || 'green', view: 'updates', corpus: `${item.title} ${item.body} ${item.category}` });
  for (const item of state.sharingItems) records.push({ title: item.title, body: item.body, type: item.kind, meta: item.tags?.join(' · ') || item.owner, icon: item.icon || 'book', tone: item.tone || 'green', view: 'sharing', corpus: `${item.title} ${item.body} ${item.kind} ${(item.tags || []).join(' ')}` });
  for (const item of state.foodItems) records.push({ title: item.title, body: `${item.body} ${item.quantity || ''} · ${item.location || ''}`, type: 'Food pickup', meta: item.org || item.time, icon: 'utensils', tone: 'amber', view: 'food', corpus: `${item.title} ${item.body} ${item.quantity || ''} ${item.org || ''} ${item.location || ''} food meals` });
  for (const item of state.skills) records.push({ title: item.title, body: item.body, type: item.category || 'SkillBridge', meta: item.org || item.deadline, icon: item.icon || 'sparkles', tone: item.tone || 'blue', view: 'skills', corpus: `${item.title} ${item.body} ${item.org || ''} ${item.category || ''} ${(item.tags || []).join(' ')}` });
  for (const item of state.locations) records.push({ title: item.title, body: item.detail, type: 'Climate resource', meta: item.distance, icon: item.icon || 'sun', tone: 'green', view: 'climate', corpus: `${item.title} ${item.detail} cooling heat climate shade water refill` });
  records.push({ title: 'CampusPulse resource dashboard', body: 'Open the dashboard for campus energy, water, and waste readings.', type: 'CampusPulse', meta: 'Energy · Water · Waste', icon: 'chart', tone: 'blue', view: 'pulse', corpus: 'energy water waste resources meter campus pulse electricity sustainability' });
  records.push({ title: 'CoolBlock climate dashboard', body: 'Open heat notices, cooling spaces, refill points, and check-ins.', type: 'CoolBlock', meta: 'Climate readiness', icon: 'sun', tone: 'amber', view: 'climate', corpus: 'climate heat alert coolblock cooling hot weather' });
  const stopWords = new Set(['the', 'and', 'for', 'with', 'can', 'you', 'find', 'show', 'open', 'near', 'campus', 'please', 'to', 'a', 'an', 'in', 'on', 'of', 'my', 'some', 'where', 'what', 'is', 'are', 'hey', 'notes', 'note', 'material']);
  const words = String(query).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(word => word.length > 1 && !stopWords.has(word));
  if (!words.length) return [];
  return records.map(record => ({ ...record, score: words.reduce((score, word) => score + (record.corpus.toLocaleLowerCase().includes(word) ? 1 : 0), 0) }))
    .filter(record => record.score > 0)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, 20)
    .map(({ corpus, ...record }) => record);
}
function speak(text) {
  if (!state.voiceOutput) return;
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
    state.voiceError = 'This browser cannot play spoken replies. Open Campora in Chrome or Edge and enable sound.';
    renderApp();
    return;
  }
  const sequence = ++speechSequence;
  const synthesis = window.speechSynthesis;
  state.speaking = true;
  window.clearTimeout(recognitionRestart);
  try { recognition?.abort(); } catch { /* It may already have stopped. */ }
  synthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const hasHindi = /[\u0900-\u097f]/.test(text);
  const requestedLocale = hasHindi ? 'hi-IN' : (state.voiceLocale === 'hi-IN' ? 'en-IN' : state.voiceLocale);
  const voices = synthesis.getVoices();
  utterance.voice = voices.find(voice => voice.lang.toLowerCase() === requestedLocale.toLowerCase())
    || voices.find(voice => voice.lang.toLowerCase().startsWith(requestedLocale.slice(0, 2).toLowerCase()))
    || voices.find(voice => voice.lang.toLowerCase().startsWith('en-'))
    || null;
  utterance.rate = 0.96;
  utterance.lang = requestedLocale;
  const finish = () => {
    if (sequence !== speechSequence) return;
    state.speaking = false;
    if (state.voiceEnabled) scheduleRecognitionRestart(450);
  };
  utterance.onstart = () => {
    const status = document.querySelector('[data-role="assistant-status"]');
    if (status) status.textContent = 'Speaking a response…';
  };
  utterance.onend = finish;
  utterance.onerror = event => {
    if (sequence !== speechSequence) return;
    state.voiceError = event.error === 'not-allowed'
      ? 'Your browser blocked spoken audio. Click “Test spoken reply” once, then try Jarvis again.'
      : `The browser could not play the spoken reply${event.error ? ` (${event.error})` : ''}.`;
    finish();
    renderApp();
  };
  try { synthesis.speak(utterance); } catch { finish(); }
}
async function publishVoiceDraft(draft, file = null, fromVoice = false) {
  const endpoints = { study: '/api/sharing', food: '/api/food', update: '/api/updates', skill: '/api/skills' };
  try {
    const data = new FormData();
    for (const key of ['category', 'title', 'body', 'quantity', 'location']) data.append(key, String(draft[key] || ''));
    const tags = draft.tags || [];
    const tag = prefix => tags.find(value => value.startsWith(prefix))?.slice(prefix.length).trim() || '';
    data.append('department', tag('Department:'));
    data.append('subject', tag('Subject:'));
    data.append('unit', tag('Unit:'));
    if (file) data.append('file', file);
    const result = await apiRequest(endpoints[draft.type], { method: 'POST', body: data });
    await refreshData();
    state.voiceDraft = null;
    state.view = result.view || draft.view;
    const response = `Added “${draft.title}” to ${draft.type === 'study' ? 'Study & reuse' : draft.type === 'food' ? 'Food Rescue' : draft.type === 'skill' ? 'SkillBridge' : 'Campus updates'}.`;
    state.messages.push({ role: 'assistant', text: response });
    if (state.messages.length > 24) state.messages = state.messages.slice(-24);
    renderApp();
    toast(file ? 'Your file and post are now uploaded.' : 'Your voice post is now saved.');
    if (fromVoice) speak(response);
  } catch (error) {
    const response = `I couldn’t publish that: ${error.message || 'please try again.'}`;
    appendMessage('assistant', response);
    if (fromVoice) speak(response);
  }
}
async function publishVoiceReading(reading, fromVoice = false) {
  try {
    const result = await apiRequest('/api/pulse/readings', { method: 'POST', body: reading });
    await refreshData();
    state.view = 'pulse';
    const response = result.message || 'I added that reading to CampusPulse.';
    appendMessage('assistant', response);
    renderApp();
    toast(response);
    if (fromVoice) speak(response);
  } catch (error) {
    const response = `I couldn’t save that reading: ${error.message || 'please try again.'}`;
    appendMessage('assistant', response);
    if (fromVoice) speak(response);
  }
}
async function sendAssistantMessage(text, fromVoice = false) {
  const cleaned = text.trim();
  if (!cleaned) return;
  state.assistantOpen = true;
  appendMessage('user', cleaned);
  const localRoute = interpretCommand(cleaned);
  if (localRoute.kind === 'navigate') {
    appendMessage('assistant', localRoute.text);
    setView(localRoute.view);
    if (fromVoice) speak(localRoute.text);
    return;
  }
  if (localRoute.kind === 'reply') {
    appendMessage('assistant', localRoute.text);
    if (fromVoice) speak(localRoute.text);
    return;
  }
  const pendingId = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  appendMessage('assistant', 'Checking the campus library…', pendingId);
  const controller = new AbortController();
  const requestTimeout = window.setTimeout(() => controller.abort(), 9000);
  try {
    const result = await apiRequest('/api/assistant', { method: 'POST', body: { message: cleaned }, signal: controller.signal });
    if (result.action === 'navigate') {
      replacePendingMessage(pendingId, result.message || 'Opening the requested dashboard.');
      if (fromVoice) speak(result.message);
      setView(result.view);
    } else if (result.action === 'search') {
      await renderSearch(result.query || cleaned, result.results || []);
      replacePendingMessage(pendingId, result.message || 'I opened the matching campus results.');
      if (fromVoice) speak(result.message);
    } else if (result.action === 'create_content') {
      state.voiceDraft = result;
      replacePendingMessage(pendingId, result.message || 'I matched that with the right campus space.');
      if (result.requiresFile) renderApp();
      else await publishVoiceDraft(result, null, fromVoice);
      if (result.requiresFile && fromVoice) speak(result.message);
    } else if (result.action === 'record_reading') {
      replacePendingMessage(pendingId, result.message || 'Saving the CampusPulse reading…');
      await publishVoiceReading({ metric: result.metric, value: result.value, label: result.label }, fromVoice);
    } else {
      const response = result.message || 'I can search campus resources or open a dashboard.';
      replacePendingMessage(pendingId, response);
      if (fromVoice) speak(response);
    }
  } catch (error) {
    const matches = searchLoadedCampusData(localRoute.query || cleaned);
    if (matches.length) {
      await renderSearch(localRoute.query || cleaned, matches);
      const response = `The assistant service is taking too long, so I searched the campus items already loaded here and found ${matches.length} matches.`;
      replacePendingMessage(pendingId, response);
      if (fromVoice) speak(response);
    } else {
      const response = 'I can still open dashboards, but the assistant service is not responding and I could not find a match in the items already loaded here.';
      replacePendingMessage(pendingId, response);
      if (fromVoice) speak(response);
    }
  } finally {
    window.clearTimeout(requestTimeout);
  }
}

function setVoiceUI(listening) {
  state.listening = listening;
  document.querySelectorAll('.search-mic, .assistant-voice').forEach(button => {
    button.classList.toggle('listening', listening);
    button.setAttribute('aria-label', state.voiceEnabled ? 'Pause hands-free listening' : `Start hands-free ${state.assistantName} assistant`);
  });
  const status = document.querySelector('[data-role="assistant-status"]');
  if (status) status.textContent = listening ? (state.awaitingCommand ? 'Go ahead, I’m listening for your command.' : `Listening for “${state.assistantName}”.`) : (state.voiceEnabled ? 'Reconnecting to the microphone…' : state.voiceError || 'Hands-free starts while Campora is open');
}
function stopVoice() {
  state.voiceEnabled = false;
  state.listening = false;
  state.speaking = false;
  speechSequence += 1;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  state.awaitingCommand = false;
  window.clearTimeout(recognitionRestart);
  window.clearTimeout(voiceStartTimeout);
  if (recognition) {
    try { recognition.stop(); } catch { /* It may already have stopped. */ }
  }
  setVoiceUI(false);
}
function persistAutoWake(enabled) {
  state.autoWakeEnabled = enabled;
  try { localStorage.setItem('camporaAssistantAutoWake', String(enabled)); } catch { /* The preference still applies for this session. */ }
}
function ensureAutoWake() {
  if (state.user && state.autoWakeEnabled && !state.voiceEnabled) startVoice(true);
}
function scheduleRecognitionRestart(delay = 300) {
  window.clearTimeout(recognitionRestart);
  if (!state.voiceEnabled || state.speaking || !recognition) return;
  recognitionRestart = window.setTimeout(() => {
    if (!state.voiceEnabled || state.speaking) return;
    try {
      recognition.start();
      armVoiceStartTimeout();
    } catch { scheduleRecognitionRestart(600); /* The recognizer may still be transitioning. */ }
  }, delay);
}
function armVoiceStartTimeout() {
  window.clearTimeout(voiceStartTimeout);
  voiceStartTimeout = window.setTimeout(() => {
    if (!state.voiceEnabled || state.listening || state.speaking) return;
    state.voiceEnabled = false;
    state.voicePermissionNeeded = true;
    state.voiceError = 'The microphone did not start. Allow microphone access for Campora, then retry.';
    renderApp();
  }, 5000);
}
function wakeWordPattern(transcript, wakeName) {
  const aliases = [wakeName];
  if (wakeName.trim().toLocaleLowerCase() === 'jarvis') aliases.push('jar vis', 'जार्विस', 'जर्विस', 'जारविस', 'जरविस', 'जैर्विस', 'जर्वीस', 'जार्वीस', 'जर्वस', 'जार्वस');
  for (const alias of aliases) {
    const escaped = alias.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!escaped) continue;
    const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:(?:hey|हे|हाय)[\\s,]*)?${escaped}(?=$|[^\\p{L}\\p{N}])[,.:;!?\\s-]*`, 'iu');
    const match = pattern.exec(transcript);
    if (match) return { pattern, match };
  }
  return null;
}
function startVoice(automatic = false) {
  const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!automatic) state.assistantOpen = true;
  if (!SpeechRecognitionAPI) {
    state.voicePermissionNeeded = true;
    state.voiceUnavailable = true;
    state.voiceError = '';
    state.voiceEnabled = false;
    state.listening = false;
    renderApp();
    if (!automatic) toast('Voice recognition is not available in this browser. You can still type a search or command.', 'error');
    return;
  }
  if (state.voiceEnabled) return;
  if (!automatic) persistAutoWake(true);
  state.voicePermissionNeeded = false;
  state.voiceUnavailable = false;
  state.voiceError = '';
  state.listening = false;
  state.voiceEnabled = true;
  state.awaitingCommand = false;
  renderApp();
  recognition = new SpeechRecognitionAPI();
  recognition.lang = state.voiceLocale;
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = 3;
  recognition.onstart = () => {
    state.voicePermissionNeeded = false;
    state.voiceUnavailable = false;
    state.voiceError = '';
    setVoiceUI(false);
    const status = document.querySelector('[data-role="assistant-status"]');
    if (status) status.textContent = 'Connecting to the microphone…';
  };
  recognition.onaudiostart = () => {
    window.clearTimeout(voiceStartTimeout);
    setVoiceUI(true);
    if (!automatic) speak('I am listening.');
  };
  recognition.onresult = event => {
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      if (!event.results[i].isFinal) continue;
      const wake = state.assistantName.trim() || 'Jarvis';
      const alternatives = Array.from({ length: event.results[i].length }, (_, index) => event.results[i][index].transcript.trim()).filter(Boolean);
      const detected = alternatives.map(transcript => ({ transcript, wake: wakeWordPattern(transcript, wake) })).find(item => item.wake);
      const transcript = detected?.transcript || alternatives[0] || '';
      const heardWake = Boolean(detected);
      if (!heardWake && !state.awaitingCommand) {
        state.lastVoiceTranscript = transcript;
        const status = document.querySelector('[data-role="assistant-status"]');
        if (status && transcript) status.textContent = `I heard “${transcript}”. Say “${wake}” to wake me.`;
        continue;
      }
      state.lastVoiceTranscript = '';
      const command = heardWake ? transcript.replace(detected.wake.pattern, ' ').replace(/^[^\p{L}\p{N}]+/u, '').trim() : transcript;
      state.assistantOpen = true;
      if (heardWake) renderApp();
      if (!command) {
        state.awaitingCommand = true;
        const status = document.querySelector('[data-role="assistant-status"]');
        const greeting = 'I am listening.';
        if (status) status.textContent = `I’m listening for your request. · ${wake} is here.`;
        state.messages.push({ role: 'assistant', text: greeting });
        if (state.messages.length > 24) state.messages = state.messages.slice(-24);
        const messages = document.getElementById('assistant-messages');
        if (messages) {
          const node = document.createElement('div');
          node.className = 'chat-message';
          node.textContent = greeting;
          messages.append(node);
          messages.scrollTop = messages.scrollHeight;
        }
        speak(greeting);
        continue;
      }
      state.awaitingCommand = false;
      sendAssistantMessage(command, true);
    }
  };
  recognition.onerror = event => {
    setVoiceUI(false);
    const fatalErrors = ['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported'];
    if (fatalErrors.includes(event.error)) {
      state.voiceEnabled = false;
      state.listening = false;
      state.voicePermissionNeeded = true;
      state.voiceUnavailable = false;
      state.voiceError = event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Allow microphone access for this site, then choose “Enable or retry microphone”.'
        : event.error === 'audio-capture'
          ? 'The microphone is unavailable or already in use. Check your browser and system microphone settings.'
          : event.error === 'network'
            ? 'The browser speech service could not connect. Check your internet connection and retry.'
            : `The browser does not support speech recognition in ${state.voiceLocale}. Choose another voice language in settings.`;
      window.clearTimeout(voiceStartTimeout);
      renderApp();
      if (!automatic) toast(state.voiceError, 'error');
    } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
      state.voiceError = `Voice recognition stopped${event.error ? ` (${event.error})` : ''}. Try enabling hands-free again.`;
      if (!automatic) toast(state.voiceError, 'error');
    }
  };
  recognition.onend = () => {
    setVoiceUI(false);
    if (state.voiceEnabled && !state.speaking) scheduleRecognitionRestart(300);
  };
  try { recognition.start(); armVoiceStartTimeout(); }
  catch {
    state.voiceEnabled = false;
    state.listening = false;
    state.voicePermissionNeeded = true;
    state.voiceError = 'Could not start the microphone. Allow access and retry.';
    renderApp();
    if (!automatic) toast(state.voiceError, 'error');
  }
}
function toggleVoiceListening() {
  if (state.voiceEnabled) {
    persistAutoWake(false);
    stopVoice();
    renderApp();
    toast('Hands-free listening paused.');
  } else {
    state.voicePermissionNeeded = false;
    startVoice(false);
  }
}
function syncVoiceButtons() {
  document.querySelectorAll('.search-mic, .assistant-voice').forEach(button => button.classList.toggle('listening', state.listening));
}

function chooseVoiceFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.pdf,.doc,.docx,.ppt,.pptx,.txt,.jpg,.jpeg,.png';
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file || !state.voiceDraft) return;
    const maximum = window.CAMPORA_FIREBASE_ENABLED ? 450000 : 10 * 1024 * 1024;
    if (file.size > maximum) { toast(window.CAMPORA_FIREBASE_ENABLED ? 'For the free Firestore setup, choose a file no larger than 450 KB or share a public link.' : 'Please choose a file smaller than 10 MB.', 'error'); return; }
    publishVoiceDraft(state.voiceDraft, file, false);
  };
  input.click();
}

function openCreate(type) {
  const inferred = type || ({ sharing: 'study', food: 'food', updates: 'update', skills: 'skill', pulse: 'update' }[state.view] || 'study');
  state.defaultPostType = inferred;
  state.modalMode = 'post';
  state.modalOpen = true;
  renderApp();
  window.setTimeout(() => document.getElementById('post-title')?.focus(), 40);
}
function openReading() {
  state.modalMode = 'reading';
  state.modalOpen = true;
  renderApp();
  window.setTimeout(() => document.getElementById('reading-value')?.focus(), 40);
}
function updatePostCategory(type) {
  const choices = {
    study: [['Study notes', 'Study notes'], ['Textbooks', 'Textbooks'], ['Supplies', 'Supplies'], ['Equipment', 'Equipment']],
    food: [['Prepared meals', 'Prepared meals'], ['Bakery', 'Bakery'], ['Produce', 'Produce'], ['Other', 'Other food']],
    update: [['Announcement', 'Announcement'], ['Event', 'Event'], ['Notice', 'Notice'], ['Opportunity', 'Opportunity']],
    skill: [['Free courses', 'Free courses'], ['Mentors', 'Mentors'], ['Scholarships', 'Scholarships'], ['Jobs', 'Jobs']],
  };
  const labels = { study: 'Resource type', food: 'Food type', update: 'Update type', skill: 'Opportunity type' };
  const select = document.getElementById('post-category');
  const label = document.getElementById('post-category-label');
  if (!select || !label) return;
  select.innerHTML = (choices[type] || choices.study).map(([value, text]) => `<option value="${value}">${text}</option>`).join('');
  label.textContent = labels[type] || 'Category';
  const studyMetadata = document.getElementById('study-metadata');
  if (studyMetadata) studyMetadata.hidden = type !== 'study';
}
async function addReading(form) {
  try {
    const values = Object.fromEntries(new FormData(form).entries());
    const result = await apiRequest('/api/pulse/readings', { method: 'POST', body: values });
    await refreshData();
    state.modalOpen = false;
    state.modalMode = 'post';
    state.view = 'pulse';
    renderApp();
    toast(result.message || 'Resource reading saved.');
  } catch (error) { toast(error.message || 'Could not save this reading.', 'error'); }
}
async function addPost(form) {
  const values = new FormData(form);
  const type = String(values.get('type') || 'study');
  const file = values.get('file');
  const maximum = window.CAMPORA_FIREBASE_ENABLED ? 450000 : 10 * 1024 * 1024;
  if (file?.size > maximum) { toast(window.CAMPORA_FIREBASE_ENABLED ? 'For the free Firestore setup, choose a file no larger than 450 KB or share a public link.' : 'Please choose a file smaller than 10 MB.', 'error'); return; }
  const endpoint = { study: '/api/sharing', food: '/api/food', update: '/api/updates', skill: '/api/skills' }[type] || '/api/sharing';
  try {
    const result = await apiRequest(endpoint, { method: 'POST', body: values });
    await refreshData();
    state.modalOpen = false;
    state.view = result.view || ({ study: 'sharing', food: 'food', update: 'updates', skill: 'skills' }[type]);
    renderApp();
    toast('Your post is now saved in Campora.');
  } catch (error) {
    toast(error.message || 'Could not publish your post.', 'error');
  }
}

async function downloadCloudFile(id, filename) {
  try {
    const result = await apiRequest(`/api/files/${encodeURIComponent(id)}`);
    const file = result.file || {};
    const binary = atob(file.base64 || '');
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    const blobUrl = URL.createObjectURL(new Blob([bytes], { type: file.mimeType || 'application/octet-stream' }));
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = file.fileName || filename || 'campus-resource';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
  } catch (error) { toast(error.message || 'Could not open that attachment.', 'error'); }
}

appRoot.addEventListener('click', async event => {
  const target = event.target.closest('[data-action], [data-view]');
  if (!target) return;
  if (target.hasAttribute('data-view')) { setView(target.dataset.view); return; }
  const action = target.dataset.action;
  if (action === 'auth-mode') { state.authMode = target.dataset.mode; renderAuth(); }
  else if (action === 'demo-login') {
    try {
      const result = await apiRequest('/api/auth/demo', { method: 'POST' });
      state.user = result.user;
      await refreshData();
      renderApp();
      ensureAutoWake();
      toast('You’re signed in to the shared Campora demo space.');
    } catch (error) { toast(error.message || 'Could not start the demo session.', 'error'); }
  }
  else if (action === 'toggle-sidebar') { state.mobileNavOpen = !state.mobileNavOpen; renderApp(); }
  else if (action === 'close-sidebar') { state.mobileNavOpen = false; renderApp(); }
  else if (action === 'toggle-profile') { state.profileOpen = !state.profileOpen; renderApp(); }
  else if (action === 'signout') {
    try { await apiRequest('/api/auth/logout', { method: 'POST', body: {} }); } catch { /* Clear the local screen even if the server is unreachable. */ }
    stopVoice(); state.user = null; state.profileOpen = false; state.assistantOpen = false; state.messages = []; renderAuth();
  }
  else if (action === 'open-assistant') { state.assistantOpen = true; renderApp(); document.getElementById('assistant-input')?.focus(); }
  else if (action === 'open-assistant-voice') { state.assistantOpen = true; renderApp(); if (!state.voiceEnabled) startVoice(false); }
  else if (action === 'close-assistant') { state.assistantOpen = false; renderApp(); }
  else if (action === 'assistant-settings' || action === 'open-assistant-settings') { state.assistantOpen = true; state.assistantSettingsOpen = true; state.profileOpen = false; renderApp(); document.getElementById('wake-name-input')?.focus(); }
  else if (action === 'toggle-voice-output') { state.voiceOutput = !state.voiceOutput; renderApp(); toast(state.voiceOutput ? 'Spoken responses enabled.' : 'Spoken responses muted.'); }
  else if (action === 'voice-toggle') toggleVoiceListening();
  else if (action === 'voice-enable') startVoice(false);
  else if (action === 'voice-dismiss') { state.voicePermissionNeeded = false; state.voiceError = ''; persistAutoWake(false); renderApp(); }
  else if (action === 'test-voice') speak(`Hello. I am ${state.assistantName}. Spoken replies are ready. Say my name whenever you need help.`);
  else if (action === 'voice-file-picker') chooseVoiceFile();
  else if (action === 'voice-publish-text' && state.voiceDraft) publishVoiceDraft(state.voiceDraft, null, false);
  else if (action === 'voice-cancel-draft') { state.voiceDraft = null; renderApp(); }
  else if (action === 'command-suggestion') sendAssistantMessage(target.dataset.command || '');
  else if (action === 'open-create') openCreate(target.dataset.postType);
  else if (action === 'open-reading') openReading();
  else if (action === 'close-modal') { state.modalOpen = false; renderApp(); }
  else if (action === 'open-note-pdf') {
    openNotePdf(target.dataset.id);
  }
  else if (action === 'weather-retry') {
    state.weatherData = null;
    loadWeatherForecast(state.weatherLocation);
  }
  else if (action === 'download-file') downloadCloudFile(target.dataset.id, target.dataset.name);
  else if (action === 'update-filter') { state.updateFilter = target.dataset.filter; renderApp(); }
  else if (action === 'sharing-filter') { state.sharingFilter = target.dataset.filter; state.studyDepartmentFilter = 'All departments'; state.studySubjectFilter = 'All subjects'; state.studyUnitFilter = 'All units'; renderApp(); }
  else if (action === 'clear-study-filters') { state.studyDepartmentFilter = 'All departments'; state.studySubjectFilter = 'All subjects'; state.studyUnitFilter = 'All units'; renderApp(); }
  else if (action === 'skill-filter') { state.skillFilter = target.dataset.filter; renderApp(); }
  else if (action === 'claim-food') {
    const id = target.dataset.id;
    const removing = state.claimedFood.has(id);
    try {
      await apiRequest(`/api/food/${encodeURIComponent(id)}/claim`, { method: removing ? 'DELETE' : 'POST', body: removing ? undefined : {} });
      await refreshData(); renderApp(); toast(removing ? 'Pickup claim removed.' : 'Pickup claimed. Please confirm details with the food partner.');
    } catch (error) { toast(error.message || 'Could not update this pickup claim.', 'error'); }
  }
  else if (action === 'save-skill') {
    const id = target.dataset.id;
    const removing = state.savedSkills.has(id);
    try {
      await apiRequest(`/api/skills/${encodeURIComponent(id)}/save`, { method: removing ? 'DELETE' : 'PUT', body: removing ? undefined : {} });
      await refreshData(); renderApp(); toast(removing ? 'Opportunity removed from saved.' : 'Opportunity saved.');
    } catch (error) { toast(error.message || 'Could not save this opportunity.', 'error'); }
  }
  else if (action === 'join-skill') {
    try { const result = await apiRequest(`/api/skills/${encodeURIComponent(target.dataset.id)}/apply`, { method: 'POST', body: {} }); toast(result.message || 'Your interest was recorded.'); }
    catch (error) { toast(error.message || 'Could not submit your interest.', 'error'); }
  }
  else if (action === 'request-share') {
    try { const result = await apiRequest(`/api/sharing/${encodeURIComponent(target.dataset.id)}/request`, { method: 'POST', body: {} }); toast(result.message || 'Request sent to the owner.'); }
    catch (error) { toast(error.message || 'Could not request this resource.', 'error'); }
  }
  else if (action === 'share-update') {
    const item = state.updates.find(update => update.id === target.dataset.id);
    const text = item ? `${item.title} · ${window.location.origin}` : window.location.href;
    try { await navigator.clipboard.writeText(text); toast('Update details copied to your clipboard.'); }
    catch { toast('Copy this update from the browser address bar or share menu.'); }
  }
  else if (action === 'checkin') {
    try { const result = await apiRequest('/api/climate/checkins', { method: 'POST', body: { note: 'Available to help with a campus climate check-in.' } }); toast(result.message || 'Your check-in offer was saved.'); }
    catch (error) { toast(error.message || 'Could not save your check-in offer.', 'error'); }
  }
  else if (action === 'share-pulse-idea') openCreate('update');
});

appRoot.addEventListener('change', event => {
  if (event.target.id === 'post-type') updatePostCategory(event.target.value);
  else if (event.target.id === 'study-department-filter') { state.studyDepartmentFilter = event.target.value; state.studySubjectFilter = 'All subjects'; state.studyUnitFilter = 'All units'; renderApp(); }
  else if (event.target.id === 'study-subject-filter') { state.studySubjectFilter = event.target.value; state.studyUnitFilter = 'All units'; renderApp(); }
  else if (event.target.id === 'study-unit-filter') { state.studyUnitFilter = event.target.value; renderApp(); }
});

appRoot.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.matches('form')) return;
  event.preventDefault();
  if (form.id === 'auth-form') {
    const values = new FormData(form);
    const endpoint = state.authMode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
    try {
      const result = await apiRequest(endpoint, { method: 'POST', body: Object.fromEntries(values.entries()) });
      state.user = result.user;
      state.serverError = '';
      await refreshData();
      renderApp();
      ensureAutoWake();
      toast(state.authMode === 'signup' ? 'Your Campora account is ready.' : 'Welcome back to Campora.');
    } catch (error) { state.user = null; toast(error.message || 'Could not sign in.', 'error'); }
  } else if (form.id === 'global-search-form') {
    const query = new FormData(form).get('query');
    if (String(query || '').trim()) {
      const command = interpretCommand(String(query));
      if (command.kind === 'navigate') { setView(command.view); toast(command.text); }
      else await renderSearch(command.query);
    }
  } else if (form.id === 'weather-location-form') {
    const location = String(new FormData(form).get('location') || '').trim();
    if (location.length < 2) return;
    state.weatherLocation = location;
    state.weatherData = null;
    try { localStorage.setItem('camporaWeatherLocation', location); } catch { /* Keep the location in memory for this session. */ }
    await loadWeatherForecast(location);
  } else if (form.id === 'assistant-compose-form') {
    const message = String(new FormData(form).get('message') || '');
    form.reset();
    sendAssistantMessage(message);
  } else if (form.id === 'post-form') await addPost(form);
  else if (form.id === 'reading-form') await addReading(form);
  else if (form.id === 'wake-form') {
    const values = new FormData(form);
    const newName = String(values.get('wakeName') || '').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20);
    if (newName.length < 2) { toast('Choose a wake-up name with at least two letters.', 'error'); return; }
    state.assistantName = newName;
    state.voiceLocale = String(values.get('voiceLocale') || 'hi-IN');
    state.assistantSettingsOpen = false;
    try {
      localStorage.setItem('camporaAssistantWakeName', newName);
      localStorage.setItem('camporaAssistantLanguage', state.voiceLocale);
    } catch { /* The assistant still works for this session. */ }
    const restartListening = state.voiceEnabled;
    if (restartListening) stopVoice();
    renderApp();
    if (restartListening) startVoice(true);
    toast(`Wake word set to ${newName}.`);
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (state.modalOpen) { state.modalOpen = false; renderApp(); }
    else if (state.assistantOpen) { state.assistantOpen = false; renderApp(); }
    else if (state.mobileNavOpen) { state.mobileNavOpen = false; renderApp(); }
  }
  if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
    event.preventDefault();
    document.getElementById('global-search-input')?.focus();
  }
});

boot();
