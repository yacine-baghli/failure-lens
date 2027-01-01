# Failure Lens video

[Watch with chapters](https://yacine-baghli.github.io/failure-lens/#demo) · [MP4](https://yacine-baghli.github.io/failure-lens/demo.mp4) · [English captions](https://yacine-baghli.github.io/failure-lens/demo.vtt) · [Narration script](../demo/story.json) · [1920 × 1080 cover](cover.jpg) · [Link preview](../public/preview.jpg)

The English walkthrough runs **1 minute 41 seconds**. It shows the working app from the first frame. The recording uses the original simulator, a real browser session and a real exported Python check. The Gemini segment explains the server design. The benchmark segment reports published predictions. Neither segment represents a new live video inference.

## Shot list

| Time | On screen | Point to make |
| --- | --- | --- |
| 00:00–00:06 | Play rollout 01. Follow the logged reward and the red annotation. | The reward reaches 1.00 while the orange cube stays clamped 103 mm above the tray floor. |
| 00:06–00:12 | Scrub the comparison of rollouts 01 and 05. | The original reward gives both 1.00. The revised reward gives 0.09 and 1.00. |
| 00:12–00:17 | Show the workspace and focus on the most frequent failure. | Two of six attempts fail to release the cube. |
| 00:17–00:20 | Select Early drop. Watch the cube fall short. | Each failure links to its moment in the video. |
| 00:20–00:24 | Switch to Color sorting. Follow the pink block. | The reward accepts the wrong object. |
| 00:24–00:28 | Replay Drawer closure. Watch the panel recoil. | A peak reward hides what happens after contact. |
| 00:28–00:37 | Show a successful release and open the evidence panel. | These labels come from a simulator. Identify which evidence the app used. |
| 00:37–00:43 | Follow the first two steps in the Gemini diagram. | Two inspections check the motion and final state without access to the score. |
| 00:43–00:50 | Reveal the third step and a positive control. | Gemini can now inspect the reward, group failures and write checks. |
| 00:50–00:55 | Open Reward audit and inspect the original formula. | Require release, correct position and half a second of rest. |
| 00:55–01:00 | Replay the fix on all six traces. | Both false wins disappear. Both successful attempts retain full credit. |
| 01:00–01:06 | Test eight additional variations at 12 Hz. | A brief vibration falls between readings. |
| 01:06–01:13 | Switch to 120 Hz on the same trajectories. | The check sees the 50 ms disturbance. All eight outcomes match. |
| 01:13–01:16 | Open Practice timed releases. | Increase jaw delay from 40 to 120 to 240 ms. |
| 01:16–01:21 | Download the success function and display its result on the recorded traces. | Only rollouts 05 and 06 pass. New delays still require new trials. |
| 01:21–01:27 | Show the human-label evaluation and data source. | The external replay has 86.4% agreement on the 22 decided clips. |
| 01:27–01:34 | Filter the evaluation to errors. | Two false successes were near misses. Another two examples went to review. |
| 01:34–01:41 | Run all three examples and hold on the public URL. | Inspect shortcuts before allocating training time or risking hardware. |

## Production

The [cover script](../demo/cover.mjs) uses the first pick-and-place render, Geist and the app’s own lens mark. Run `node demo/cover.mjs` after installing npm dependencies and Playwright Chromium to regenerate the video cover and the 1200 × 630 link preview. The JPEG files contain no uploaded data.

We captured the app in Chromium with Playwright, seeking the same video and comparison controls that a visitor uses. The sequence uses 24 frames per second, matching the original Blender renders. Selected views are cropped or enlarged for clarity. The score in the opening follows the plotted trajectory. We executed the downloaded success check on the six original traces to populate the Python section. Narration uses the synthetic English Kokoro voice `af_heart`. [Credits and versions](third-party.md)

The file contains 2,416 frames at 1920 × 1080, H.264 video and 48 kHz AAC audio. The web page loads English WebVTT captions and provides a transcript. The current recording contains no participant footage, private logs or benchmark clips.

### Rebuild the video

The app ships with all media. This optional process needs Python 3.13, Node 24+, uv, curl and several hundred megabytes for the public speech model, cached frames and temporary files. Run from the project root. The capture server binds to loopback with live analysis disabled. No Gemini calls are made.

```sh
npm ci
npx playwright install chromium
mkdir -p .work/narrator
uv venv --python 3.13 .work/narrator/venv
uv pip install --python .work/narrator/venv/bin/python -r demo/requirements.txt
release=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
for file in kokoro-v1.0.onnx voices-v1.0.bin
do
  curl -fL "$release/$file" -o ".work/narrator/$file"
done
.work/narrator/venv/bin/python demo/voice.py
npm run build
node demo/capture.mjs --motion --refresh
.work/narrator/venv/bin/python demo/render.py --inspect
.work/narrator/venv/bin/python demo/render.py
npm run build
```

Inspect `.work/demo/overview.jpg` after the preview and check the reviewed download `.work/demo/success.py` before rendering. Use only the file produced by this project's Python exporter. Capture framing depends on the layout and font metrics, so a significant interface change may require updating the cuts. Rendering runs locally and writes the new MP4 and poster to `public/`.

### Assemble a local preview

Run `python3 scripts/entry.py` from the checkout to create `artifacts/Failure-Lens-preview.zip`. It includes the English MP4, WebVTT and SRT captions, a 16:9 cover, a workspace screenshot, a link preview, plain-text entry fields, the shot list, the evaluation and credits. The script checks caption timing, pitch length, write-up length and archive contents. It uses local files and makes no submission.
