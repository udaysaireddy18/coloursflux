import store from '../store.js';
import {
  mountChrome,
  mountSyncBar,
  imgTag,
  scheduleRow,

  emptyState,
  wireBookmarks,
  wireDataDownload,
  categoryOf,
  mountMotion,
} from '../ui.js';
import { mountIcons, icon } from '../icons.js';
import { esc, debounce, param, formatTime, formatTimeRange, formatDayShort, uniqueDays, groupBy, formatDay, sortByDate } from '../util.js';

const $ = (sel) => document.querySelector(sel);

const filters = {
  q: param('q'),
  day: param('day'),
  cat: param('cat'),
  venue: param('venue'),
  saved: param('saved') === '1',
  view: param('view') === 'schedule' ? 'schedule' : 'grid',
};

let allEvents = [];

function syncUrl() {
  const url = new URL(location.href);
  const map = { q: filters.q, day: filters.day, cat: filters.cat, venue: filters.venue, view: filters.view };
  for (const [k, v] of Object.entries(map)) {
    if (v) url.searchParams.set(k, v);
    else url.searchParams.delete(k);
  }
  if (filters.saved) url.searchParams.set('saved', '1');
  else url.searchParams.delete('saved');
  history.replaceState(null, '', url);
}

function buildControls() {
  const days = uniqueDays(allEvents);
  const daySel = $('#day-filter');
  daySel.innerHTML = `<option value="">All days</option>${days
    .map((d) => `<option value="${esc(d)}">${esc(formatDay(d))}</option>`)
    .join('')}`;
  daySel.value = filters.day;

  const venues = [...groupBy(allEvents, (e) => store.locationOf(e)?.name || 'TBA').keys()].sort();
  const venueSel = $('#venue-filter');
  venueSel.innerHTML = `<option value="">All venues</option>${venues
    .map((v) => `<option value="${esc(v)}">${esc(v)}</option>`)
    .join('')}`;
  venueSel.value = filters.venue;

  const counts = new Map();
  allEvents.forEach((e) => {
    const key = e.category || 'other';
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  const order = ['sports','dance','music','theatre','arts'];
  const cats = [...new Set([...order.filter(c=>counts.has(c)), ...counts.keys()])];
  $('#category-chips').innerHTML = ['', ...cats].map(c=>{
    const label = c ? categoryOf(c).label : 'All events';
    const photo = ({music:'assets/img/events/singing.jpg',arts:'assets/img/events/spot-painting.jpg',theatre:'assets/img/events/skit.jpg'})[c] || allEvents.find(e=>e.category===c)?.image_url;
    return `<button data-cat="${esc(c)}" aria-pressed="${filters.cat===c}"><span>${photo?imgTag(photo,'',{eager:true}):icon('sparkles',{size:26})}</span>${esc(label)}</button>`;
  }).join('');
  const active = $('#category-chips [aria-pressed=true]');
  if(active) $('#category-chips').scrollLeft = active.offsetLeft - 8;

  $('#saved-toggle').setAttribute('aria-pressed', String(filters.saved));
  $('#event-search').value = filters.q;
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === filters.view)));
}

function applyFilters() {
  const q = filters.q.trim().toLowerCase().replace(/^sings?$/, 'singing');
  return sortByDate(
    allEvents.filter((ev) => {
      if (filters.day && ev.event_date !== filters.day) return false;
      if (filters.cat && ev.category !== filters.cat) return false;
      if (filters.venue && (store.locationOf(ev)?.name || 'TBA') !== filters.venue) return false;
      if (filters.saved && !store.isBookmarked(ev.id)) return false;
      if (q) {
        const loc = store.locationOf(ev);
        const names = (ev.coordinators || []).map(c => c.name || c).join(" ");
        const haystack = `${names} ${ev.title} ${ev.description || ''} ${ev.category || ''} ${categoryOf(ev.category).label} ${loc?.name || ''}`.toLowerCase();
        if (!q.split(/\s+/).every(word => haystack.includes(word))) return false;
      }
      return true;
    })
  );
}

function programmeCard(ev,index) {
  const venue = store.locationOf(ev)?.name || 'Venue TBA';
  const host = ev.coordinators?.[0]?.name;
  const saved = store.isBookmarked(ev.id);
  return `<article class="gig" style="--i:${Math.min(index,5)}">
    <a href="event.html?slug=${encodeURIComponent(ev.slug||ev.id)}">
      <div class="gig-photo">${imgTag(ev.image_url,'',{eager:index<4})}<b>${esc(formatDayShort(ev.event_date))}<br>${esc(formatTime(ev.start_time)||"TBA")}</b></div>
      <div class="gig-copy">
        <small>${esc(categoryOf(ev.category).label)}${ev.status==='cancelled'?' · CANCELLED':''}</small>
        <h2>${esc(ev.title.replace(/\s*\(/g,' (').replace(/\)(?=[A-Za-z])/g,') ').replace(/-(solo|group|duet)/gi,' · $1'))}</h2>
        <span>${icon('clock',{size:16})}${esc(formatTimeRange(ev.start_time,ev.end_time)||'Time TBA')}</span>
        <span>${icon('map-pin',{size:16})}${esc(venue)}</span>
        ${host?`<span class="gig-host">${icon('users',{size:16})}${esc(host)}</span>`:''}
      </div>
    </a>
    <button data-bookmark="${esc(ev.id)}" aria-label="${saved?'Remove from saved events':'Save this event'}" aria-pressed="${saved}">${icon('bookmark',{size:17})}</button>
  </article>`;
}

function render() {
  const host = $('#events-results');
  const count = $('#results-count');
  const rows = applyFilters();
  const days = uniqueDays(rows);
  host.classList.toggle("is-agenda",filters.view==="schedule");


  $('#dates-bar').innerHTML = ['', ...uniqueDays(allEvents)].map((d,i) =>
    `<button data-date="${esc(d)}" aria-pressed="${filters.day === d}">${i ? esc(formatDay(d).split(',')[0])+' '+Number(d.slice(8))+' Jan' : 'All days'}</button>`).join('');
  $('#dates-bar').onclick = e => {
    const day = e.target.closest('[data-date]');
    if (!day) return;
    $('#day-filter').value = day.dataset.date;
    $('#day-filter').dispatchEvent(new Event('change'));
    $('#dates-bar [aria-pressed=true]')?.focus({preventScroll:true});
  };

  count.textContent = rows.length
    ? `${rows.length} event${rows.length === 1 ? '' : 's'} · ${days.length} day${days.length === 1 ? '' : 's'}`
    : 'No matching events';

  if (!allEvents.length) {
    host.innerHTML = emptyState({
      iconName: 'calendar',
      title: 'The schedule is not published yet',
      text: 'Organisers have not published events. Announcements will confirm when the schedule goes live.',
      action: '<a class="btn btn-sm btn-outline" href="announcements.html">Read announcements</a>',
    });
    mountMotion(host);
    return;
  }

  if (!rows.length) {
    host.innerHTML = emptyState({
      iconName: 'search',
      title: 'Nothing matches those filters',
      text: filters.saved
        ? 'You have not saved any events yet. Tap the bookmark icon on an event card to keep it on this device.'
        : 'Try a different day, category or search term.',
      action: '<button class="btn btn-sm btn-outline" data-clear>Clear filters</button>',
    });
    host.querySelector('[data-clear]')?.addEventListener('click', clearFilters);
    mountMotion(host);
    return;
  }

  if (filters.view === 'grid') {
    host.innerHTML = `<div class="gig-grid">${rows.map(programmeCard).join('')}</div>`;
    mountMotion(host);
    return;
  }

  host.innerHTML = [...groupBy(rows,e=>e.event_date||'TBA')].map(([date,list])=>{
    return `<section class="agenda">
      <h2>${esc(date==='TBA'?'Date pending':formatDay(date,{long:true}))}<span>${list.length} event${list.length===1?'':'s'}</span></h2>
      <div class="schedule-list">${list.map(scheduleRow).join('')}</div>
    </section>`;
  }).join('');
  mountMotion(host);

}

function clearFilters() {
  Object.assign(filters, { q: '', day: '', cat: '', venue: '', saved: false });
  buildControls();
  syncUrl();
  render();
}

function bind() {
  $('#reset-all').onclick = clearFilters;
  $('#event-search').addEventListener(
    'input',
    debounce((e) => {
      filters.q = e.target.value;
      syncUrl();
      render();
    }, 180)
  );

  $('#day-filter').addEventListener('change', (e) => {
    filters.day = e.target.value;
    syncUrl();
    render();
  });

  $('#venue-filter').addEventListener('change', (e) => {
    filters.venue = e.target.value;
    syncUrl();
    render();
  });

  $('#category-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-cat]');
    if (!chip) return;
    filters.cat = chip.dataset.cat;
    document.querySelectorAll('#category-chips button').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
    syncUrl();
    render();
  });

  $('#saved-toggle').addEventListener('click', (e) => {
    filters.saved = !filters.saved;
    e.currentTarget.setAttribute('aria-pressed', String(filters.saved));
    syncUrl();
    render();
  });

  document.querySelectorAll('[data-view]').forEach((btn) =>
    btn.addEventListener('click', () => {
      filters.view = btn.dataset.view;
      document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      syncUrl();
      render();
    })
  );

  store.subscribe((type) => {
    if (type === 'sync' || type === 'wipe') {
      allEvents = store.publishedEvents();
      buildControls();
      render();
      return;
    }
    if (type === 'bookmarks' && filters.saved) render();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !document.querySelector('dialog[open]') && document.activeElement !== $('#event-search')) {
      e.preventDefault();
      $('#event-search').focus();
    }
  });
}

async function boot() {
  mountChrome();
  mountIcons();
  await store.init();

  mountChrome();
  allEvents = store.publishedEvents();
  buildControls();
  bind();
  render();
  mountSyncBar($('#events-status'));

  wireBookmarks(document);
  wireDataDownload(document.querySelector('[data-download-data]'));
  document.querySelectorAll('[data-icon]').forEach(() => mountIcons());
  mountIcons();
}

boot();

