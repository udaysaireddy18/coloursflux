/**
 * Adapter for the official Colours events feed.
 *
 * The official API rejects browser requests from other origins, so a scheduled
 * GitHub Action mirrors the feed into `assets/data/official-events.json`.
 * This module reads that same-origin copy and merges it into the local event
 * schedule without touching event artwork.
 */
import { APP, FALLBACK_CONFIG } from './config.js';
import { sampleLocations } from './sample-data.js';
import { slugify } from './util.js';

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
 * Artwork for events that only exist in the official feed. Existing local
 * events always keep their own `image_url`; the official banner is never used.
 */
const OFFICIAL_ARTWORK = new Map([
  ['dance-classical-group', 'assets/img/events/dance-group.jpg'],
  ['dance-classical-solo', 'assets/img/events/dance-solo.jpg'],
  ['dance-non-classical-solo', 'assets/img/events/dance-solo.jpg'],
  ['dance-western-folk-hiphop--group', 'assets/img/events/dance-group.jpg'],
  ['instrumental--group', 'assets/img/events/instrumental.jpg'],
  ['instrumental--solo', 'assets/img/events/instrumental.jpg'],
  ['singing--solo', 'assets/img/events/singing.jpg'],
  ['singing--group', 'assets/img/events/singing.jpg'],
  ['skit---drama', 'assets/img/events/skit.jpg'],
  ['dance-duet', 'assets/img/events/dance-duet.jpg'],
  ['running', 'assets/img/events/running.jpg'],
  ['100-mts--women', 'assets/img/events/relay.jpg'],
  ['jumping---throwing', 'assets/img/events/jumping.jpg'],
  ['football', 'assets/img/events/football-men.jpg'],
  ['volleyball', 'assets/img/events/volleyball-men.jpg'],
  ['basketball', 'assets/img/events/basketball-men.jpg'],
  ['kabaddi', 'assets/img/events/kabaddi-men.jpg'],
  ['kho-kho', 'assets/img/events/kho-kho-men.jpg'],
  ['throwball', 'assets/img/events/throwball-women.jpg'],
  ['table-tennis-singles', 'assets/img/events/table-tennis-singles-men.jpg'],
]);

/** Local artwork for future feed-only events we have no dedicated photo for. */
const FALLBACK_ARTWORK = {
  dance: 'assets/img/events/dance-group.jpg',
  music: 'assets/img/events/instrumental.jpg',
  theatre: 'assets/img/events/skit.jpg',
  literature: 'assets/img/events/sahityam.jpg',
  fashion: 'assets/img/events/fashion-show.jpg',
  arts: 'assets/img/events/spot-painting.jpg',
  sports: 'assets/img/events/running.jpg',
  tech: 'assets/img/events/movie-making.jpg',
  other: 'assets/img/events/treasure-hunt.jpg',
};

/**
 * First-run links between official slugs and the local schedule. After one
 * sync each local event remembers its official slug, so later title changes
 * still update the same card.
 */
const OFFICIAL_ALIASES = new Map([
  ['dance-classical-group', 'dance-group'],
  ['dance-classical-solo', 'dance-solo'],
  ['instrumental--group', 'instrumental'],
  ['singing--solo', 'singing'],
  ['skit---drama', 'skit'],
  ['dance-duet', 'dance-duet'],
  ['running', 'running'],
  ['100-mts--women', 'relay'],
  ['jumping---throwing', 'jumping'],
  ['football', 'football-men'],
  ['volleyball', 'volleyball-men'],
  ['basketball', 'basketball-men'],
  ['kabaddi', 'kabaddi-men'],
  ['kho-kho', 'kho-kho-men'],
  ['throwball', 'throwball-women'],
  ['table-tennis-singles', 'table-tennis-singles-men'],
]);

const VENUE_RULES = [
  [/ratan tata/i, 'loc-rtb'],
  [/cotton bhavan/i, 'loc-cotton'],
  [/visweswaraya/i, 'loc-visweswaraya'],
  [/ramanujan.*ground|tower ground/i, 'loc-ramanujan-ground'],
  [/ramanujan bhavan/i, 'loc-ramanujan'],
  [/klb ground|kl rao ground|k l rao ground/i, 'loc-klrao-ground'],
  [/kl rao bhavan|k l rao bhavan/i, 'loc-klrao-bhavan'],
  [/bpd ground/i, 'loc-bpd-ground'],
  [/incubation centre/i, 'loc-incubator'],
  [/school of pharmacy|college of pharmacy|pharmacy/i, 'loc-acop'],
  [/newton bhavan/i, 'loc-newton'],
  [/c\s*v\s*raman/i, 'loc-cvraman-bhavan'],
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

function imageUrl(row, category) {
  const slug = row.slug || slugify(row.title);
  return OFFICIAL_ARTWORK.get(slug) || FALLBACK_ARTWORK[category] || FALLBACK_ARTWORK.other;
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
  const category = categoryKey(row);

  return {
    id: row._id || slug,
    slug,
    title: cleanText(row.title) || 'Untitled event',
    description: [description, rules.length ? `Rules: ${rules.join(' • ')}` : ''].filter(Boolean).join('\n\n'),
    category,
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
    image_url: imageUrl(row, category),
    location_id: venue.id,
    location: venue,
    status: String(row.status || '').toUpperCase() === 'PUBLISHED' ? 'published' : 'cancelled',
    featured: false,
    official_updated_at: row.updatedAt || row.createdAt || null,
    official_url: officialEventUrl(row),
    official_api_url: OFFICIAL_EVENTS_API,
    _official: true,
  };
}

function titleKey(value) {
  return slugify(value || '').replace(/-(men|women)$/, '');
}

function genderOf(title) {
  const match = String(title || '').match(/\((men|women)\)/i);
  if (!match) return '';
  return match[1][0].toUpperCase() + match[1].slice(1).toLowerCase();
}

function mergedTitle(local, official) {
  const base = official.title || local.title;
  const gender = genderOf(local.title);
  if (gender && !genderOf(base)) return `${base} (${gender})`;
  return base;
}

function localMatchFor(official, locals, used) {
  const direct = locals.find((e) => e.official_slug === official.slug && !used.has(e.slug));
  if (direct) return direct;

  const alias = OFFICIAL_ALIASES.get(official.slug);
  if (alias) {
    const target = locals.find((e) => e.slug === alias && !used.has(e.slug));
    if (target) return target;
  }

  const slugTarget = locals.find((e) => e.slug === official.slug && !used.has(e.slug));
  if (slugTarget) return slugTarget;

  const key = titleKey(official.title);
  return locals.find((e) => titleKey(e.title) === key && !used.has(e.slug)) || null;
}

/** Apply official fields to a local event without touching its identity or image. */
function mergeLocalEvent(local, official) {
  return {
    ...local,
    title: mergedTitle(local, official),
    description: official.description || local.description,
    category: official.category || local.category,
    arena: official.arena || local.arena,
    event_date: official.event_date || local.event_date,
    end_date: official.end_date || local.end_date,
    start_time: official.start_time || local.start_time,
    end_time: official.end_time || local.end_time,
    registration_deadline: official.registration_deadline || local.registration_deadline,
    participation: official.participation || local.participation,
    venue_name: official.venue_name || local.venue_name,
    venue_address: official.venue_address || local.venue_address,
    location_id: official.location_id || local.location_id,
    location: official.location || local.location,
    coordinators: official.coordinators?.length ? official.coordinators : local.coordinators,
    rules: official.rules?.length ? official.rules : local.rules,
    status: official.status || local.status,
    official_slug: official.slug,
    official_updated_at: official.official_updated_at,
    official_url: official.official_url,
    official_api_url: official.official_api_url,
    // image_url, id, slug and featured deliberately stay local.
  };
}

/**
 * Merge official events into the local schedule.
 * Local-only events are kept untouched, official-only events are added, and
 * matched events keep their local id, slug, featured flag and image.
 * Events added by an earlier merge are recomputed on each run, so removals in
 * the feed also disappear from the site.
 */
export function mergeOfficialEvents(baseEvents, officialEvents) {
  const locals = baseEvents.filter((e) => !e._officialOnly);
  const used = new Set();
  const merged = locals.map((local) => {
    const official = officialEvents.find((row) => {
      if (used.has(row.slug)) return false;
      return localMatchFor(row, locals, used) === local;
    });
    if (!official) return local;
    used.add(official.slug);
    return mergeLocalEvent(local, official);
  });

  for (const official of officialEvents) {
    if (!used.has(official.slug)) merged.push({ ...official, _officialOnly: true });
  }

  return merged;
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

/** Short stable version tag for the current merged schedule. */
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
