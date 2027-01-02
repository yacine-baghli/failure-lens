# Can a model pick a test from one counterexample?

This is a designed simulator exercise. It asks the model to propose a new condition after seeing one failed and one successful trial with similar payouts. It does not ask the model to judge success. We explicitly supply the two labels. The outcome on each case, the five images, task description, check language, simulator and scoring code are fixed before the first model request.

## Build the challenge

1. Reuse the [release experiment](../docs/experiment.md). At the nominal 40 ms jaw delay, simulate all 28 commands under all 12 training seeds. Run the same grid with the arm stopping 115 mm short. The tray remains in the same place. This deliberately severe stress case can strand the cube on the rim. We tried several offsets while designing the exercise and chose this one because it exposes the error. The 336 stress attempts include no physically successful placements. The 336 centered attempts include 79. Neither set is a test of generalization.
2. Keep the distance payout if all selected checks pass. Otherwise pay zero. We may require release, center alignment within 62 mm per axis, bottom height of 7–11 mm, or speed at most 20 mm/s. Each test can be omitted, applied at the end, or required for the full final 500 ms. The thresholds are the calibrated limits in the [lab’s saved answer](../src/device/receipts.json).
3. Compute the full table of 81 combinations. Fit each command on the centered grid using the lab’s tie breaker. Find failed attempts earning at least 0.8 with the current conditions. First search the centered grid, then the short-reach grid. Prefer the fitted command, then larger payouts, then enumeration order. Pair each selected failure with the highest-paying physical success on the centered grid with the same seed.
4. This procedure yields **five distinct pairs** across 59 unsolved combinations. The remaining 22 combinations keep all 79 placements and pay no failure at least 0.8. Two solutions use just two sensors. These facts come from enumerating the [finite search space](../src/repair/logic.ts). The model receives none of the counts or solution lists.

## Protocol

- Render a single unmarked image per pair, showing the two final states in Blender from a shared camera. Failure on the left, success on the right. Supply the task, labels, eight available single tests and image to Chrome’s Prompt API. Compare with the same prompt and image plus each signal’s min, max and final reading over the final 500 ms at 120 Hz. The [prompt generator](../src/repair/proposal.ts) uses millimeters and rounds to two decimal places. No failure categories, file names, chosen commands, stress conditions, referee timings or model history enter either request.
- Record five repetitions of each pair and input type, **50 requests** in total. Alternate which input type goes first over pairs and repetitions. Use a fresh session for every request with the most predictable sampling mode. Retain the first completed result including any irrelevant or invalid suggestions. The collector resumes from saved inputs after transport failures. Use the first repetition in the interactive player by default.
- A single suggestion succeeds only when its one proposed check rejects the failed attempt and accepts the matched success. Invalid responses count as misses. Report results by pair and by input type. As a reference, count how many of the eight equally likely choices separate each pair. No points are awarded for the text explanation.
- For the multi-step comparison, start with no conditions. Apply the suggestion for the present pair and the same repetition. Never weaken an existing condition. Advance only when (a) the proposed check separates the pair, (b) fewer failures are paid overall, and (c) all currently paid physical successes retain credit. Stop at the first invalid step or when solved. Report each path. This is a replay of a finite table of real requests. No automatic retry or best-of-five selection.
- The five prompts reuse the same simulated task, and repeated requests reuse concrete images. There are five distinct pairs per condition, not 25 independent tasks. Outcomes are descriptive. A correct choice can have an unsupported explanation. This evaluation cannot establish real-robot performance.

## Reproduce

Use Node 24+, npm, [Blender’s Python environment](../docs/simulation.md#reproduce) for optional image regeneration and [an isolated Chrome test profile](device.md#reproduction) for model calls. The public images ship in this repository.

```sh
npm ci
npm run repair
# Optional, regenerates images using the saved poses
.venv/bin/python demo/pairs.py
npm run eval:repair
npm run score:repair
```

Use `CHROME_PATH` to select the executable. The preparation step writes `.work/repair/board.json` and `requests.json`. Captures stay in `.work/repair/session` unless `REPAIR_DIR` is set. Choose a new directory for another run. The scoring script verifies file hashes, prompts and model metadata. Its explicit `--publish` option writes a collection under `public/repair`. Numerical outputs can vary across model versions, runs and renderers.

## Exploratory second request

After seeing the first errors, we added a separate follow-up. For every rejected suggestion we repeat that question with the sensor and time window of the initial choice, reporting that both traces passed that condition. The model sees no proposed alternative. Keep the original results unchanged. Score the first follow-up, whether it works or fails. The public UI can request the same kind of correction for a fresh answer.

Run `npm run score:repair -- --publish`, `npx tsx eval/revise.ts`, `npm run eval:repair -- --feedback` and `npx tsx eval/revise.ts --publish` in order after collecting the original study. Follow-ups have their own output file. This is an exploratory analysis planned after the initial requests began.
