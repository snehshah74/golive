'use strict';
module.exports = {
  sample: 'sample-onboarding.csv', rows: 3372, skipped: 2, asOf: '2026-12-08', idRe: /^E\d+$/,
  issues: [
    { customer: 'Kestrel Packaging', workflow: 'Stream connection', payer: 'Reno plant', reason: /RTSP port blocked/, suggestion: /IT contact|stream port/i },
    { customer: 'Northgate Distribution', workflow: 'Calibration', payer: 'Dallas DC', reason: /mounted too high/, suggestion: /placement guide/i },
  ],
  win: { customer: 'Alder Cold Storage', payer: 'Fresno DC' },
  decoy: { customer: 'Northgate Distribution', workflow: 'Stream connection', payer: 'Memphis DC' },
  extras: [/Dallas DC: \d+ of \d+ cameras are not live/, /Reno plant: \d+ of \d+ cameras are not live/],
  words: { Passed: 'completed', Failed: 'failed', 'Needed support': 'handoff', Waiting: 'noanswer', Banana: 'other' },
  mini: { head: 'event_id,timestamp,customer,stage,site,camera_id,result,reason', row: (d, c, w, p, word, reason) => ['E1', d, c, w, p, 'CAM-1', word, reason].join(','), ok: 'Passed', bad: 'Failed', wait: 'Waiting' },
  note: { customer: 'Kestrel Packaging', has: [/Stream connection/, /RTSP port blocked/, /pass rate dropped/, /Also on our list/], hasNot: [/Northgate|Alder/] },
  headline: /pass rate fell/, fakeHeadline: 'Two stages slipped. Start with the Reno plant stream connection.', fakeAnswer: 'No. Only the Reno plant is affected by the stream problem.',
};
