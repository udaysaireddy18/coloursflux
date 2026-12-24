import store from '../store.js';
import {
  mountChrome,
  mountSyncBar,
  announcementCard,
  emptyState,
  wireDataDownload,
  toast,
} from '../ui.js';
import { mountIcons, icon } from '../icons.js';
import { timeAgo, esc } from '../util.js';

const $ = (sel) => document.querySelector(sel);

const NOTIFY_KEY = 'cf.notify.v1';
const PRIORITIES = ['urgent', 'high', 'normal', 'low'];
const PRIORITY_LABEL = { urgent: 'Urgent', high: 'Important', normal: 'Notice', low: 'Info' };
const PRIORITY_COLOR = { urgent: '#b3261e', high: '#bd167d', normal: '#6b2bd0', low: '#2f6f6b' };

let filter = '';
const pins = new Set();
try {JSON.parse(localStorage.getItem('cf.pinned') || '[]').forEach(id=>pins.add(id))}catch{}
function stamp(a) {
  return a.published_at ? new Date(a.published_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}) : '';
}
function notice(a,i) {
  const id = esc(a.id);
  const pinned = pins.has(a.id);
  return `<article class="dispatch" style="--i:${Math.min(i,6)}">
    <button class="read-news" data-read="${id}">
      <span class="news-stamp"><b>${esc(PRIORITY_LABEL[a.priority]||'Notice')}</b> ${esc(stamp(a))}</span>
      <strong>${esc(a.title)}</strong>
      <span class="excerpt">${esc(a.message)}</span>
      <span class="open-news">Read update ${icon('arrow-right',{size:15})}</span>
    </button>
    <button class="pin-news" data-pin="${id}" aria-label="${pinned?'Unsave':'Save'} ${esc(a.title)}" aria-pressed="${pinned}">${icon('bookmark',{size:17})}</button>
  </article>`;
}

function notifyPref() {
  try {
    return JSON.parse(localStorage.getItem(NOTIFY_KEY) || '{"enabled":false}');
  } catch {
    return { enabled: false };
  }
}

function savePref(pref) {
  localStorage.setItem(NOTIFY_KEY, JSON.stringify(pref));
}

/** Fires a local notification only when the app is open and a genuinely new notice arrives. */
async function maybeNotify(announcements) {
  const pref = notifyPref();
  if (!pref.enabled || !('Notification' in window) || Notification.permission !== 'granted') return;
  if (!announcements.length || !store.state.online) return;
  const newest = announcements[0];
  if (!pref.lastSeenId) {
    savePref({ ...pref, lastSeenId: newest.id });
    return;
  }
  if (newest.id === pref.lastSeenId) return;
  savePref({ ...pref, lastSeenId: newest.id });
  if (!document.hidden) return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const body = newest.message.length > 120 ? `${newest.message.slice(0, 117)}…` : newest.message;
    if (reg) {
      await reg.showNotification(newest.title, { body, icon: 'assets/icons/icon-192.png', tag: 'coloursflux-announcement' });
    } else {
      new Notification(newest.title, { body });
    }
  } catch {
    /* notifications are best-effort; never claim delivery */
  }
}

function render() {
  const all = store.publishedAnnouncements();
  const q = $('#notice-query').value.trim().toLowerCase();
  const rows = all.filter(a=>(filter==='saved'?pins.has(a.id):!filter || a.priority===filter) && (a.title+' '+a.message).toLowerCase().includes(q));

  $('#announce-feed').innerHTML = rows.length
    ? rows.map(notice).join('')
    : emptyState({
        iconName: all.length ? 'filter' : 'megaphone',
        title: all.length ? 'No matching notices' : 'No announcements yet',
        text: all.length
          ? 'Try a different priority filter.'
          : 'When organisers publish a notice it will appear here and in your offline copy.',
        action: all.length ? '<button class="btn btn-sm btn-outline" data-clear-priority>Show all notices</button>' : '',
      });

  $('#announce-feed').querySelector('[data-clear-priority]')?.addEventListener('click', () => {
    filter = ''; $('#notice-query').value='';
    paintChips();
    render();
  });

  $('#announce-feed').onclick = e=>{
    const btn=e.target.closest('[data-read],[data-pin]');
    if(!btn)return;
    const a=rows.find(row=>String(row.id)===(btn.dataset.read||btn.dataset.pin));
    if(!a)return;
    if(btn.hasAttribute('data-pin')){
      if(pins.has(a.id))pins.delete(a.id);else pins.add(a.id);
      try{localStorage.setItem('cf.pinned',JSON.stringify([...pins]))}catch{}
      paintChips();render();
      $('#announce-feed').querySelector('[data-pin="'+CSS.escape(String(a.id))+'"]')?.focus({preventScroll:true});
      return;
    }
    const reader=$('#reader');
    reader.innerHTML=`<form method="dialog"><button aria-label="Close announcement">×</button></form>
      <small>${esc(stamp(a))} IST</small>${announcementCard(a)}
      <div class="reader-links"><a href="events.html">Events ↗</a><a href="map.html">Map ↗</a><a href="stalls.html">Stalls ↗</a></div>`;
    reader.showModal();
  };
  const lastUpdated = $('#last-updated');
  lastUpdated.hidden = !store.state.lastSync;
  lastUpdated.textContent = store.state.lastSync ? `Last updated: ${timeAgo(store.state.lastSync)}` : '';

  mountIcons($('#announce-feed'));
}

function paintChips() {
  const all = store.publishedAnnouncements();
  const host = $('#priority-chips');
  const present = PRIORITIES.filter((p) => all.some((a) => a.priority === p));
  host.innerHTML=['','saved',...present].map(p=>{
    const label=p==='saved'?'Saved':p==='high'?'Important':PRIORITY_LABEL[p]||'All updates';
    const n=all.filter(a=>p==='saved'?pins.has(a.id):!p||a.priority===p).length;
    return `<button data-pri="${p}" aria-pressed="${filter===p}">${label}<b>${n}</b></button>`;
  }).join('');
  host.querySelectorAll('[data-pri]').forEach((chip) =>
    chip.addEventListener('click', () => {
      filter = chip.dataset.pri;
      host.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===chip)));
      render();
    })
  );
}

function setupNotifications() {
  const btn = $('#notify-btn');
  const state = $('#notify-state');
  const copy = $('#notify-copy');

  if (!('Notification' in window)) {
    state.textContent = 'This browser does not support notifications. Announcements still work normally.';
    return;
  }
  if (!window.isSecureContext) {
    state.textContent = 'Notifications need an HTTPS connection. Announcements still work normally.';
    return;
  }

  btn.hidden = false;
  const paint = () => {
    const pref = notifyPref();
    const granted = Notification.permission === 'granted';
    btn.textContent = pref.enabled ? 'Disable alerts' : 'Enable alerts';
    btn.classList.toggle('btn-primary', !pref.enabled && Notification.permission !== 'denied');
    if (Notification.permission === 'denied') {
      btn.disabled = true;
      state.textContent = 'Alerts are blocked in your browser settings. You can re-enable them from the site settings menu.';
    } else if (pref.enabled && granted) {
      state.textContent = 'Alerts are on for this device. You will only be alerted while the app is open and online.';
    } else {
      state.textContent = 'Alerts are off. Nothing is sent while the device is offline.';
    }
  };

  btn.addEventListener('click', async () => {
    const pref = notifyPref();
    if (pref.enabled) {
      savePref({ ...pref, enabled: false });
      toast('Browser alerts turned off.', { type: 'info' });
      paint();
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      toast('Alerts were not enabled. You can still read announcements here.', { type: 'warn' });
      paint();
      return;
    }
    const newest = store.publishedAnnouncements()[0];
    savePref({ enabled: true, lastSeenId: newest?.id || null });
    toast('Alerts enabled for this device.', { type: 'success' });
    paint();
  });

  copy.textContent =
    'Alerts are generated locally by this app while it is open in a tab or installed window. There is no push server, so a device that is offline cannot receive new notices — open the app when you reconnect.';
  paint();
}

function wireStallPreviews() {
  document.querySelector('.stall-alert-grid')?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const img = e.target.closest?.('img[data-preview-src]');
    if (!img) return;
    e.preventDefault();
    img.click();
  });
}

async function boot() {
  mountChrome();
  mountIcons();
  await store.init();
  mountChrome();
  wireStallPreviews();
  $('#notice-query').oninput = render;

  mountSyncBar($('#announce-status'));
  paintChips();
  render();
  setupNotifications();
  maybeNotify(store.publishedAnnouncements());

  store.subscribe((type) => {
    if (type === 'sync') {
      paintChips();
      render();
      maybeNotify(store.publishedAnnouncements());
    }
  });

  $('#refresh-announcements').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = `${icon('refresh', { size: 14 })} Refreshing…`;
    try {
      await store.refresh();
      toast('Announcements updated.', { type: 'success' });
    } catch (err) {
      if (err.code !== 'not-configured') toast(err.message, { type: 'error' });
    } finally {
      btn.disabled = false;
      btn.innerHTML = `${icon('refresh', { size: 14 })} Refresh`;
      mountIcons(btn);
    }
  });

  wireDataDownload(document.querySelector('[data-download-data]'));
}

boot();
