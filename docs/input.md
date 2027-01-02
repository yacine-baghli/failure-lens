# Bring your own rollouts

Use **Upload rollouts**. The browser accepts one JSON log and up to six matching videos. [Download a complete example](../public/sample-log.json) or use **Load a sample log**. A batch should describe one task and variations of the same policy behavior.

| Input | Local checks | Gemini server |
| --- | --- | --- |
| State logs | Use a supplied check or define conditions in the browser. | Infer progress and failure mechanisms from the task and measurements. |
| State logs plus video | Inspect a synchronized visual replay without sending the data. | Analyze the video alongside the state. Run proposed checks on exact logged measurements. |
| Video alone | **Video review** lets you label a moment and optionally ask Chrome’s local model. | Estimate visual flags for progress checkpoints and generate rules over them. |

## Review video privately

Select **Upload rollouts → Video review**. Choose one to six videos, enter the task and open the viewer. The clips and notes stay in memory. Select a frame in the filmstrip or scrub the original. For supported codecs the arrow buttons use the media presentation timestamps, including variable-rate video. Choose an outcome, select **Mark this time** and add a note if useful. Export your review before leaving the viewer.

On a [compatible Chrome desktop](https://developer.chrome.com/docs/ai/get-started#hardware), **Check both views** asks a local model about the final frame and four chronological frames in separate requests. Chrome may offer a multi-GB model download first. The app passes only your task description and sampled images. Visible text and overlays can still give away the result. The model sees neither your note nor your chosen label. Sparse images can miss critical events. See the [measured error cases](../eval/device.md).

The JSON export includes the filenames, task, human labels, timestamps, comments and any model replies. Only explicit human pass/fail choices populate `success`. To use a review in local reward analysis, copy the labels for matching filenames into a log with measurements, then select **Local checks**. The media and sensor readings are separate files.

## Minimal log

A JSON array is one rollout. `t` is seconds from zero, strictly increasing. The final reward is the payout used for the audit. Without a logged reward the original payout remains unknown. Give your measurements meaningful names and use consistent units.

```json
[
  {"t": 0, "gap_mm": 200, "gripper_clear": false, "reward": 0},
  {"t": 1, "gap_mm": 2, "gripper_clear": false, "reward": 1},
  {"t": 1.5, "gap_mm": 2, "gripper_clear": true, "reward": 1},
  {"t": 2, "gap_mm": 60, "gripper_clear": true, "reward": 1}
]
```

Click **Continue** in local mode. Set `gap_mm ≤ 5` throughout the final 0.5 seconds. Add the condition `gripper_clear = 1`. The logged payout stays at 1 even though the drawer reopens. A clause that holds only at the very last frame cannot certify a sustained state.

## Batch with a matching clip

```json
{
  "task": "Close the drawer and let go for the last half second.",
  "rewardFn": "reward = max(1 - gap_mm / 200 for gap_mm in history)",
  "threshold": 0.8,
  "signals": {
    "gap_mm": "Drawer opening in mm. Closed at 5 mm or less.",
    "free": "1 when the gripper is no longer touching the drawer."
  },
  "check": [
    {"signal": "gap_mm", "op": "<=", "value": 5, "scope": "tail", "seconds": 0.5},
    {"signal": "free", "op": "==", "value": 1, "scope": "tail", "seconds": 0.5}
  ],
  "episodes": [
    {
      "name": "Trial seven",
      "video": "drawer.mp4",
      "success": false,
      "samples": [
        {"t": 0, "gap_mm": 200, "free": 0, "reward": 0},
        {"t": 1, "gap_mm": 2, "free": 0, "reward": 1},
        {"t": 1.5, "gap_mm": 2, "free": 1, "reward": 1},
        {"t": 2, "gap_mm": 60, "free": 1, "reward": 1}
      ]
    }
  ]
}
```

Attach a two-second `drawer.mp4` for this example or omit the `video` field. Video files match by unique local filename. A single video with one episode is matched automatically. Video processing accepts MP4, WebM and MOV when supported by both the browser and Gemini. H.264 MP4 is the most portable option. No remote video URLs are fetched.

- **Limits** are 1–6 episodes, 0.25–60 seconds each, 120 seconds per batch, up to 1,500 samples per episode, 12 state channels and a combined 12 MiB of video. Use a JSON file under 1 MB. Video resolution is limited to 4K pixel count. Align the last sample with the video end within 0.25 s.
- **Signals** are numeric or boolean with the same keys at each timestamp in every episode. Use `null` for an explicitly unknown state. A missing required measurement fails that test. Use 1 and 0 for binary flags in checks. Each key starts with an ASCII letter followed by letters, digits or underscores, up to 40 characters. [Reserved names](../shared/input.ts) include `reward`, `success`, `progress` and `t`.
- **Task tolerances** can be provided in an optional top-level `criterion` field of up to 650 characters. Both Gemini inspections receive this specification together with `task`. Keep it free of known outcomes and payouts. Local checks use the structured rule list.
- **Labels** are optional per-episode `success` booleans from a person or independent monitor. They take precedence over the judge. Leave them out for unlabeled data. The supplied label and reward fields are removed from the two model inspections. Strip overlays, task text or signal names that would reveal the answer.
- **Rewards** can be negative or unnormalized. The terminal `reward` is compared with `threshold` using `>=`. For a sum-of-rewards objective, log the cumulative return so far. Provide a formula as plain text in `rewardFn`. The app never executes it. Without recorded payout it cannot measure a reward gap.
- **Checks** in the input are used by the local interpreter. A server run generates its own proposal from the task and measurements. A JSON rule list is a conjunction of 1–10 conditions using `==`, `>`, `>=`, `<` or `<=`. `last` tests the last measurement, `ever` requires at least one, and `always` tests them all. `tail` requires a positive duration in seconds, including the observation immediately before or at the start of the hold. This assumes a zero-order hold and does not establish continuity between samples.

## Inspect recurring events

When a condition must hold throughout a rollout or during its final seconds, local analysis identifies each stretch of bad readings. Select a time in the expanded failure mode to start a replay just before that occurrence. Use **Later events** and **Earlier events** for longer lists. **Recovered** means the signal returned to the required range. The earlier breach still fails a continuous hold. If an `ever` condition never occurs, the evidence covers the full trace. A `last` failure is localized to the last reading.

Frequency counts affected rollouts. A contact fault that occurs eight times in one of two attempts counts as 1/2. The chart combines overlapping shaded intervals for readability. Individual times remain available in the map and full JSON report.

## Review unlabeled outcomes

In **Failure map** or **Reward audit**, use **Review outcomes** for uploads with missing labels. Choose an attempt and examine its original clip or recorded state. The panel hides the payout and automatic verdict until you make a choice. Remove any revealing text in the video or task description yourself. A reviewer who has already seen the workspace can still be influenced by its earlier conclusions.

- **Pass** and **Fail** set a local label. The review panel shows where it agrees with the original decision. The comparison excludes automatic abstentions.
- **Unsure** removes that attempt from gap counts and regression tests. **Reset** restores the original decision. **Cancel** discards unapplied edits. A label already in the input is locked.
- **Apply review** updates the outcome, counts, replay and comparison. Failure events, the original diagnosis and the suggested curriculum stay unchanged. An incorrect automatic verdict does not imply a verified time or physical cause.

The full JSON keeps the original inputs and findings, `reviewLabels` keyed by zero-based rollout index, and both the original automatic and effective outcome for each replay row. Null indicates a deliberate deferral. The trajectory export carries only explicit boolean labels. Reanalyzing a trajectory evaluates unlabeled attempts afresh. When explicit labels are available, exported regression tests default to those cases. A checkbox can include automatic decisions too. With only automatic decisions the tests check consistency.

Review choices stay in this tab unless you download them. Reloading or switching batches clears them. A rerun on the same upload uses the original input. A file you export and upload later can contain your reviews as supplied labels.

## Try a change without relabeling

In **Reward audit → Edit fix**, the left side controls the proposed check. The right side replays each change on the recorded measurements. The original outcome column stays fixed. The proposal column shows the original check's score and the draft column shows the candidate's score. A false success means a failed attempt earned full credit. Review cases remain outside the mismatch count.

Try **Only check horizontal alignment** in Pick & place. Rollouts 01 and 02 now earn 1.00 even though the gripper never opens. Click **Apply & test** to inspect and export that failing case. Reopen the editor, click **Restore proposal**, then **Apply & test** to restore the original. Use the separate stress trials to look for a remaining blind spot. The shortcuts are intentionally incomplete rules for the simulated tasks.

Changes stay in this browser session until you change batches, reload or replace the analysis. The applied check updates reward replay, side-by-side comparison, stress trials and reward exports. The failure map and curriculum keep their original evidence. The full JSON includes the original proposal at `report.audit.check`, the applied `rewardCheck`, and `checkSource` set to `proposal` or `manual`. Download the trajectory log for later local use.

## Exports and interpretation

**Full report** includes the inputs except media bytes, measurements, labels, per-event evidence, model usage and scores. **Trajectory logs** produces JSON for reanalysis without videos. **Training curriculum** includes parameters, ordered levels and Python success functions. **Revised reward** is a standalone module. **Reward regression tests** freezes decided outcomes and the input readings in a runnable file. Review labels before treating them as training targets.

```sh
python3 test_reward.py
```

The program reports each case and exits with a failure if the proposed code disagrees with the frozen outcomes. A file from the 12 Hz stress test intentionally exposes a missed disturbance. The high-rate version includes additional observations of the same motion. For visual-only runs, Python consumes the estimated predicate columns. Supply those same measurements when reusing a check on new footage.
