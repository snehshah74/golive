'use strict';
// Scripted stand-in for an OpenAI-compatible model API. For browser tests only. Not a real model.
const http = require('http');
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
http.createServer((req, res) => { let body = ''; req.on('data', c => body += c); req.on('end', () => {
  const m = JSON.parse(body), q = /Question from/.test(m.messages[1].content), nt = m.messages.filter(x => x.role === 'assistant').length;
  const steps = [[call('t1', 'get_stats', {}), call('t1b', 'list_noisy_cameras', {})], [call('t2', 'simulate_threshold', { type: 'spill', threshold: 0.6 })],
    [call('t3', 'submit_plan', { thresholds: { spill: 0.9, ppe: 0.5 }, inspect_cameras: ['C07', 'C99'], summary: 'Raise spill and ppe a little, then check Dock 3 first.', answer: q ? 'Start with camera C07, then tune.' : '' })]];
  res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: null, tool_calls: steps[Math.min(nt, 2)] } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
}); }).listen(+process.env.FAKE_PORT || 5702);
