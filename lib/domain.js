'use strict';
// Alert review queue: reviewer decisions tune the confidence threshold per alert type. Runs in the browser and on the server.
// The sample alerts are invented and generated from a fixed seed.
const TYPES = {
  forklift: { name: 'Forklift near-miss', critical: true },
  exit: { name: 'Blocked exit', critical: true },
  ppe: { name: 'No hard hat or vest', critical: false },
  lane: { name: 'Person in vehicle lane', critical: false },
  spill: { name: 'Floor spill', critical: false },
};
const TYPE_IDS = Object.keys(TYPES);
const STEPS = []; for (let t = 30; t <= 95; t += 5) STEPS.push(t / 100);
const TARGET = 0.8, KEEP = 0.9, KEEP_CRITICAL = 0.95, MIN_N = 8, DAYS = 7;
const CAMERAS = [['C01', 'Dock 1', 'Reno DC'], ['C02', 'Dock 2', 'Reno DC'], ['C03', 'Aisle 4', 'Reno DC'], ['C04', 'Aisle 9', 'Reno DC'], ['C05', 'Pack line', 'Reno DC'], ['C06', 'Main exit', 'Reno DC'], ['C07', 'Dock 3', 'Dayton DC'], ['C08', 'Aisle 2', 'Dayton DC'], ['C09', 'Aisle 6', 'Dayton DC'], ['C10', 'Staging', 'Dayton DC'], ['C11', 'Side exit', 'Dayton DC'], ['C12', 'Charging bay', 'Dayton DC']];
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const CAUSE = { forklift: ['glare on the dock door', 'a parked forklift', 'a person-shaped poster', 'a reflection in the glass'], exit: ['pallets stacked away from the door', 'a cart parked briefly', 'a stack that is clear of the door'], ppe: ['a hat the camera cannot see', 'a cap worn as a hard hat', 'a jacket that is a vest'], lane: ['a person on the painted walkway', 'a painted figure on the floor', 'a person crossing at the marked gap'], spill: ['a wet-floor sign and mop water', 'a shadow', 'a plastic sheet'] };
const REAL = { forklift: 'a person within about a metre of a moving forklift', exit: 'boxes stacked against the exit door', ppe: 'a worker with no hard hat in a marked area', lane: 'a person walking in the forklift lane', spill: 'liquid on the floor in an aisle' };

function makeSample(seed) {
  const R = rng(seed || 20261211), alerts = []; const w = { forklift: 0.28, ppe: 0.3, exit: 0.1, lane: 0.17, spill: 0.15 }; const prior = { forklift: 0.3, ppe: 0.32, exit: 0.2, lane: 0.25, spill: 0.4 };
  const camFor = t => { const pool = t === 'forklift' ? ['C01', 'C02', 'C07', 'C03', 'C09', 'C12'] : t === 'exit' ? ['C06', 'C11'] : t === 'ppe' ? ['C03', 'C04', 'C05', 'C08', 'C09', 'C10'] : t === 'lane' ? ['C03', 'C04', 'C08', 'C09', 'C10'] : ['C03', 'C04', 'C05', 'C08', 'C09', 'C10']; return pool[Math.floor(R() * pool.length)]; };
  for (let i = 0; i < 620; i++) {
    let x = R(), type = 'forklift'; for (const k of Object.keys(w)) { if (x < w[k]) { type = k; break; } x -= w[k]; }
    let cam = camFor(type); if (type === 'forklift' && R() < 0.22) cam = 'C07';
    let real = R() < prior[type]; if (cam === 'C07') real = R() < 0.06;
    let conf = real ? 0.5 + 0.47 * Math.pow(R(), 0.75) : 0.3 + 0.38 * Math.pow(R(), 1.2); if ((cam === "C07" || cam === "C04" || cam === "C08") && !real && R() < 0.7) conf = 0.66 + 0.3 * R(); if (cam === "C07" && !real) conf = 0.62 + 0.33 * R();
    if (type === 'exit' && real) conf = 0.58 + 0.38 * R();
    const day = Math.floor(R() * DAYS), minute = Math.floor(6 * 60 + R() * 16 * 60);
    alerts.push({ id: 'A' + String(1000 + i), camera: cam, type, conf: Math.round(conf * 100) / 100, ts: '2026-12-0' + (day + 4) + ' ' + String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0'), real, cause: real ? REAL[type] : CAUSE[type][Math.floor(R() * CAUSE[type].length)], pos: [0.2 + 0.6 * R(), 0.35 + 0.4 * R()] });
  }
  alerts.sort((a, b) => a.ts < b.ts ? -1 : 1); const order = alerts.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const decisions = {}; order.slice(0, 170).forEach(k => { const a = alerts[k]; decisions[a.id] = (R() < 0.04 ? !a.real : a.real) ? 'a' : 'r'; });
  return { alerts, queue: order.slice(170).map(k => alerts[k].id), decisions, days: DAYS };
}
const decided = (A, dec) => A.filter(a => dec[a.id] === 'a' || dec[a.id] === 'r');
const isCritical = t => TYPES[t] ? TYPES[t].critical : /fire|smoke|exit|forklift|collision|fall|person/i.test(String(t).replace(/^u_/, ''));
function curve(alerts, dec, type, days) {
  const all = alerts.filter(a => a.type === type), rev = decided(all, dec), accTotal = rev.filter(a => dec[a.id] === 'a').length;
  return STEPS.map(t => { const sh = rev.filter(a => a.conf >= t), ac = sh.filter(a => dec[a.id] === 'a').length; return { t, shown: sh.length, accepted: ac, precision: sh.length ? ac / sh.length : null, recall: accTotal ? ac / accTotal : null, perDay: Math.round(all.filter(a => a.conf >= t).length / (days || DAYS) * 10) / 10 }; });
}
function recommend(alerts, dec, type, days) {
  const c = curve(alerts, dec, type, days), rev = c[0].shown, need = isCritical(type) ? KEEP_CRITICAL : KEEP;
  if (rev < 12) return { threshold: null, reason: 'Review at least 12 alerts of this type first (' + rev + ' so far).', curve: c };
  const okRecall = c.filter(p => p.recall != null && p.recall >= need && p.shown >= MIN_N), okBoth = okRecall.filter(p => p.precision >= TARGET);
  if (okBoth.length) { const best = okBoth[okBoth.length - 1]; return { threshold: best.t, reason: 'Highest threshold that keeps ' + Math.round(need * 100) + '% of real alerts and reaches ' + Math.round(TARGET * 100) + '% precision.', point: best, curve: c }; }
  if (okRecall.length) { const best = okRecall[okRecall.length - 1]; return { threshold: best.t, reason: 'No threshold reaches ' + Math.round(TARGET * 100) + '% precision without losing real alerts. This is the highest that keeps ' + Math.round(need * 100) + '%. Look at the cameras.', point: best, partial: true, curve: c }; }
  return { threshold: null, reason: 'Not enough accepted alerts yet to tune this type safely.', curve: c };
}
function cameraReport(alerts, dec) {
  const known = {}; CAMERAS.forEach(c => { known[c[0]] = c; }); const ids = []; alerts.forEach(a => { if (!ids.includes(a.camera)) ids.push(a.camera); }); ids.sort();
  return ids.map(id => { const name = known[id] ? known[id][1] : id, site = known[id] ? known[id][2] : ''; const mine = alerts.filter(a => a.camera === id), rev = decided(mine, dec), high = rev.filter(a => a.conf >= 0.6), rej = high.filter(a => dec[a.id] === 'r').length;
    return { id, name, site, alerts: mine.length, reviewed: rev.length, highReviewed: high.length, highRejected: rej, rejectRate: high.length ? rej / high.length : null, flagged: high.length >= 6 && rej / high.length >= 0.6 }; });
}
function impact(alerts, dec, thresholds, days) {
  let before = 0, after = 0, realAll = 0, realKept = 0;
  alerts.forEach(a => { before++; const t = thresholds[a.type] == null ? 0.3 : thresholds[a.type]; if (a.conf >= t) after++; if (dec[a.id] === 'a') { realAll++; if (a.conf >= t) realKept++; } });
  return { beforePerDay: Math.round(before / days * 10) / 10, afterPerDay: Math.round(after / days * 10) / 10, cutPct: before ? Math.round((1 - after / before) * 100) : 0, realKeptPct: realAll ? Math.round(realKept / realAll * 100) : null };
}
function typesIn(alerts) { const o = []; alerts.forEach(a => { if (!o.includes(a.type)) o.push(a.type); }); return o.sort((a, b) => (TYPE_IDS.indexOf(a) < 0 ? 99 : TYPE_IDS.indexOf(a)) - (TYPE_IDS.indexOf(b) < 0 ? 99 : TYPE_IDS.indexOf(b))); }
function recommendAll(alerts, dec, days) { const out = {}; typesIn(alerts).forEach(t => { out[t] = recommend(alerts, dec, t, days); }); return out; }
function analyze(alerts, dec, thresholds, days) {
  const recs = recommendAll(alerts, dec, days), cams = cameraReport(alerts, dec), rec = {}; Object.keys(recs).forEach(t => { if (recs[t].threshold != null) rec[t] = recs[t].threshold; });
  return { days, reviewed: decided(alerts, dec).length, total: alerts.length, recs, cams, flagged: cams.filter(c => c.flagged), recThresholds: rec, impactRec: impact(alerts, dec, Object.assign({}, thresholds || {}, rec), days), impactNow: impact(alerts, dec, thresholds || {}, days), thresholds: thresholds || {} };
}
// Alert export upload: alert id, camera, type, confidence, timestamp, decision
function splitCSV(text) {
  text = String(text || '').replace(/^﻿/, ''); const first = text.split(/\r?\n/)[0] || '';
  const cnt = c => first.split(c).length - 1; const d = [',', '\t', ';', '|'].sort((x, y) => cnt(y) - cnt(x))[0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === d) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim() !== '')) rows.push(row); row = []; if (rows.length > 200001) break; }
    else cur += c;
  }
  row.push(cur); if (row.some(x => x.trim() !== '')) rows.push(row); return rows;
}
const ASYN = {
  id: ['alertid', 'id', 'alert', 'eventid', 'detectionid', 'incidentid', 'uuid', 'alertnumber', 'ref', 'alertuuid'],
  conf: ['confidence', 'score', 'conf', 'probability', 'prob', 'certainty', 'confidencescore', 'modelscore', 'detectionscore', 'confidencelevel'],
  type: ['type', 'alerttype', 'category', 'rule', 'event', 'eventtype', 'detection', 'detectiontype', 'class', 'alertcategory', 'alertname', 'behavior', 'hazard', 'risktype', 'violation'],
  cam: ['camera', 'cameraid', 'cameraname', 'cam', 'device', 'deviceid', 'devicename', 'source', 'channel', 'location', 'zone', 'site', 'area', 'stream'],
  dec: ['decision', 'review', 'reviewresult', 'reviewstatus', 'status', 'label', 'outcome', 'verdict', 'disposition', 'resolution', 'result', 'feedback', 'reviewoutcome', 'validation'],
  ts: ['timestamp', 'time', 'date', 'createdat', 'datetime', 'detectedat', 'eventtime', 'occurredat', 'created'],
};
const ALOOSE = { id: ['alertid', 'eventid', 'detectionid'], conf: ['confid', 'score', 'probab'], type: ['type', 'categor', 'rule', 'class'], cam: ['camera', 'device', 'channel'], dec: ['decision', 'review', 'verdict', 'outcome', 'disposition'], ts: ['time', 'date', 'created'] };
const ACC = /^(a$|accept|real|true|valid|tp|yes|y$|confirm|correct|genuine|actionable|escalat)/, REJ = /^(r$|reject|false|fp|no|n$|dismiss|invalid|noise|incorrect|not |ignore|spurious)/;
function parseAlerts(csv) {
  const rows = splitCSV(csv); if (rows.length < 2) return { error: 'The file needs a header row and at least one alert.' };
  const header = rows[0].map(h => h.trim()), keys = header.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, '')), used = new Set(), c = {};
  ['id', 'conf', 'type', 'cam', 'dec', 'ts'].forEach(f => { const i = keys.findIndex((k, j) => !used.has(j) && ASYN[f].includes(k)); if (i >= 0) { c[f] = i; used.add(i); } });
  ['id', 'conf', 'type', 'cam', 'dec', 'ts'].forEach(f => { if (c[f] != null) return; const i = keys.findIndex((k, j) => !used.has(j) && ALOOSE[f].some(w => k.includes(w))); if (i >= 0) { c[f] = i; used.add(i); } });
  const miss = [['cam', 'a camera column'], ['type', 'an alert type column'], ['conf', 'a confidence column']].filter(x => c[x[0]] == null).map(x => x[1]);
  if (miss.length) return { error: 'Missing ' + miss.join(', ') + '. Found: ' + header.filter(Boolean).slice(0, 14).join(', ') + '.' };
  const alerts = [], dec = {}, counts = {}, names = {}; let skipped = 0;
  rows.slice(1, 200001).forEach((r, i) => {
    const g = f => c[f] == null ? '' : String(r[c[f]] == null ? '' : r[c[f]]).trim();
    let conf = parseFloat(g('conf').replace('%', '')); if (conf > 1 && conf <= 100) conf /= 100;
    const tname = g('type'), cam = g('cam');
    if (!(conf >= 0 && conf <= 1) || !tname || !cam) { skipped++; return; }
    const tid = 'u_' + tname.toLowerCase().replace(/[^a-z0-9]+/g, '_'); counts[tid] = (counts[tid] || 0) + 1; names[tid] = tname;
    const id = g('id') || 'U' + (i + 1);
    alerts.push({ id, camera: cam, type: tid, conf: Math.round(conf * 100) / 100, ts: g('ts'), uploaded: true });
    const dv = g('dec').toLowerCase(); if (ACC.test(dv)) dec[id] = 'a'; else if (REJ.test(dv)) dec[id] = 'r';
  });
  if (!alerts.length) return { error: 'No alerts could be read. Confidence should be 0 to 1 or 0 to 100, and every row needs a camera and a type.' };
  let note = '';
  const ids = Object.keys(counts).sort((x, y) => counts[y] - counts[x]);
  if (ids.length > 12) { const keep = new Set(ids.slice(0, 11)); alerts.forEach(a => { if (!keep.has(a.type)) a.type = 'u_other'; }); names.u_other = 'Other'; note = (ids.length - 11) + ' rare alert types were grouped as Other.'; }
  const types = {}; alerts.forEach(a => { types[a.type] = names[a.type]; });
  const L = { id: 'alert id', conf: 'confidence', type: 'alert type', cam: 'camera', dec: 'decision', ts: 'time' }, mapping = {}; Object.keys(c).forEach(f => { mapping[f] = header[c[f]]; });
  return { alerts, decisions: dec, types, skipped, mapping, labels: L, note, decided: Object.keys(dec).length };
}
// the table of types is extended with uploaded types
function typeTable(types) { const t = Object.assign({}, TYPES); Object.keys(types || {}).forEach(k => { t[k] = { name: types[k], critical: isCritical(k) }; }); return t; }

module.exports = { isCritical, typesIn, TYPES, TYPE_IDS, STEPS, CAMERAS, TARGET, KEEP, KEEP_CRITICAL, MIN_N, DAYS, makeSample, curve, recommend, recommendAll, cameraReport, impact, analyze, parseAlerts, typeTable, decided, CAUSE, REAL,
  prepare(body) {
    const rows = body && body.alerts; if (!Array.isArray(rows) || !rows.length) return { error: 'Send the alerts as a list: [id, camera, type, confidence, decision].' }; if (rows.length > 5000) return { error: 'The agent takes up to 5,000 alerts.' };
    const alerts = [], dec = {}, types = {}; for (const r of rows) { if (!Array.isArray(r) || r.length < 4) return { error: 'Each alert needs an id, camera, type and confidence.' }; const conf = +r[3]; if (!(conf >= 0 && conf <= 1)) return { error: 'Confidence must be between 0 and 1.' }; alerts.push({ id: String(r[0]), camera: String(r[1]), type: String(r[2]), conf }); if (r[4] === 'a' || r[4] === 'r') dec[String(r[0])] = r[4]; }
    alerts.forEach(a => { if (!TYPES[a.type]) types[a.type] = (body.types && body.types[a.type]) || a.type.replace(/^u_/, '').replace(/_/g, ' '); });
    const days = Math.min(Math.max(+body.days || DAYS, 1), 60), th = {}; Object.keys(body.thresholds || {}).forEach(k => { const v = +body.thresholds[k]; if (v >= 0.3 && v <= 0.95) th[k] = v; });
    const typeTbl = typeTable(types), R = analyze(alerts, dec, th, days);
    return { ctx: { alerts, dec, days, types: typeTbl, thresholds: th, rules: R } };
  } };
