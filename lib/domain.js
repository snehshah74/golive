'use strict';
// Everything specific to this tool lives here: the words, the outcome rules, the playbook and the extra checks.
const { make } = require('./engine'); const { make: makeAgent } = require('./agentkit');
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const HOURS = 48;
const cfg = {
  id: 'go-live-board', product: 'Go-live board',
  unit: ['step', 'steps'], cap,
  dim: { customer: ['customer', 'customers'], workflow: ['stage', 'stages'], sub: ['site', 'sites'] },
  all: { customer: 'All customers', workflow: 'All stages' },
  syn: {
    call_id: 'eventid attemptid logid id',
    ts: 'timestamp datetime date time attemptedat createdat eventtime startedat',
    customer: 'customer account company client organization org tenant',
    workflow: 'stage step phase milestone',
    payer: 'site facility location warehouse plant building dc',
    outcome: 'result outcome status',
    reason: 'reason error failurereason errorcode errormessage blocker',
    unit: 'camera cameraid cam camname cameraname device deviceid',
  },
  need: { ts: 'a timestamp column', outcome: 'a result column (passed, failed, waiting)' },
  outcomes: [
    ['noanswer', /pending|waiting|queued|in[\s_-]?progress|awaiting|started/],
    ['handoff', /manual|support|escalat|needs?[\s_-]?help|on[\s_-]?site|technician|assist/],
    ['failed', /fail|error|reject|refus|block|time[\s_-]?out|unreachable|denied/],
    ['completed', /pass|success|\bok\b|complete|done|ready|\blive\b|verified/],
  ],
  labels: { completed: 'Passed', handoff: 'Needed support', failed: 'Failed', noanswer: 'Waiting', other: 'Other' },
  rate: { name: 'pass rate', verb: 'passed', badVerb: 'failed or needed support' },
  minReached: 25,
  playbook: [
    [/rtsp|port|firewall|network|vpn|blocked|unreachable|route|dns/, 'Ask the site\'s IT contact to open the stream port to the on-site box, and send them the exact address and port list. Add a network check to the pre-install checklist.'],
    [/credential|password|login|auth|unauthori/, 'Collect the camera logins in a shared template before the install call, and test one login per camera first.'],
    [/codec|h\.?265|hevc|format|unsupported|resolution/, 'Switch the stream to H.264 in the camera or recorder settings, or note the camera model so engineering can add support.'],
    [/angle|mount|height|too high|field of view|obstruct|lighting|glare/, 'Send the site a one-page camera placement guide and ask for a photo of each view before calibration.'],
    [/frame|fps|bandwidth|lag|uplink/, 'Check the site\'s uplink and the camera\'s frame rate, and lower the stream bitrate if needed.'],
    [/box|edge|device offline|disk|power|hardware/, 'Check that the on-site box is powered and online, and ship a replacement if it is not.'],
  ],
  playbookDefault: 'Pull the failed steps for this site, group them by the error, and write down the pattern before changing the checklist.',
  owner: r => { const s = String(r || '').toLowerCase(); if (/rtsp|port|firewall|network|vpn|blocked|unreachable|dns/.test(s)) return 'Customer IT contact, with the deployment lead'; if (/angle|mount|height|field of view|lighting|glare|obstruct/.test(s)) return 'Customer success, with the site lead'; if (/codec|h\.?265|format|unsupported|box|edge|hardware/.test(s)) return 'Deployment engineering'; return 'Deployment team'; },
  noteTitle: 'go-live update', noteSubject: c => 'Camera go-live update for ' + c,
  system: `You help the deployment team at a company that turns existing security cameras into workplace safety monitoring. A product manager has loaded a log of camera onboarding steps (discovery, stream connection, calibration, first alert) and whether each passed, failed, needed support or is waiting. The company promises a site can go live within 48 hours. Work out which stages and sites got worse this week, why, which cameras are past the 48-hour goal, and what to do first.

Rules:
- Use the tools to check facts before you state them. Never invent customers, sites, stages, camera ids, rates or counts.
- Say what changed (before and after pass rates, steps affected) and the most likely cause from the failure reasons. If the data does not show a cause, say so. Do not guess at causes the reasons do not support.
- Rank actions by steps lost, biggest first. Name an owner: the customer's IT contact, customer success, or deployment engineering.
- Tickets and customer updates are generated from the data, so do not write them.
- Plain language, no jargon, no exclamation marks.
- Finish by calling submit_plan once. If the user asked a question, put the direct answer in "answer".`,
  // Cameras that began onboarding more than 48 hours before the end of the log and have not passed the last stage.
  extras: (R, h) => {
    const end = Math.max.apply(null, R.calls.map(c => c.ms)), cams = new Map();
    R.calls.forEach(c => { if (!c.unit) return; const k = c.customer + '\u0001' + c.payer + '\u0001' + c.unit; const o = cams.get(k) || { customer: c.customer, site: c.payer, first: c.ms, live: false, reasons: {} }; if (c.ms < o.first) o.first = c.ms; if (/first alert|live|alert/i.test(c.workflow) && c.outcome === 'completed') o.live = true; if (c.outcome === 'failed' || c.outcome === 'handoff') { const r = c.reason || 'no reason given'; o.reasons[r] = (o.reasons[r] || 0) + 1; } cams.set(k, o); });
    const sites = new Map();
    cams.forEach(o => { const k = o.customer + '\u0001' + o.site; const s = sites.get(k) || { customer: o.customer, site: o.site, total: 0, late: 0, oldest: 0, reasons: {} }; s.total++; if (!o.live && end - o.first >= HOURS * 3600e3) { s.late++; s.oldest = Math.max(s.oldest, end - o.first); Object.keys(o.reasons).forEach(r => (s.reasons[r] = (s.reasons[r] || 0) + o.reasons[r])); } sites.set(k, s); });
    return [...sites.values()].filter(s => s.late >= 3 && s.late / s.total >= 0.05).sort((a, b) => b.oldest - a.oldest).slice(0, 6).map(s => {
      const top = Object.entries(s.reasons).sort((a, b) => b[1] - a[1])[0]; const hrs = Math.round(s.oldest / 3600e3);
      return { customer: s.customer, workflow: '', big: hrs + ' hours', head: s.site + ': ' + s.late + ' of ' + s.total + ' cameras are not live', where: s.customer, sub: 'The longest-waiting camera started ' + hrs + ' hours before the end of the log.' + (top ? ' The most common blocker is "' + top[0] + '" (' + top[1] + ' steps).' : ''), next: top ? E.playbook(top[0]) : 'Ask the site contact what is stopping the install.' };
    });
  },
  ui: {
    tag: 'A weekly view of camera onboarding across customer sites',
    h1: 'Which sites are slipping past the 48-hour go-live, and why',
    lede: 'Upload a log of camera onboarding steps. You get the stages and sites where the pass rate fell, the blocker that grew, the cameras that are still not live after 48 hours, a ticket for the deployment team and an update for each customer.',
    sampleBtn: 'Try the sample: 3,400 steps, 3 customers',
    demoCap: 'Every square is one onboarding step. This is invented data for the stream connection stage at one site over 28 days. When the site\'s firewall started blocking the stream port, the red squares appeared.',
    needs: [['timestamp', 'Required, with the time of day if you have it. 2026-12-08 14:30 or 12/08/2026. Times let the tool count hours to go-live.'], ['result', 'Required. Passed, failed, needed support, waiting and similar words are understood.'], ['customer', 'The company whose cameras are being onboarded.'], ['stage', 'Discovery, stream connection, calibration, first alert.'], ['site and camera', 'Needed to find a problem tied to one site and to count cameras past 48 hours.'], ['reason', 'Why a step failed or needed support. Needed to say why.']],
    demoFlag: 'Site firewall blocks the stream port',
    tapeTitle: 'The onboarding tape', tapeSub: 'Each square is one onboarding step. Pick a finding or any customer and stage to see what happened day by day. The shaded days are this week.',
    gridTitle: 'Every customer and stage', qExample: 'Optional question, for example: is the stream problem only at the Reno plant?',
    c_paper: '#F6F6F1', c_ink: '#14191C', c_done: '#2E7D4F', c_hand: '#E0A526', c_fail: '#D1491B', c_failbg: '#FCEEE7', c_goodbg: '#E4F0E8',
    colors: { completed: '#2E7D4F', handoff: '#E0A526', failed: '#D1491B', noanswer: '#D3D8DB', other: '#B7BFC4' }, band: '#E4F0E8',
    legend: { completed: 'Passed', handoff: 'Needed support', failed: 'Failed', noanswer: 'Waiting' },
    verb: 'passed', verbcap: 'Passed', bad: 'failed or needed support', u1: 'step', u2: 'steps', u2cap: 'Steps',
    t1: 'Steps this week', t2: 'Passed', t3: 'Needed support', custCap: 'Customer', wfCap: 'Stage', subCap: 'Site',
    whyHead: 'Why steps failed or needed support',
    method: 'The pass rate is passed steps divided by steps that have a result. Waiting steps are left out. A segment is flagged only when both periods have at least 25 steps with a result, the drop is 10 points or more, and it is statistically clear. A camera counts as live once its first alert step has passed.',
    extrasTitle: 'Cameras past the 48-hour goal', extrasSub: 'Sites with cameras that started onboarding more than 48 hours before the end of the log and are not live yet.',
    file: 'go-live-board', sample: 'sample-onboarding.csv',
  },
};
const E = make(cfg); const A = makeAgent(cfg, E);
module.exports = { cfg, E, A };
