# Decision log

## 2026-12-31 UTC

- Started a new project for the New Year hackathon. All timestamps in this log use UTC.
- Reviewed GVL, AHA, Eureka, OMNI-EPIC and the recent D&A, NearMiss, RoboFailAtlas and CADRE preprints. Keep evidence, success and payout separate. A high proxy can coexist with a failed task. See the [method notes](../README.md#method) for sources.
- Use Gemini Helium via the official Google GenAI SDK. Verified a structured response against the Gemini Developer API. Use one observation pass and a second, reward-blind outcome review. Expose disagreement.
- Freeze the stratified RoboRewardBench sample before inference. The app's simulated checks are independent of the judge. Only the external human-verified set measures agreement with human labels.
- Generate bounded predicates, validate them, then export plain Python. Never run arbitrary model or user code inside the service.

- Build the examples as original kinematic simulations to control licensing, timestamps and ground-truth state. The release, identity and rebound cases expose different blind spots in scalar rewards.
- Publish a key-free GitHub Pages build early. An initial Helium text request succeeded, but the project received HTTP 403 for video inference. Keep simulation checks visibly separate from actual cached model reports.
- Use published Stanford HELM predictions to measure the decision rule on the frozen human sample. Do not attribute external scores to this app’s live model.

## 2027-01-01 UTC

- Added 24 held-out motion variations at 120 Hz. An off-phase movement that 12 Hz logging misses makes sparse-sampling risk visible. Expose both the passing and failing Python regression tests.
- Keep public usage bounded with per-IP and concurrency limits. The Cloud Run deployment reserves runs in a private bucket to avoid resetting the allowance on cold starts.
- Added multi-condition local checks and explicit unknown state values. Missing visual endpoints cannot silently earn a sustained pass.
- Published the remaining drawer clips and verified all 15 videos. Compare two attempts on the same clock. Select an opposite outcome with the closest final payout so teams can inspect the exact conditions a reward overlooks.
- Added a captioned 101-second walkthrough and a time-coded shot list. Recorded real workspace controls, and ran the exported check on the six original traces. The explanation of the Gemini calls is a diagram.
- Rechecked the dedicated project. Google returned `403 PERMISSION_DENIED` for the project’s free tier. Live deployment and a direct benchmark still require billing access.
- Keep proposed and edited rewards separate. Replaying a manually weakened rule changes the reward and exports without changing the original evidence or outcomes.
- Pass the task’s explicit tolerances into both reward-blind requests. Keep the [provider schema compact](https://aistudio.google.com/docs/structured-output#simplifying-complex-schemas) and enforce the bounds and episode timing on return. A malformed report leaves the previous workspace intact.
- Verified zero-allowance and connection limits with a configured loopback server, plus local upload recovery on Chromium and WebKit. These requests stop before inference.
- Split recurring telemetry breaches into intervals. Recovery is local to each event, while a sustained hold still fails. Count distinct affected rollouts and compute the replay curve in one pass.
- Test the frozen two-vote rule on the remaining RoboRewardBench rows separately from the original 24. Keep grade 5 as success, route missing and split scores to review, and compare with single judges and an always-failure baseline. Use published scores only, with no tuning or new API calls.
- On 2,807 disjoint test indices, 399 of 798 joint success calls were false. Added review for unlabeled uploads with original evidence, reversible decisions and an explicit unsure state. Keep provided labels fixed and prefer explicit labels for exported training tests.
- Validate stored reports during cache generation and build. Match the exact inputs and verify the batch and report bytes in the browser. Interrupted runs leave the previous workspace intact.
