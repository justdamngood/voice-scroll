const m = require(require('path').resolve(process.argv[2]));
const lines = [
  "Yesterday is bound to be the harbor",
  "That they will carry it back to you",
  "And after all",
  "Gonna be the one that finds me now",
  "Gonna be the one that finds me now",
  "Gonna be the one that finds me now",
  "I said perhaps",
  "You're bound to be the one that finds me",
];
const song = m.buildSong(lines);
const t = new m.Tracker(song, 0.45);
const words = [];
let now = 0;
const sung = lines.join(' ');
for (const w of m.normalize(sung)) {
  words.push(w); now += 450;
  const r = t.onWords(words.slice(), now);
  console.log(w.padEnd(10), 'cur=', t.cur, r && r.move != null ? '  MOVE->' + r.move : '', t.pending ? ' pending ' + JSON.stringify(t.pending) : '');
}
