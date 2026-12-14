// jsdom test of UG's 2026 toolbar + the Voice scroll mode menu. Run: npm i jsdom && node tests/toolbar_modes_test.js ./voice-scroll/content.js
// usage: node mode_test.js <content.js>   (jsdom model of UG's 2026 toolbar + mode menu)
const {JSDOM}=require('jsdom');const fs=require('fs');
const src=fs.readFileSync(process.argv[2],'utf8');
const svg='<svg width=16 height=16><path d="M0 0h16v16z"/></svg>';
const pre='<pre>'+Array.from({length:12},(_,i)=>`[Verse]\nC   G\nI wanna hear line number ${i} sing along\n`).join('')+'</pre>';
const bar=`<div style="border-bottom:1px solid #ccc;display:flex;gap:8px;padding:8px"><div><button id=play>${svg}<span>Play</span></button><button id=mode><div>${svg}</div><span>Original</span></button></div><div role="spinbutton"><label><div>Transpose</div></label><div><button aria-label="Transpose Down">${svg}</button><div>Tr. 0</div></div></div></div>`;
const menu=`<div id=portal><div role="listbox"><div><div role="option" aria-selected="false" data-key="fixed_speed" id="a">${svg}<div><span>My tempo</span><span>Scrolls at the speed you set</span></div></div></div><div role="separator"></div><div><div role="option" aria-selected="true" data-key="original_speed" id="b">${svg}<div><span>Original song</span><span>Plays along with the song's video</span></div></div></div></div></div>`;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
(async()=>{
 const dom=new JSDOM(`<body>${bar}${pre}</body>`,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://tabs.ultimate-guitar.com/tab/x'});
 const w=dom.window,d=w.document; w.eval(src); await wait(700);
 const vis=el=>el&&el.style.display!=='none';
 ok(!!d.querySelector('[data-ugvf=smart]')&&!d.querySelector('[data-ugvf=float]'),'toolbar mounted, no floating panel');
 ok(!vis(d.getElementById('play')),'Play hidden in Voice scroll mode');
 ok(vis(d.querySelector('[data-ugvf=smart]'))&&vis(d.querySelector('[data-ugvf=cog]')),'Smart scroll + cog shown');
 ok(d.querySelector('[data-ugvf=modelabel]').textContent==='Scroll type'&&vis(d.querySelector('[data-ugvf=modelabel]')),'mode button reads "Scroll type"');
 ok(!vis(d.querySelector('#mode span')),'native "Original" label hidden');
 // open menu
 d.body.insertAdjacentHTML('beforeend',menu); await wait(50);
 const rows=[...d.querySelectorAll('[role=option]')];
 ok(rows.length===3&&/Voice scroll/.test(rows[2].textContent)&&/Page scrolls automatically as you sing/.test(rows[2].textContent),'third option added, last in list, with subtitle');
 ok(rows[2].getAttribute('aria-selected')==='true'&&rows[0].getAttribute('aria-selected')==='false'&&rows[1].getAttribute('aria-selected')==='false','Voice scroll selected, UG rows unselected');
 // pick UG's "My tempo"
 rows[0].dispatchEvent(new w.MouseEvent('click',{bubbles:true})); await wait(50);
 ok(vis(d.getElementById('play')),'My tempo: UG Play back');
 ok(!vis(d.querySelector('[data-ugvf=smart]'))&&!vis(d.querySelector('[data-ugvf=cog]')),'My tempo: our buttons hidden');
 ok(!vis(d.querySelector('[data-ugvf=modelabel]'))&&vis(d.querySelector('#mode span')),'My tempo: UG label restored');
 // pick Voice scroll again
 rows[2].dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true})); await wait(50);
 ok(!vis(d.getElementById('play'))&&vis(d.querySelector('[data-ugvf=smart]')),'Voice scroll picked again: ours back, Play hidden');
 w.close();
 // fallback: toolbar layout we don't know -> floating panel
 const d2=new JSDOM(`<body><div><button>Something</button></div>${pre}</body>`,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://tabs.ultimate-guitar.com/tab/x'});
 d2.window.eval(src); await wait(6300);
 ok(!!d2.window.document.querySelector('[data-ugvf=float]'),'unknown toolbar: floating panel fallback kept'); d2.window.close();
 console.log(fails?fails+' FAILED':'ALL PASSED'); process.exit(fails?1:0);
})();
