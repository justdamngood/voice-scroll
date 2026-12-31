// © 2026 Andrii Prepiialo (aka justdamngood). All rights reserved.
// Toolbar popup: save the quiet log of the current or previous song as a file, and open an email about it.
// The log is read from the page's content script only when a button is pressed here. Nothing is sent from this window.
const REPORT_EMAIL = '';   // SETTING: the address bug reports go to. While it is empty the button only saves the file and says "Save log".

const $ = id => document.getElementById(id);
let info = null;

function say(t) { $('msg').textContent = t || ''; }
function showNone(t) { $('none').textContent = t; $('none').hidden = false; $('main').hidden = true; }

function row(which, e) {
  const o = $('o-' + which), r = o.querySelector('input');
  r.disabled = !e; o.classList.toggle('off', !e);
  $('t-' + which).textContent = e ? (e.title || e.page).replace(/\s*[|\u2013-]\s*(Ultimate-Guitar|Songsterr).*$/i, '') : 'No activity yet';
}

function chosen() { const r = document.querySelector('input[name=w]:checked'); return r ? r.value : null; }

async function tab() { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); return t; }

async function init() {
  $('ver').textContent = 'v' + chrome.runtime.getManifest().version;
  const t = await tab();
  try { info = t ? await chrome.tabs.sendMessage(t.id, { vsLog: 'info' }) : null; } catch (_) { info = null; }
  if (!info) { showNone('Open a song page on Ultimate Guitar or Songsterr, then open this window again to report a problem.'); return; }
  document.body.classList.toggle('sr', info.site === 'songsterr');
  row('cur', info.cur); row('prev', info.prev);
  if (!info.cur && !info.prev) { showNone('No activity to report yet. Start Voice scroll and sing a little, then open this window again.'); return; }
  document.querySelector('input[value=' + (info.cur ? 'cur' : 'prev') + ']').checked = true;
  $('main').hidden = false;
  $('save').textContent = REPORT_EMAIL ? 'Save log and report a bug' : 'Save log';
}

// One button. Without a report address it only saves the file; with one, it saves the file and then opens a new email.
$('save').onclick = async () => {
  const w = chosen(); if (!w) return;
  const t = await tab(); let got = null;
  try { got = await chrome.tabs.sendMessage(t.id, { vsLog: 'get', which: w }); } catch (_) {}
  if (!got) { say('That log is no longer available.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([got.text], { type: 'application/json' }));
  a.download = got.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  if (!REPORT_EMAIL) { say('Saved to your Downloads folder.'); return; }
  const e = w === 'prev' ? info.prev : info.cur;
  const body = ['Please describe what went wrong:', '', '', '---',
    'Version: ' + info.version, 'Browser: ' + navigator.userAgent, 'Song page: ' + (e ? e.page : info.page),
    '', 'Please attach the log file that was just saved to your Downloads folder: ' + got.name].join('\n');
  const m = document.createElement('a');
  m.href = 'mailto:' + REPORT_EMAIL + '?subject=' + encodeURIComponent('Voice Scroll problem report') + '&body=' + encodeURIComponent(body);
  m.target = '_blank'; document.body.appendChild(m); m.click(); m.remove();
  say('Saved. Attach the file ' + got.name + ' to the email that opened.');
};

init();
