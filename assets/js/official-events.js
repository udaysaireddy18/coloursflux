/**
 * Adapter for the official Colours events feed.
 *
 * The official API only allows requests from its own origins, so a scheduled
 * GitHub Action saves the feed to `assets/data/official-events.json`. This
 * module reads that same-origin copy, maps it into ColoursFlux event records,
 * and lets the store cache them for offline use.
 */
import { APP, FALLBACK_CONFIG } from './config.js';
import { sampleEvents, sampleLocations } from './sample-data.js';
import { icon } from './icons.js';
import { esc, safeUrl, slugify } from './util.js';

export const OFFICIAL_EVENTS_API = APP.officialEventsApi;
export const OFFICIAL_EVENTS_SITE = APP.officialEventsSite;
export const OFFICIAL_EVENTS_FILE = APP.officialEventsFile;

const FESTIVAL_YEAR = new Date(FALLBACK_CONFIG.festival_start).getUTCFullYear() || 2027;

/** Codes used by the official site's /events/:category/:subcategory/:slug routes. */
const CATEGORY_CODES = {
  'culturals events': 'CULTURALS',
  culturals: 'CULTURALS',
  'sports & games': 'SPORTS',
  sports: 'SPORTS',
  'creo events': 'CREO',
  creo: 'CREO',
};

/**
 * Event artwork always comes from our own `assets/img/events/` library.
 * The official feed's banner URLs are never used, so event cards keep the
 * same look as the rest of ColoursFlux and no third-party images load.
 * The pre-API photo library is the only source: the same local photos the
 * event cards used before the official feed replaced the local schedule.
 */
const LOCAL_ARTWORK = new Map([
  ...sampleEvents.filter((e) => e.slug && e.image_url).map((e) => [e.slug, e.image_url]),
  // Culturals — the pre-API photo set, including the old CREO festival photos.
  ['dance-classical-group', 'assets/img/events/dance-group.jpg'],
  ['dance-classical-solo', 'assets/img/events/dance-solo.jpg'],
  ['dance-non-classical-solo', 'assets/img/events/spot-photography.jpg'],
  ['dance-western-folk-hiphop--group', 'assets/img/events/rangoli.jpg'],
  ['instrumental--group', 'assets/img/events/instrumental.jpg'],
  ['singing--solo', 'assets/img/events/singing.jpg'],
  ['skit---drama', 'assets/img/events/skit.jpg'],
  ['dance-duet', 'assets/img/events/dance-duet.jpg'],
  ['instrumental--solo', 'assets/img/events/sahityam.jpg'],
  ['singing--group', 'assets/img/events/mehandi.jpg'],
  // Sports — the older local sports photos, including the user's festival shots.
  ['running', 'assets/img/events/running.jpg'],
  ['100-mts--women', 'assets/img/events/relay.jpg'],
  ['jumping---throwing', 'assets/img/events/jumping.jpg'],
  ['football', 'assets/img/events/football-men.jpg'],
  ['volleyball', 'assets/img/events/volleyball-men.jpg'],
  ['basketball', 'assets/img/events/basketball-women.jpg'],
  ['kabaddi', 'assets/img/events/kabaddi-women.jpg'],
  ['kho-kho', 'assets/img/events/kho-kho-women.webp'],
  ['throwball', 'assets/img/events/throwball-women.jpg'],
  ['table-tennis-singles', 'assets/img/events/table-tennis-singles-women.jpg'],
]);

/**
 * The three events shown on the home page when nobody marks a headline.
 * They mirror the old featured strip: one dance, one music and one sport.
 */
const SPOTLIGHT_SLUGS = new Set(['dance-classical-group', 'singing--solo', 'football']);

const VENUE_RULES = [
  [/ratan tata/i, 'loc-rtb'],
  [/cotton bhavan/i, 'loc-cotton'],
  [/visweswaraya/i, 'loc-visweswaraya'],
  [/ramanujan.*ground|tower ground/i, 'loc-ramanujan-ground'],
  [/ramanujan bhavan/i, 'loc-ramanujan'],
  [/kl rao bhavan|k l rao bhavan/i, 'loc-klrao-bhavan'],
  [/kl rao ground|k l rao ground/i, 'loc-klrao-ground'],
  [/bpd ground/i, 'loc-bpd-ground'],
  [/incubation centre/i, 'loc-incubator'],
  [/school of pharmacy|college of pharmacy|pharmacy/i, 'loc-acop'],
  [/newton bhavan/i, 'loc-newton'],
  [/cv raman bhavan/i, 'loc-cvraman-bhavan'],
];

function cleanText(value) {
  if (value == null) return '';
  const doc = new DOMParser().parseFromString(String(value), 'text/html');
  return (doc.body.textContent || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function dateOnly(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  let year = Number(get('year'));
  // The feed currently has one 2026 timestamp; the festival is in 2027.
  if (year && year < FESTIVAL_YEAR) year = FESTIVAL_YEAR;
  return year ? `${year}-${get('month')}-${get('day')}` : '';
}

function clockTime(value) {
  if (!value) return '';
  const text = String(value).trim();
  if (/^\d{1,2}:\d{2}$/.test(text)) return `${text}:00`;
  if (/^\d{1,2}:\d{2}:\d{2}$/.test(text)) return text;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || '00';
  return `${get('hour')}:${get('minute')}:00`;
}

function categoryKey(row) {
  const text = `${row.slug || ''} ${row.title || ''} ${row.categoryName || ''}`.toLowerCase();
  if (/dance/.test(text)) return 'dance';
  if (/sing|vocal|instrumental|music|band/.test(text)) return 'music';
  if (/drama|skit|mime|mono action|mimicry|stand.?up|comedy|theatre/.test(text)) return 'theatre';
  if (/sahityam|literary|poem|story|writing/.test(text)) return 'literature';
  if (/fashion/.test(text)) return 'fashion';
  if (/photograph|movie|film|painting|rangoli|mehandi|art/.test(text)) return 'arts';
  if (/running|relay|marathon|jump|throw|sport|ball|chess|tennis|kabaddi|kho.?kho/.test(text)) return 'sports';
  if (/tech|coding|hackathon|robot|innovation/.test(text)) return 'tech';
  return 'other';
}

function arenaOf(name) {
  const text = String(name || '').toLowerCase();
  if (text.includes('cultural')) return 'Culturals';
  if (text.includes('sport')) return 'Sports';
  if (text.includes('creo')) return 'Creo';
  return name || 'Other';
}

function venueFor(row) {
  const name = cleanText(row.venue?.name) || 'Venue to be announced';
  const lower = name.toLowerCase();
  const matched = VENUE_RULES.find(([pattern]) => pattern.test(lower));
  if (matched) {
    const base = sampleLocations.find((loc) => loc.id === matched[1]);
    return {
      ...(base || {}),
      id: matched[1],
      name,
      location_type: /ground/i.test(lower) ? 'sports' : 'venue',
      description: cleanText(row.venue?.address) || name,
    };
  }
  return {
    id: `offloc-${slugify(name) || 'venue'}`,
    name,
    location_type: 'venue',
    description: cleanText(row.venue?.address) || name,
    map_x: null,
    map_y: null,
    is_published: true,
  };
}

function imageUrl(row) {
  const slug = row.slug || slugify(row.title);
  return LOCAL_ARTWORK.get(slug) || '';
}

function participationOf(row) {
  const p = row.participation || {};
  if (String(p.type).toUpperCase() !== 'TEAM') return 'Solo';
  const min = Number(p.minTeamSize) || 1;
  const max = Number(p.maxTeamSize) || min;
  return min === max ? `Team (${min})` : `Team (${min}-${max})`;
}

/** Build the same detail URL the official events page uses. */
export function officialEventUrl(row) {
  const key = String(row.categoryName || row.category || '').toLowerCase();
  const category = CATEGORY_CODES[key] || slugify(row.categoryName || 'events').toUpperCase() || 'EVENTS';
  const subcategory = row.subcategoryName || row.subcategoryCode || 'General';
  const slug = row.slug || slugify(row.title) || row._id;
  return [OFFICIAL_EVENTS_SITE, encodeURIComponent(category), encodeURIComponent(subcategory), encodeURIComponent(slug)]
    .filter(Boolean)
    .join('/');
}

function coordinatorList(row) {
  const groups = [
    ['Faculty', row.coordinators?.faculty],
    ['Student', row.coordinators?.student],
  ];
  return groups.flatMap(([role, list]) =>
    (Array.isArray(list) ? list : [])
      .map((c) => {
        const name = cleanText(c.name);
        const phone = cleanText(c.phone);
        const email = cleanText(c.email);
        const designation = cleanText(c.designation);
        if (!name && !phone && !email) return null;
        return { role, name: name || 'Coordinator', phone, email, designation };
      })
      .filter(Boolean)
  );
}

function ruleList(row) {
  return (Array.isArray(row.rules) ? row.rules : [])
    .map((rule) => cleanText(typeof rule === 'string' ? rule : rule?.text || rule?.description || rule?.rule || ''))
    .filter(Boolean);
}

/** Map one official API row into the shape our event cards and detail page use. */
export function mapOfficialEvent(row) {
  const description = cleanText(row.description);
  const rules = ruleList(row);
  const venue = venueFor(row);
  const schedule = row.schedule || {};
  const slug = row.slug || slugify(row.title) || row._id;

  return {
    id: row._id || slug,
    slug,
    title: cleanText(row.title) || 'Untitled event',
    description: [description, rules.length ? `Rules: ${rules.join(' • ')}` : ''].filter(Boolean).join('\n\n'),
    category: categoryKey(row),
    arena: arenaOf(row.categoryName),
    event_date: dateOnly(schedule.fromDate),
    end_date: dateOnly(schedule.toDate),
    start_time: clockTime(schedule.startTime),
    end_time: clockTime(schedule.endTime),
    registration_deadline: dateOnly(schedule.regDeadline),
    participation: participationOf(row),
    venue_name: venue.name,
    venue_address: cleanText(row.venue?.address) || venue.name,
    coordinators: coordinatorList(row),
    rules,
    image_url: imageUrl(row),
    location_id: venue.id,
    location: venue,
    status: String(row.status || '').toUpperCase() === 'PUBLISHED' ? 'published' : 'cancelled',
    featured: SPOTLIGHT_SLUGS.has(slug),
    official_updated_at: row.updatedAt || row.createdAt || null,
    official_url: officialEventUrl(row),
    official_api_url: OFFICIAL_EVENTS_API,
    _official: true,
  };
}

/** Read the GitHub-synced copy of the official feed. */
export async function fetchOfficialEvents({ signal } = {}) {
  const url = `${OFFICIAL_EVENTS_FILE}?t=${Date.now()}`;
  const res = await fetch(url, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`Official events file is unavailable (${res.status}).`);
  const json = await res.json();
  const rows = Array.isArray(json) ? json : json?.data;
  if (!Array.isArray(rows) || !rows.length) throw new Error('The official events file has no rows yet.');
  return {
    events: rows.map(mapOfficialEvent),
    fetchedAt: json.fetchedAt || null,
    source: json.source || OFFICIAL_EVENTS_API,
  };
}

/** Short stable version tag for the current feed contents. */
export function feedVersion(events) {
  const stamp = events
    .map((e) => [
      e.id,
      e.official_updated_at || '',
      e.title,
      e.event_date,
      e.start_time,
      e.venue_name,
      e.image_url,
      e.featured,
      e.description,
    ].join(':'))
    .join('|');
  let hash = 0;
  for (let i = 0; i < stamp.length; i++) hash = (hash * 31 + stamp.charCodeAt(i)) >>> 0;
  return `official-${events.length}-${hash.toString(36)}`;
}

export function officialLink(label = 'Official events', href = OFFICIAL_EVENTS_SITE, iconName = 'external-link') {
  const url = safeUrl(href, OFFICIAL_EVENTS_SITE);
  return `<a class="btn btn-sm btn-ghost" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon(iconName, { size: 15 })} ${esc(label)}</a>`;
}
