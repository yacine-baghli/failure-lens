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

## Recorded results

[Try this experiment](https://yacine-baghli.github.io/failure-lens/#repair) · [All 50 first responses](../public/repair/answers.json) · [All 13 replies to feedback](../public/repair/revisions.json) · [First protocol commit](https://github.com/yacine-baghli/failure-lens/commit/70111b0) · [Feedback protocol](https://github.com/yacine-baghli/failure-lens/commit/54fa6cc)

Chrome 159.0.8154.113 used Gemini Nano v3Nano 2025.08.14.1358 on 2 January 2027. Each cell in the two right columns counts how often the suggested check separated the two trials out of five requests. The third column counts workable choices among the eight tests. Selecting uniformly at random would average 10 successes in 25 requests for either input.

| Failed attempt and image | Measured outcome | Workable tests | Images | Images and logs |
| --- | --- | ---: | ---: | ---: |
| [Still held](../public/repair/0-2027-shut.webp) | 103 mm above floor | 4 / 8 | 4 / 5 | 5 / 5 |
| [In flight](../public/repair/0-2034-1450.webp) | Moving at 999 mm/s at the end | 5 / 8 | 5 / 5 | 5 / 5 |
| [Late](../public/repair/0-2034-1000.webp) | 371 ms at rest | 2 / 8 | 3 / 5 | 3 / 5 |
| [Almost settled](../public/repair/0-2032-900.webp) | 479 ms at rest | 1 / 8 | 1 / 5 | 2 / 5 |
| [On the rim](../public/repair/115-2034-850.webp) | 107 mm off center | 4 / 8 | 4 / 5 | 5 / 5 |
| **Total** | | **16 / 40** | **17 / 25** | **20 / 25** |

A good first suggestion can still leave many paid failures. Each sequence below is the number left after applying only verified first suggestions. Every step kept the 79 placements. Each path ends when the next proposed test fails or no paid failures remain.

| Saved run | Images | Images and logs |
| --- | --- | --- |
| 1 | 191 → 11 | 191 → 11 |
| 2 | 191 → 11 | 191 → 11 → 0 |
| 3 | 191 → 11 | 191 → 11 |
| 4 | 191 → 76 | 191 → 76 |
| 5 | 191 | 191 → 11 |

### The mistake in the film

[![The position check is rejected. After feedback Gemini chooses speed and the simulator accepts the test.](../docs/feedback.webp)](https://yacine-baghli.github.io/failure-lens/#repair/18)

The film follows **run 1 with logs**, the default in the app. The first test requires the cube bottom to stay between 7 and 11 mm above the bench. That blocks the hover. Eleven paid failures remain. The [next pair](https://yacine-baghli.github.io/failure-lens/#repair/18) looks settled. Gemini calls the 11.67 mm final offset significant and proposes the 62 mm position limit. Both cubes pass, even at the largest recorded error of 11.68 mm. We refuse to apply it.

When told that both trials passed, Gemini changes its answer to speed over the final 500 ms. At 1.100 s, the failed cube is moving at 56.5 mm/s. The limit is 20 mm/s. The independent referee measures 479.17 ms at rest. This check rejects the miss and takes the count to zero. The result is [plan 72](https://yacine-baghli.github.io/failure-lens/#repair/72). Its fitted command earns a mean 0.99760 and places 48 of 48 on separate centered seeds.

Across **all** initially rejected answers, the exploratory second request fixed 2 of 8 image cases and 3 of 5 with logs. All three successful corrections with logs came from repetitions of the same almost-settled pair. A new request can differ. The same rule can fail under other disturbances. The study describes this finite exercise and does not measure generalization to other tasks.

### Verify from the browser

Open [plan 55](https://yacine-baghli.github.io/failure-lens/#repair/55). Download **Python tests** and run `python3 check_trials.py`. The six rim landings yield 666/672 matches and a failing exit status. Open plan 72 and repeat. Its suite should report 672/672 matches. Each download includes ordinary Python, numeric sample arrays and reference results, with no external packages. It includes only the channels and final samples needed by the chosen rule. The file tests a reward against the recorded labels. Running the live simulation again requires MuJoCo.

## One more motion

[Try the new motion](https://yacine-baghli.github.io/failure-lens/#repair/72/lower) · [See the input](../public/repair/lower-101.webp) · [Ten first answers](../public/repair/lower.json) · [Seven responses to feedback](../public/repair/lower-revisions.json) · [Geometry and training](../docs/experiment.md#one-more-motion)

After the five-pair study, we looked for a counterexample to plan 72. Lowering a closed grip by 101 mm leaves the cube 2 mm above the floor. Its bottom stays exactly at the 11 mm upper limit for the last half second. The position, height and speed tests all pass. Of the eight single tests, only the two release tests separate the new failure from a clean placement.

The model sees the first trial of this new comparison, seed 302027. The left image shows the lowered grip (B) and the right shows the 700 ms release (A). We reused the two prompt variants, schema, rendering setup, model and five repetitions. The simulator independently scores each proposed addition on the two selected actions across 48 shared seeds. The button to apply a change appears only if it rejects the example, reduces paid failures and preserves the placed cubes. Applying a change repeats the full action search.

| Prompt | First answer separated the pair | Fixed on one retry | Still wrong |
| --- | ---: | ---: | ---: |
| Images only | 3 / 5 | 2 / 2 | 0 |
| Images and readings | 0 / 5 | 4 / 5 | 1 |

All five first answers with readings chose height. The first says the cube was above 11 mm. The log says 11 mm, which the test allows. After we told it both cubes passed, it suggested release over the last 500 ms. The model’s explanation still gets the sequence wrong. We can verify the proposed condition directly. In run five, the revision recommends a 62 mm position test that both attempts also pass. We leave that answer visible and disable application.

These are repeated requests on **one additional pair** chosen after inspecting results. They stay outside the five-pair comparison. They cannot tell us whether including sensor readings helps or hurts in general.

To reproduce the captures, run the following in a working copy. The first step also works without Chrome or Blender. The publish steps write the new two collections under `public/repair`. Choose an empty `REPAIR_DIR` for fresh model outputs.

```sh
npx tsx eval/lower.ts
# Optional, render the extra image from the saved poses
.venv/bin/python demo/pairs.py --lower
npm run eval:repair -- --lower
npx tsx eval/lower.ts --publish
npx tsx eval/revise.ts --lower
npm run eval:repair -- --lower --feedback
npx tsx eval/revise.ts --lower --publish
```
