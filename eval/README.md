# Does the judge agree with people?

We compared two different sources of predictions with the same 24 human-verified RoboReward tasks. Each task has one binary target. Grade 5 is a success.

| Source | Correct / decided | Review | What failed |
| --- | ---: | ---: | --- |
| [Gemini Nano, our run](device.md) | 10 / 16 | 8 | Only one completed task was accepted. |
| [Gemini 3 Pro + Flash Preview, published by Stanford HELM](#external-benchmark) | 19 / 22 | 2 | Two near misses were accepted by both judges. |

The on-device study used this app’s video review prompts. Stanford CRFM used its own models, preprocessing and prompts. Different inputs and coverage prevent a controlled model comparison. Neither measures the server’s Helium implementation. The project’s Gemini API tier rejected video inference. A separate script for that measurement is included below.

[Interactive results](https://yacine-baghli.github.io/failure-lens/#evaluation) · [Clip-level data](../public/evaluation.json) · [Human-label source](https://huggingface.co/datasets/teetone/RoboReward/tree/469b9af76e8539e8d2ac553b081307738fd92ca5/test) · [Stanford HELM leaderboard](https://crfm.stanford.edu/helm/robo-reward-bench/v0.0.1/#/leaderboard)

## External benchmark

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

## Larger comparison

**Half the positive calls were wrong.** Applying the same rule to the other 2,807 test items yielded 399 true and 399 false successes. Of 412 near misses, the two models incorrectly accepted 146, rejected 128 and deferred 138. This is why an independent check matters even when both votes agree.

The comparison uses all remaining test rows, with no duration or file size filter, and excludes the 24 sampled indices. The decision rule stayed fixed. We matched Stanford HELM v0.0.1 Pro and Flash Preview scores to the same human-verified test split. The [matching script](benchmark.py) checks the task, grade, source subset and media basename, then verifies the entire input text and media location match across the two runs. Numeric instance IDs can differ between runs. We required a unique match in each direction for all 2,831 records across 23 subsets. In 279 cases a numeric filename suffix distinguished a release copy. We verified the larger set using metadata, without fetching every video. All 24 excluded pairs reproduced the original grades.

| Rule | Correct / decided | Agreement | Coverage | Balanced accuracy | False successes | False failures | Review |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Both agree | 1,719 / 2,157 | 79.7% | 76.8% | 83.9% | 399 | 39 | 650 |
| Pro only | 2,055 / 2,798 | 73.4% | 99.7% | 77.0% | 653 | 90 | 9 |
| Flash only | 2,032 / 2,804 | 72.5% | 99.9% | 78.3% | 708 | 64 | 3 |
| Always predict failure | 2,292 / 2,807 | 81.7% | 100% | 50.0% | 0 | 515 | 0 |

Only grade 5 is complete. The joint rule sent 638 split decisions and 12 missing predictions to review. The Wilson interval on the 2,157 decisions is 77.9–81.3%. The rows are disjoint by index, though camera views and task families can be related. These are descriptive results on this particular benchmark. They cannot estimate the prevalence of errors in a deployed robot fleet or the performance of the app’s Helium prompts.

The always-failure rule gets high raw agreement because the dataset contains 2,292 failures and 515 successes. Balanced accuracy averages the fraction of actual successes correctly accepted and actual failures correctly rejected, calculated on decided items only. The methods cover different items. Inspecting coverage alongside agreement makes this trade-off explicit. Counting deferrals as incorrect gives the joint rule 1,719/2,807 (61.2%).

[Download the paired grades](../public/benchmark.json) or open [Evaluation](https://yacine-baghli.github.io/failure-lens/#evaluation), select **Stanford HELM** and change the rule in **Would you trust a success call?** The data file contains zero-based test indices, human grades and the two published grades. Each missing response is null.

## Reproduce

From the repository root with Node 24+, npm, Python 3.13, curl and [the simulation Python environment](../docs/simulation.md), use the following commands. Only the last two commands in this first block download third-party benchmark material. They write into ignored `.work` directories and refresh `eval/helm.json`.

```sh
npm ci
npm run score -- --helm
npm test
.venv/bin/python eval/sample.py
.venv/bin/python eval/helm.py
```

To reproduce the larger comparison, run `python3 eval/benchmark.py` from the repository root. It retrieves the pinned metadata and HELM results into `.work/helm` and rebuilds `public/benchmark.json`. Use `npx tsx eval/compare.ts` to print all four rows and the per-grade counts from this file. Scoring needs no network access or API key.

Run `npm run score -- --helm` again to refresh the app’s public results. To evaluate the actual Gemini observer and verifier, set `GEMINI_API_KEY` on the server as described in [setup](../README.md#setup). The next commands incur model usage. They run two independent requests per video, save resumable results in `.work/predictions`, then replace `public/evaluation.json` only once all 24 are complete. `LIMIT=1 npm run eval` performs a short smoke test. Set `EVAL_DIR` to a new directory if changing prompts.

```sh
npm run eval
npm run score
npm run build
```

The [direct evaluation script](run.ts) passes the task, duration and encoded video to the same two judge functions as the app. It withholds the filename, grade, reward and sample index. The model sees no example solution. The synthesis call is excluded because it would see the outcome.

## Attribution

Human-verified test metadata, task descriptions, grades and imagery are from Tony Lee et al., [RoboReward](https://arxiv.org/abs/2601.00675), 2026, [dataset](https://huggingface.co/datasets/teetone/RoboReward), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected 24 rows, added durations, sampled and encoded four frames per video and binarized the grades. We include two RoboArena clips (1725 and companion 1998) for the field demonstration. For the larger comparison we retained indices and grades. [Stanford CRFM HELM](https://crfm.stanford.edu/helm/robo-reward-bench/v0.0.1/#/leaderboard) supplied published predictions. We extracted numerical grades only. The on-device responses are our own recordings. [Full attribution and changes](../docs/third-party.md)
