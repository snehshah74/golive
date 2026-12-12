'use strict';
// Builds samples/sample-onboarding.csv: a made-up log of camera onboarding steps for three invented customers.
// Everything is synthetic. Planted stories:
//   1. Kestrel Packaging, stream connection, Reno plant: pass rate collapses from Dec 1 (site firewall blocks the stream port)
//   2. Northgate Distribution, calibration, Dallas DC: drops from Nov 30 (cameras mounted too high, needs support)
//   3. Alder Cold Storage, camera discovery, Fresno DC: improves from Dec 2 (a shared credentials template)
//   Decoy: Northgate's Memphis DC only started on Dec 8, so it looks bad but has too few steps to trust.
const fs = require('fs'), path = require('path');
let seed = 20261208; const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const DAY = 864e5, HR = 36e5, END = Date.UTC(2026, 11, 8, 18, 0), START = END - 27 * DAY;
const STAGES = ['Camera discovery', 'Stream connection', 'Calibration', 'First alert'];
const BASE = [0.93, 0.9, 0.9, 0.96];
const REASONS = [['Credentials rejected', 'Unsupported codec', 'Low frame rate', 'Camera unreachable'], ['Credentials rejected', 'Low frame rate', 'Camera unreachable', 'Unsupported codec'], ['Poor lighting', 'Obstructed view', 'Low frame rate'], ['Alert rule not confirmed', 'Box offline']];
const SITES = [ // customer, site, cameras per day
  ['Alder Cold Storage', 'Fresno DC', 7], ['Alder Cold Storage', 'Tacoma DC', 6],
  ['Kestrel Packaging', 'Reno plant', 8], ['Kestrel Packaging', 'Boise plant', 6],
  ['Northgate Distribution', 'Dallas DC', 8], ['Northgate Distribution', 'Memphis DC', 0],
];
const rows = [['event_id', 'timestamp', 'customer', 'stage', 'site', 'camera_id', 'result', 'reason']]; let ev = 90000, cam = 1;
const ts = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
function passProb(customer, site, stage, ms) {
  let p = BASE[stage], reason = null, outcome = 'failed'; const day = new Date(ms).toISOString().slice(0, 10);
  if (customer === 'Kestrel Packaging' && site === 'Reno plant' && stage === 1 && day >= '2026-12-01') { p = 0.15; reason = 'RTSP port blocked by site firewall'; }
  if (customer === 'Northgate Distribution' && site === 'Dallas DC' && stage === 2 && day >= '2026-11-30') { p = 0.3; reason = 'Camera mounted too high for the model'; outcome = 'needs support'; }
  if (customer === 'Alder Cold Storage' && site === 'Fresno DC' && stage === 0) { if (day >= '2026-12-02') p = 0.97; else { p = 0.62; reason = 'Credentials rejected'; } }
  if (customer === 'Northgate Distribution' && site === 'Memphis DC' && stage === 1) { p = 0.2; reason = 'Camera unreachable'; }
  return { p, reason, outcome };
}
function camera(customer, site, startMs) {
  const id = 'CAM-' + String(cam++).padStart(4, '0'); let t = startMs;
  for (let s = 0; s < 4; s++) {
    let passed = false;
    for (let a = 0; a < 4 && !passed; a++) {
      if (t > END) return;
      const { p, reason, outcome } = passProb(customer, site, s, t);
      if (rnd() < p) { rows.push(['E' + ev++, ts(t), customer, STAGES[s], site, id, 'Passed', '']); passed = true; t += (1 + rnd() * 5) * HR; }
      else { const r = reason && rnd() < 0.75 ? reason : pick(REASONS[s]); rows.push(['E' + ev++, ts(t), customer, STAGES[s], site, id, reason && r === reason ? (outcome === 'needs support' ? 'Needed support' : 'Failed') : 'Failed', r]); t += (4 + rnd() * 16) * HR; }
    }
    if (!passed) return;
  }
}
for (let d = 0; d < 28; d++) {
  const day = START + d * DAY;
  for (const [customer, site, perDay] of SITES) {
    let n = perDay; if (site === 'Memphis DC') n = d >= 27 ? 2 : 0; else n = Math.round(perDay * (0.85 + rnd() * 0.3) * ([0, 6].includes(new Date(day).getUTCDay()) ? 0.3 : 1));
    for (let i = 0; i < n; i++) camera(customer, site, day + (7 + rnd() * 9) * HR);
  }
}
rows.push(['E' + ev++, '', 'Kestrel Packaging', 'Stream connection', 'Reno plant', 'CAM-9998', 'Failed', 'Camera unreachable']);
rows.push(['E' + ev++, 'sometime', 'Kestrel Packaging', 'Stream connection', 'Reno plant', 'CAM-9999', 'Passed', '']);
const esc = v => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
fs.writeFileSync(path.join(__dirname, 'sample-onboarding.csv'), rows.map(r => r.map(esc).join(',')).join('\n') + '\n');
console.log('wrote sample-onboarding.csv with ' + (rows.length - 1) + ' steps');
