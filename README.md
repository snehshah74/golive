# Alert review queue

Review camera alerts with the keyboard (A real, R not an issue, S skip, U undo). Every decision re-tunes the confidence threshold for that alert type: a precision and recall curve, alerts per day at any threshold, and the share of accepted alerts kept. Cameras where reviewers reject most high-confidence alerts are flagged, because that is a camera problem, not a threshold problem. An optional AI agent reads the reviewed alerts with tools, tries thresholds and proposes a plan.

The sample alerts are invented and generated from a fixed seed (no real footage; scenes are drawn shapes). You can paste your own alert export (id, camera, type, confidence, decision).

The agent can never pick a threshold above the one that keeps the alerts reviewers accepted (95% for forklift and exit types, 90% for others), can only name cameras the rules flagged, and every number in its plan is calculated by the server.

```
npm test      # 16 engine tests, 15 agent/server tests
npm start
```
Page: GitHub Pages (`main`, `/docs`). Backend: Cloudflare Worker or Render; set `GROQ_API_KEY` and `ACCESS_CODE` only in the host's secret settings, then open the page once with `?api=https://your-backend`.

Not proven: real model runs, real alert data, real deploys.
