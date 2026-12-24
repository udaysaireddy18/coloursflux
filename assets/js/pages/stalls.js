import { mountChrome, mountMotion, emptyState } from '../ui.js';
import { mountIcons, icon } from '../icons.js';
import { esc, debounce, param } from '../util.js';

const $ = (sel) => document.querySelector(sel);

import { FOOD_STALLS } from '../food.js';
let category = 'All';
const groups = { Drinks:/juice|coffee|drinks|milk|coconut/i, Sweets:/kulfi|^ice|dessert|chocolate|waffles|bobbatlu|putharekulu|peechumittai/i, Snacks:/chaat|rolls|samosa|momos|fries|pav|starters|bakery/i };
let query = param('q') || '';

function syncUrl() {
  const url = new URL(location.href);
  if (query.trim()) url.searchParams.set('q', query.trim());
  else url.searchParams.delete('q');
  history.replaceState(null, '', url);
}

const favourites = new Set();
try { JSON.parse(localStorage.getItem('cf.meals') || '[]').forEach(n=>favourites.add(n)); } catch {}
function kind(name) {
  return Object.keys(groups).find(k=>groups[k].test(name)) || 'Meals';
}
function card(name) {
  return `<button class="menu-choice" data-item="${esc(name)}" aria-pressed="${favourites.has(name)}">
    <span><small>${kind(name)}</small><strong>${esc(name)}</strong></span>
    <span aria-hidden="true">${favourites.has(name) ? '♥' : '♡'}</span></button>`;
}

function render() {
  const q = query.trim().toLowerCase();
  const rows = [...new Set(FOOD_STALLS)].map((name, index) => ({ name, index })).filter(
    (row) => (!q || row.name.toLowerCase().includes(q)) && (category === 'All' || (category === 'Saved' ? favourites.has(row.name) : kind(row.name) === category))
  );

  $('#food-tabs').innerHTML = ['All','Saved'].map(label => `<button class="chip" aria-pressed="${label === category}">${label}</button>`).join('');
  document.querySelectorAll('[data-flavour]').forEach(b=>b.setAttribute('aria-pressed',String(category===b.dataset.flavour)));
  $('#food-total').textContent = rows.length + ' options';
  const grid = $('#food-stall-grid');
  grid.innerHTML = rows.length
    ? rows.map((row) => card(row.name, row.index)).join('')
    : emptyState({
        iconName: 'search',
        title: 'No food stalls match',
        text: category==='Saved' ? 'Tap a heart to add food to your list.' : 'Try a different search term.',
        action: '<button class="btn btn-sm btn-outline" data-clear-search>Show all stalls</button>',
      });

  grid.querySelector('[data-clear-search]')?.addEventListener('click', () => {
    query = ''; category = 'All';
    $('#food-search').value = '';
    syncUrl();
    render();
  });

  mountIcons(grid);
  mountMotion(grid);
}

function boot() {
  mountChrome();
  $('.flavours').onclick = e => {
    const b=e.target.closest('button');
    if(b) { category = category===b.dataset.flavour ? 'All' : b.dataset.flavour; render(); }
  };
  $('#food-stall-grid').onclick=e=>{
    const b=e.target.closest('[data-item]');
    if(!b)return;
    const name=b.dataset.item;
    if(favourites.has(name)) favourites.delete(name); else favourites.add(name);
    try {localStorage.setItem('cf.meals',JSON.stringify([...favourites]));}catch{}
    render();
    document.querySelector('[data-item="'+CSS.escape(name)+'"]')?.focus({preventScroll:true});
  };
  $('#food-tabs').onclick = e => {
    if (!e.target.matches('button')) return;
    category = e.target.textContent;
    render();
    $('#food-tabs [aria-pressed=true]').focus({preventScroll:true});
  };
  $('#food-search').value = query;
  render();

  $('#food-search').addEventListener(
    'input',
    debounce((e) => {
      query = e.target.value;
      syncUrl();
      render();
    }, 160)
  );
}

boot();

