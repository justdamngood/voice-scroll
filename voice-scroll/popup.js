// © 2026 Andrii Prepiialo (aka justdamngood). All rights reserved.
// Toolbar popup: save the quiet log of the current or previous song as a file, and optionally start an email or a GitHub issue about it.
// The log is read from the page's content script only when a button is pressed here. Nothing is sent from this window.
const REPORT_EMAIL = 'justdamngood@gmail.com';   // SETTING: the address for email reports. While it is empty the email button is hidden.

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
  $('mail').hidden = !REPORT_EMAIL;
}

// "Save log" only saves the file. "Email" and "GitHub" save it too, then open a draft in the person's own mail app or a new GitHub issue page.
// Nothing is sent from here: the person reads the draft, attaches the saved file themselves and presses send.
const ISSUE_URL = 'https://github.com/justdamngood/voice-scroll/issues/new';

async function saveLog() {
  const w = chosen(); if (!w) return null;
  const t = await tab(); let got = null;
  try { got = await chrome.tabs.sendMessage(t.id, { vsLog: 'get', which: w }); } catch (_) {}
  if (!got) { say('That log is no longer available.'); return null; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([got.text], { type: 'application/json' }));
  a.download = got.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  const e = w === 'prev' ? info.prev : info.cur;
  return { name: got.name, page: e ? e.page : info.page };
}

function draft(s) {
  return ['Please describe what went wrong:', '', '', '---',
    'Version: ' + info.version, 'Browser: ' + navigator.userAgent, 'Song page: ' + s.page,
    '', 'Please attach the log file that was just saved to your Downloads folder: ' + s.name].join('\n');
}

$('save').onclick = async () => {
  const s = await saveLog(); if (s) say('Saved to your Downloads folder.');
};
$('mail').onclick = async () => {
  const s = await saveLog(); if (!s) return;
  chrome.tabs.create({ url: 'mailto:' + REPORT_EMAIL + '?subject=' + encodeURIComponent('Voice Scroll problem report') + '&body=' + encodeURIComponent(draft(s)) });
  say('Saved. Attach the file ' + s.name + ' to the email that opened.');
};
$('gh').onclick = async () => {
  const s = await saveLog(); if (!s) return;
  chrome.tabs.create({ url: ISSUE_URL + '?title=' + encodeURIComponent('Problem report') + '&body=' + encodeURIComponent(draft(s)) });
  say('Saved. Attach the file ' + s.name + ' to the issue that opened.');
};

init();
