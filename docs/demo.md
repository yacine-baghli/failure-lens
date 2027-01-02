# A perfect failure

[Watch with chapters](https://yacine-baghli.github.io/failure-lens/#demo) · [1080p MP4](https://yacine-baghli.github.io/failure-lens/demo.mp4) · [English captions](https://yacine-baghli.github.io/failure-lens/demo.vtt) · [Script](../demo/story.json) · [16:9 cover](cover.jpg) · [Link preview](../public/preview.jpg)

The **100-second film** follows a single task. A robot has to put a cube in a tray. Its first reward lets it win without opening its hand. Change the reward and the timing changes. Then a slower gripper breaks it again.

[![Failure Lens, a reward of 1.000 with a cube still 103 mm in the air](cover.jpg)](https://yacine-baghli.github.io/failure-lens/#demo)

## Shot list

| Time | Picture | What the audience learns |
| --- | --- | --- |
| 00:00–00:07 | Move from the complete arm to its closed jaws. Mark the 103 mm gap. | Controller A gets 1.000 on all 48 tests. Zero placements. |
| 00:07–00:14 | Play both controllers in the browser. | Both follow one path and choose when to open. Gemini helped translate B’s instructions. |
| 00:14–00:21 | Inspect the two traces. Open the reward audit. | Centering over the tray satisfies the distance reward. |
| 00:21–00:25 | Click **Open over tray**. | What if we also require the jaws to open? |
| 00:25–00:29 | Count down the last milliseconds in slow motion. | The cube is still 34 mm above the tray floor at the deadline. B averages 0.999. |
| 00:29–00:35 | Align the last six seconds of two real RoboArena wrist videos. | Which gripper releases the cup? |
| 00:35–00:43 | Freeze the final frames. Reveal two Stanford HELM scores, then the human-verified grades. | Both Gemini 3 Preview models gave both attempts 5/5. People scored A a near miss. |
| 00:43–00:49 | Replay the answers to five requests about the same unmarked frame B. | Gemini Nano changed its answer about the open jaws. |
| 00:49–00:55 | Run Chrome’s local model on a precise task description. | The model extracts limits. Code checks them against measurements. |
| 00:55–01:00 | Switch to a saved 100 ms specification. | A vibration and a late release slip through. |
| 01:00–01:04 | Restore 500 ms and click **Train B**. | All 14 recorded outcomes match. |
| 01:04–01:12 | Follow the moving gripper. Show release, first contact and rest. | B releases at 733 ms in trial 01. Momentum carries the cube into the tray. |
| 01:12–01:14 | Return to the 48 marks below B. | All 48 held-out placements pass. |
| 01:14–01:19 | Add 180 ms of jaw delay. Keep the commands fixed. | Only 16 of the same 48 pass. |
| 01:19–01:22 | Zoom into the rest measurement. | Trial 01 gets 492 ms at rest. It needed 500. |
| 01:22–01:28 | Click **Retrain at 220 ms**. | The controller shifts its command from 700 to 550 ms. |
| 01:28–01:30 | Show the new pair and the results strip. | All 48 new tests pass. |
| 01:30–01:35 | Download the Python tests. Show their local output. | The reward and the checks can leave the browser. |
| 01:35–01:40 | Pull back from the released cube. Hold the URL and QR code. | Try the experiment. |

## Production notes

The camera moves and slow-motion shots use an original [Blender scene](../demo/cell.py) driven by the same [MuJoCo trials](experiment.md) as the browser. The contact overlays read the simulation logs. These close-ups are renders. The side-by-side controls, inspector, model output and downloads come from the [running web app](../demo/capture.mjs). The edit crops and pans the screen captures, adds a pointer and click marks and shortens waits. The Chrome inference shown took 9.8 s. The 100 and 500 ms tabs switch to previously recorded real answers. The Python shot typesets the final lines from a [verified export](../scripts/demo-export.ts).

The wrist clips come from Lee et al., RoboReward, CC BY 4.0. The grades come from the dataset and Stanford CRFM HELM. The Nano answers are from a [separate run](../eval/device.md). We selected this pair to demonstrate an error after inspecting published results. The robot responded to the original operator, outside this project. See [sources and modifications](third-party.md).

The English narration uses Kokoro’s synthetic voice `af_heart`. The [original soundtrack](../demo/sound.py) synthesizes the motor, release, impacts and music from tones and filtered noise. The field clips are muted. We mixed at 48 kHz and normalized to a target of −16 LUFS. The page provides WebVTT captions, chapter navigation and the complete transcript.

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
"$voice" demo/voice.py
npm run build
node demo/capture.mjs --motion --refresh
node demo/capture.mjs --model
npx tsx scripts/demo-export.ts
.venv/bin/python demo/cell.py all --width 1920 --samples 40
"$voice" demo/sound.py
"$voice" demo/render.py --cover
"$voice" demo/render.py --review
```

Review `.work/demo/contact/pass-*.jpg` and the local response in `.work/demo/screen/live.json`. A different model response, voice duration, font or UI layout may require new camera positions and timing. The exporter compares the two downloads with the locally generated Python before running the test. Cycles caches frames under `.work/cinema` and skips existing frames. Use an empty cache after a scene change. Pass `--cpu` if needed. A full-resolution edit requires all 581 renders including the cover.

```sh
"$voice" demo/render.py
"$voice" demo/check.py
npm run build
```

The [media checks](../demo/check.py) verify 2,401 frames at 24 fps, 1920 × 1080 H.264, AAC stereo, caption text and timing, QR decoding at two sizes and integrated audio levels. Exact pixels and synthesis timing can vary by platform.

## Assemble a local preview

Run `python3 scripts/entry.py` to build `artifacts/Failure-Lens-preview.zip`. It includes the English MP4, WebVTT and SRT captions, cover, screenshot, link preview, plain-text entry fields, shot list, evaluation and disclosures. It checks caption timing, pitch length, write-up length and archive contents locally. Packaging makes no submission.
