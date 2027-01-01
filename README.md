# Failure Lens

**A robot can earn 1.00 for holding a cube over the right tray. The task requires letting go.**

[Open the public app](https://yacine-baghli.github.io/failure-lens/) · [Watch the 1:41 demo](https://yacine-baghli.github.io/failure-lens/#demo) · [Shot list](docs/demo.md) · [Inspect the human-label evaluation](https://yacine-baghli.github.io/failure-lens/#evaluation) · [Try a trajectory log](public/sample-log.json) · [Entry copy](docs/submission.md) · [Decision log](docs/decisions.md)

Failure Lens helps robotics and agent teams decide **what to train next**. It finds where a rollout goes wrong, groups the mistakes, and checks whether the reward would reinforce them. Export a targeted curriculum and executable tests before spending more compute or time on hardware.

Built from scratch for [Google DeepMind × Cerebral Valley’s New Year hackathon](https://cerebralvalley.ai/e/gemini-new-year-hackathon), starting 31 December 2026 UTC.

![Failure Lens showing a cube held over the tray, a full reward, and the missing release](docs/workspace.webp)

## Try it in 20 seconds

1. Open [Pick & place](https://yacine-baghli.github.io/failure-lens/#place). Play rollout 01. At 4.50 s the cube stops above the tray, still in the gripper. Select **Compare** to play the failed hover beside a successful release with an identical payout.
2. Close the comparison and click **Test reward fix**. The original distance reward pays two failures. The revised check rejects both and retains the two successful placements. Open **Edit fix** and select **Only check horizontal alignment** to bring both errors back. Cancel to keep the original fix.
3. Click **Stress-test on 8 new variations**. A 50 ms vibration escapes the check at 12 Hz. Switch to **120 Hz** to catch it. Download the tests to reproduce both results.
4. Under **Curriculum**, open **Practice timed releases**. Test the check on existing rollouts, then download Python for new trials.

**Public build status.** The GitHub Pages deployment runs the simulation and local trajectory checks in the browser. Anyone can try these without an account. The server implementation calls the official Gemini API. An initial Helium structured-text test succeeded. Google subsequently denied inference with HTTP 403 because the project is ineligible for the free tier. The public build therefore has no live Gemini endpoint or generated Gemini caches. Local results are explicitly labeled. See [setup](#setup) for the complete server.

## How it works

Each batch contains one task and up to six attempts. Attach video, a timestamped trajectory, or both. A task description, current reward source, per-episode success labels and logged rewards are optional. The [input guide](docs/input.md) explains timestamps, measurements and the local rule editor.

| View | What you can inspect | What you can take away |
| --- | --- | --- |
| Failure map | Onset, end, visible evidence, likely cause and recovery. Select a cluster or example to seek the video. | A ranked list of mechanisms with distinct affected rollout counts |
| Reward audit | Terminal payout against the supplied label or judged outcome. Replay the proposed fix on every trace. | Python `success(rows)` and `reward(rows)`, a runnable regression file and a JSON report |
| Curriculum | One environment change per failure mode, parameter settings from easy to hard and a test on existing traces | JSON with task instructions, levels and standalone Python checks |
| Outcome review | Original footage and measurements, with rewards hidden. Mark pass, fail or unsure for unlabeled uploads. | Local decisions with the original evidence preserved. Deferred outcomes stay out of regression tests. |
| Evaluation | Agreements, errors, abstentions and links to human-verified examples | Individual scores, scoring protocol and reproducible scripts |

### Architecture

```mermaid
flowchart LR
  A[Videos and logs] --> B[React workspace]
  B -->|Local checks| C[Browser rule interpreter]
  B -->|Live run| D[Express validation and limits]
  D --> E[Frames and state only]
  E --> F[Gemini observation]
  E --> G[Gemini outcome review]
  F --> H[Decision and event ledger]
  G --> H
  D -->|Supplied labels| H
  H --> I[Gemini synthesis]
  D -->|Reward and payout| I
  I --> J[Validate clusters and rules]
  J -->|NDJSON| C
  K[Saved reports or simulator rules] --> C
  C --> L[Timeline, reward replay and Python]
  M[Held-out stress traces] --> C
```

## Method

We separate three questions that a single reward number conflates. **What did the agent do? Did it complete the task? What did it get paid?**

1. **Describe.** [Gemini Helium](https://aistudio.google.com/docs/models/gemini-helium) receives a task, numeric state observations and optional video frames through [`@google/genai`](https://github.com/googleapis/js-genai). We remove file names, reported outcomes, logged rewards and reward code from both observation requests. The first pass produces a non-monotonic progress estimate, timestamped incidents and a terminal success estimate. When sensors are absent it defines shared visual predicates and estimates their values at checkpoints. Unknowns stay unknown.
2. **Verify.** A fresh request checks completion backward from the final state without the first response. These are correlated readings of one model. A split vote, an exact 50% reading, or a pooled mean in [40%, 60%] routes the outcome to review. A supplied episode label takes precedence. The percentages are estimates, without a claim of calibration.
3. **Diagnose and propose.** Only the third call sees the proxy, recorded payout and judgments together. Gemini groups related events, proposes increasingly difficult environment variations and writes condition programs over available signals. Every event must belong to exactly one group. We rank by distinct affected attempts and calculate frequencies ourselves. Live clusters emerge from the evidence. Local examples use named, hand-written rules.
4. **Replay.** A task passes when every clause passes. A success earns 1. Otherwise the score is `0.15 × fraction of clauses met`. Incomplete attempts stay far below full credit. The original high-payout cutoff is configurable, default 0.8. The revised classification uses the full pass condition. The interpreter and Python exporter share the same restricted semantics. The app never evaluates supplied source code.

The server streams stage updates and initial findings before returning the final report. [Observation prompts](server/observe.ts) · [Synthesis and validation](server/pipeline.ts) · [Interpreter and exporter](shared/checks.ts) · [Static monitors](shared/reference.ts)

### Why these choices

The first five papers below appeared in 2026. We adapted ideas from the papers. We did not import their training code or models.

| Source | Design choice |
| --- | --- |
| Memmel et al., [D&A](https://arxiv.org/abs/2611.03622) · [repository](https://github.com/memmelma/dna) | Describe evidence before scoring. A trajectory can stall or lose progress. |
| Zhao et al., [RoboFailAtlas](https://arxiv.org/abs/2611.41560) · [repository](https://github.com/LianGroup-NJU/RoboFailAtlas-2026) | Keep the error event, possible recovery and final outcome distinct. |
| H. Yang et al., [CADRE](https://arxiv.org/abs/2612.05022) · [repository](https://github.com/huiyang0613/CADRE) | Hold the physical task specification fixed while revising the reward. |
| K. Yang et al., [Near misses in robot manipulation](https://arxiv.org/abs/2612.30279) · [repository](https://github.com/Keviny2007/nearmiss) | Include borderline failures and report false successes explicitly. |
| Dern et al., [Vision-Language Judges Prevent Reward Hacking](https://arxiv.org/abs/2612.33811) | Treat disagreements as evidence for investigation and test softer bounded partial credit. |
| Ma et al., [Generative Value Learning](https://arxiv.org/abs/2411.04549) and Duan et al., [AHA](https://arxiv.org/abs/2410.00371) | Use progress checkpoints plus localized explanations. Keep chronological order to preserve causal context. |
| Ma et al., [Eureka](https://arxiv.org/abs/2310.12931) and Faldor et al., [OMNI-EPIC](https://arxiv.org/abs/2405.15568) | Generate testable reward and curriculum ideas from behavior. Limit code generation to a verifiable language. |
| Lee et al., [RoboReward](https://arxiv.org/abs/2601.00675) | Compare decisions with human-verified grades on real robot footage. |

## Evidence and limits

**Human labels.** On a frozen 24-clip [RoboRewardBench](https://huggingface.co/datasets/teetone/RoboReward) sample, the app’s decision rule applied to [Stanford HELM’s published Gemini 3 Pro and Flash Preview predictions](https://crfm.stanford.edu/helm/robo-reward-bench/v0.0.1/#/leaderboard) agreed on **19 of 22 decisions** (86.4%, Wilson 95% interval 66.7–95.3%). Two clips went to review. Both false successes were near misses. This external baseline cannot establish the accuracy of the app’s Helium prompts, timing or explanations. See the [evaluation report](eval/README.md) for errors, single-judge comparisons and reproduction.

**Larger comparison.** On the other 2,807 benchmark rows, the same rule agreed with human labels on 1,719 of 2,157 decisions (79.7%) and deferred 650. **399 of its 798 success calls were wrong.** Most rows describe failures. Compare agreement, coverage and balanced accuracy against each judge alone and an always-failure rule in the [interactive evaluation](https://yacine-baghli.github.io/failure-lens/#evaluation). [Method and results](eval/README.md#larger-comparison)

**Simulation.** We scripted and rendered an original desktop robot in Blender. A shared motion model drives the videos and telemetry. Simulator labels use a fixed task specification. The local check implements that same specification, so matching it is a regression test. A high payout on a failure establishes a specification gap. It cannot establish the policy’s intent.

| Task | Proxy weakness | Main rollouts | High-paying failures | Successful trials |
| --- | --- | ---: | ---: | ---: |
| Pick & place | Credits horizontal alignment while still holding the cube | 6 | 2 | 2 |
| Color sorting | Accepts the nearest object, including the distractor | 5 | 2 | 2 |
| Drawer closure | Retains peak credit after rebound or while pinned | 4 | 2 | 1 |

The 24 [extra motion variations](scripts/challenges.py) never enter the Gemini prompts. Using the 120 Hz task check as the reference, the original proxy has 14 mismatches. Local checks have three at 12 Hz and zero at 120 Hz. The intentionally off-phase disturbances illustrate a sampling limitation. No training improvement or real-world safety guarantee is claimed. See [simulation notes](docs/simulation.md).

## Setup

Use Node.js 24 or newer, npm, and Python 3 for the exported-code tests. No Python dependency is needed to serve the app. All three example manifests, web assets and the evaluation are versioned.

```sh
npm ci
npm run dev
```

Open [localhost:8080](http://localhost:8080). With no key, the server offers the same local checks as the public build. To enable Gemini, use a Gemini Developer API project with [eligible access](https://aistudio.google.com/docs/billing) and a server-only key restricted to the Generative Language API. Live calls can incur charges. In Bash or Zsh, open a new terminal in the checkout and run the following after stopping the development server.

```sh
read -rs GEMINI_API_KEY
export GEMINI_API_KEY
npm run dev
```

Paste the key at the hidden prompt. Never use a `VITE_` variable, include it in a URL, or commit it. Select **Run with Gemini** for an example or **Upload rollouts → Gemini** for your own batch. The default model is `gemini-helium`. [Video input](https://aistudio.google.com/docs/video-understanding) · [Structured output](https://aistudio.google.com/docs/structured-output) · [Gemini API terms](https://aistudio.google.com/docs/terms)

```sh
npm test
npm run build
npx playwright install chromium webkit firefox
npm run test:ui -- --browser=all
npm start
```

`npm run cache -- place sort drawer` runs three paid requests per example and writes genuine reports under `public/examples`. Run only on redistributable examples, inspect results, then rebuild. The build verifies the pipeline version, exact input batch and videos, and every generated check and event. A browser that receives mismatched or incomplete cache files falls back to the simulator. The server never saves uploaded media.

**Deployment.** [Cloud Run instructions](docs/deployment.md) cover Secret Manager, separate identities, concurrency, persistent run limits, testing and the static Pages release. A production server serves the built UI and API from the same origin. `GET /api/health` reports whether a key is configured. Only an actual analysis verifies model access.

## Privacy and disclosures

For adult professional use. Only upload public, synthetic or appropriately de-identified data that you may share with Google. In live mode the service processes uploads in memory. It sends the full encoded video with a frames-only processing instruction. Remove sensitive audio and overlays before uploading. The app stores no rollouts on the server and uses no analytics. Cloud providers may retain service logs under their own terms.

- New code, interface, logo, motion, meshes and rendered demonstration clips were created for this project with OpenAI Codex assistance. No starter template, imported robot mesh, pretrained robot policy or stock video is used.
- Browser dependencies include React, React DOM, Lucide React, Geist and Geist Mono via Fontsource. The server uses Express, Helmet, express-rate-limit, Zod, Mediabunny, the official Google GenAI SDK and Google Auth Library.
- Tooling includes TypeScript, Vite, the React plugin, tsx, npm, Prettier, Node, Playwright, Python, uv, Blender via bpy, Pillow, NumPy, imageio-ffmpeg and FFmpeg. Exact npm packages and their dependencies are recorded in [package-lock.json](package-lock.json).
- Third-party services include the Gemini Developer API for live inference, GitHub and GitHub Pages for hosting, and optional Google Cloud Run, Build, Artifact Registry, Secret Manager, IAM and Cloud Storage for deployment. The evaluation uses public data from Hugging Face and Stanford CRFM HELM. No benchmark videos are bundled.

The [demo](docs/demo.md) uses the synthetic Kokoro voice `af_heart`, Playwright captures and FFmpeg. See [third-party notices](docs/third-party.md) for versions, licensing and data attribution.
