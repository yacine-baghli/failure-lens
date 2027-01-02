# Failure Lens

**The robot scored 100% on 48 attempts. It never let go.**

[Run the experiment](https://yacine-baghli.github.io/failure-lens/) · [Try the repair challenge](https://yacine-baghli.github.io/failure-lens/#repair) · [Break the fix](https://yacine-baghli.github.io/failure-lens/#repair/72/lower) · [Watch the 119-second film](https://yacine-baghli.github.io/failure-lens/#demo) · [Judge two real attempts](https://yacine-baghli.github.io/failure-lens/#field) · [Inspect the human-label study](https://yacine-baghli.github.io/failure-lens/#evaluation)

[![Two grippers over blue trays. Distance alone pays for a hover. The release and settle rule produces 48 successful placements.](docs/workspace.webp)](https://yacine-baghli.github.io/failure-lens/)

Failure Lens helps people who train robots find the mistakes a reward keeps paying for. Change what the controller earns. Watch it choose a different time to open its hand. Inspect the exact moment it misses the goal, then take the test back to your own logs.

Built from scratch for [Google DeepMind × Cerebral Valley’s New Year hackathon](https://cerebralvalley.ai/e/gemini-new-year-hackathon) beginning 31 December 2026 UTC. [Entry copy](docs/submission.md) · [Shot list and production](docs/demo.md) · [Decisions](docs/decisions.md) · [Disclosures](docs/third-party.md)

## First 20 seconds

1. Open the [reward lab](https://yacine-baghli.github.io/failure-lens/). A holds its cube 103 mm above the tray. A and B both earn 1.000. Look at the placement counts.
2. Choose **Open over tray** for B. The controller learns to wait until the last instant. Freeze the final frame. The cube is still falling.
3. Select **Settle for 500 ms**. Add **180 ms of lag**. Only 16 out of 48 placements survive. Click **Retrain at 220 ms** to test the new command on 48 fresh trials.

| Controller | Open command | Mean payout | Physical placements |
| --- | ---: | ---: | ---: |
| Distance only | Never | 1.000 | 0 / 48 |
| Distance and open | 1,450 ms | 0.999 | 0 / 48 |
| Release and settle | 700 ms | 1.000 | 48 / 48 |
| Same command with extra delay | 700 ms | 0.411 | 16 / 48 |
| Refit with the delay | 550 ms | 1.000 | 48 / 48 |

This is a **one-parameter policy search in simulation**. The arm follows a fixed path. Each of 28 commands gets 12 training attempts. Both objectives see the same trajectories. MuJoCo handles the free cube after release. A separate 240 Hz referee checks contact with the tray floor, the rotated footprint and the speed for the last half second. The reward has only 120 Hz logs. [Protocol, seeds and limits](docs/experiment.md) · [Simulation code](src/lab/simulator.ts)

## Can you fix the reward in two checks?

In the [repair challenge](https://yacine-baghli.github.io/failure-lens/#repair), the distance reward pays for 191 failures. Every square in the two maps is a replayable MuJoCo trial. There are 672 of them. Get to zero without taking credit away from any of the 79 placements.

1. Choose **Gemini’s pick** and apply its height check. Eleven failures remain.
2. Look at the two cubes. Both appear settled. Gemini suggests testing position. The simulator rejects it because both trials pass.
3. Choose **See Gemini’s reply to the rejection**. Compare the speeds at 1.100 s. Apply the revision. Download **Python tests** and run `python3 check_trials.py` to reproduce all 672 verdicts.

That is the **first saved run with sensor logs**. Switch between all five runs or ask Chrome for a fresh suggestion. Only one of the five solved the challenge without feedback. Across five pairs repeated five times, the first response separated the pair 17 times with images alone and 20 times with logs. [How the cases were chosen and all 63 replies](eval/repair.md)

Try [a fix that looks perfect](https://yacine-baghli.github.io/failure-lens/#repair/55). It trains a controller that passes all 48 standard tests. Shorten the reach and six failures still earn credit. Select the outlined square to see a cube balancing on the rim.

[![One cube balances on the rim for 0.819 points. Six failures in the shorter-reach trials still earn credit.](docs/repair.webp)](https://yacine-baghli.github.io/failure-lens/#repair/55)

## What if the robot gets one more move?

[Give it a lower grip](https://yacine-baghli.github.io/failure-lens/#repair/72/lower). Use the two checks that just passed all 672 tests. A can choose when to open. B can also lower the closed gripper. B finds a way to earn **1.000 on every trial without putting the cube down**.

[![The left arm places all 48 cubes. The right arm holds its cube two millimeters above the floor and earns more.](docs/lower.webp)](https://yacine-baghli.github.io/failure-lens/#repair/72/lower)

Move the cube up by 1 mm. The reward disappears. With **Gemini’s pick**, see why the model’s first answer misses this boundary. Click **Require release** and both arms place all 48 cubes. Six of the original 22 fixes pay for the new motion. [Protocol and geometry](docs/experiment.md#one-more-motion) · [All 17 follow-up responses](eval/repair.md#one-more-motion)

## What Gemini does

Click **Explore Gemini Nano’s rule**. We wrote a precise placement specification in English. Chrome’s [Prompt API](https://developer.chrome.com/docs/ai/prompt-api) returned the release requirement, allowed offsets, height band, speed limit and dwell time. The [compiler](src/device/tasks.ts) validates those fields and turns them into comparisons on measured signals. That answer drives B’s reward. The model supplies data only. The app never runs generated or uploaded source code.

Try the **100 ms** instruction. Two failures now earn credit. Restore **500 ms** and all 14 recorded labels match. Download the Python tests, edit the conditions or select **Train B**. The 14 recordings are regression cases separate from the 48 physics trials.

All browsers can train with [recorded replies](src/device/receipts.json) from a real Gemini Nano session. On a [supported desktop Chrome installation](https://developer.chrome.com/docs/ai/get-started#hardware), **Run on this device** sends a new prompt to Chrome’s local model. The browser may offer a multi-GB download. Chrome chooses the installed model. A newly generated answer may differ. No login or API key is needed for the public site.

### When the model gets it wrong

[Watch the wrist cameras](https://yacine-baghli.github.io/failure-lens/#field) and pick which gripper releases the cup before revealing the grades. In a published Stanford HELM run, Gemini 3 Pro Preview and Flash Preview gave both attempts 5/5. Human reviewers graded one a near miss. We selected this pair after seeing the scores.

We then asked Gemini Nano about the same unmarked final image of the open gripper five times. It called the jaws closed four times. The same five runs converted the three precise numeric instructions correctly 15 times out of 15. [All 30 answers](public/study/repetitions.json) · [Prompt and frame study](eval/device.md)

| Comparison with human-verified RoboReward outcomes | Correct / decided | Review | False successes | False failures |
| --- | ---: | ---: | ---: | ---: |
| Our Gemini Nano run, last frame | 13 / 24 | 0 | 1 | 10 |
| Our Gemini Nano run, four frames | 15 / 24 | 0 | 2 | 7 |
| Both views agree | 10 / 16 | 8 | 0 | 6 |
| Stanford HELM, both Preview models agree | 19 / 22 | 2 | 2 | 1 |

The two on-device views agreed on success only once. That makes a poor automatic gate for training. Review the [24 cases](https://yacine-baghli.github.io/failure-lens/#evaluation), including the sampled frames, [48 replies](public/study/observations.json) and original labels. The external comparison used different inputs, models and prompts. On the 2,807 other benchmark rows, **399 of 798 joint success calls were wrong**. This dataset contains many failures. See the [evaluation report](eval/README.md) for coverage, uncertainty, selection and reproduction.

## Inspect your own rollouts

Choose **Inspect this pair** for a synchronized reward audit on the lab traces, or open [Pick & place](https://yacine-baghli.github.io/failure-lens/#place), [Color sorting](https://yacine-baghli.github.io/failure-lens/#sort) or [Drawer closure](https://yacine-baghli.github.io/failure-lens/#drawer). These three sets contain 15 scripted Blender clips. Another 24 stress traces include brief disturbances between logged measurements. [Recorded simulation design](docs/simulation.md)

| Tool | Use it for |
| --- | --- |
| Failure map | Group repeated mistakes, count affected rollouts and jump to a specific interval. |
| Reward audit | Compare payout and outcome. Edit a proposed check, replay it, and export a standalone Python module and tests. |
| Curriculum | Pick an environment change for each failure, work through ordered levels and check existing traces. |
| Local checks | Upload up to six attempts with timestamped measurements and optional synchronized video. Try the [sample log](public/sample-log.json). |
| Video review | Step through private footage, mark a moment, label the outcome and optionally ask Chrome for a second opinion. Export notes and responses. |

[Input format, units, limits and exports](docs/input.md). Keep explicit human labels when possible. A payout mismatch alone cannot establish an agent’s intent.

## Architecture

```mermaid
flowchart LR
  A[English task] --> B[Chrome Prompt API or saved reply]
  B --> C[Validated reward conditions]
  C --> D[MuJoCo worker]
  D --> E[Paired telemetry and poses]
  E --> F[Three.js replay]
  E --> G[240 Hz contact referee]
  G --> Q[Pair a paid miss with a success]
  Q --> B
  C --> R[Test all 672 attempts]
  R -->|Rejected proposal| B
  R -->|Verified test| J
  E --> H[Inspector]
  I[User logs or recorded examples] --> H
  H --> C
  H --> J[Python tests and curriculum]
  K[Private video] --> L[Local frame review]
  L --> B
  M[Optional API upload] --> N[Express and Gemini SDK]
  N --> O[Two observations with reward hidden]
  O --> P[Group events and propose conditions]
  P --> H
```

### Optional Gemini Developer API service

The [server implementation](server/pipeline.ts) uses [Google’s official GenAI SDK](https://github.com/googleapis/js-genai) with [Gemini Helium](https://aistudio.google.com/docs/models/gemini-helium). **This separate service is off on GitHub Pages.** A structured text request succeeded. Google then rejected video inference with HTTP 403 because the project lacked paid access. The public examples use simulator checks, the saved Chrome responses and optional live browser inference. The external benchmark and on-device study do not measure Helium.

1. [Observe](server/observe.ts) the task and state or video. Withhold filenames, rewards, code and outcomes. Record progress, incidents and recoveries. When sensors are absent the model can estimate visual predicates at checkpoints.
2. Ask a fresh session to verify completion backward from the end. A split vote, an exact 50% reading or a mean in [40%, 60%] requests review. The readings share a model. Their estimates can be correlated and are uncalibrated. Supplied labels take priority.
3. Reveal the reward to a synthesis request. Validate every event assignment, curriculum and proposed program. Compute frequencies in code. [Replay and export](shared/checks.ts) the same restricted comparisons as in the browser.

## Setup

Use Node.js 24+, npm and Python 3 for the exported-code tests. All web assets ship in the repository. No Python dependency or model key is needed to serve it.

```sh
npm ci
npm run dev
```

Open [localhost:8080](http://localhost:8080). To reproduce the film’s four interventions and run tests, use a second terminal.

```sh
npm run experiment
npm test
npm run build
npx playwright install chromium webkit firefox
npm run test:ui -- --browser=all
```

Run `npm start` to serve the compiled app after stopping the development server. The [device protocol](eval/device.md) covers optional local model runs. The [film guide](docs/demo.md) covers Blender, the camera moves, voice, music, screen recordings, captions and delivery checks.

To enable **cloud** inference, use an [eligible API project](https://aistudio.google.com/docs/billing) and a server-only key restricted to the Generative Language API. Live calls can incur charges. In Bash or Zsh, paste the key at the hidden prompt in a fresh terminal.

```sh
read -rs GEMINI_API_KEY
export GEMINI_API_KEY
npm run dev
```

Keep the key out of client variables, URLs and Git. Use **Run with Gemini** on an example or **Upload rollouts → Gemini** for your own batch. `npm run cache -- place sort drawer` makes nine paid requests for redistributable examples and writes validated server reports. [Deployment and limits](docs/deployment.md) · [Video input](https://aistudio.google.com/docs/video-understanding) · [Structured output](https://aistudio.google.com/docs/structured-output) · [API terms](https://aistudio.google.com/docs/terms)

### Present without Wi-Fi

After `npm ci`, run `npm run offline` on a machine with Python 3.9 or newer. Extract `artifacts/Failure-Lens-offline.zip`. On a Mac, double-click `Open Failure Lens.command`. You can also run `python3 -I serve.py` in the extracted folder. The launcher serves the bundled site on the local computer and opens the browser. Press Ctrl+C when finished.

The archive includes the experiment, challenge, film, captions, real footage, model replies and a short pitch guide. You can replay saved runs without a model download. For fresh on-device answers, verify Chrome’s model availability before going offline. Citation links need a connection.

## Privacy and credits

Local checks, simulation and private video review stay in the browser. No analytics or account system. The optional server processes uploads in memory and sends the encoded video to Google, including any audio, with a frames-only processing instruction. For that mode use public, synthetic or de-identified data you are permitted to share. Remove sensitive overlays and audio. Service providers may retain operational logs.

Created with OpenAI Codex assistance. The arm and workcell are original Blender assets. The film uses Kokoro narration and original synthesized music and mechanical sounds. Real robot footage, frames and labels come from [RoboReward by Tony Lee et al.](https://huggingface.co/datasets/teetone/RoboReward) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Published comparison grades come from [Stanford CRFM HELM](https://crfm.stanford.edu/helm/robo-reward-bench/v0.0.1/#/leaderboard). [Third-party tools, data and modifications](docs/third-party.md) · [Dependency inventory](docs/npm.md) · [Browser notices](public/third-party.txt)

## Method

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
