# Decision log

## 2026-12-31 UTC

- Started a new project for the New Year hackathon. All timestamps in this log use UTC.
- Reviewed GVL, AHA, Eureka, OMNI-EPIC and the recent D&A, NearMiss, RoboFailAtlas and CADRE preprints. Keep evidence, success and payout separate. A high proxy can coexist with a failed task. See the [method notes](../README.md#method) for sources.
- Use Gemini Helium via the official Google GenAI SDK. Verified a structured response against the Gemini Developer API. Use one observation pass and a second, reward-blind outcome review. Expose disagreement.
- Freeze the stratified RoboRewardBench sample before inference. The app's simulated checks are independent of the judge. Only the external human-verified set measures agreement with human labels.
- Generate bounded predicates, validate them, then export plain Python. Never run arbitrary model or user code inside the service.
