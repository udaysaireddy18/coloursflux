import store from '../store.js';
import {
  mountChrome,
  mountSyncBar,
  eventCard,
  emptyState,
  wireBookmarks,
  categoryOf,
  imgTag,
  phaseBadge,
  eventPhase,
  toast,
  previewButton,
  mountMotion,
} from '../ui.js';
import { officialLink } from '../official-events.js';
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

/** Split the official description into readable copy, rules and contacts. */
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
  const cat = categoryOf(ev.category);
  const loc = store.locationOf(ev);
  const saved = store.isBookmarked(ev.id);
  const isCancelled = ev.status === 'cancelled';
  const { intro, rules, coords } = infoParts(ev);
  const foldAt = 5;
  const dayLabel = formatDay(ev.event_date, { long: true });
  const timeLabel = formatTimeRange(ev.start_time, ev.end_time) || 'Time to be announced';
  const venueName = loc?.name || 'Venue to be announced';
  const feeLabel = ev.registration_fee || 'Free';
  const mapsUrl =
    loc && loc.latitude != null && loc.longitude != null
      ? `https://www.google.com/maps/search/?api=1&query=${loc.latitude},${loc.longitude}`
      : null;

  document.title = `${ev.title} · ColoursFlux`;
  $('#crumb-current').textContent = ev.title;

  const related = store
    .publishedEvents()
    .filter((other) => other.id !== ev.id && (other.category === ev.category || other.location_id === ev.location_id))
    .slice(0, 3);

  $('#event-root').innerHTML = `
    <div class="detail-layout">
      <article>
        <div class="detail-hero">
          ${imgTag(ev.image_url, `${ev.title} artwork`, { eager: true })}
          ${previewButton(ev.image_url, ev.title, { cls: 'detail-preview' })}
          <div class="hero-tags">
            <span class="badge cat-badge-solid" style="--cat:${cat.color}">${icon(cat.icon, { size: 12 })} ${esc(cat.label)}</span>
            ${ev.featured ? `<span class="badge badge-magenta">${icon('star', { size: 12 })} Featured</span>` : ''}
            ${phaseBadge(ev)}
          </div>
        </div>

        <h1 class="detail-title">${esc(ev.title)}</h1>

        ${isCancelled
          ? `<div class="cancelled-banner" style="margin-top:16px">${icon('alert-triangle', { size: 18 })}
              <div><b>This event has been cancelled.</b><br />The organiser has marked it cancelled. Check Announcements for any replacement or refund information.</div>
            </div>`
          : ''}

        <div class="quick-facts" aria-label="Event at a glance">
          <div class="qfact">
            <span class="qfact-ico">${icon('calendar', { size: 17 })}</span>
            <b>${esc(formatDayShort(ev.event_date))}</b>
            <small>${esc(dayLabel.split(',')[0] || 'Day')} · Festival day</small>
          </div>
          <div class="qfact">
            <span class="qfact-ico">${icon('clock', { size: 17 })}</span>
            <b>${esc(timeLabel)}</b>
            <small>Campus time</small>
          </div>
          <div class="qfact">
            <span class="qfact-ico">${icon('map-pin', { size: 17 })}</span>
            <b title="${esc(venueName)}">${esc(venueName)}</b>
            <small>Venue</small>
          </div>
          <div class="qfact qfact-fee">
            <span class="qfact-ico">${icon('ticket', { size: 17 })}</span>
            <b>${esc(feeLabel)}</b>
            <small>Registration</small>
          </div>
        </div>

        <section class="about-panel" aria-labelledby="about-heading">
          <h2 id="about-heading" class="info-heading">${icon('sparkles', { size: 15 })} About this event</h2>
          <p>${esc(intro)}</p>
        </section>

        ${rules.length
          ? `<section class="rules-panel" aria-labelledby="rules-heading">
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

        <div class="cluster" style="margin-top:22px">
          <button class="btn btn-primary" data-save-event aria-pressed="${saved}">
            ${icon('bookmark', { size: 16 })} <span>${saved ? 'Saved on this device' : 'Save this event'}</span>
          </button>
          <button class="btn" data-calendar>${icon('calendar', { size: 16 })} Add to calendar</button>
          <button class="btn btn-ghost" data-share>${icon('share', { size: 16 })} Share</button>
          ${ev.official_url ? officialLink('View on official site', ev.official_url) : ''}
        </div>

        <div class="pill-note" style="margin-top:20px">
          ${icon('info', { size: 16 })}
          <span>Timings are set by the festival organisers and can change on the day. This page works offline once loaded, but new changes need a connection.</span>
        </div>
      </article>

      <aside class="card side-card">
        <h3>Venue</h3>
        <div class="stack" style="--gap:10px">
          <div class="meta-row" style="align-items:flex-start">${icon('map-pin', { size: 16 })}<span style="white-space:normal">${esc(loc?.name || 'Venue to be announced')}</span></div>
          ${loc ? `<a class="btn btn-sm btn-outline btn-block" href="map.html?location=${encodeURIComponent(loc.id)}">${icon('map', { size: 15 })} Open campus map</a>` : ''}
          ${mapsUrl ? `<a class="btn btn-sm btn-ghost btn-block" href="${esc(mapsUrl)}" target="_blank" rel="noopener noreferrer">${icon('navigation', { size: 15 })} Open in maps</a>` : `<p class="micro dim">Directions appear once the organiser adds verified map coordinates for this venue.</p>`}
        </div>
        ${ev.participation || ev.arena || ev.registration_deadline
          ? `<div class="divider"></div>
             <h3>Good to know</h3>
             <div class="info-chips">
               ${ev.participation ? `<span class="info-chip">${icon('users', { size: 14 })} ${esc(ev.participation)}</span>` : ''}
               ${ev.arena ? `<span class="info-chip">${icon('layers', { size: 14 })} ${esc(ev.arena)} arena</span>` : ''}
               ${ev.registration_deadline ? `<span class="info-chip">${icon('clock', { size: 14 })} Register by ${esc(formatDayShort(ev.registration_deadline))}</span>` : ''}
             </div>`
          : ''}
        ${coords.length
          ? `<div class="divider"></div>
             <h3>Organiser contacts</h3>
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
        <h3>Status</h3>
        <div class="stack" style="--gap:8px">
          <span class="badge ${isCancelled ? 'badge-red' : ev.featured ? 'badge-magenta' : 'badge-neutral'}">${isCancelled ? 'Cancelled' : ev.featured ? 'Featured event' : 'Scheduled'}</span>
        </div>
        <div class="divider"></div>
        <a class="btn btn-sm btn-ghost btn-block" href="events.html">${icon('arrow-left', { size: 15 })} All events</a>
      </aside>
    </div>

    ${related.length ? `<section style="margin-top:44px">
      <div class="section-head"><div><span class="eyebrow">More like this</span><h2 style="margin-top:10px;font-size:1.4rem">Related events</h2></div></div>
      <div class="grid grid-3">${related.map(eventCard).join('')}</div>
    </section>` : ''}
  `;

  const saveBtn = document.querySelector('[data-save-event]');
  saveBtn?.addEventListener('click', () => {
    const next = store.toggleBookmark(ev.id);
    saveBtn.setAttribute('aria-pressed', String(next));
    saveBtn.querySelector('span').textContent = next ? 'Saved on this device' : 'Save this event';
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
