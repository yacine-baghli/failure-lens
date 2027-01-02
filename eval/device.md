# On-device video check

This protocol covers the Chrome Prompt API feature. It is separate from the Gemini Developer API and from the Stanford HELM comparison. We froze the 24 [test items](sample.json) before the earlier benchmark replay. We have since seen the human labels and external predictions. Item 1725 was also used in developing a narrower question about the jaws. No task in this run gets that special prompt.

1. Use the original video for each test item. Give the model the dataset's task text and pixels, withholding file names, labels, rewards, and other judgments. The original task may refer to an action that never happened.
2. Decode at 5%, 50%, 85% and 1 ms before the end, keeping aspect ratio up to a 640 px long edge. Use Chrome WebP at quality 0.92. The [prompt and sampling code](../src/device/observe.ts) are shared with the app.
3. Ask separately about the last image and the sequence of four. Each receives a fresh session clone. Ask for one visible detail and a verdict of complete, incomplete, or unclear. Chrome selects the local model. Record its installed manifest, input hashes, response and latency. Use the first completed pair in each case.
4. Map grade 5 to complete and grades 1–4 to incomplete. Report agreement and coverage for each view, then for the rule that uses a verdict only when both agree. Count ambiguous, malformed and split votes as review. Report false successes and false failures among the decided cases. This small balanced sample cannot estimate field performance. The two views share pixels and a model, so their errors may be correlated.

## Reproduction

Use the local input files from [the evaluation setup](README.md). Use a compatible desktop installation of Google Chrome. The script opens a separate profile in `.work/on-device`. Set `CHROME_PATH` if needed. The first run may require `npm run eval:device -- --allow-model-download`, which lets Chrome download a multi-GB model. Run `npm run eval:device` to reuse the model and resume completed items. The results stay in `.work/eval-nano`. Use a new `DEVICE_DIR` for a second run. Outputs can vary across runs and model versions.

## Results on 2 January 2027

We froze the procedure in [e1b464d](https://github.com/yacine-baghli/failure-lens/commit/e1b464d) before collecting these 48 responses. The isolated Google Chrome 159.0.8154.113 profile had a single on-device model, `v3Nano` 2025.08.14.1358. Chrome chooses the available model at runtime. The Prompt API used English, the most predictable sampling mode, image and text inputs and a JSON schema. Each answer included a verdict and a short observation. Only the verdict was scored.

| Input | Correct / decided | Coverage | Agreement | False successes | False failures | Review |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Last image | 13 / 24 | 100% | 54.2% | 1 | 10 | 0 |
| Four images | 15 / 24 | 100% | 62.5% | 2 | 7 | 0 |
| Both views agree | 10 / 16 | 66.7% | 62.5% | 0 | 6 | 8 |

**The two views agreed on success only once.** Of the 12 completed tasks, they rejected six and split on five. They rejected all six near misses. With only one positive call, zero false successes tells us very little about reliability. A policy that rejects everything would get 12 of the 24 cases right. Treating every deferral as wrong gives this rule 10/24. The Wilson 95% interval on the 16 decisions is 38.6–81.5%. The sample is small and deliberately balanced, and sparse frames lose motion. There is no basis here for automatically accepting or rejecting a rollout on these readings alone.

Median recorded request duration was 5.39 s for the single frame and 11.32 s for the four frames. Timing starts before cloning the session and excludes initial model setup. These are observations on one machine with concurrent work, unsuitable as hardware benchmarks.

[Review the cases](https://yacine-baghli.github.io/failure-lens/#evaluation) · [Raw replies, prompts, model manifest and SHA-256 digests](../public/study/observations.json) · [96 input images](../public/study) · [Scorer](device-score.ts)

To score a complete local run, use `npm run score:device` with the same `DEVICE_DIR`. It checks all video and image hashes, prompts, model family and collection consistency. `npm run score:device -- --publish` replaces the study files in `public/study`. Inspect new outputs before using that option. Use `npm test` to check the published files without running a model.

## Can we repeat a single answer?

Separately, we ran [six identical requests](../src/device/tasks.ts) five times, including a narrow question about the final gripper image in each [field clip](https://yacine-baghli.github.io/failure-lens/#field). Each clip had the same unmarked image in all five runs. We recorded all 30 [replies](../public/study/repetitions.json). The lab uses the first run by default. This exercise preceded the general video study and helped design the demonstration.

| Run | Exact task conversions | Suggested stress | A, 1725 | B, 1998 |
| --- | ---: | --- | --- | --- |
| 1 | 3 / 3 | Lighting | Closed | Open |
| 2 | 3 / 3 | Camera pitch | Closed | Closed |
| 3 | 3 / 3 | Jaw delay | Closed | Closed |
| 4 | 3 / 3 | Jaw delay | Closed | Closed |
| 5 | 3 / 3 | Jaw delay | Open | Closed |

The task prompts differed only in the required hold time (100, 500 or 800 ms). All 15 returned the requested release flag, 62 mm horizontal limit, 7–11 mm height band, 20 mm/s speed limit and correct duration. This measures literal extraction from a precise instruction. It offers no evidence that the model can invent the right thresholds. The lab validates each result in code and checks it against traces before training.

Open jaws are visible in B. Four of five responses called them closed. Only the first pair of responses matched the visible states of both grippers. The frame question is narrower than the human task grade. A camera-specific pixel check and its limitations are described in [the experiment notes](../docs/experiment.md). The pair was chosen **after** seeing the benchmark results and cannot estimate prevalence.

Use `npm run capture:device` with the prepared Chrome profile to collect a new six-request set. Each run creates its own timestamped JSON under `.work/on-device`. New results leave the published recordings unchanged.
