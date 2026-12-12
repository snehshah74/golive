'use strict';
// The agent reads the reviewed alerts with tools and proposes a threshold per alert type and which cameras to inspect.
// Every number comes from the server's own calculation. The model chooses within limits the rules set: it may pick a lower
// threshold than the recommended one (more alerts, safer) but never a higher one, and it may only name cameras the rules flagged.
const { makeClient } = require('./llm'); const D = require('./domain');
const TOOLS = [
  { name: 'get_stats', description: 'Per alert type: reviewed count, accepted count, alerts per day now, and the recommended threshold with the precision and share of real alerts kept.', input_schema: { type: 'object', properties: {} } },
  { name: 'simulate_threshold', description: 'What a threshold would do for one alert type, using the reviewed alerts: alerts per day, precision, share of real alerts kept.', input_schema: { type: 'object', properties: { type: { type: 'string' }, threshold: { type: 'number' } }, required: ['type', 'threshold'] } },
  { name: 'list_noisy_cameras', description: 'Cameras where most high-confidence alerts were rejected by reviewers.', input_schema: { type: 'object', properties: {} } },
  { name: 'submit_plan', description: 'Submit the plan once. "thresholds" maps alert type id to a threshold from 0.30 to 0.95, only for types you want changed. "inspect_cameras" lists camera ids from list_noisy_cameras. "summary" is one plain sentence. If a question was asked, put the answer in "answer".', input_schema: { type: 'object', properties: { thresholds: { type: 'object' }, inspect_cameras: { type: 'array', items: { type: 'string' } }, summary: { type: 'string' }, answer: { type: 'string' } }, required: ['thresholds', 'summary'] } },
];
const SYSTEM = `You help a site safety lead tune camera alerts. Reviewers have accepted or rejected sample alerts. You propose a confidence threshold per alert type and name cameras worth a physical check.

Rules:
- Read the stats and the noisy cameras with the tools before you decide. Simulate a threshold before you choose it.
- Never pick a threshold above the recommended one: that would drop real alerts the reviewers accepted. You may pick lower.
- Critical types (forklift near-miss, blocked exit) must keep at least 95% of real alerts. Other types keep at least 90%.
- A camera that rejects most high-confidence alerts is usually a camera problem, not a threshold problem. Say so.
- Plain language, no exclamation marks. Finish by calling submit_plan once.`;
const label = (ctx, id) => (ctx.types[id] && ctx.types[id].name) || id;
function runTool(name, input, ctx) {
  const R = ctx.rules;
  if (name === 'get_stats') return { days: ctx.days, reviewed: R.reviewed, total_alerts: R.total, types: D.typesIn(ctx.alerts).filter(t => R.recs[t]).map(t => { const r = R.recs[t], c = r.curve[0]; return { type: t, name: label(ctx, t), critical: D.isCritical(t), reviewed: c.shown, accepted: c.accepted, recommended_threshold: r.threshold, recommended_precision: r.point ? Math.round(r.point.precision * 100) / 100 : null, real_alerts_kept: r.point ? Math.round(r.point.recall * 100) / 100 : null, per_day_at_recommended: r.point ? r.point.perDay : null, note: r.reason }; }) };
  if (name === 'simulate_threshold') { const t = String(input.type), th = +input.threshold; if (!R.recs[t]) return { error: 'Unknown alert type.' }; if (!(th >= 0.3 && th <= 0.95)) return { error: 'Threshold must be between 0.30 and 0.95.' }; const p = R.recs[t].curve.reduce((b, x) => Math.abs(x.t - th) < Math.abs(b.t - th) ? x : b); return { type: t, threshold: p.t, alerts_per_day: p.perDay, precision: p.precision == null ? null : Math.round(p.precision * 100) / 100, real_alerts_kept: p.recall == null ? null : Math.round(p.recall * 100) / 100, reviewed_alerts_shown: p.shown }; }
  if (name === 'list_noisy_cameras') return { cameras: R.flagged.map(c => ({ id: c.id, name: c.name, site: c.site, high_confidence_reviewed: c.highReviewed, rejected: c.highRejected })) };
  return { error: 'Unknown tool.' };
}
const describe = (n, i, o) => n === 'get_stats' ? 'Read stats for ' + (o.types || []).length + ' alert types' : n === 'simulate_threshold' ? 'Tried ' + (i.type || '?') + ' at ' + (+i.threshold || 0).toFixed(2) : n === 'list_noisy_cameras' ? 'Checked cameras: ' + (o.cameras || []).length + ' look noisy' : n;
function assemble(ctx, thresholds, inspect, source, summary, answer) {
  const R = ctx.rules, lines = [], th = {};
  Object.keys(thresholds).forEach(t => { const r = R.recs[t]; if (!r || r.threshold == null) return; const p = r.curve.reduce((b, x) => Math.abs(x.t - thresholds[t]) < Math.abs(b.t - thresholds[t]) ? x : b); th[t] = p.t; });
  const now = D.impact(ctx.alerts, ctx.dec, Object.assign({}, ctx.thresholds), ctx.days), after = D.impact(ctx.alerts, ctx.dec, Object.assign({}, ctx.thresholds, th), ctx.days);
  Object.keys(th).forEach(t => { const r = R.recs[t], p = r.curve.find(x => x.t === th[t]); lines.push({ type: t, name: label(ctx, t), threshold: th[t], perDay: p.perDay, precision: p.precision, kept: p.recall, partial: !!r.partial && th[t] === r.threshold }); });
  return { source, thresholds: th, lines, inspect, impactNow: now, impactAfter: after, summary, answer };
}
function build(ctx, sub, source) {
  sub = sub || {}; const R = ctx.rules, th = {};
  Object.keys(sub.thresholds && typeof sub.thresholds === 'object' ? sub.thresholds : {}).forEach(t => { const r = R.recs[t], v = +sub.thresholds[t]; if (!r || r.threshold == null || !(v >= 0.3 && v <= 0.95)) return; th[t] = Math.min(v, r.threshold); });
  const flagged = R.flagged.map(c => c.id), insp = (Array.isArray(sub.inspect_cameras) ? sub.inspect_cameras.map(String) : []).filter((c, i, a) => flagged.includes(c) && a.indexOf(c) === i).slice(0, 6);
  return assemble(ctx, th, insp, source, String(sub.summary || '').slice(0, 300), String(sub.answer || '').slice(0, 500));
}
function basePlan(ctx) { const R = ctx.rules; return assemble(ctx, R.recThresholds, R.flagged.map(c => c.id), 'rules', '', ''); }
async function runAgent(o) {
  const ctx = o.ctx, client = o.client || makeClient(o.llm, { fetchImpl: o.fetchImpl, sleep: o.sleep }), maxTurns = o.maxTurns || 9;
  client.start(SYSTEM, TOOLS, ctx.rules.reviewed + ' of ' + ctx.rules.total + ' alerts have been reviewed over ' + ctx.days + ' days. Alert type ids: ' + Object.keys(ctx.rules.recs).join(', ') + '.\n\n' + (o.question ? 'Question from the safety lead: ' + String(o.question).slice(0, 400) + '\n\n' : '') + 'Read the stats and cameras with the tools, simulate before you choose, then submit your plan.');
  const trace = [], usage = { input: 0, output: 0 }; let sub = null;
  for (let t = 0; t < maxTurns && !sub; t++) {
    const x = await client.step(); usage.input += x.usage.input; usage.output += x.usage.output;
    if (!x.calls.length) { client.nudge('Call submit_plan now.'); continue; }
    const results = [];
    for (const c of x.calls) {
      if (c.name === 'submit_plan') { sub = c.input || {}; trace.push({ tool: 'submit_plan', note: 'Plan submitted' }); results.push({ id: c.id, content: 'Received.' }); continue; }
      const out = runTool(c.name, c.input || {}, ctx); trace.push({ tool: c.name, input: c.input || {}, note: describe(c.name, c.input || {}, out) }); results.push({ id: c.id, content: JSON.stringify(out).slice(0, 4500) });
    }
    client.addResults(results);
  }
  if (!sub) { const b = basePlan(ctx); b.note = 'The agent did not finish, so this is the rule-based plan.'; return { plan: b, trace, usage }; }
  return { plan: build(ctx, sub, 'agent'), trace, usage, model: client.label };
}
module.exports = { TOOLS, SYSTEM, runTool, basePlan, build, runAgent };
