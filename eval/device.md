# On-device video check

This protocol covers the Chrome Prompt API feature. It is separate from the Gemini Developer API and from the Stanford HELM comparison. We froze the 24 [test items](sample.json) before the earlier benchmark replay. We have since seen the human labels and external predictions. Item 1725 was also used in developing a narrower question about the jaws. No task in this run gets that special prompt.

1. Use the original video for each test item. Give the model the dataset's task text and pixels, withholding file names, labels, rewards, and other judgments. The original task may refer to an action that never happened.
2. Decode at 5%, 50%, 85% and 1 ms before the end, keeping aspect ratio up to a 640 px long edge. Use Chrome WebP at quality 0.92. The [prompt and sampling code](../src/device/observe.ts) are shared with the app.
3. Ask separately about the last image and the sequence of four. Each receives a fresh session clone. Ask for one visible detail and a verdict of complete, incomplete, or unclear. Chrome selects the local model. Record its installed manifest, input hashes, response and latency. Use the first completed pair in each case.
4. Map grade 5 to complete and grades 1–4 to incomplete. Report agreement and coverage for each view, then for the rule that uses a verdict only when both agree. Count ambiguous, malformed and split votes as review. Report false successes and false failures among the decided cases. This small balanced sample cannot estimate field performance. The two views share pixels and a model, so their errors may be correlated.

## Reproduction

Use the local input files from [the evaluation setup](README.md). Use a compatible desktop installation of Google Chrome. The script opens a separate profile in `.work/on-device`. Set `CHROME_PATH` if needed. The first run may require `npm run eval:device -- --allow-model-download`, which lets Chrome download a multi-GB model. Run `npm run eval:device` to reuse the model and resume completed items. The results stay in `.work/eval-nano`. Use a new `DEVICE_DIR` for a second run. Outputs can vary across runs and model versions.
