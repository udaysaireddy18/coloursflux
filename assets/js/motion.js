/* Progressive festival motion. Content remains visible without JS. */
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const ease = 'cubic-bezier(.18,.82,.24,1)';
const colours = ['#6b11d4','#b90093','#ae76fa','#ed45bd','#5813aa'];
const active = new Set();
function play(node, frames, options) {
  if (reduced.matches || !node?.animate) return;
  const animation = node.animate(frames, {duration:520,easing:ease,fill:'backwards',...options});
  active.add(animation);
  const done = () => active.delete(animation);
  animation.onfinish = animation.oncancel = done;
  return animation;
}
reduced.addEventListener('change', () => {
  if (reduced.matches) for (const a of active) a.cancel();
});

// Each strip follows a ballistic arc. Only transforms and opacity change per frame.
function scatter(parent,x,y,opening=false) {
  if (reduced.matches || !Element.prototype.animate) return;
  const width=parent.clientWidth, height=parent.clientHeight;
  const count = opening ? (innerWidth < 600 ? 24 : 46) : 14;
  for (let i=0;i<count;i++) {
    const bit = document.createElement('i');
    bit.className='festival-bit';
    bit.setAttribute('aria-hidden','true');
    bit.style.background=colours[i%colours.length];
    bit.style.left=(opening ? Math.random()*width : x)+'px';
    bit.style.top=(opening ? -18 : y)+'px';
    bit.style.position=opening?'absolute':'fixed';
    if(i%4===0)bit.style.borderRadius='50%';
    parent.append(bit);
    const dx=(Math.random()-.5)*(opening?200:158);
    const up=opening?0:65+Math.random()*185;
    const fall=opening?height*(.7+Math.random()*.45):up+55;
    const spin=(Math.random()-.5)*1200;
    const frames=Array.from({length:19},(_,j)=>{
      const t=j/18;
      const sway=opening?22*Math.sin(9*t+i):0;
      return {transform:`translate3d(${dx*t+sway}px,${fall*t*t-up*t}px,0) rotate(${spin*t}deg) rotateY(${700*t}deg) scale(${opening?1:.72})`,opacity:Math.min(.9,(1-t)*3)};
    });
    const anim=play(bit,frames,{duration:opening?1600+Math.random()*1000:600+Math.random()*270,delay:opening?Math.random()*500:0,easing:'linear'});
    anim.finished.then(()=>bit.remove(),()=>bit.remove());
  }
}

const poster=document.querySelector('.poster');
if(poster) {
  const welcome=()=>{
    if(!reduced.matches && scrollY<100)scatter(poster,0,0,true);
  };
  const intro=document.querySelector('#fest-intro');
  if(intro && !document.documentElement.classList.contains('intro-seen')){
    const watcher=new MutationObserver(()=>{
      if(!intro.isConnected){watcher.disconnect();welcome()}
    });
    watcher.observe(intro.parentNode,{childList:true});
  }else welcome();
}

// Capture the old position before a filter click replaces the results.
document.addEventListener('click',e=>{
  if(reduced.matches)return;
  const button=e.target.closest('button');
  if(!button)return;
  if(button.matches('[data-bookmark],[data-save-event],[data-item],[data-pin]') && button.getAttribute('aria-pressed')==='false'){
    const box=button.getBoundingClientRect();
    scatter(document.body,box.left+box.width/2,box.top+box.height/2);
  }
  const bar=button.closest('#dates-bar,.segmented,#priority-chips,#food-tabs,.modes');
  const from=bar?.querySelector('[aria-pressed=true]');
  if(!from || from===button)return;
  const before=from.getBoundingClientRect();
  requestAnimationFrame(()=>{
    if (reduced.matches || !bar.isConnected) return;
    const next=bar.querySelector('[aria-pressed=true]');
    if(!next)return;
    const after=next.getBoundingClientRect();
    if(!after.width)return;
    const x=before.left-after.left,y=before.top-after.top;
    // Move the highlight behind the labels, leaving the hit targets still.
    const pill=document.createElement('i');
    pill.className='sliding-pill';
    pill.setAttribute('aria-hidden','true');
    next.prepend(pill);
    const movement=play(pill,[{transform:`translate(${x}px,${y}px) scaleX(${before.width/after.width})`},{transform:'none'}],{duration:300});
    if(movement)movement.finished.then(()=>pill.remove(),()=>pill.remove());
    else pill.remove();
  });
},true);

// Only animate cards when they actually enter the viewport, including filtered lists.
const targets=[
 '.chapter-head h2','.campus-view','.place-picker','.food-banner>div','.travel-card','.answers',
 '#home-announcements details','.closing>*','.legal-row','.step','.faq details','.prose h2',
 '.gig','.schedule-row','.dispatch','.menu-choice','.contact-card','.rule-item','.overview',
 '.hosts','.spot','.explore a','.flavours button','.planner a','.info-tile','.offline-card>*',
 '.ticket-fields>div','.ticket-info .pass-actions','.ticket-photo h1','.directions-panel','#travel-info',
 '.location-item','.reader-links a','.matches a'
].join(',');
if('IntersectionObserver' in window){
  const observer=new IntersectionObserver(entries=>{
    let index=0;
    for(const entry of entries){
      if(!entry.isIntersecting)continue;
      const el=entry.target;
      observer.unobserve(el);
      if(reduced.matches || el.contains(document.activeElement))continue;
      const delay=Math.min(index++,5)*42;
      if(el.matches('.chapter-head h2,.ticket-photo h1,.prose h2')){
        play(el,[{clipPath:'inset(0 0 95% 0)',translate:'0 12px'},{clipPath:'inset(-8% -8%)',translate:'0 0'}],{duration:600,delay});
      }else if(el.matches('.spot,.explore a,.flavours button,.campus-view')){
        play(el,[{opacity:.15,translate:'0 26px',scale:'.96',rotate:index%2?'1.5deg':'-1.5deg'},{opacity:1,translate:'0 0',scale:1,rotate:'0deg'}],{duration:640,delay});
      }else{
        const side=el.matches('.schedule-row,.ticket-fields>div,.location-item,.matches a');
        play(el,[{opacity:.2,translate:side?'14px 0':'0 17px'},{opacity:1,translate:'0 0'}],{duration:side?350:470,delay});
      }
    }
  },{rootMargin:'0px 0px -2% 0px'});
  function watch(el,add){
    if(el.nodeType!==1 || el.matches('svg,svg *,i.festival-bit'))return;
    const toggle=item=>add?observer.observe(item):observer.unobserve(item);
    if(el.matches(targets))toggle(el);
    el.querySelectorAll(targets).forEach(toggle);
  }
  watch(document.body,true);
  const updates=new MutationObserver(records=>{
    for(const record of records){
      for(const el of record.removedNodes)watch(el,false);
      for(const el of record.addedNodes)watch(el,true);
    }
  });
  updates.observe(document.body,{childList:true,subtree:true});
}
 
// Layered wave prints move independently and pause outside the viewport.
if ('IntersectionObserver' in window) {
  const visibleBands = new Set();
  const syncBands = () => {
    for (const band of visibleBands) band.classList.toggle('flowing', !reduced.matches && !document.hidden);
  };
  const observer = new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (isIntersecting) visibleBands.add(target);
      else {
        target.classList.remove('flowing');
        visibleBands.delete(target);
      }
    }
    syncBands();
  });
  document.addEventListener('visibilitychange',syncBands);
  reduced.addEventListener('change',syncBands);
  for (const host of document.querySelectorAll('.poster,#site-footer')) {
    const band = document.createElement('div');
    band.className = 'festival-waves';
    band.setAttribute('aria-hidden','true');
    for (let i=0;i<3;i++) {
      const wave = document.createElementNS('http://www.w3.org/2000/svg','svg');
      wave.setAttribute('viewBox','0 0 2000 160');
      wave.setAttribute('preserveAspectRatio','none');
      const line = 'M0 85 q250 -125 500 0 t500 0 q250 -125 500 0 t500 0';
      wave.innerHTML = '<path fill="currentColor" opacity=".12" d="'+line+' V160 H0Z"/>'+
        '<path fill="none" stroke="currentColor" stroke-width="1.5" d="'+line+'"/>'+
        '<path fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 51" transform="translate(0 10)" d="'+line+'"/>';
      band.append(wave);
    }
    // Footer content is replaced when page data arrives.
    if (host.id === 'site-footer') {
      new MutationObserver(() => {
        if (!host.contains(band)) host.prepend(band);
      }).observe(host,{childList:true});
    }
    host.prepend(band);
    observer.observe(band);
  }
}

// Track a soft reflection across the artwork without intercepting taps.
const surfaces = '.gig,.spot,.festival-ticket,.dispatch,.explore a,.menu-choice,.travel-card,.flavours button';
let lit;
function clearLight() {
  lit?.classList.remove('festival-lit');
  lit = null;
}
document.addEventListener('pointermove',event=>{
  if (event.pointerType !== 'mouse' || reduced.matches) return;
  const card = event.target.closest(surfaces);
  if (lit !== card) clearLight();
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty('--light-x',event.clientX-box.left+'px');
  card.style.setProperty('--light-y',event.clientY-box.top+'px');
  card.classList.add('festival-lit');
  lit = card;
},{passive:true});
document.addEventListener('pointerleave',clearLight);
document.addEventListener('scroll',clearLight,{passive:true});
reduced.addEventListener('change',clearLight);

// Carry only the selected event's origin across a same-tab navigation.
document.addEventListener('click',event=>{
  if (reduced.matches || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('.gig a,.spot a,.schedule-row a');
  if (!link?.pathname.endsWith('/event.html')) return;
  const box = (link.querySelector('img') || link).getBoundingClientRect();
  try {
    sessionStorage.setItem('ticket-origin',JSON.stringify({
      url:link.href, at:Date.now(), x:box.left+box.width/2, y:box.top+box.height/2
    }));
  } catch {}
},true);

function openTicket() {
  const root = document.querySelector('#event-root');
  if (!root || reduced.matches) return;
  let origin;
  try {
    origin = JSON.parse(sessionStorage.getItem('ticket-origin'));
    sessionStorage.removeItem('ticket-origin');
  } catch { return; }
  if (origin?.url !== location.href || Date.now()-origin.at > 4000) return;
  const watchTicket = new MutationObserver(expand);
  function expand() {
    const photo = root.querySelector('.ticket-main');
    if (!photo) return;
    watchTicket.disconnect();
    if (reduced.matches || !photo.animate) return;
    const r = photo.getBoundingClientRect();
    const dx = origin.x-r.left-r.width/2;
    const dy = origin.y-r.top-r.height/2;
    photo.style.animation='none';
    play(photo,[
      {translate:dx+'px '+dy+'px',scale:'.31',rotate:'-4deg',opacity:.45},
      {translate:'0 0',scale:'1',rotate:'0deg',opacity:1}
    ],{duration:660});
  }
  watchTicket.observe(root,{childList:true,subtree:true});
  expand();
}
openTicket();

// Short, mutable UI sounds. Never delay a link or depend on autoplay.
function mountSounds(actions) {
  const key = 'colours:sounds';
  let enabled = true;
  try { enabled = localStorage.getItem(key) !== 'off'; } catch {}
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sound-switch';
  button.setAttribute('aria-label','Sound effects');
  button.innerHTML = '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l6-5v16l-6-5H3z"/><path class="silent" d="m17 10 5 5m0-5-5 5"/><path class="audible" d="M16 9q3 3 0 6m3-9q6 6 0 12"/></svg>';
  actions.prepend(button);
  const clips = new Map();
  function update(on) {
    enabled = on;
    button.setAttribute('aria-pressed',String(on));
    button.title = on ? 'Mute sound effects' : 'Enable sound effects';
    for (const sound of clips.values()) sound.pause();
    if (on && !clips.size) {
      for (const name of ['tap','save','open']) {
        const clip = new Audio(new URL('../audio/'+name+'.wav',import.meta.url).href);
        clip.volume = name === 'tap' ? .85 : .46;
        clips.set(name,clip);
      }
    }
  }
  function cue(name) {
    if (!enabled) return;
    for (const clip of clips.values()) clip.pause();
    const clip = clips.get(name);
    clip.currentTime = 0;
    clip.play().catch(()=>{});
  }
  update(enabled);
  button.addEventListener('click',()=>{
    update(!enabled);
    try { localStorage.setItem(key,enabled?'on':'off'); } catch {}
    cue('save');
  });
  window.addEventListener('storage',e=>{
    if (e.key === key || e.key === null) update(e.newValue !== 'off');
  });
  window.addEventListener('pageshow',e=>{
    if (e.persisted) {
      try { update(localStorage.getItem(key)==='on'); } catch {}
    }
  });
  // Start link feedback before navigation. Keyboard activation still uses click.
  let pressedLink;
  document.addEventListener('pointerdown',e=>{
    pressedLink = null;
    if (!enabled || !e.isTrusted || e.button !== 0 || !e.isPrimary) return;
    pressedLink = e.target.closest('a[href]');
    if (pressedLink) cue(pressedLink.matches('.row-open,a[href*="event.html?"]') ? 'open' : 'tap');
  },true);
  document.addEventListener('pointercancel',()=>{ pressedLink = null; },true);
  document.addEventListener('click',e=>{
    const link = pressedLink;
    pressedLink = null;
    if (!enabled || button.contains(e.target) || !e.isTrusted) return;
    const target = e.target.closest('button,a,summary,#fest-intro');
    if (!target || (target === link && e.detail) || target.matches(':disabled,[aria-disabled=true]')) return;
    if (target.matches('[data-bookmark],[data-save-event],[data-item],[data-pin]') && target.getAttribute('aria-pressed') !== 'true') cue('save');
    else if (target.matches('#fest-intro,.read-news,.find-button,.row-open,a[href*="event.html?"]')) cue('open');
    else cue('tap');
  },true);
  // Browsers may block autoplay until a gesture. The intro click above also works.
  if (document.documentElement.classList.contains('intro-open')) cue('open');
}
const soundHeader = document.querySelector('#site-header');
if (soundHeader) {
  const ready = new MutationObserver(attachSounds);
  function attachSounds() {
    const actions = soundHeader.querySelector('.nav-actions');
    if (!actions) return;
    ready.disconnect();
    mountSounds(actions);
  }
  ready.observe(soundHeader,{childList:true,subtree:true});
  attachSounds();
}
