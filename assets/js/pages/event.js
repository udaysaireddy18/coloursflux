import store from '../store.js';
import {
  mountChrome,
  mountSyncBar,
  spotlight,
  emptyState,
  wireBookmarks,
  categoryOf,
  imgTag,
  phaseBadge,
  eventPhase,
  toast,
  mountMotion,
} from '../ui.js';
import { mountIcons, icon } from '../icons.js';
import { esc, param, formatDay, formatDayShort, formatTimeRange, slugify } from '../util.js';

const $ = (sel) => document.querySelector(sel);

let current = null;

function findEvent() {
  const key = param('slug') || param('id');
  if (!key) return null;
  return (
    store.publishedEvents().find((e) => e.slug === key || e.id === key) ||
    store.state.events.find((e) => e.id === key) ||
    null
  );
}

/** Split the description into readable copy, rules and contacts. */
function infoParts(ev) {
  const raw = String(ev.description || '');
  const chunks = raw.split(/\n\s*\nRules:\s*/i);
  const intro = (chunks[0] || 'Full description will be published by the organisers.').trim();
  const inlineRules = chunks[1] || '';

  let rules = (Array.isArray(ev.rules) ? ev.rules : [])
    .map((r) => String(r || '').trim())
    .filter(Boolean);
  if (!rules.length && inlineRules) {
    rules = inlineRules
      .split(/\s*(?:•|\n)\s*/)
      .map((r) => r.trim())
      .filter(Boolean);
  }

  // Older cached records stored coordinators as "Faculty: Name · phone" strings.
  const coords = (Array.isArray(ev.coordinators) ? ev.coordinators : []).map((c) => {
    if (c && typeof c === 'object') return c;
    const [rolePart, rest = ''] = String(c || '').split(':');
    const bits = rest
      .split('·')
      .map((b) => b.trim())
      .filter(Boolean);
    return {
      role: rolePart.trim(),
      name: bits[0] || 'Coordinator',
      phone: bits.find((b) => /^\+?\d[\d\s-]{6,}$/.test(b)) || '',
      email: '',
      designation: '',
    };
  });

  return { intro, rules, coords };
}

function initialsOf(name) {
  const clean = String(name || '?')
    .replace(/^(?:Dr\.?|Mr\.?|Mrs\.?|Ms\.?|Prof\.?)\s+/i, '')
    .trim();
  const letters = clean
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
  return letters || '?';
}

function icsFor(ev) {
  const date = (ev.event_date || '').replace(/-/g, '');
  const start = (ev.start_time || '09:00:00').replace(/:/g, '').slice(0, 6);
  const end = (ev.end_time || ev.start_time || '10:00:00').replace(/:/g, '').slice(0, 6);
  const loc = store.locationOf(ev);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ColoursFlux//Festival//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${ev.id}@coloursflux`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
    `DTSTART:${date}T${start}`,
    `DTEND:${date}T${end}`,
    `SUMMARY:${(ev.title || '').replace(/[,;\\]/g, ' ')}`,
    `LOCATION:${(loc?.name || 'Aditya University').replace(/[,;\\]/g, ' ')}`,
    `DESCRIPTION:${(ev.description || '').replace(/\n/g, '\\n').replace(/[,;\\]/g, ' ')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
}

function downloadIcs(ev) {
  const url = URL.createObjectURL(icsFor(ev));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slugify(ev.title) || 'colours-event'}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast('Calendar file downloaded.', { type: 'success' });
}

async function share(ev) {
  const url = location.href;
  const data = { title: ev.title, text: `${ev.title} — ${formatDay(ev.event_date)}`, url };
  if (navigator.share) {
    try {
      await navigator.share(data);
      return;
    } catch {
      /* user cancelled — fall through to clipboard */
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('Link copied to clipboard.', { type: 'success' });
  } catch {
    toast('Copy this page address from your browser bar to share.', { type: 'info' });
  }
}

function renderNotFound() {
  document.title = 'Event not found · ColoursFlux';
  $('#event-root').innerHTML = emptyState({
    iconName: 'calendar',
    title: 'Event not found',
    text: 'This event may have been unpublished, renamed, or the link is incomplete. Saved offline data may be out of date.',
    action: '<a class="btn btn-sm btn-outline" href="events.html">Back to the schedule</a>',
    headingLevel: 1,
  });
}

function render(ev) {
  current = ev;
  const previous = new URL(document.referrer || location.href);
  if(previous.origin===location.origin && previous.pathname.endsWith('/events.html')) $('#return-events').href=previous.href;
  const cat = categoryOf(ev.category);
  const loc = store.locationOf(ev);
  const saved = store.isBookmarked(ev.id);
  const isCancelled = ev.status === 'cancelled';
  const { intro, rules, coords } = infoParts(ev);
  const foldAt = 5;
  const dayLabel = formatDay(ev.event_date, { long: true });
  const timeLabel = formatTimeRange(ev.start_time, ev.end_time) || 'Time to be announced';
  const venueName = loc?.name || 'Venue to be announced';
  const mapsUrl =
    loc && loc.latitude != null && loc.longitude != null
      ? `https://www.google.com/maps/search/?api=1&query=${loc.latitude},${loc.longitude}`
      : null;

  document.title = `${ev.title} · ColoursFlux`;
  $('#crumb-current').textContent = ev.title;

  const relevance = other =>
    (other.category===ev.category ? 4 : 0) +
    (ev.location_id && other.location_id===ev.location_id ? 2 : 0) +
    (ev.event_date && other.event_date===ev.event_date ? 1 : 0);
  const related = store.publishedEvents()
    .filter(other=>other.id!==ev.id && other.status!=='cancelled' && relevance(other))
    .sort((a,b)=>relevance(b)-relevance(a)).slice(0,3);
  const room = intro.match(/Venue:\s*([^.!?]+)/i)?.[1];

  $('#event-root').innerHTML = `
    <article class="festival-ticket" aria-label="Event ticket">
      <div class="ticket-main">
        <header><b>Colours 2K27</b><span>${icon(cat.icon,{size:17})} ${esc(ev.arena==='Culturals'?'Cultural':ev.arena && ev.arena!=='Other'?ev.arena:cat.label)}</span></header>
      <div class="ticket-photo">
        ${imgTag(ev.image_url,'',{eager:true})}
        <h1>${esc(ev.title.replace(/\s*\(/g,' (').replace(/-(solo|group|duet)/gi,' · $1'))}</h1>
      </div>
      </div>
      <div class="ticket-info">
        <div class="ticket-fields">
          <div class="when">
            <small>Aditya University</small>
            <strong title="${esc(dayLabel)}" aria-label="${esc(dayLabel)}">${esc(formatDayShort(ev.event_date))}</strong>
            <span title="Indian Standard Time">${esc(timeLabel)}</span>
          </div>
          <div class="ticket-status">${phaseBadge(ev)}${ev.featured?'Featured event':''}</div>
          <div class="where"><small>${icon('map-pin',{size:16})} Venue</small>
            <strong>${esc(venueName)}</strong>
            ${loc?`<a href="map.html?location=${encodeURIComponent(loc.id)}">View campus map ${icon('arrow-up-right',{size:15})}</a>`:''}
            ${mapsUrl?`<a href="${esc(mapsUrl)}" target="_blank" rel="noopener">Google Maps ↗</a>`:''}
          </div>
        </div>
        <div class="pass-actions">
          <button class="btn btn-primary" data-save-event aria-pressed="${saved}">
            ${icon('bookmark', { size: 16 })} <span>${saved ? 'Saved to My fest' : 'Save to My fest'}</span>
          </button>
          <button class="btn" data-calendar>${icon('calendar', { size: 16 })} Calendar</button>
          <button class="btn btn-ghost" data-share>${icon('share', { size: 16 })} Share</button>
        </div>
      </div>
    </article>
        ${isCancelled
          ? `<div class="cancelled-banner" style="margin-top:16px">${icon('alert-triangle', { size: 18 })}
              <div><b>This event has been cancelled.</b><br />The organiser has marked it cancelled. Check Announcements for any replacement or refund information.</div>
            </div>`
          : ''}

    <nav class="pass-nav" aria-label="Event sections">
      <a href="#about-heading">Overview</a>
      ${rules.length?'<a href="#rules-heading">Rules</a>':''}
      ${coords.length?'<a href="#organisers">Organisers</a>':''}
      ${!isCancelled?'<a href="https://colours.adityauniversity.in/events" target="_blank" rel="noopener">Register ↗</a>':''}
    </nav>
    <div class="event-notes">
      <article>
        <section class="overview" aria-labelledby="about-heading">
          <h2 id="about-heading" class="info-heading">${icon('sparkles', { size: 15 })} About this event</h2>
          <p>${esc(intro)}</p>
        </section>

        ${rules.length
          ? `<section class="instructions" aria-labelledby="rules-heading">
              <div class="rules-head">
                <h2 id="rules-heading">${icon('list', { size: 16 })} Format &amp; rules</h2>
                <span class="rules-count">${rules.length} points</span>
              </div>
              <ol class="rule-list">
                ${rules
                  .map(
                    (rule, i) => `<li class="rule-item"${i >= foldAt && rules.length > foldAt ? ' hidden' : ''}>
                      <span class="rule-num">${String(i + 1).padStart(2, '0')}</span><span>${esc(rule)}</span>
                    </li>`
                  )
                  .join('')}
              </ol>
              ${rules.length > foldAt
                ? `<button type="button" class="rules-more" data-rules-more>${icon('chevron-down', { size: 14 })} Show ${rules.length - foldAt} more rules</button>`
                : ''}
            </section>`
          : ''}

        <div class="pill-note" style="margin-top:20px">
          ${icon('info', { size: 16 })}
          <span>Timings can change. <a href="announcements.html">Check festival updates ↗</a></span>
        </div>
      </article>

      <aside class="hosts">
        ${ev.participation || ev.arena || ev.registration_deadline
          ? `<div class="divider"></div>
             <h3>Participation</h3>
             <div class="info-chips">
               ${ev.participation ? `<span class="info-chip">${icon('users', { size: 14 })} ${esc(ev.participation)}</span>` : ''}
               ${ev.arena ? `<span class="info-chip">${icon('layers', { size: 14 })} ${esc(ev.arena)} arena</span>` : ''}
               ${ev.registration_deadline ? `<span class="info-chip">${icon('clock', { size: 14 })} Register by ${esc(formatDayShort(ev.registration_deadline))}</span>` : ''}
             </div>`
          : ''}
        ${coords.length
          ? `<div class="divider"></div>
             <h3 id="organisers">Organisers</h3>
             <div class="contact-list">
               ${coords
                 .map((c) => {
                   const name = esc(c.name || 'Coordinator');
                   const phone = String(c.phone || '').replace(/[^\d+]/g, '');
                   return `<div class="contact-card">
                     <span class="contact-avatar" aria-hidden="true">${esc(initialsOf(c.name))}</span>
                     <div class="contact-body">
                       <b>${name}</b>
                       <small>${esc(c.role || 'Contact')}${c.designation ? ` · ${esc(c.designation)}` : ''}</small>
                       <div class="contact-links">
                         ${phone ? `<a href="tel:${esc(phone)}" aria-label="Call ${name}">${icon('phone', { size: 13 })} Call</a>` : ''}
                         ${c.email ? `<a href="mailto:${esc(c.email)}" aria-label="Email ${name}">${icon('mail', { size: 13 })} Email</a>` : ''}
                       </div>
                     </div>
                   </div>`;
                 })
                 .join('')}
             </div>`
          : ''}
        <div class="divider"></div>
        <h3>Venue guide</h3>
        <p class="room-label">${esc(room || venueName)}</p>
        ${loc?`<a class="venue-link" href="map.html?location=${encodeURIComponent(loc.id)}">Find on campus ↗</a>`:''}
        <div class="status-note">
          <span class="badge ${isCancelled ? 'badge-red' : ev.featured ? 'badge-magenta' : 'badge-neutral'}">${isCancelled ? 'Cancelled' : ev.featured ? 'Featured event' : 'Scheduled'}</span>
        </div>
        <div class="divider"></div>
        <a class="btn btn-sm btn-ghost btn-block" href="events.html">${icon('arrow-left', { size: 15 })} All events</a>
      </aside>
    </div>

    ${related.length ? `<section class="chapter">
      <div class="chapter-head"><h2>Related <em>events</em></h2><a href="events.html">All events ↗</a></div>
      <div class="spots">${related.map(spotlight).join('')}</div>
    </section>` : ''}
  `;

  const saveBtn = document.querySelector('[data-save-event]');
  saveBtn?.addEventListener('click', () => {
    const next = store.toggleBookmark(ev.id);
    saveBtn.setAttribute('aria-pressed', String(next));
    saveBtn.querySelector('span').textContent = next ? 'Saved to My fest' : 'Save to My fest';
    toast(next ? 'Event saved to this device.' : 'Event removed from saved events.', { type: next ? 'success' : 'info' });
  });

  document.querySelector('[data-calendar]')?.addEventListener('click', () => downloadIcs(ev));
  document.querySelector('[data-share]')?.addEventListener('click', () => share(ev));
  document.querySelector('[data-rules-more]')?.addEventListener('click', (e) => {
    document.querySelectorAll('.rule-item[hidden]').forEach((li) => {
      li.hidden = false;
    });
    e.currentTarget.remove();
  });
  mountIcons($('#event-root'));
}

async function boot() {
  mountChrome();
  mountIcons();
  await store.init();
  mountChrome();

  const ev = findEvent();
  if (!ev) {
    renderNotFound();
  } else {
    render(ev);
    const phase = eventPhase(ev);
    if (phase === 'cancelled') {
      $('#event-status').innerHTML = `<div class="sync-bar" data-tone="error">${icon('alert-triangle', { size: 16 })}<span>This event is cancelled. Details are kept online for reference.</span></div>`;
    } else {
      mountSyncBar($('#event-status'));
    }
  }

  store.subscribe((type) => {
    if (type !== 'sync' && type !== 'wipe') return;
    const next = findEvent();
    if (next) render(next);
    else renderNotFound();
  });

  mountMotion(document);
  wireBookmarks(document);
  document.querySelectorAll('[data-icon]').forEach(() => mountIcons());
  mountIcons();
}

boot();
