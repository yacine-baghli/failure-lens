# Failure Lens

[Run the experiment](https://yacine-baghli.github.io/failure-lens/) · [Try the repair challenge](https://yacine-baghli.github.io/failure-lens/#repair) · [Give the robot another move](https://yacine-baghli.github.io/failure-lens/#repair/72/lower) · [Watch the 119-second film](https://yacine-baghli.github.io/failure-lens/#demo) · [Download subtitled MP4](https://yacine-baghli.github.io/failure-lens/demo.mp4) · [Shot list](demo.md) · [Cover](cover.jpg) · [Source](https://github.com/yacine-baghli/failure-lens) · [Human-label study](https://yacine-baghli.github.io/failure-lens/#evaluation)

## Pitch

The robot scored 100%. It never let go. Failure Lens lets you find the reward loophole, rewrite the test with Gemini and retrain the robot in your browser.

## Project description

In 48 trips across a workbench, a robot earns a perfect score every time. It puts the cube down zero times. Its reward only measures horizontal distance to the tray.

Try fixing that. Require the robot to open its hand and it learns to wait until the last instant. Look closely when the clock hits zero. The cube is still falling.

Failure Lens is a workbench for people who train robots. Run two controllers side by side, inspect a missed release and test a better definition of success. Change the motor delay and retrain. In the simulator, adding 180 milliseconds drops successful placements from 48 to 16. The retrained controller opens earlier and passes 48 fresh tests.

Then try to break your own fix. With Gemini’s help, write a rule that catches all 191 paid failures across 672 simulated attempts while keeping every placement. Now let the gripper move down. The robot finds a better score by holding the cube two millimeters above the floor. Require it to let go and all 48 placements come back.

The same tools work on recorded attempts. Upload a log, mark the moment a failure starts, compare payouts with outcomes and take home a Python test. Two real wrist videos show why a human still needs to check the judge. Both received perfect grades from two published models. Only one task was complete.

Imagine a robot delivering a cup to someone who can’t reach for it. A cup still in the gripper is no help. Failure Lens lets a robotics team catch that mistake before spending more time on hardware training the robot to repeat it.

## How we use Gemini

We showed Gemini Nano the same unmarked image of an open gripper five times. Four times it said the jaws were closed. You can inspect every answer beside the original frame.

Then we asked it to translate a written goal into a reward we could test. Using Chrome’s Prompt API, Gemini extracts the release requirement, allowed position, height range, speed limit and time at rest. We validate the structured response, convert units and check the rule against 14 recorded attempts. A hundred milliseconds lets two failures through. Half a second matches all 14 labels.

That answer changes what the robot learns. In the browser, MuJoCo simulates 28 possible opening commands under 12 variations each. We select the command that earns the most, then measure 48 new trials with a separate floor contact sensor and a check of the cube’s entire footprint.

In the repair challenge, Gemini sees a labeled miss and a successful placement, then chooses one extra test. In the first recorded run with sensor logs, its height check cuts paid failures from 191 to 11. Its next idea fails. We tell it both cubes passed the position check. It switches to speed, catching all eleven and keeping every placement.

Give the robot one more move and that fix breaks. Gemini gets a new case, a closed grip two millimeters above the tray. The simulator tests its answer on 96 attempts.

Every visitor can train with saved replies. Compatible Chrome desktops can run fresh prompts and inspect private video locally. We publish the full set of responses, including mistakes. The repository also implements video and log analysis using Google’s official GenAI SDK. That cloud service remains off on the public site because the project requires paid access.

## Evaluation summary

Gemini’s suggested test separated the failed trial from the success in 17 of 25 image-only requests and 20 of 25 with sensor logs. We repeated the same five simulation cases. Only one of the five runs with logs solved the entire challenge without a second request. After feedback, the model corrected 5 of 13 rejected answers across both conditions. [Cases and replies](../eval/repair.md)

In a separate experiment, six of 22 successful rules failed when given a new motion. On the same lowered-grip pair, three of ten initial replies worked and six of seven rejections were corrected after feedback. [Follow-up results](../eval/repair.md#one-more-motion)

The on-device video study used 24 real RoboReward tasks. The final frame and a sequence of four frames agreed in 16 cases. Ten decisions matched the human-verified label. Six completed tasks were wrongly rejected and eight cases went to review. The two views accepted only one task.

Separately, on 2,807 other benchmark items, Gemini 3 Pro Preview and Flash Preview predictions published by Stanford HELM agreed on success 798 times. Exactly 399 of those calls were wrong. The dataset is heavily weighted toward failures. These numbers describe a specific benchmark. [Protocol and errors](../eval/README.md) · [Timing experiment](experiment.md)

## Disclosures

Built for this hackathon starting 31 December 2026 UTC with OpenAI Codex assistance. The public app requires no account. Fresh on-device inference needs compatible Chrome hardware and may require a model download. The public site has no paid Gemini Developer API endpoint. The lab fits one release time along a fixed path in simulation. The follow-up adds 102 closed-grip depths. The opening handoff is an original Blender illustration. The film also uses renders of our simulation, real RoboReward excerpts, captured app interactions and a synthetic Kokoro voice. [All software, services and data credits](third-party.md)
