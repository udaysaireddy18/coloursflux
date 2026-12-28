import data from './campus-data.js?v=105';
import { esc } from './util.js';

// Only link locations with a known match. Other festival grounds keep their 2D pins.
const matches = {
  'lakeside-block':'guest-house','cotton-bhavan':'cotton','ratan-tata-bhavan':'rtb','kl-rao-bhavan':'klrao-bhavan',
  'bill-gates-bhavan':'billgates','visvesvaraya-bhavan':'visweswaraya',
  'cv-raman-bhavan':'cvraman-bhavan','ramanujan-bhavan':'ramanujan',
  'newton-bhavan':'newton','open-air-theatre':'open-air-auditorium','abdul-kalam-bhavan':'abdul-kalam'
};
const $ = id => document.getElementById(id);
const normalize = s => s.toLowerCase().replace(/[^a-z0-9]/g,'');
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
export function mountAtlas(locations,events) {
  const canvas = $('campus-tour'), ctx = canvas.getContext('2d');
  const list = $('places'), search = $('atlas-search'), info = $('place-info');
  const hint = info.textContent;
  const places = [...data.buildings,...data.places].map(b=>{
    const [l,t,r,d] = b.outer || [];
    return {...b,at:b.at || [(l+r)/2,(t+d)/2],loc:locations.find(l=>l.id==='loc-'+matches[b.id])};
  });
  for (const loc of locations) {
    if (!places.some(p=>p.loc===loc)) places.push({id:loc.id,name:loc.name,loc});
  }
  for (const p of places) {
    p.events = p.loc ? events.filter(e=>e.location_id===p.loc.id) : [];
    p.key = normalize([p.name,p.loc?.name,...(p.depts||[]),...p.events.map(e=>e.title)].join(' '));
  }
  const highlights = ['basketball-court','kakinada-bus-ground','main-gate','open-air-theatre','sports-ground','cotton-bhavan','pencil-food-court','ramanujan-bhavan'];
  const rank = p => highlights.includes(p.id) ? highlights.indexOf(p.id) : p.events.length ? 7 : p.at ? 8 : 9;
  places.sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name));
  let group='all', selected, results, zoom=1, angle=0, center=[432,420], scale=1, hits=[], pending=false;
  function refresh(){
    const q=normalize(search.value);
    results=places.filter(p=>p.key.includes(q) && (group==='all'||(group==='events'?p.events.length:p.cat===group)));
    list.replaceChildren();
    if (!results.length) list.textContent='No matches. Try another name or category.';
    for(const p of results){
      const btn=document.createElement('button');
      btn.type='button';
      btn.textContent=p.loc?.name || p.name;
      btn.dataset.place=p.id;
      btn.setAttribute('aria-pressed',String(p===selected));
      const caption=document.createElement('span');
      caption.textContent=[p.at?'':'2D map',p.events.length?p.events.length+' event'+(p.events.length===1?'':'s'):''].filter(Boolean).join(' · ');
      if(caption.textContent) btn.append(caption);
      btn.onclick=()=>choose(p);
      list.append(btn);
    }
    schedule();
  }
  function choose(p){
    if(!p.at){ location.href='map.html?location='+encodeURIComponent(p.loc.id); return; }
    selected=p;
    if(canvas.getBoundingClientRect().bottom>innerHeight-80) canvas.scrollIntoView({block:'center'});
    center=p.at;
    zoom=3;
    for(const b of list.children) b.setAttribute('aria-pressed',String(b.dataset.place===p.id));
    const route=p.loc?'<a href="map.html?to='+encodeURIComponent(p.loc.id)+'">Walking directions ↗</a>':'';
    info.innerHTML='<strong>'+esc(p.loc?.name||p.name)+'</strong> '+route+
      p.events.map(e=>'<a href="event.html?slug='+encodeURIComponent(e.slug)+'">'+esc(e.title)+'</a>').join('');
    schedule();
  }
  function resetView(){
    selected=null;center=[432,420];angle=0;zoom=1;info.textContent=hint;
    refresh();
  }
  function filter(k){
    group=k;
    for(const b of document.querySelectorAll('[data-group]')) b.setAttribute('aria-pressed',String(b.dataset.group===group));
    resetView();
  }
  for(const b of document.querySelectorAll('[data-group]')) b.onclick=()=>filter(b.dataset.group);
  search.oninput=resetView;
  search.onkeydown=e=>{if(e.key==='Enter'&&results.length)choose(results[0])};
  $('atlas-reset').onclick=()=>{search.value='';filter('all')};
  $('more').onclick=()=>{zoom=Math.min(8,zoom*1.5);schedule()};
  $('less').onclick=()=>{zoom=Math.max(.65,zoom/1.5);schedule()};
  $('turn').onclick=()=>{angle+=Math.PI/4;schedule()};
  function schedule(){
    if(pending)return;
    pending=true;
    requestAnimationFrame(()=>{pending=false;draw()});
  }
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio,2);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,w,h);
    scale=zoom*Math.min((w-40)/765,(h-84)/560);
    const c=Math.cos(angle),s=Math.sin(angle);
    const project=([x,y],z=0)=>[w/2+scale*((x-center[0])*c-(y-center[1])*s),
      h/2-10+scale*(.72*((x-center[0])*s+(y-center[1])*c)-z)];
    function path(points,fill,stroke,width=1){
      ctx.beginPath();
      for(const [x,y] of points)ctx.lineTo(x,y);
      if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}
    }
    function rect([a,b,d,e]){return [[a,b],[d,b],[d,e],[a,e]]}
    const ground=points=>points.map(v=>project(v));
    path(ground(rect([55,32,818,783])),'#e1d6f7','#d2bfed');
    for(const lake of data.water)path(ground(lake),'#a892f1','#9170e0');
    for(const road of data.roads)path(ground(road.p),null,road.k==='main'?'#fff':'#f8f3ff',Math.max(1,road.w*scale));
    for(const [x,y,rx,ry] of [[742,330,58,93],[364,598,14,25]]){
      const oval=Array.from({length:48},(_,i)=>[x+rx*Math.cos(i*Math.PI/24),y+ry*Math.sin(i*Math.PI/24)]);
      path(ground(oval),'#cbafe9','#fff',2);
      path(ground(rect([x-rx*.58,y-ry*.65,x+rx*.58,y+ry*.65])),'#b295e1','#fff');
    }
    hits=[];
    const buildings=places.filter(p=>p.outer).sort((a,b)=>project(a.at)[1]-project(b.at)[1]);
    for(const p of buildings){
      const height=(p.floors||2)*4.8;
      const base=ground(rect(p.outer)),roof=rect(p.outer).map(v=>project(v,height));
      const active=p===selected,match=results.includes(p);
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        if(base[j][0]>=base[i][0])continue;
        path([base[i],base[j],roof[j],roof[i]],active?'#971068':i%2?'#7040ad':'#9266c9');
        for(let k=1;k<(p.floors||2);k++){
          const dy=k*4.8*scale;
          path([[base[i][0],base[i][1]-dy],[base[j][0],base[j][1]-dy]],null,'#ffffff85',.9);
        }
      }
      path(roof,active?'#fa4bb4':!match?'#ddcff0':p.cat==='food'?'#f8ace6':p.events.length?'#f6d6ff':'#fffaff',active?'#aa096d':'#9161c5');
      if(p.inner)path(rect(p.inner).map(v=>project(v,height)),active?'#d51c92':'#d0b8ef');
      const xs=roof.map(v=>v[0]),ys=roof.map(v=>v[1]);
      hits.push([Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)+height*scale,p]);
    }
    const boxes=[];
    ctx.font='bold 12px system-ui';ctx.textBaseline='middle';
    for(const p of results){
      if(!p.at)continue;
      const [x,y]=project(p.at,p.outer?(p.floors||2)*4.8:0);
      if(x<0||x>w||y<0||y>h)continue;
      const color=p===selected?'#b50982':p.events.length?'#8411a4':'#4a2285';
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,4,0,7);ctx.fill();
      hits.push([x-8,y-8,x+8,y+8,p]);
    }
    // Paint labels last so other pins never obscure their text.
    for(const p of [selected,...results]){
      if(!p?.at||boxes.some(b=>b[4]===p))continue;
      const [x,y]=project(p.at,p.outer?(p.floors||2)*4.8:0);
      if(x<0||x>w||y<0||y>h)continue;
      const color=p===selected?'#b50982':p.events.length?'#8411a4':'#4a2285';
      const width=ctx.measureText(p.name).width+18;
      const l=clamp(x-width/2,4,w-width-4),t=y-35;
      if(t<0||t>h-62||boxes.some(([a,b,r,d])=>l<r+4&&l+width>a-4&&t<d+4&&t+24>b-4))continue;
      const box=[l,t,l+width,t+24,p];
      boxes.push(box);
      ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(l,t,width,24,9);ctx.fill();
      ctx.fillStyle='white';ctx.fillText(p.name,l+9,t+12);
    }
    hits.push(...boxes);
  }
  let drag;
  canvas.onpointerdown=e=>{
    if(!e.isPrimary)return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,center};
  };
  canvas.onpointermove=e=>{
    if(!drag||!e.isPrimary)return;
    const x=(e.clientX-drag.x)/scale,y=(e.clientY-drag.y)/(.72*scale);
    if(!drag.moved&&Math.hypot(x,y)*scale<5)return;
    drag.moved=true;
    center=[clamp(drag.center[0]-x*Math.cos(angle)-y*Math.sin(angle),55,818),
      clamp(drag.center[1]+x*Math.sin(angle)-y*Math.cos(angle),32,1213)];
    schedule();
  };
  canvas.onpointercancel=()=>{drag=null};
  canvas.onpointerup=e=>{
    if(!drag||!e.isPrimary)return;
    if(!drag.moved){
      const hit=hits.slice().reverse().find(([l,t,r,b])=>e.offsetX>=l&&e.offsetX<=r&&e.offsetY>=t&&e.offsetY<=b);
      if(hit)choose(hit[4]);
    }
    drag=null;
  };
  new ResizeObserver(schedule).observe(canvas);
  refresh();
  return schedule;
}
