# Does the judge agree with people?

**19 of 22 decided clips agreed with human-verified labels. Two more went to review. Both false successes were near misses.**

This is an **external benchmark replay** of Failure Lens’s decision rule. Stanford CRFM ran the two Gemini models, using its own prompts. Our small sample tests the aggregation rule. It does not measure the three-call Helium implementation. The project’s Gemini API tier rejected video inference. A script for the direct measurement is included below.

[Interactive results](https://yacine-baghli.github.io/failure-lens/#evaluation) · [Clip-level data](../public/evaluation.json) · [Human-label source](https://huggingface.co/datasets/teetone/RoboReward/tree/469b9af76e8539e8d2ac553b081307738fd92ca5/test) · [Stanford HELM leaderboard](https://crfm.stanford.edu/helm/robo-reward-bench/v0.0.1/#/leaderboard)

## Protocol

1. We froze the [sample](sample.json) before examining predictions, in commit `c99dc7e`. Python’s `Random(20270101)` shuffles test indices. The selection skips repeated filename stems after removing common attempt, score and camera suffixes, videos outside 1–60 s, and files over 12 MiB. This reduces duplication without guaranteeing independent episodes.
2. We selected 12 completed attempts (grade 5), six near misses (4), and two each of grades 1–3. Only grade 5 counts as task success. The source includes counterfactual task descriptions and clipped sequences. Scores in this test split were human-verified by the dataset authors.
3. We matched [HELM v0.0.1](https://crfm.stanford.edu/helm/robo-reward-bench/v0.0.1/#/leaderboard) predictions for Gemini 3 Pro Preview and Gemini 3 Flash Preview by dataset, filename, task text and reference grade. For shared filenames with a suffix change, [the join script](helm.py) verifies the video bytes. It extracts the final answer from each published output. One answer was missing.
4. Each grade becomes a binary vote, 100 for complete or 0 otherwise. Missing and split votes go to review. The [same decision code](../shared/checks.ts) additionally abstains on an exact 50% vote or mean of 40–60% for continuous estimates. These thresholds are heuristics. No threshold was fitted on these 24 rows.

| Decision source | Correct / decided | Agreement | Review | False successes | False failures |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pro alone | 19 / 23 | 82.6% | 1 | 3 | 1 |
| Flash alone | 21 / 24 | 87.5% | 0 | 2 | 1 |
| Both agree | 19 / 22 | 86.4% | 2 | 2 | 1 |

For the joint rule, coverage is 91.7%. The two-sided Wilson 95% interval for agreement on decided clips is 66.7–95.3%. Counting all deferrals as incorrect gives 19/24 (79.2%). Of the ten decided failures, the rule caught eight. Of the six near misses, it caught three, missed two and deferred one. Both judges made the same two false-success calls. Flash alone achieved the highest agreement here. This sample provides no evidence that a second judge improved accuracy over Flash.

| Test index | Human | Pro / Flash | What happened |
| --- | --- | --- | --- |
| 1725 | 4 | 5 / 5 | Placing a cup on the yellow dish was accepted despite incomplete execution. |
| 1744 | 4 | 5 / 5 | Both judges accepted the water-bottle placement. |
| 2058 | 5 | 1 / 2 | Both rejected a completed red-box pickup. |
| 1167 | 2 | 5 / 2 | The judges split on the eggplant placement. |
| 64 | 4 | blank / 4 | Only one usable score for the gear insertion. |

The sample deliberately overrepresents certain grades. The interval describes binomial uncertainty only. Tasks and camera views may share sources. Outcome agreement cannot validate timestamps, explanations, calibration, policy improvements or safety. A shared visual mistake can survive a second inspection. That is why the app prioritizes independent state measurements and records uncertainty.

## Reproduce

From the repository root with Node 24+, npm, Python 3.13, curl and [the simulation Python environment](../docs/simulation.md), use the following commands. Only the last two commands in this first block download third-party benchmark material. They write into ignored `.work` directories and refresh `eval/helm.json`.

```sh
npm ci
npm run score -- --helm
npm test
.venv/bin/python eval/sample.py
.venv/bin/python eval/helm.py
```

Run `npm run score -- --helm` again to refresh the app’s public results. To evaluate the actual Gemini observer and verifier, set `GEMINI_API_KEY` on the server as described in [setup](../README.md#setup). The next commands incur model usage. They run two independent requests per video, save resumable results in `.work/predictions`, then replace `public/evaluation.json` only once all 24 are complete. `LIMIT=1 npm run eval` performs a short smoke test. Set `EVAL_DIR` to a new directory if changing prompts.

```sh
npm run eval
npm run score
npm run build
```

The [direct evaluation script](run.ts) passes the task, duration and encoded video to the same two judge functions as the app. It withholds the filename, grade, reward and sample index. The model sees no example solution. The synthesis call is excluded because it would see the outcome.

## Attribution

Human-verified test metadata, task descriptions and grades are from Tony Lee et al., [RoboReward](https://arxiv.org/abs/2601.00675), 2026, [dataset](https://huggingface.co/datasets/teetone/RoboReward), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected rows, added durations and binarized the grades. [Stanford CRFM HELM](https://crfm.stanford.edu/helm/robo-reward-bench/v0.0.1/#/leaderboard) supplied the published predictions. We extracted numerical grades only. Source clips and model rationales are excluded from the repository.
