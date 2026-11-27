// Browser-only Firebase adapter. Firebase SDK imports are official Google CDN modules;
// this keeps the project build-free and compatible with the Firebase Spark plan.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  createUserWithEmailAndPassword, getAuth, onAuthStateChanged, signInAnonymously,
  signInWithEmailAndPassword, signOut, updateProfile,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  collection, deleteDoc, doc, getDoc, getDocs, getFirestore,
  query, setDoc, where, writeBatch,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const COLLECTIONS = { updates: 'updates', sharing: 'sharing', food: 'food', skills: 'skills' };
const ROLES = new Set(['Student', 'Faculty or staff', 'Campus partner', 'Alumni']);
const UNITS = { energy: 'kWh', water_saved: 'L', waste_diverted: '%', reusables: 'items', food_rescued: 'kg' };

function fail(message) { throw new Error(message); }
function isoNow() { return new Date().toISOString(); }
function displayTime(timestamp) {
  if (!timestamp) return 'Just now';
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(timestamp).getTime()) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
function snapshotRows(snapshot) {
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() }))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}
function mapUpdate(item) {
  return { ...item, author: item.author || 'Campus member', time: displayTime(item.createdAt),
    label: item.label || 'Read update', materialLink: item.materialLink || '', fileName: item.fileName || '' };
}
function mapSharing(item) {
  return { ...item, owner: item.owner || 'Campus member', time: displayTime(item.createdAt), tags: item.tags || [],
    materialLink: item.materialLink || '', fileName: item.fileName || '' };
}
function mapFood(item) {
  return { ...item, org: item.org || 'Campus member', time: item.time || 'Pickup details to confirm',
    emoji: item.emoji || '🥬', tag: item.tag || 'Available', materialLink: item.materialLink || '', fileName: item.fileName || '' };
}
function mapSkill(item) {
  return { ...item, org: item.org || 'Campus member', time: displayTime(item.createdAt), tags: item.tags || [],
    deadline: item.deadline || 'Open now', icon: item.icon || 'sparkles', tone: item.tone || 'green',
    action: item.action || 'Ask for details', materialLink: item.materialLink || '', fileName: item.fileName || '' };
}
function decodeBody(body) {
  if (body instanceof FormData) {
    const fields = {};
    for (const [key, value] of body.entries()) fields[key] = value;
    return fields;
  }
  return body && typeof body === 'object' ? { ...body } : {};
}
function providerError(error) {
  const messages = {
    'auth/email-already-in-use': 'An account with that email already exists. Sign in instead.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/user-not-found': 'Email or password is incorrect.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/weak-password': 'Use a stronger password with at least 10 characters.',
    'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
    'auth/operation-not-allowed': 'This sign-in method is not enabled in Firebase Authentication settings.',
    'permission-denied': 'Firebase Firestore denied this request. Deploy firestore.rules and check the signed-in account.',
    'unavailable': 'Firebase is temporarily unavailable. Check your connection and retry.',
  };
  return new Error(messages[error?.code] || error?.message || 'Firebase could not complete that request.');
}

export function connectFirebase(config) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  let userCache = null;
  let dataCache = { updates: [], sharingItems: [], foodItems: [], skills: [], locations: [], pulse: { metrics: {}, energy: [], labels: [] } };
  let guidesPromise;

  function waitForAuth() {
    if (auth.currentUser) return Promise.resolve(auth.currentUser);
    return new Promise(resolve => {
      const unsubscribe = onAuthStateChanged(auth, user => { unsubscribe(); resolve(user); });
    });
  }

  async function profileFor(firebaseUser) {
    if (!firebaseUser) return null;
    const profileRef = doc(db, 'profiles', firebaseUser.uid);
    const found = await getDoc(profileRef);
    let profile = found.exists() ? found.data() : null;
    if (!profile) {
      profile = {
        uid: firebaseUser.uid,
        name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Campus member',
        email: firebaseUser.email || '',
        role: firebaseUser.isAnonymous ? 'Campus member' : 'Student',
        createdAt: isoNow(),
      };
      await setDoc(profileRef, profile);
    }
    userCache = { id: firebaseUser.uid, name: profile.name || 'Campus member', email: profile.email || firebaseUser.email || '', role: profile.role || 'Student' };
    return userCache;
  }

  async function signedInUser() {
    const firebaseUser = await waitForAuth();
    if (!firebaseUser) fail('Sign in to use this campus feature.');
    return profileFor(firebaseUser);
  }

  async function readRows(collectionName) {
    return snapshotRows(await getDocs(collection(db, collectionName)));
  }

  async function loadGuides() {
    if (!guidesPromise) {
      guidesPromise = fetch('/starter-guides.json').then(async response => {
        if (!response.ok) throw new Error('Starter study guides could not be loaded.');
        return response.json();
      });
    }
    return guidesPromise;
  }

  async function bootstrap() {
    const user = await signedInUser();
    const [updates, sharingRows, foodRows, skillRows, readings, claimsSnapshot, savesSnapshot, guides, peopleCount] = await Promise.all([
      readRows('updates'), readRows('sharing'), readRows('food'), readRows('skills'), readRows('readings'),
      getDocs(query(collection(db, 'foodClaims'), where('userId', '==', user.id))),
      getDocs(query(collection(db, 'skillSaves'), where('userId', '==', user.id))),
      loadGuides(),
    ]);
    const memberSharing = sharingRows.map(mapSharing);
    const allSharing = [...memberSharing, ...guides];
    const claims = claimsSnapshot.docs.map(item => item.data().listingId).filter(Boolean);
    const savedSkills = savesSnapshot.docs.map(item => item.data().skillId).filter(Boolean);
    const orderedReadings = readings.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    const metrics = {};
    orderedReadings.forEach(item => {
      metrics[item.metric] = {
        value: item.value, unit: item.unit || UNITS[item.metric] || '',
        display: String(item.value), source: item.source || 'Campus member', sample: false, updatedAt: item.createdAt,
      };
    });
    const energyReadings = orderedReadings.filter(item => item.metric === 'energy').slice(-7);
    dataCache = {
      updates: updates.map(mapUpdate), sharingItems: allSharing, foodItems: foodRows.map(mapFood), skills: skillRows.map(mapSkill),
      locations: [], pulse: { metrics, energy: energyReadings.map(item => Number(item.value)), labels: energyReadings.map(item => item.label || ''), sample: false, energySample: false },
    };
    return {
      user, ...dataCache, claimedFood: claims, savedSkills,
      counts: {
        updates: updates.length, shares: allSharing.length, foodListings: foodRows.length,
        opportunities: skillRows.length, users: 1,
      },
    };
  }

  async function fileAsBase64(file) {
    if (!file || !file.size) return null;
    if (file.size > 450000) fail('For the free Firestore setup, attach files up to 450 KB. Larger files need a public link.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
    }
    return btoa(binary);
  }

  function externalLink(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    try {
      const url = new URL(text);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
  }

  async function savePost(route, rawFields, firebaseUser) {
    const fields = rawFields;
    const title = String(fields.title || '').trim();
    const body = String(fields.body || '').trim();
    if (title.length < 3 || body.length < 3) fail('Add a clear title and a few details before publishing.');
    if (title.length > 120 || body.length > 1200) fail('The title or details are too long.');
    const kind = { '/api/updates': 'updates', '/api/sharing': 'sharing', '/api/food': 'food', '/api/skills': 'skills' }[route];
    if (!kind) fail('That sharing space is not available.');
    const now = isoNow();
    const itemRef = doc(collection(db, kind));
    const category = String(fields.category || '').trim();
    const link = externalLink(fields.link);
    const common = { ownerId: firebaseUser.uid, title, body, createdAt: now, materialLink: link };
    let item;
    if (kind === 'updates') {
      const valid = ['Announcement', 'Event', 'Notice', 'Opportunity'];
      item = { ...common, category: valid.includes(category) ? category : 'Announcement', author: userCache.name, icon: 'megaphone', tone: 'green', label: 'Read update' };
    } else if (kind === 'sharing') {
      const valid = ['Study notes', 'Textbooks', 'Supplies', 'Equipment'];
      const tags = [];
      for (const [field, label] of [['department', 'Department'], ['subject', 'Subject'], ['unit', 'Unit']]) {
        const value = String(fields[field] || '').trim().slice(0, 100);
        if (value) tags.push(`${label}: ${value}`);
      }
      item = { ...common, kind: valid.includes(category) ? category : 'Study notes', owner: `${userCache.name} · ${userCache.role}`,
        location: String(fields.location || 'Campus community').trim().slice(0, 180) || 'Campus community',
        tags: tags.length ? tags : ['Campus share', 'Free'], icon: 'bookOpen', tone: 'green',
        quantity: String(fields.quantity || 'Shared with campus').trim().slice(0, 100) || 'Shared with campus' };
    } else if (kind === 'food') {
      item = { ...common, org: userCache.name, quantity: String(fields.quantity || 'Pickup details to confirm').trim().slice(0, 100),
        time: 'Pickup details to confirm', location: String(fields.location || 'Campus community').trim().slice(0, 180) || 'Campus community',
        emoji: '🥬', tag: category.slice(0, 40) || 'Other' };
    } else {
      const valid = ['Free courses', 'Mentors', 'Scholarships', 'Jobs'];
      item = { ...common, category: valid.includes(category) ? category : 'Mentors', org: userCache.name,
        tags: ['Campus shared', 'Details inside'], deadline: 'Open now', icon: 'sparkles', tone: 'green', action: 'Ask for details' };
    }
    const file = fields.file instanceof File && fields.file.size ? fields.file : null;
    const batch = writeBatch(db);
    if (file) {
      const base64 = await fileAsBase64(file);
      const fileRef = doc(collection(db, 'attachments'));
      batch.set(fileRef, { ownerId: firebaseUser.uid, fileName: file.name.slice(0, 180), mimeType: file.type || 'application/octet-stream', base64, createdAt: now });
      item.fileId = fileRef.id;
      item.fileName = file.name.slice(0, 180);
    }
    batch.set(itemRef, item);
    await batch.commit();
    const view = { updates: 'updates', sharing: 'sharing', food: 'food', skills: 'skills' }[kind];
    return { id: itemRef.id, view };
  }

  function searchRecords(searchQuery) {
    const stop = new Set(['the', 'and', 'for', 'with', 'can', 'you', 'find', 'show', 'me', 'open', 'near', 'campus', 'please', 'to', 'a', 'an', 'in', 'on', 'of', 'my', 'some', 'where', 'what', 'is', 'are', 'hey', 'notes', 'note', 'material']);
    const words = String(searchQuery).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(word => word.length > 1 && !stop.has(word));
    if (!words.length) return [];
    const rows = [];
    for (const item of dataCache.updates) rows.push({ title: item.title, body: item.body, type: 'Campus update', meta: item.category, icon: item.icon, tone: item.tone, view: 'updates', corpus: `${item.title} ${item.body} ${item.category} ${item.author}` });
    for (const item of dataCache.sharingItems) rows.push({ title: item.title, body: item.body, type: item.kind, meta: `${item.owner} · ${item.location}`, icon: item.icon, tone: item.tone, view: 'sharing', corpus: `${item.title} ${item.body} ${item.kind} ${(item.tags || []).join(' ')} ${item.owner}` });
    for (const item of dataCache.foodItems) rows.push({ title: item.title, body: `${item.body} ${item.quantity} · ${item.location}`, type: 'Food pickup', meta: `${item.org} · ${item.time}`, icon: 'utensils', tone: 'amber', view: 'food', corpus: `${item.title} ${item.body} ${item.quantity} ${item.org} ${item.location} food surplus meals` });
    for (const item of dataCache.skills) rows.push({ title: item.title, body: item.body, type: item.category, meta: `${item.org} · ${item.deadline}`, icon: item.icon, tone: item.tone, view: 'skills', corpus: `${item.title} ${item.body} ${item.org} ${item.category} ${(item.tags || []).join(' ')}` });
    rows.push({ title: 'CampusPulse resource dashboard', body: 'Open the dashboard for campus energy, water, and waste readings.', type: 'CampusPulse', meta: 'Energy · Water · Waste', icon: 'chart', tone: 'blue', view: 'pulse', corpus: 'energy water waste resources meter campus pulse electricity sustainability' });
    rows.push({ title: 'CoolBlock weather dashboard', body: 'Check current weather and a five-day forecast for a location you choose.', type: 'CoolBlock', meta: 'Local weather', icon: 'sun', tone: 'blue', view: 'climate', corpus: 'weather forecast temperature climate coolblock' });
    return rows.map(record => ({ ...record, score: words.reduce((sum, word) => sum + (record.corpus.toLocaleLowerCase().includes(word) ? 1 : 0), 0) }))
      .filter(record => record.score).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 20)
      .map(({ corpus, ...record }) => record);
  }

  function voiceDraft(message) {
    const queryText = String(message || '').trim();
    const lower = queryText.toLocaleLowerCase();
    const hasAddIntent = /\b(add|upload|share|post|publish|put|submit|save|record|announce|list)\b|(?:जोड़|डाल|अपलोड|शेयर|पोस्ट|प्रकाशित|जमा|दर्ज|साझा)/i.test(queryText);
    if (!hasAddIntent) return null;
    const matchers = [
      ['pulse', /campuspulse|campus pulse|energy|water saved|water use|waste|resource reading|meter|ऊर्जा|बिजली|पानी बच|कचरा|मीटर/i],
      ['climate', /coolblock|cool block|climate|heat|cooling|refill|cool space|जलवायु|गर्मी|मौसम|ठंडा/i],
      ['skills', /skillbridge|skill bridge|skills?|mentor|scholarship|free course|internship|\bjobs?\b|कौशल|मेंटर|छात्रवृत्ति|कोर्स|नौकरी/i],
      ['food', /food rescue|foodloop|surplus food|\bfood\b|\bmeals?\b|cafeteria|produce|bakery|खाना|भोजन|मील/i],
      ['study', /study and reuse|study & reuse|study material|study notes|\bnotes?\b|\btextbooks?\b|\bbooks?\b|पढ़ाई|नोट्स|किताब|अध्ययन सामग्री/i],
      ['updates', /campus updates?|college updates?|\bupdates?\b|\bannouncements?\b|\bevents?\b|\bnotices?\b|कॉलेज अपडेट|कैम्पस अपडेट|अपडेट|सूचना|घोषणा|कार्यक्रम/i],
    ];
    const target = matchers.find(([, pattern]) => pattern.test(lower))?.[0];
    if (!target) return null;
    if (target === 'climate') return { action: 'reply', message: 'CoolBlock is now a weather forecast dashboard. Choose a city there to check its local conditions.' };
    if (target === 'pulse') {
      const reading = /(\d+(?:\.\d+)?)\s*(kwh|kilowatt(?:\s|-)?hours?|lit(?:er|re)s?|l\b|kg|kilograms?|%|percent(?:age)?|items?)/i.exec(lower);
      if (!reading) return { action: 'reply', message: 'For CampusPulse, say a number and unit too, for example: “Record 120 kilowatt hours of energy.”' };
      const unit = reading[2].toLowerCase();
      const metric = unit === 'kwh' || unit.startsWith('kilowatt') ? 'energy'
        : unit.startsWith('lit') || unit === 'l' ? 'water_saved'
          : unit === '%' || unit.startsWith('percent') ? 'waste_diverted'
            : unit === 'kg' || unit.startsWith('kilogram') ? (/food|meal|खाना|भोजन/i.test(lower) ? 'food_rescued' : 'waste_diverted') : 'reusables';
      return { action: 'record_reading', metric, value: Number(reading[1]), label: 'Voice entry', message: 'I matched that to CampusPulse and saved the reading.' };
    }
    let body = queryText.replace(/^(?:please\s+)?(?:can you\s+)?(?:i have\s+|i've got\s+)?(?:add|upload|share|post|publish|put|submit|save|record|announce|list)\s+/i, '')
      .replace(/\b(?:to|under|in)\s+(?:the\s+)?(?:study and reuse|study|food rescue|skillbridge|campus updates?)\b/ig, '')
      .replace(/\s+/g, ' ').trim().replace(/^[,.;:\s-]+|[,.;:\s-]+$/g, '');
    if (!body) body = 'Shared with the campus community.';
    const department = /\b(?:cse|computer science|information technology|it)\b/i.test(lower) ? 'Computer Science & IT'
      : /\b(?:ece|electronics and communication)\b/i.test(lower) ? 'Electronics & Communication'
        : /\bmechanical|mech\b/i.test(lower) ? 'Mechanical Engineering'
          : /\bcivil\b/i.test(lower) ? 'Civil Engineering'
            : /\bphysics\b/i.test(lower) ? 'Physics'
              : /\bchemistry\b/i.test(lower) ? 'Chemistry'
                : /\bbiology|life sciences?\b/i.test(lower) ? 'Life Sciences'
                  : /\bmathematics|maths?\b/i.test(lower) ? 'Mathematics' : 'General Studies';
    const subject = /data structures?(?: and algorithms)?|\bdsa\b/i.test(lower) ? 'Data Structures & Algorithms'
      : /cell biology/i.test(lower) ? 'Cell Biology'
        : /linear algebra/i.test(lower) ? 'Linear Algebra'
          : /calculus/i.test(lower) ? 'Calculus'
            : /programming/i.test(lower) ? 'Programming Fundamentals'
              : /academic writing/i.test(lower) ? 'Academic Writing'
                : /ecology|sustainability/i.test(lower) ? 'Ecology & Sustainability' : 'Study notes';
    const unitMatch = /\bunit\s*([0-9ivx]+)(?:\s*[:,-]\s*([^,.!?]{2,60}))?/i.exec(lower);
    if (target === 'study') {
      const namedSubject = /\b([a-z][a-z0-9-]*(?:\s+[a-z][a-z0-9-]*){0,2})\s+(?:study\s+)?notes?\b/i.exec(queryText);
      const title = namedSubject ? `${namedSubject[1].replace(/\b\w/g, char => char.toUpperCase())} notes` : `${subject} notes`;
      const tags = [`Department: ${department}`, `Subject: ${subject}`];
      if (unitMatch) tags.push(`Unit: ${unitMatch[1].toUpperCase()}${unitMatch[2] ? ` · ${unitMatch[2].trim()}` : ''}`);
      return { action: 'create_content', type: 'study', category: 'Study notes', title, body, quantity: 'Digital copy', location: 'Campus community', tags, view: 'sharing', requiresFile: /\b(file|pdf|document|attach)\b/i.test(lower), message: 'I matched that with Study & reuse.' };
    }
    if (target === 'food') return { action: 'create_content', type: 'food', category: /meal|prepared/i.test(lower) ? 'Prepared meals' : 'Other', title: 'Food available to share', body, quantity: 'Pickup details to confirm', location: 'Campus community', tags: [], view: 'food', requiresFile: false, message: 'I matched that with Food Rescue.' };
    if (target === 'skills') {
      const category = /scholarship|छात्रवृत्ति/i.test(lower) ? 'Scholarships' : /\bjob|internship|नौकरी/i.test(lower) ? 'Jobs' : /course|कोर्स/i.test(lower) ? 'Free courses' : 'Mentors';
      return { action: 'create_content', type: 'skill', category, title: category, body, quantity: 'Campus opportunity', location: 'Campus community', tags: [], view: 'skills', requiresFile: false, message: 'I matched that with SkillBridge.' };
    }
    const category = target === 'updates' ? (/event|कार्यक्रम/i.test(lower) ? 'Event' : /notice|सूचना/i.test(lower) ? 'Notice' : 'Announcement') : /event|कार्यक्रम/i.test(lower) ? 'Event' : 'Notice';
    return { action: 'create_content', type: 'update', category, title: body.slice(0, 80) || 'Campus update', body, quantity: 'Campus update', location: 'Campus community', tags: [], view: 'updates', requiresFile: false, message: 'I matched that with campus updates.' };
  }

  async function assistant(message) {
    const draft = voiceDraft(message);
    if (draft) return draft;
    const results = searchRecords(message);
    const clean = String(message).replace(/^(please\s+)?(can you\s+)?(search for|search|find|look for|locate|show matching|show me)\s+/i, '').trim() || message;
    return results.length
      ? { action: 'search', query: clean, results, message: `I found ${results.length} ${results.length === 1 ? 'match' : 'matches'} for “${clean}”. I’ve opened the results.` }
      : { action: 'search', query: clean, results: [], message: `I couldn’t find a close match for “${clean}”. Try a course, topic, item, or campus place.` };
  }

  async function weather(location) {
    const term = String(location || '').trim();
    if (term.length < 2 || term.length > 120) fail('Enter a city, region, or country to get a forecast.');
    const geo = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: term, count: '5', language: 'en', format: 'json' })}`);
    if (!geo.ok) fail('Could not look up that location. Try again shortly.');
    const place = (await geo.json()).results?.[0];
    if (!place) fail(`No weather location matched “${term}”. Add its state, region, or country.`);
    const forecastParams = new URLSearchParams({ latitude: place.latitude, longitude: place.longitude,
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      temperature_unit: 'celsius', wind_speed_unit: 'kmh', timezone: place.timezone || 'auto', forecast_days: '5' });
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${forecastParams}`);
    if (!response.ok) fail('Could not load that forecast. Please retry.');
    const data = await response.json();
    const current = data.current || {};
    const placeLabel = [place.name, place.admin1, place.country].filter(Boolean).filter((value, index, values) => values.indexOf(value) === index).join(', ');
    return {
      location: { label: placeLabel || term, timezone: data.timezone || place.timezone || '' },
      current: { time: current.time, temperature: current.temperature_2m, feelsLike: current.apparent_temperature,
        humidity: current.relative_humidity_2m, windSpeed: current.wind_speed_10m, precipitation: current.precipitation,
        weatherCode: current.weather_code, isDay: Boolean(current.is_day), temperatureUnit: data.current_units?.temperature_2m || '°C',
        windSpeedUnit: data.current_units?.wind_speed_10m || 'km/h' },
      daily: (data.daily?.time || []).slice(0, 5).map((date, index) => ({ date, weatherCode: data.daily.weather_code[index],
        temperatureMax: data.daily.temperature_2m_max[index], temperatureMin: data.daily.temperature_2m_min[index],
        precipitationProbability: data.daily.precipitation_probability_max[index] })),
      provider: 'Open-Meteo',
    };
  }

  async function addReading(fields, firebaseUser) {
    const metric = String(fields.metric || '');
    if (!UNITS[metric]) fail('Choose a valid campus resource metric.');
    const value = Number(fields.value);
    if (!Number.isFinite(value) || value < 0 || value > 1000000000 || (metric === 'waste_diverted' && value > 100)) fail('Enter a valid non-negative resource reading.');
    const reading = { ownerId: firebaseUser.uid, metric, value: Math.round(value * 1000) / 1000, unit: UNITS[metric],
      label: String(fields.label || 'Today').trim().slice(0, 30), source: `Reported by ${userCache.name}`, createdAt: isoNow() };
    await setDoc(doc(collection(db, 'readings')), reading);
    return { ok: true, message: 'Resource reading saved.', metric, value: reading.value, unit: reading.unit };
  }

  async function mutate(method, pathname, fields, firebaseUser) {
    if (method === 'POST' && pathname === '/api/auth/signup') {
      const name = String(fields.name || '').trim();
      const email = String(fields.email || '').trim().toLowerCase();
      const password = String(fields.password || '');
      if (name.length < 2 || name.length > 80) fail('Enter your name (2 to 80 characters).');
      if (!ROLES.has(fields.role)) fields.role = 'Student';
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, { displayName: name });
      const profile = { uid: credential.user.uid, name, email, role: fields.role, createdAt: isoNow() };
      await setDoc(doc(db, 'profiles', credential.user.uid), profile);
      userCache = { id: credential.user.uid, name, email, role: profile.role };
      return { user: userCache };
    }
    if (method === 'POST' && pathname === '/api/auth/login') {
      const email = String(fields.email || '').trim().toLowerCase();
      const credential = await signInWithEmailAndPassword(auth, email, String(fields.password || ''));
      return { user: await profileFor(credential.user) };
    }
    if (method === 'POST' && pathname === '/api/auth/demo') {
      const credential = await signInAnonymously(auth);
      const user = await profileFor(credential.user);
      return { user };
    }
    if (method === 'POST' && pathname === '/api/auth/logout') {
      await signOut(auth); userCache = null; return { ok: true };
    }
    if (!firebaseUser) fail('Sign in to use this campus feature.');
    if (method === 'POST' && pathname === '/api/pulse/readings') return addReading(fields, firebaseUser);
    if (method === 'POST' && pathname === '/api/climate/checkins') {
      await setDoc(doc(collection(db, 'checkins')), { ownerId: firebaseUser.uid, userId: firebaseUser.uid, note: String(fields.note || '').slice(0, 500), createdAt: isoNow() });
      return { ok: true, message: 'Check-in offer saved.' };
    }
    if (method === 'POST' && Object.keys(COLLECTIONS).some(key => pathname === `/api/${key}` || (key === 'sharing' && pathname === '/api/sharing'))) {
      const route = pathname;
      const saved = await savePost(route, fields, firebaseUser);
      return { ...saved, ok: true };
    }
    const parts = pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (parts[0] === 'api' && parts.length === 4 && parts[1] === 'food' && parts[3] === 'claim') {
      const claimRef = doc(db, 'foodClaims', `${parts[2]}_${firebaseUser.uid}`);
      if (method === 'POST') {
        if (!(await getDoc(doc(db, 'food', parts[2]))).exists()) fail('That food listing is no longer available.');
        await setDoc(claimRef, { listingId: parts[2], userId: firebaseUser.uid, createdAt: isoNow() });
        return { claimed: true };
      }
      if (method === 'DELETE') { await deleteDoc(claimRef); return { claimed: false }; }
    }
    if (parts[0] === 'api' && parts.length === 4 && parts[1] === 'skills' && parts[3] === 'save') {
      const saveRef = doc(db, 'skillSaves', `${parts[2]}_${firebaseUser.uid}`);
      if (method === 'PUT') { await setDoc(saveRef, { skillId: parts[2], userId: firebaseUser.uid, createdAt: isoNow() }); return { saved: true }; }
      if (method === 'DELETE') { await deleteDoc(saveRef); return { saved: false }; }
    }
    if (method === 'POST' && parts[0] === 'api' && parts.length === 4 && parts[1] === 'sharing' && parts[3] === 'request') {
      await setDoc(doc(db, 'shareRequests', `${parts[2]}_${firebaseUser.uid}`), { sharingId: parts[2], userId: firebaseUser.uid, createdAt: isoNow() });
      return { ok: true, message: 'Request sent to the owner.' };
    }
    if (method === 'POST' && parts[0] === 'api' && parts.length === 4 && parts[1] === 'skills' && parts[3] === 'apply') {
      await setDoc(doc(db, 'applications', `${parts[2]}_${firebaseUser.uid}`), { skillId: parts[2], userId: firebaseUser.uid, createdAt: isoNow() });
      return { ok: true, message: 'Your interest was recorded.' };
    }
    fail('That action is not available.');
  }

  async function request(path, options = {}) {
    try {
      const url = new URL(path, window.location.origin);
      const pathname = decodeURI(url.pathname);
      const method = String(options.method || 'GET').toUpperCase();
      const fields = decodeBody(options.body);
      // The assistant only routes against the data already loaded into memory. It
      // must not wait for Firebase Auth before replying, especially for a voice
      // wake command issued while auth is still restoring in another tab.
      if (pathname === '/api/assistant') return assistant(fields.message || '');
      const firebaseUser = await waitForAuth();
      if (method === 'POST' || method === 'PUT' || method === 'DELETE') return await mutate(method, pathname, fields, firebaseUser);
      if (pathname === '/api/session') return { user: firebaseUser ? await profileFor(firebaseUser) : null };
      if (pathname === '/api/bootstrap') return bootstrap();
      if (pathname === '/api/health') return { ok: true, service: 'Campora Firebase' };
      if (!firebaseUser) fail('Sign in to use this campus feature.');
      if (pathname === '/api/updates') return { items: (await readRows('updates')).map(mapUpdate) };
      if (pathname === '/api/sharing') return { items: [...(await readRows('sharing')).map(mapSharing), ...(await loadGuides())] };
      if (pathname === '/api/food') return { items: (await readRows('food')).map(mapFood) };
      if (pathname === '/api/skills') return { items: (await readRows('skills')).map(mapSkill) };
      if (pathname === '/api/search') {
        const queryText = url.searchParams.get('q') || '';
        return { query: queryText, results: searchRecords(queryText) };
      }
      if (pathname === '/api/weather') return weather(url.searchParams.get('location') || '');
      const fileMatch = /^\/api\/files\/([^/]+)$/.exec(pathname);
      if (fileMatch) {
        const file = await getDoc(doc(db, 'attachments', decodeURIComponent(fileMatch[1])));
        if (!file.exists()) fail('That attached file is no longer available.');
        return { file: file.data() };
      }
      fail('That page or API route was not found.');
    } catch (error) { throw providerError(error); }
  }

  return { request };
}
