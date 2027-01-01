# Failure Lens

[Public interactive replay](https://yacine-baghli.github.io/failure-lens/) · [Video demo](https://yacine-baghli.github.io/failure-lens/#demo) · [Shot list](demo.md) · [Video cover](cover.jpg) · [Source code](https://github.com/yacine-baghli/failure-lens) · [Evaluation](https://yacine-baghli.github.io/failure-lens/#evaluation)

## Pitch

The robot scored 100%. It never let go. Failure Lens finds where policies break, tests reward fixes and turns failures into training tasks.

## Project description

A robot can earn a perfect score for holding a cube in midair. If the reward only measures horizontal distance to the tray, the training loop will reinforce that mistake. A team looking at average reward might run thousands more attempts before realizing why the robot fails on hardware.

Failure Lens helps robot-learning researchers, simulation engineers and people building agents inspect batches of attempts. Select a failure mode to jump to the first visible mistake, compare the payout with the outcome, and replay a proposed reward on every trace. Each failure mode becomes a concrete training exercise with adjustable difficulty and a Python success test.

The first demo exposes a missing release. Two more show the wrong object getting credit and a drawer reopening after the policy earns its reward. A stress test shows why even a sensible fix can fail when sensors sample too slowly.

The aim is to help teams spend less time and compute repeating the wrong trials, find unsafe shortcuts before deploying on hardware, and build a record of what the policy actually achieved. Failure Lens supports human review. Training gains and real-world safety still need to be measured.

## How we use Gemini

Failure Lens uses Gemini Helium through Google’s official JavaScript GenAI SDK. The server makes three structured requests for each live analysis. The first receives robot video frames, trajectory measurements, or both. It identifies the goal, estimates progress over time and marks specific breakdowns, including errors the robot recovers from. When telemetry is missing, it defines visible conditions such as whether a gripper has released an object.

A second request starts from the final state and checks completion independently of the first answer. We withhold the logged reward, reward code and success labels from both inspections. Split or borderline judgments go to review. A supplied human or simulator label takes priority.

Only the third request sees the reward. Gemini groups incidents by mechanism, proposes training variations and writes checks over the available measurements. We validate each program, replay it on every attempt and translate it to portable Python. Generated instructions never execute on the server.

We built the app with OpenAI Codex assistance. The clips and telemetry come from our original Blender simulation. Kokoro narrates the demo. The public replay uses explicit simulation checks while the deployment awaits paid Gemini access. Our human-label baseline uses published Stanford HELM predictions and RoboRewardBench labels. It does not measure the live Helium pipeline. The repository lists the software, APIs and data sources.

## Evaluation summary

On a frozen set of 24 human-verified robot tasks, the consensus rule applied to published Gemini 3 Pro and Flash Preview grades agreed with 19 of 22 decisions. Two went to review. Both false successes were near misses. On the other 2,807 benchmark items the rule agreed on 1,719 of 2,157 decisions, deferred 650, and incorrectly accepted 399 of 798 predicted successes. These numbers describe the external benchmark.

In 24 separate scripted stress trials, the original rewards disagreed with the simulator 14 times. The revised checks missed three brief disturbances at 12 Hz and caught all three at 120 Hz. These are separate experiments. [Protocol and individual errors](../eval/README.md) · [Simulation design](simulation.md)

## Disclosures

We wrote the project’s core code for this hackathon starting 31 December 2026 UTC. The code uses no third-party application template. The public build does not require sign-in or payment. It currently supports bundled simulations and private local trajectory analysis. A public server authorized for Gemini video inference is still required for the live API portion of the entry. [All third-party materials and services](third-party.md)
