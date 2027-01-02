# Failure Lens

[Run the experiment](https://yacine-baghli.github.io/failure-lens/) · [Watch the 100-second film](https://yacine-baghli.github.io/failure-lens/#demo) · [Download MP4](https://yacine-baghli.github.io/failure-lens/demo.mp4) · [Shot list](demo.md) · [Cover](cover.jpg) · [Source](https://github.com/yacine-baghli/failure-lens) · [Human-label study](https://yacine-baghli.github.io/failure-lens/#evaluation)

## Pitch

The robot scored 100%. It never let go. Failure Lens lets you find the reward loophole, rewrite the test with Gemini and retrain the robot in your browser.

## Project description

In 48 trips across a workbench, a robot earns a perfect score every time. It puts the cube down zero times. Its reward only measures horizontal distance to the tray.

Try fixing that. Require the robot to open its hand and it learns to wait until the last instant. Look closely when the clock hits zero. The cube is still falling.

Failure Lens is a workbench for people who train robots. Run two controllers side by side, inspect a missed release and test a better definition of success. Change the motor delay and retrain. In the simulator, adding 180 milliseconds drops successful placements from 48 to 16. The retrained controller opens earlier and passes 48 fresh tests.

The same tools work on recorded attempts. Upload a log, mark the moment a failure starts, compare payouts with outcomes and take home a Python test. Two real wrist videos show why a human still needs to check the judge. Both received perfect grades from two published models. Only one task was complete.

The goal is to catch an expensive mistake before a lab spends more time on hardware teaching a robot to repeat it.

## How we use Gemini

We gave Gemini Nano two jobs. First we asked it to look at a robot gripper. We sent the same unmarked image five times. Four times it said the open jaws were closed. You can inspect every answer beside the original frame.

Then we asked it to translate a written goal into a reward we could test. Using Chrome’s Prompt API, Gemini extracts the release requirement, allowed position, height range, speed limit and time at rest. We validate the structured response, convert units and check the rule against 14 recorded attempts. A hundred milliseconds lets two failures through. Half a second matches all 14 labels.

That answer changes what the robot learns. In the browser, MuJoCo simulates 28 possible opening commands under 12 variations each. We select the command that earns the most, then measure 48 new trials with a separate floor contact sensor and a check of the cube’s entire footprint.

Every visitor can run the experiment with saved Gemini Nano answers. Compatible Chrome desktops can run new prompts and inspect private video locally. We publish the inputs and responses from our 24-clip human-label study, including mistakes. The repository also implements a three-stage Gemini video and log analysis using Google’s official GenAI SDK. That separate cloud service remains off on the public site because the project requires paid access.

## Evaluation summary

The on-device video study used 24 real RoboReward tasks. The final frame and a sequence of four frames agreed in 16 cases. Ten decisions matched the human-verified label. Six completed tasks were wrongly rejected and eight cases went to review. The two views accepted only one task.

Separately, on 2,807 other benchmark items, Gemini 3 Pro Preview and Flash Preview predictions published by Stanford HELM agreed on success 798 times. Exactly 399 of those calls were wrong. The dataset is heavily weighted toward failures. These numbers describe a specific benchmark. [Protocol and errors](../eval/README.md) · [Timing experiment](experiment.md)

## Disclosures

Built for this hackathon starting 31 December 2026 UTC with OpenAI Codex assistance. The public app requires no account. Fresh on-device inference needs compatible Chrome hardware and may require a model download. The public site has no paid Gemini Developer API endpoint. The lab learns one release time along a fixed path in simulation. The film uses original Blender renders, real RoboReward excerpts, captured app interactions and a synthetic Kokoro voice. [All software, services and data credits](third-party.md)
