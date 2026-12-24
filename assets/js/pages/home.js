import store from '../store.js';
import {
  mountChrome,

  mountCountdown,
  mountSyncBar,
  spotlight,

  emptyState,
  wireBookmarks,
  wireDataDownload,

  locationTypeOf,
  imgTag,
  mountMotion,
} from '../ui.js';
import { mountIcons, icon } from '../icons.js';
import { esc } from '../util.js';
import { registerServiceWorker, mountInstallButtons } from '../pwa.js';

const $ = (sel) => document.querySelector(sel);

function festivalRange() {
  const cfg = store.state.config;
  const tz = cfg.timezone || 'Asia/Kolkata';
  const start = new Date(cfg.festival_start);
  const end = new Date(cfg.festival_end || cfg.festival_start);
  if (Number.isNaN(start.getTime())) return 'Dates to be announced';
  const fmt = (d, opts) =>
    new Intl.DateTimeFormat('en-IN', { timeZone: tz, ...opts }).format(d);
  const sameMonth =
    fmt(start, { month: 'short', year: 'numeric' }) === fmt(end, { month: 'short', year: 'numeric' });
  const startDay = fmt(start, { day: 'numeric' });
  const endDay = fmt(end, { day: 'numeric' });
  const month = fmt(start, { month: 'short' });
  const year = fmt(start, { year: 'numeric' });
  return sameMonth ? `${startDay} – ${endDay} ${month} ${year}` : `${startDay} ${month} – ${endDay} ${fmt(end, { month: 'short' })} ${year}`;
}

function festivalPhase() {
  const cfg = store.state.config;
  const start = new Date(cfg.festival_start).getTime();
  const end = new Date(cfg.festival_end || cfg.festival_start).getTime();
  if (Number.isNaN(start)) return { label: 'Dates TBA', cls: 'badge-purple' };
  const now = Date.now();
  if (now < start) return { label: 'Upcoming', cls: 'badge-purple' };
  if (now <= end) return { label: 'Live now', cls: 'badge-green' };
  return { label: 'Completed', cls: 'badge-neutral' };
}

function render() {
  const s = store.state;
  const events = store.publishedEvents();
  const announcements = store.publishedAnnouncements();

  // dates + phase
  const dates = $('#festival-dates');
  if (dates) dates.innerHTML = `${icon('calendar', { size: 15 })}<span>${esc(festivalRange())}</span>`;
  const phaseEl = $('#festival-phase');
  const phase = festivalPhase();
  if (phaseEl) {
    phaseEl.className = `badge ${phase.cls}`;
    phaseEl.textContent = phase.label;
  }

  // quick card meta
  const mapped = s.locations.filter((loc) => loc.map_x != null && loc.map_y != null);
  const days = new Set(events.map((ev) => ev.event_date)).size;
  const setText = (sel, text) => {
    const el = $(sel);
    if (el) el.textContent = text;
  };

  setText('#quick-events', `${events.length} event${events.length === 1 ? '' : 's'}${days ? ` · ${days} day${days === 1 ? '' : 's'}` : ''}`);
  setText('#quick-locations', `${mapped.length} mapped location${mapped.length === 1 ? '' : 's'}`);
  setText('#quick-vendors', 'Coming soon');
  setText(
    '#quick-announcements',
    announcements.length
      ? `${announcements.length} published notice${announcements.length === 1 ? '' : 's'}`
      : 'No notices yet'
  );

  const input=$('#place-query');
  function showPlaces(){
    const places=mapped.filter(l=>l.name.toLowerCase().includes(input.value.toLowerCase().trim()));
    setText('#home-map-count', places.length+' locations');
    $('#home-map-list').innerHTML=places.map(loc=>`
      <a href="map.html?location=${encodeURIComponent(loc.id)}">${icon('map-pin',{size:17})}
        <span>${esc(loc.name)}<small>${esc(locationTypeOf(loc.location_type).label)}</small></span>↗</a>`).join('') || '<p>No matches. Try a shorter name.</p>';
  }
  input.oninput=showPlaces;
  showPlaces();

  // featured events
  const featuredHost = $('#featured-events');
  const featured = store.featuredEvents();
  const pick = [...featured];
  for(const ev of events){
    if(pick.length>=3) break;
    if(!pick.some(x=>x.id===ev.id)) pick.push(ev);
  }
  if (featuredHost) {
    featuredHost.innerHTML = pick.length
      ? pick.slice(0,3).map(spotlight).join('')
      : emptyState({
          iconName: 'calendar',
          title: 'No events published yet',
          text: 'The schedule is still being finalised. Check back soon or look for announcements.',
          action: '<a class="btn btn-sm btn-outline" href="announcements.html">Read announcements</a>',
        });
  }

  // announcements
  const annHost = $('#home-announcements');
  if (annHost) {
    annHost.innerHTML = announcements.length
      ? announcements.slice(0,3).map((a,i)=>`<details ${i===0?'open':''}><summary><span>${icon('megaphone',{size:18})}</span><b>${esc(a.title)}</b><small>${a.published_at?new Date(a.published_at).toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'}):''}</small></summary><p>${esc(a.message)}</p></details>`).join('')
      : emptyState({
          iconName: 'megaphone',
          title: 'No announcements yet',
          text: 'Urgent notices and schedule changes will appear here.',
        });
  }

  // facts
  const facts = $('#festival-facts');
  if (facts) {
    const locCount = mapped.length;
    facts.innerHTML = [
      { icon: 'calendar', label: 'Festival dates', value: festivalRange() },
      { icon: 'map-pin', label: 'Campus', value: 'Aditya University' },
      { icon: 'store', label: 'On ground', value: `${locCount} locations mapped` },
    ]
      .map(
        (f) => `<div class="info-tile">
          <div class="meta-row" style="margin-bottom:6px">${icon(f.icon, { size: 14 })}<span>${esc(f.label)}</span></div>
          <b>${esc(f.value)}</b>
        </div>`
      )
      .join('');
  }

  // sponsors
  const sponsors = store.activeSponsorships('home_strip');
  const sponsorHost = $('#sponsor-strip-host');
  if (sponsorHost) {
    sponsorHost.innerHTML = sponsors.length
      ? `<p class="micro dim" style="margin-bottom:8px">Supported by</p>
         <div class="sponsor-strip">${sponsors
           .map(
             (sp) => `<span class="sponsor-pill">${sp.logo_url ? imgTag(sp.logo_url, '', { cls: 'sponsor-logo' }) : icon('sparkles', { size: 14 })}${esc(sp.sponsor_name)}</span>`
           )
           .join('')}</div>
         <p class="micro dim" style="margin-top:8px">Paid placements are labelled and managed by the organisers.</p>`
      : '';
  }

  mountSyncBar($('#home-status'));
  mountCountdown($('#countdown-host'), {
    onPhase: (p) => {
      const label = $('#countdown-label');
      if (!label) return;
      label.textContent =
        p === 'live' ? 'Happening now — enjoy the fest' : p === 'ended' ? 'Festival window ended' : p === 'unknown' ? 'Countdown' : 'Festival begins in';
    },
  });
}

async function boot() {
  mountChrome();

  mountIcons();
  mountInstallButtons();

  await store.init();
  mountChrome();
  render();
  mountMotion(document);

  wireBookmarks(document);
  wireDataDownload(document.querySelector('[data-download-data]'));
  registerServiceWorker();
}

boot();
