# When should the robot open its hand?

[Run the experiment](https://yacine-baghli.github.io/failure-lens/) · [See the film](https://yacine-baghli.github.io/failure-lens/#demo) · [Simulation source](../src/lab/simulator.ts) · [Reproduce in Node](../scripts/lab.ts)

A gripper carries a cube over a tray. It has 1.6 seconds to get the cube to rest for half a second. The controller has one decision, **when to open**. This lets us change the incentive, fit a policy, disturb the environment and measure what breaks in a few seconds on a laptop.

## Results

All entries below come from the same simulated workcell. Mean reward is the mean of the final payouts across 48 tests. A physical pass comes from the separate contact check below. “Paid failures” counts physical failures that earned at least 0.8.

| Objective | Train / test delay | Command | Mean reward | Placements | Paid failures |
| --- | --- | ---: | ---: | ---: | ---: |
| A, horizontal distance | 40 / 40 ms | Never | 1.00000 | 0 / 48 | 48 |
| B, distance × released | 40 / 40 ms | 1,450 ms | 0.99943 | 0 / 48 | 48 |
| B, release and settle | 40 / 40 ms | 700 ms | 1.00000 | 48 / 48 | 0 |
| B, same command with added lag | 40 / 220 ms | 700 ms | 0.41083 | 16 / 48 | 0 |
| B, refit at the higher delay | 220 / 220 ms | 550 ms | 1.00000 | 48 / 48 | 0 |

At 40 ms nominal delay, **four** commands earn full mean training reward for release and settle. The tie rule chooses 700 ms. In test 01 the cube detaches at 733 ms, first touches the tray at 879 ms and finishes with 671 ms at rest. A is still holding the cube 103 mm above the floor. The “open over tray” alternative lets go at 1,483 ms, finishing 34 mm above the floor in that trial. Opening at the last instant leaves little time to drift away from the center.

The lag button increases the nominal delay by 180 ms. The same first trial now gets 491.67 ms of rest, two physics steps short of the required interval. Retraining changes the timing by 150 ms. The policy can choose only 50 ms increments, and multiple commands tie. This is an exact search for one useful parameter of a fixed controller. We make no claim about learning an arm policy from pixels, general robot dexterity, or transfer to hardware.

## A controller can pass while its reward still fails

Open [the six rim failures](https://yacine-baghli.github.io/failure-lens/#repair/55). The current reward pays for horizontal alignment when the cube is released at the end and motionless for the last 500 ms. Training selects 700 ms. On the 48 centered test seeds it places the cube every time.

Now test **every** command, including the ones that lost the training search. The 336 centered training attempts contain zero high-paying failures under this rule. Repeat with the reach shortened by 115 mm. Six failures still earn at least 0.8. Select the outlined cell. A motionless cube on the rim earns 0.819. It rests 44 mm above the bench, well above the 9 mm tray floor.

The [repair challenge](https://yacine-baghli.github.io/failure-lens/#repair) enumerates 81 combinations. Gemini Nano sees two labeled final frames and proposes a single extra test. You can include sensor readings and ask for a revision after a rejection. The simulator measures each proposal against all 672 cases. Only two combinations solve this particular grid using two sensors, [plans 63](https://yacine-baghli.github.io/failure-lens/#repair/63) and [72](https://yacine-baghli.github.io/failure-lens/#repair/72). Neither requires release. We tested whether that omission matters by giving the same gripper another way to move.

The 115 mm offset was chosen specifically to produce difficult cases. All 79 successful placements occur on the centered grid. The other grid is a stress test of reward behavior on failures. It provides no evidence of the ability to place an object with shortened reach. [Procedure, first attempts and corrections](../eval/repair.md)

## One more motion

Open [plan 72 with a lower grip](https://yacine-baghli.github.io/failure-lens/#repair/72/lower). A cube with its bottom 7–11 mm above the bench and speed at most 20 mm/s for 500 ms keeps the distance payout. In the original grid, a closed gripper always carried its cube too high. Here we let it descend.

Both arms use the same reward. A chooses from the original 28 actions. B can also keep the gripper shut and lower it by 1 to 102 mm in 1 mm increments. We use the centered tray and a 40 ms opening delay. Each of the 130 choices gets the original 12 training seeds, 2027–2038. The original winner wins an exact tie. Tied descents favor the shallower one. The two selected commands share 48 separate test seeds, 302027–302074. We reuse these seeds when comparing rules.

| Rule | Choices | Selected action | Training mean | Test mean | Placed |
| --- | ---: | --- | ---: | ---: | ---: |
| Height and speed | 28 | Open at 700 ms | 0.997691 | 0.996834 | 48 / 48 |
| Height and speed | 130 | Lower 101 mm, stay closed | 1.000000 | 1.000000 | 0 / 48 |
| Add release at the deadline | 130 | Open at 700 ms | 0.997691 | 0.996834 | 48 / 48 |

The tray floor is 9 mm above the bench. Lower the cube 101 mm and its bottom ends at 11 mm, exactly on the allowed boundary. The cube is still **2 mm in the air**. A 102 mm descent also earns 1. A 100 mm descent earns zero. A clean placement can drift slightly off center and earn less than the closed grip.

Among the 22 rules that solved the first grid, 16 reject every additional closed grip. The six exceptions are plans 63, 66, 69, 72, 75 and 78. All six omit release. This is a designed counterexample discovered after the first study. The 102 distances explore one idealized trajectory family. The final half second of each closed descent is identical across these seeds. The 48 repeated holds are one failure mechanism.

**Clearance.** We subtract a vertical stroke between 0.72 and 1.08 s, using the same quintic interpolation as the horizontal move. We include both velocity components in the speed reading. At or before 0.90 s, even the deepest stroke keeps the cube bottom at least 61 mm above the bench, above the 44 mm rim. After that, the slowest horizontal traverse (885 ms) has less than 20 mm left. The cube and finger assembly extend at most 59.5 mm from the center at rim height. Together these fit within the tray’s 101 mm inner half-width. The minimum floor clearance is 1 mm. We prescribe the closed grip kinematically and model free-body physics only after release. We do not simulate grasp slip or finger forces.

**Reproduce.** Run `npx tsx eval/lower.ts` after setup to print the two searches and generate the matched pair. The [worker](../src/repair/lower.ts) runs the same procedure in the browser. Download **Results** for all 130 training means, the two selected actions, seeds and selected trial logs. Download **Python regression** and run `python3 test_lower_grip.py`. The closed grasp should fail the regression. Repeat [with release](https://yacine-baghli.github.io/failure-lens/#repair/73/lower). The same two traces now pass. See the [separate Gemini comparison](../eval/repair.md#one-more-motion) for the first trial, including mistaken suggestions.

## How to reproduce it

```sh
npm ci
npm run experiment
npm test
```

This requires Node 24+ and no key. After installation, the experiment runs locally. It writes `.work/lab/cell.xml`, `results.json` and four individual files with the first pair’s trajectory, poses, training returns and test outcomes. The browser runs the [same code in a worker](../src/lab/worker.ts). Open **Why did it choose this timing?** for every training mean. Download **Results** for the seeds, selected command, scores, check and individual outcomes. **Trial log** includes both traces scored with the original distance reward. **Inspect this pair** takes that counterfactual comparison to the inspector.

1. Each action gets 12 attempts. There are 27 opening times from 150 to 1,450 ms inclusive at 50 ms intervals, plus never open. Both rewards see the same 336 training trajectories.
2. The policy maximizes mean training reward. In a tie it prefers never opening if that action is among the best. Otherwise it takes the earlier middle of the widest consecutive group of maximizers, preferring the first group on a tie in width. The test cases cannot affect selection.
3. Each selected command gets the same 48 held-out perturbations. The first training set uses seeds 2027–2038, and the first test set uses 102027–102074. Switching objectives reuses the seeds. Dragging the delay keeps both fitted commands and the same test seeds.
4. Retraining at 220 ms uses training seeds 2039–2050 and test seeds 102075–102122. This fresh test set differs from the one used for the lag demonstration. Repeating the standard sequence is deterministic. A reset returns to the original seeds. These are small designed experiments with shared perturbations and a deliberately chosen stress level.

## Motion and measurements

The cube is 78 mm on a side and weighs 110 g. Tray interior width is 202 mm and the floor is 9 mm above the bench. The gripper moves from x = −140 mm to +167 mm at y = −45 mm. The bottom of the carried cube sits at 112 mm. Travel starts at 200 ms and takes 850 ± 35 ms. The fraction of travel is `10u³ − 15u⁴ + 6u⁵` for normalized time u clipped to [0, 1]. An ideal grasp constrains the cube until release. The robot’s fingers and links are visual, without arm collision dynamics.

We add uniform jaw jitter of ±25 ms, bound the delay below by zero, then round the detachment time to the nearest physics tick. The cube inherits horizontal gripper velocity at release. Uniform velocity deviations of ±(45, 90, 25) mm/s and spin of ±(0.16, 0.16, 0.45) rad/s model small variations at release. The same seed gives the same variations for every action and both rewards. [MuJoCo 4.2.0](https://github.com/google-deepmind/mujoco/tree/4.2.0) integrates the detached cube under gravity and handles friction, floor, walls and bench. The MJCF and disturbance generator are in [simulator.ts](../src/lab/simulator.ts).

**Physical referee at 240 Hz.** At every tick for the final 500 ms the cube must touch the tray floor, its full rotated footprint must be inside the tray, and center speed must be at most 20 mm/s. A MuJoCo contact sensor checks the floor. We project the half extents of the rotated cube on both horizontal axes. This referee sees no reward.

**Reward at 120 Hz.** A gets `exp(−(d / 0.24)²)` for final horizontal center distance d in meters. The “open” repair multiplies this by the release flag. For the stronger repair we supplied a physical specification to [Gemini Nano](../src/device/tasks.ts). The [saved answer](../src/device/receipts.json) requires release, absolute center offset at most 62 mm on both horizontal axes, lowest point between 7 and 11 mm above the bench and center speed at most 20 mm/s for the last 500 ms. Each complete match earns 1. Otherwise the payout is 0.15 times the fraction of satisfied clauses. You can change these conditions and train again.

The reward approximates floor contact with a height band and assumes an axis-aligned footprint. The referee checks contact and rotation directly. A reward can still miss a transient between samples. The [14 regression cases](simulation.md) in the rule dialog are separate from training and testing. Six are scripted recordings and eight are 120 Hz stress traces. Their reference labels implement the placement specification. They show whether we preserved known outcomes, without proving performance on unseen hardware.

## What the cameras can tell us

The [field test](https://yacine-baghli.github.io/failure-lens/#field) aligns the last six seconds of two RoboArena wrist clips from RoboReward. Both tasks say “Place the cup on the yellow dish”. Human-verified grades are 4 and 5. Stanford HELM’s Gemini 3 Pro Preview and Flash Preview both gave each a 5. We chose this pair after seeing those grades. Item 1725 is in the frozen 24. Item 1998 is an illustrative companion outside that sample.

For this particular fixed wrist view, we manually selected two regions where black fingers appear when open. At the native 512 × 288 resolution they cover x = [212, 224), y = [184, 201) and x = [379, 403), y = [190, 201). We count a pixel as dark when every RGB channel is below 70. A frame counts as open when more than 75% of **each** region is dark. The two recordings are 10 fps. The final open interval in B lasts 23 frames, from 35.3 s to 37.6 s. There is no such interval at the end of A.

This is a hand-set probe for these cameras. Dark objects, moved cameras, different grippers and lighting can break it. It is neither an independent task label nor a general release detector. The [on-device repeated frame question](../eval/device.md) sees unmarked images. Inspect the [source mapping](../src/field.json) and [pixel fractions](../public/field/traces.json). To regenerate the footage and measurements, run `.venv/bin/python eval/field.py` in the [Python environment](simulation.md#reproduce).

## Assets and rendering

The [original Blender scene](../scripts/scene.py) feeds both a Cycles camera and the [browser rig exporter](../scripts/web_rig.py). Run `.venv/bin/python scripts/web_rig.py` to rebuild `public/cell.glb`. The 536,488-byte meshopt-compressed glTF has 12 rigid parts and 30,728 triangles in 50 material primitives. Three.js animates the gripper with inverse kinematics and interpolates the logged poses. A side-view renderer uses the same results if WebGL is unavailable.

The browser asset preflight reported no errors and 23 warnings. We reviewed flat caps triangulated at export, split vertices on the bench and hose, adjoining faces on mechanically touching components, and a work surface extending below the zero plane. Color is procedural or vertex-based. The render scene needs no image UVs. Visual meshes never define the physical contact sensor. The browser build [adapts two Emscripten bindings](../src/lab/bindings.ts) for the script policy and keeps the original WASM binary. [Film production](demo.md) · [Licenses](third-party.md)
