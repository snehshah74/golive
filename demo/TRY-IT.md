# Try it: Alert review queue (Voxel)

Live page: https://voxel-golive.snehshah74.workers.dev

Demo file: alerts-demo.csv

## Steps

1. Open the page and upload `alerts-demo.csv` (1,400 alerts over 7 days, with reviewer decisions on about 90%).
2. The page should confirm it matched: Alert ID, Camera, Alert type, Confidence score, Review status, Detected at.
3. You should see five alert types, each with a curve of confidence threshold against real alerts kept.
4. Click the agent button. Expected steps: it reads stats per alert type, checks cameras, submits a plan.
5. Expected result: a recommended threshold per type. Forklift near-miss and Blocked exit show low precision, so it tells you to inspect cameras instead of raising the cut-off. Dock 2 is the planted noisy camera for forklift alerts. Floor spill gets a clean threshold (about 0.8).
6. Drag the thresholds yourself and watch alerts per day and real alerts kept change.

## Note

The agent and the page never lower the safety floor for critical types (forklift, blocked exit): they keep at least 95% of real alerts.
