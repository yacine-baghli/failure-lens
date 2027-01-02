# A perfect failure

[Watch with chapters](https://yacine-baghli.github.io/failure-lens/#demo) · [Subtitled MP4, 1080p](https://yacine-baghli.github.io/failure-lens/demo.mp4) · [English SRT](https://yacine-baghli.github.io/failure-lens/demo.srt) · [English WebVTT](https://yacine-baghli.github.io/failure-lens/demo.vtt) · [Script](../demo/story.json) · [16:9 cover](cover.jpg) · [Link preview](../public/preview.jpg)

Imagine relying on a robot for a drink of water. A reward for bringing the cup close can give it full credit while you’re still waiting for it to let go.

The **119-second film** opens with that handoff. Ten seconds in, we run the same kind of test in simulation with a cube and a tray. Changing the reward changes when the hand opens. A slower gripper breaks the fix.

[![A robot holds an orange cup above a saucer in the opening scene](opening.webp)](https://yacine-baghli.github.io/failure-lens/#demo)

## Shot list

| Time | Picture | What the audience learns |
| --- | --- | --- |
| 00:00–00:10 | Bring a cup toward a saucer, then cut close to the fingers still gripping it. | The robot can earn full credit while the person still waits for a drink. |
| 00:10–00:17 | Move from the complete arm to its closed jaws. Mark the 103 mm gap. | Controller A gets 1.000 on all 48 tests. Zero placements. |
| 00:17–00:22 | Introduce Failure Lens as the arms run side by side. | Failure Lens lets you test and fix a robot’s scoring rules with Gemini. |
| 00:22–00:26 | Inspect the two traces. Open the reward audit. | Centering over the tray satisfies the distance reward. |
| 00:26–00:30 | Click **Open over tray**. | What if we also require the jaws to open? |
| 00:30–00:34 | Count down the last milliseconds in slow motion. | The cube is still 34 mm above the tray floor at the deadline. B averages 0.999. |
| 00:34–00:40 | Align the last six seconds of two real RoboArena wrist videos. | Which gripper releases the cup? |
| 00:40–00:46 | Freeze the final frames. Reveal two Stanford HELM scores, then the human-verified grades. | Both Gemini 3 Preview models gave both attempts 5/5. People scored A a near miss. |
| 00:46–00:52 | Replay the answers to five requests about the same unmarked frame B. | Gemini Nano changed its answer about the open jaws. |
| 00:52–00:57 | Run Chrome’s local model on a precise task description. | The model extracts limits. Code checks them against measurements. |
| 00:57–01:02 | Switch to a saved 100 ms specification. | A vibration and a late release slip through. |
| 01:02–01:06 | Restore 500 ms and click **Train B**. | All 14 recorded outcomes match. |
| 01:06–01:14 | Follow the moving gripper. Show release, first contact and rest. | B releases at 733 ms in trial 01. Momentum carries the cube into the tray. |
| 01:14–01:16 | Return to the 48 marks below B. | All 48 held-out placements pass. |
| 01:16–01:21 | Add 180 ms of jaw delay. Keep the commands fixed. | Only 16 of the same 48 pass. |
| 01:21–01:24 | Zoom into the rest measurement. | Trial 01 gets 492 ms at rest. It needed 500. |
| 01:24–01:29 | Click **Retrain at 220 ms**. | The controller shifts its command from 700 to 550 ms. |
| 01:29–01:32 | Show the new pair and the results strip. | All 48 new tests pass. |
| 01:32–01:38 | Open the repair challenge. Apply Gemini’s height check. | Paid failures fall from 191 to 11. |
| 01:38–01:44 | Compare two nearly identical final images. Send the failed position check back. | A difference of 12 mm is well inside the 62 mm limit. |
| 01:44–01:49 | Plot the first 100 ms of the required hold. Apply the speed revision. | The cube is still moving. All 11 remaining misses lose credit, and 79 placements keep it. |
| 01:49–01:54 | Download the Python tests. Show the actual local output. | All 672 simulated cases match the independent referee. |
| 01:54–01:59 | Pull back from the released cube. Hold the URL and QR code. | Try the experiment. |

## Production notes

The [opening illustration](../demo/handoff.py) follows the closed gripper’s path with a mug and a saucer. The handoff is hypothetical. Only the cube trials count toward the placement results. Shot times above are rounded to the nearest second.

The repair sequence uses the first saved run with sensor logs, including the incorrect answer. We recorded the follow-up separately after seeing the rejection. In the [full study](../eval/repair.md), only one of the five initial runs with logs reached zero without feedback. The moving chart uses the first 13 samples of the required hold at 120 Hz. The 21 ms shortfall comes from the 240 Hz contact referee. The 672 attempts form a designed challenge. The 48-pair tests earlier in the film use different seeds.

The camera moves and slow-motion shots use an original [Blender scene](../demo/cell.py) driven by the same [MuJoCo trials](experiment.md) as the browser. The contact overlays read the simulation logs. These close-ups are renders. The side-by-side controls, inspector, model output and downloads come from the [running web app](../demo/capture.mjs). The edit crops and pans the screen captures, adds a pointer and click marks and shortens waits. The Chrome inference shown took 9.8 s. The 100 and 500 ms tabs switch to previously recorded real answers. The Python shot typesets the final lines from a [verified export](../scripts/demo-export.ts).

The wrist clips come from Lee et al., RoboReward, CC BY 4.0. The grades come from the dataset and Stanford CRFM HELM. The Nano answers are from a [separate run](../eval/device.md). We selected this pair to demonstrate an error after inspecting published results. The robot responded to the original operator, outside this project. See [sources and modifications](third-party.md).

The English narration uses Kokoro’s synthetic voice `af_heart`. The [original soundtrack](../demo/sound.py) synthesizes the motor, release, impacts and music from tones and filtered noise. The field clips are muted. We mixed at 48 kHz and normalized to a target of −16 LUFS. The [subtitle timings](../demo/subtitles.py) follow the spoken phrases, with counts and measurements written as numerals. The MP4 download includes visible subtitles. The web player uses a clean picture with switchable English WebVTT enabled on the first play, ten chapters and a transcript. The SRT and WebVTT use the same 47 cues.

## Live demo in one minute

Open the [lab](https://yacine-baghli.github.io/failure-lens/), the [rim landing](https://yacine-baghli.github.io/failure-lens/#repair/55) and the [late pair](https://yacine-baghli.github.io/failure-lens/#repair/18) in separate tabs. The local model needs no setup for the recorded run. On supported Chrome desktops, **Try on this device** runs a new request. A fresh answer can differ.

| Time | Do | Say |
| --- | --- | --- |
| 0–10 s | Point to the two scores, then the two placement counts. | “One of these robots never lets go. They get the same score. Which would you trust to deliver a cup?” |
| 10–20 s | Select **Open over tray** and click **Close-up**. | “I added a rule. Now it opens at the last possible moment. Look at the gap under the cube.” |
| 20–32 s | Switch to the rim tab. Point out the outlined trial and the two maps. | “A better rule passes every standard training case. Shorten the reach, and it pays for six cubes sitting on the rim.” |
| 32–48 s | Switch to the late pair. Click **Gemini’s pick**, then **See Gemini’s reply to the rejection**. | “These two look identical. Gemini picked position. Both pass. We gave it that result. Its second answer catches the movement you can’t see in a still.” |
| 48–60 s | Apply the revision. Click **Python tests**, then **Train B** after the file downloads. | “All 79 placements keep their credit. No paid failures in the grid. Take the tests with you, or train a controller and check it on new trials.” |

**Optional 20-second follow-up.** When the score reaches zero, click **Test lower grip** or [open the extended test](https://yacine-baghli.github.io/failure-lens/#repair/72/lower). “We just passed 672 tests. Let the gripper move down, and it finds a better-paying failure. Two millimeters above the tray. Still holding the cube.” Raise it one millimeter, then click **Require release**. “The score drops a fraction. All 48 placements come back.” This extension is separate from the film.

If asked what the robot actually learns, show **Why did it choose this timing?** The arm follows a fixed path, and the search chooses an opening time from 28 actions. If asked whether cameras can replace telemetry, show the [real wrist clips](https://yacine-baghli.github.io/failure-lens/#field) and the [24-case evaluation](https://yacine-baghli.github.io/failure-lens/#evaluation).

## Present offline

After `npm ci`, use `npm run offline` to package the app with its media and saved answers. Extract `artifacts/Failure-Lens-offline.zip` and double-click `Open Failure Lens.command` on macOS or run `python3 -I serve.py` in that folder. Windows can use `py -3 -I serve.py`. The launcher needs Python 3.9 or newer and a browser. It binds to the local computer only. Keep the terminal open during the demo and press Ctrl+C to stop it.

The same folder includes the complete subtitled film in `web/demo.mp4`. If the computer has no Python installation, play that file directly. For a fresh on-device request offline, prepare a supported Chrome desktop with Gemini Nano already installed.

## Rebuild the film

All media ships with the app. Rebuilding is optional. Use Node 24+, Python 3.13, uv, curl, a supported Google Chrome desktop with a local model, and several GB of disk space. Use the isolated model setup in [the device protocol](../eval/device.md). An initial Chrome model download can be several GB. Close other processes using the same test profile. The app capture runs on loopback with the paid API disabled.

```sh
npm ci
npx playwright install chromium
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python -r scripts/requirements.txt
mkdir -p .work/narrator
uv venv --python 3.13 .work/narrator/venv
voice=.work/narrator/venv/bin/python
uv pip install --python "$voice" -r demo/requirements.txt
release=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
for file in kokoro-v1.0.onnx voices-v1.0.bin
do
  curl -fL "$release/$file" -o ".work/narrator/$file"
done
npm run experiment
npm run repair
"$voice" demo/voice.py
npm run build
node demo/capture.mjs --motion --refresh
node demo/capture.mjs --model
npx tsx scripts/demo-export.ts
.venv/bin/python demo/cell.py all --width 1920 --samples 40
.venv/bin/python demo/handoff.py
"$voice" demo/sound.py
"$voice" demo/render.py --cover
"$voice" demo/render.py --review
```

Review `.work/demo/contact/pass-*.jpg` and the local response in `.work/demo/screen/live.json`. A different model response, voice duration, font or UI layout may require new camera positions and timing. The exporter verifies the downloaded rewards and test suites against locally generated Python before running the 14-case and 672-case tests. Cycles caches frames under `.work/cinema` and skips existing frames. Use an empty cache after a scene change. Pass `--cpu` if needed. The opening adds 240 frames to the 581 Blender renders used for the main experiment and cover. The five paired challenge images are included in the repository.

```sh
"$voice" demo/render.py
"$voice" demo/check.py
npm run build
```

The [media checks](../demo/check.py) verify both 2,856-frame copies at 24 fps, 1920 × 1080 H.264, AAC stereo, caption text and timing, QR decoding at two sizes and integrated audio levels. They also compare the letters in every subtitled frame against the expected line, and check that the web player copy has no duplicate subtitles. Exact pixels and synthesis timing can vary by platform.

### Extended cut

Both cuts introduce Failure Lens with the same sentence at 00:17. To keep the longer explanations and original shot timings, run these commands after building the short film. This cut is 2:07.79 long and stays out of the two-minute submission package. Its 51 cues and the subtitled MP4 are in `.work/demo/extended/`.

```sh
"$voice" demo/voice.py --extended
"$voice" demo/sound.py --extended
"$voice" demo/render.py --extended
"$voice" demo/check.py --extended
```

## Assemble a local preview

Run `python3 scripts/entry.py` to build `artifacts/Failure-Lens-preview.zip`. It includes the English MP4 with visible subtitles, WebVTT and SRT files, cover, opening still, screenshots, link preview, plain-text entry fields, shot list, evaluation and disclosures. It checks caption timing, pitch length, write-up length and archive contents locally. Packaging makes no submission.
