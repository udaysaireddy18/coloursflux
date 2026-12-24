import store from './store.js';
import { esc, formatDayShort, formatTime } from './util.js';
import { FOOD_STALLS } from './food.js';

export function mountFestival(header) {
  const modal = document.createElement('dialog');
  modal.className = 'finder';
  modal.setAttribute('aria-label', 'Search the festival');
  modal.innerHTML = `<form method="dialog"><input autofocus type="search" placeholder="Events, organisers, food, places…" aria-label="Search the festival"><button aria-label="Close search">×</button></form><div class="matches"></div>`;
  document.body.append(modal);
  const input = modal.querySelector('input');
  function showResults() {
    const term = input.value.trim().toLowerCase();
    const links = [
      ['My saved events','Personal schedule','events.html?saved=1'],
      ...['Thursday','Friday','Saturday'].map((day,i)=>[day+' · '+(7+i)+' January','Day '+(i+1),'events.html?day=2027-01-0'+(7+i)]),
      ['Food stalls','Proposed menu','stalls.html'],['Campus map','Walking directions','map.html'],
      ['Announcements','Festival notices','announcements.html'],['About ColoursFlux','Festival guide','about.html']
    ];
    if (term) {
      for (const e of store.publishedEvents()) {
        const hosts = (e.coordinators || []).map(c=>c.name || c).join(' ');
        links.push([e.title,[formatDayShort(e.event_date),formatTime(e.start_time),store.locationOf(e)?.name].filter(Boolean).join(' · '),'event.html?slug='+encodeURIComponent(e.slug || e.id),hosts+' '+e.category]);
      }
      for (const name of new Set(FOOD_STALLS)) links.push([name,'Proposed food stall','stalls.html?q='+encodeURIComponent(name)]);
      for (const place of store.state.locations) links.push([place.name,'Campus location','map.html?location='+encodeURIComponent(place.id)]);
    }
    const matches = links.filter(([name,detail,,keys])=>[name,detail,keys].join(' ').toLowerCase().includes(term));
    modal.querySelector('.matches').innerHTML = matches.map(([name,detail,url])=>
      `<a href="${esc(url)}"><strong>${esc(name)}</strong><small>${esc(detail)}</small></a>`).join('') || '<p>No matches. Try a shorter name.</p>';
  }
  function open() {
    modal.showModal();
    input.value = '';
    input.focus();
    showResults();
    if (store.state.status === 'idle') store.init().then(showResults);
  }
  header.querySelector('.find-button').onclick = open;
  input.oninput = showResults;
  store.subscribe(()=>{if (modal.open) showResults()});
  modal.addEventListener('click',e=>{if(e.target===modal)modal.close()});
  document.addEventListener('keydown',e=>{
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='k') { e.preventDefault(); open(); }
    if (e.target===input && e.key==='Enter') {e.preventDefault();modal.querySelector('a')?.click()}
  });

  // Two independently rotating rings of linework, inspired by the opening rangoli.
  const petals = Array.from({length:24},(_,i)=>`<ellipse rx="32" ry="108" cy="-74" transform="rotate(${i*15})"/>`).join('');
  document.querySelector('.page-head')?.insertAdjacentHTML('afterbegin',`
    <svg class="bloom" aria-hidden="true" viewBox="-200 -200 400 400" fill="none" stroke="currentColor">
      <g>${petals}</g><g transform="scale(.62)" stroke="#ffadee">${petals}</g>
      <circle r="188" stroke-dasharray="1 8" stroke-width="4"/>
    </svg>`);
}
