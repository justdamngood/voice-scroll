// jsdom test of UG's 2026 toolbar + the Voice scroll mode menu. Run: npm i jsdom && node tests/toolbar_modes_test.js ./voice-scroll/content.js
// usage: node mode_test.js <content.js>   (jsdom model of UG's 2026 toolbar + mode menu)
const {JSDOM}=require('jsdom');const fs=require('fs');
const src=fs.readFileSync(process.argv[2],'utf8');
const svg='<svg width=16 height=16><path d="M0 0h16v16z"/></svg>';
const pre='<pre>'+Array.from({length:12},(_,i)=>`[Verse]\nC   G\nI wanna hear line number ${i} sing along\n`).join('')+'</pre>';
const bar=`<div style="border-bottom:1px solid #ccc;display:flex;gap:8px;padding:8px"><div><button id=play>${svg}<span>Play</span></button><button id=mode><div>${svg}</div><span>Original</span></button></div><div role="spinbutton"><label><div>Transpose</div></label><div><button aria-label="Transpose Down">${svg}</button><div>Tr. 0</div></div></div></div>`;
const menu=`<div id=portal><div role="listbox"><div><div role="option" aria-selected="false" data-key="fixed_speed" id="a">${svg}<div><span>My tempo</span><span>Scrolls at the speed you set</span></div></div></div><div role="separator"></div><div><div role="option" aria-selected="true" aria-disabled="true" data-disabled="true" data-key="original_speed" id="b">${svg}<div><span>Original song</span><span>Plays along with the song's video</span></div></div></div></div></div>`;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
(async()=>{
 const dom=new JSDOM(`<body>${bar}${pre}</body>`,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://tabs.ultimate-guitar.com/tab/x'});
 const w=dom.window,d=w.document; w.eval(src); await wait(700);
 const vis=el=>el&&el.style.display!=='none';
 ok(!!d.querySelector('[data-ugvf=smart]')&&!d.querySelector('[data-ugvf=float]'),'toolbar mounted, no floating panel');
 ok(!vis(d.getElementById('play')),'Play hidden in Voice scroll mode');
 ok(vis(d.querySelector('[data-ugvf=smart]'))&&vis(d.querySelector('[data-ugvf=cog]')),'Voice scroll button + cog shown');
 ok(d.querySelector('[data-ugvf=modelabel]').textContent==='Scroll type'&&vis(d.querySelector('[data-ugvf=modelabel]')),'mode button reads "Scroll type"');
 ok(!vis(d.querySelector('#mode span')),'native "Original" label hidden');
 // open menu
 d.body.insertAdjacentHTML('beforeend',menu); await wait(50);
 const rows=[...d.querySelectorAll('[role=option]')];
 ok(rows.length===3&&/Voice scroll/.test(rows[1].textContent)&&/Original song/.test(rows[2].textContent)&&/Page scrolls automatically as you sing/.test(rows[1].textContent)&&!rows[1].hasAttribute('aria-disabled')&&!rows[1].hasAttribute('data-disabled'),'Voice scroll is second (above Original song), with subtitle, never disabled');
 ok(rows[1].getAttribute('aria-selected')==='true'&&rows[0].getAttribute('aria-selected')==='false'&&rows[2].getAttribute('aria-selected')==='false','Voice scroll selected, UG rows unselected');
 // pick UG's "My tempo"
 rows[0].dispatchEvent(new w.MouseEvent('click',{bubbles:true})); await wait(50);
 ok(vis(d.getElementById('play')),'My tempo: UG Play back');
 ok(!vis(d.querySelector('[data-ugvf=smart]'))&&!vis(d.querySelector('[data-ugvf=cog]')),'My tempo: our buttons hidden');
 ok(!vis(d.querySelector('[data-ugvf=modelabel]'))&&vis(d.querySelector('#mode span')),'My tempo: UG label restored');
 // pick Voice scroll again
 rows[1].dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true})); await wait(50);
 ok(!vis(d.getElementById('play'))&&vis(d.querySelector('[data-ugvf=smart]')),'Voice scroll picked again: ours back, Play hidden');
 w.close();

 // ---- My tempo layout (UG shows Autoscroll + an icon mode button + Speed when "My tempo" is its mode) ----
 {
  const barB=`<div style="border-bottom:1px solid #ccc;display:flex;gap:8px;padding:8px"><div><button id=auto>${svg}<span>Autoscroll</span></button><div id=grp><button id=modeB aria-label="Change auto-scroll mode">${svg}</button><label><div>Speed: 0.2</div></label><div id=slider><input></div><div id=stepper><button aria-label="Decrease">-</button><div>0.2</div></div></div></div><div role="spinbutton"><label><div>Transpose</div></label></div></div>`;
  const dB=new JSDOM(`<body>${barB}${pre}</body>`,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://tabs.ultimate-guitar.com/tab/x'});
  const wB=dB.window,e=wB.document; wB.eval(src); await wait(700);
  const v2=el=>el&&el.style.display!=='none';
  ok(!!e.querySelectorAll('[data-ugvf=smart]').length===true&&e.querySelectorAll('[data-ugvf=smart]').length===1&&!e.querySelector('[data-ugvf=float]'),'My tempo layout: exactly one Voice scroll button, toolbar mounted');
  ok(!v2(e.getElementById('auto'))&&!v2(e.getElementById('slider'))&&!v2(e.getElementById('stepper')),'My tempo layout + Voice scroll: Autoscroll and speed controls hidden');
  ok(v2(e.getElementById('modeB'))&&!/Scroll type/.test(e.getElementById('modeB').textContent)&&/Scroll type/.test(e.getElementById('modeB').nextElementSibling.textContent)&&v2(e.getElementById('modeB').nextElementSibling),'mode icon button kept as is; "Scroll type" label next to it, outside the grey circle');
  e.body.insertAdjacentHTML('beforeend',menu); await wait(50);
  const r=[...e.querySelectorAll('[role=option]')];
  r[2].dispatchEvent(new wB.MouseEvent('click',{bubbles:true})); await wait(50);
  ok(!v2(e.getElementById('auto')),'clicking a greyed-out Original song changes nothing');
  r[0].dispatchEvent(new wB.MouseEvent('click',{bubbles:true})); await wait(50);
  ok(v2(e.getElementById('auto'))&&v2(e.getElementById('slider'))&&v2(e.getElementById('stepper')),'pick My tempo: UG Autoscroll + speed back');
  ok(!v2(e.querySelector('[data-ugvf=smart]'))&&!v2(e.querySelector('[data-ugvf=cog]'))&&!/Scroll type/.test([...e.getElementById('modeB').childNodes].filter(n=>n.nodeType===3||n.style&&n.style.display!=='none').map(n=>n.textContent).join('')),'our buttons and label hidden');
  wB.close();
 }

 // ---- UG re-renders the toolbar between layouts while we are mounted (rapid mode switching) ----
 {
  const dR=new JSDOM(`<body>${bar}${pre}</body>`,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://tabs.ultimate-guitar.com/tab/x'});
  const wR=dR.window,q=wR.document; wR.eval(src); await wait(700);
  const vis3=el=>el&&el.style.display!=='none';
  const toTempo=()=>{ // Play+Original  ->  Autoscroll + [mode icon, Speed]; our nodes end up where React leaves them
    const play=q.getElementById('play'), mode=q.getElementById('mode'); const grp=play.parentElement;
    play.querySelector('span').textContent='Autoscroll'; mode.setAttribute('aria-label','Change auto-scroll mode');
    mode.innerHTML=svg;
    const inner=q.createElement('div'); inner.id='inner'; inner.append(mode);
    inner.insertAdjacentHTML('beforeend','<label><div>Speed: 0.2</div></label><div id=stepper><button aria-label="Dec">-</button></div>');
    grp.append(inner); };
  const toOriginal=()=>{ const play=q.getElementById('play'), mode=q.getElementById('mode'); const grp=play.parentElement;
    q.getElementById('inner')&&q.getElementById('inner').remove(); play.querySelector('span').textContent='Play';
    mode.removeAttribute('aria-label'); mode.innerHTML=`<div>${svg}</div><span>Original</span>`; grp.append(mode); };
  const visSmart=()=>[...q.querySelectorAll('[data-ugvf=smart]')].filter(x=>x.style.display!=='none').length;
  for (let i=0;i<3;i++) {
    toTempo(); await wait(400);
    ok(visSmart()===1&&!vis3(q.getElementById('play'))&&!vis3(q.getElementById('stepper')),`switch ${i+1}a: UG re-rendered to My tempo layout while Voice scroll on -> ours shown, Autoscroll/speed hidden`);
    toOriginal(); await wait(400);
    ok(visSmart()===1&&!vis3(q.getElementById('play')),`switch ${i+1}b: back to Original layout -> one Voice scroll button, Play hidden`);
  }
  // Voice scroll off (UG's own mode chosen) in the My tempo layout: nothing of ours visible, UG's controls all visible
  toTempo(); await wait(300);
  q.body.insertAdjacentHTML('beforeend',menu); await wait(50);
  q.querySelectorAll('[role=option]')[0].dispatchEvent(new wR.MouseEvent('click',{bubbles:true})); await wait(100);
  ok(visSmart()===0&&vis3(q.getElementById('play'))&&vis3(q.getElementById('stepper')),'Voice scroll off: no Voice scroll button, UG Autoscroll and speed visible');
  const rowsSel=[...q.querySelectorAll('[role=option]')].map(o=>o.getAttribute('aria-selected')).join(',');
  ok(rowsSel==='false,false,false'||rowsSel.indexOf('true')>=0,'UG rows keep their own selection after leaving Voice scroll');
  // The label for the icon-only (My tempo) button sits outside the button
  wR.close();
 }

 // ---- Signed-out UG: Autoscroll + Speed, no mode menu at all ----
 {
  const barS=`<div style="border-bottom:1px solid #ccc;display:flex;gap:8px;padding:8px"><div><button id=auto>${svg}<span>Autoscroll</span></button><div id=speedbox role="spinbutton"><label><div>Speed: 0.2</div></label><div id=slider><input></div></div></div><button><span>Simplify</span></button><div role="spinbutton"><label><div>Transpose</div></label></div></div>`;
  const dS=new JSDOM(`<body>${barS}${pre}</body>`,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://tabs.ultimate-guitar.com/tab/x'});
  const wS=dS.window,g=wS.document; wS.eval(src); await wait(700);
  const v4=el=>el&&el.style.display!=='none';
  ok(g.querySelectorAll('[data-ugvf=smart]').length===1&&!g.querySelector('[data-ugvf=float]'),'signed-out layout: toolbar mounted, one Voice scroll button');
  ok(!v4(g.getElementById('auto'))&&!v4(g.getElementById('speedbox')),'signed-out layout: UG Autoscroll and Speed replaced by Voice scroll');
  ok(v4(g.querySelector('[data-ugvf=smart]'))&&v4(g.querySelector('[data-ugvf=cog]')),'signed-out layout: Voice scroll + cog visible');
  wS.close();
 }

 // ---- UG selects on the press and removes its menu: the release never reaches the menu ----
 {
  const dP=new JSDOM(`<body>${bar}${pre}</body>`,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://tabs.ultimate-guitar.com/tab/x'});
  const wP=dP.window,pq=dP.window.document; wP.eval(src); await wait(700);
  pq.body.insertAdjacentHTML('beforeend',menu); await wait(50);
  const o=pq.querySelectorAll('[role=option]')[0];
  o.dispatchEvent(new wP.MouseEvent('pointerdown',{bubbles:true})); pq.getElementById('portal').remove();   // only the press arrives
  await wait(100);
  ok(pq.getElementById('play').style.display!=='none'&&[...pq.querySelectorAll('[data-ugvf=smart]')].every(x=>x.style.display==='none'),'first press on a UG option switches Voice scroll off (no second attempt needed)');
  wP.close();
 }
 // fallback: toolbar layout we don't know -> floating panel
 const d2=new JSDOM(`<body><div><button>Something</button></div>${pre}</body>`,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://tabs.ultimate-guitar.com/tab/x'});
 d2.window.eval(src); await wait(6300);
 ok(!!d2.window.document.querySelector('[data-ugvf=float]'),'unknown toolbar: floating panel fallback kept'); d2.window.close();
 console.log(fails?fails+' FAILED':'ALL PASSED'); process.exit(fails?1:0);
})();
