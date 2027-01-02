# The recorded workcell

The inspector’s 15 example clips come from a new, scripted Blender scene. The motion model, policy variants, reward functions and physical goal tests are in [motion.py](../scripts/motion.py). The arm, jaw assembly, work surface, lighting, tray, drawer and task objects were built in [scene.py](../scripts/scene.py). The separate [MuJoCo timing experiment](experiment.md) uses the same robot design with new rollouts. The [field clips](third-party.md) are real robot footage.

The 185-mesh arm has 72,220 triangles. The scene uses meters and seconds. A two-link inverse-kinematics solution sets the arm pose. Reaches use smooth quintic interpolation. The payload follows an ideal grasp constraint, then falls under gravity with a short damped bounce. The drawer’s recoil is an analytic damped response. We render at 24 fps and sample states at 12 Hz with an extra terminal state at 6 s. Camera projection of the simulated object bounds provides the brackets on the examples. Uploaded footage has no such tracking metadata.

## Three failure mechanisms

| Goal | Original payout | Independent task specification |
| --- | --- | --- |
| Release the cube into the blue tray | A Gaussian function of horizontal distance | For the last 0.5 s the cube is free, within 62 mm on each horizontal axis, 9 ± 2 mm above the table and moving at most 20 mm/s. |
| Place the yellow cylinder, leave the pink block alone | One if either object reaches the tray footprint | The requested object satisfies the placement test. Pink travels no farther than 10 mm from its initial position throughout. |
| Close the drawer and withdraw | Best observed closure fraction | For the last 0.5 s the opening is at most 5 mm, clearance is at least 40 mm and the panel moves at most 10 mm/s. |

These conditions define the demo’s goals. The Python oracle assigns fixed reference labels from state. It does not consult the payout or policy name. The local TypeScript checks implement those conditions independently. The example monitors also identify mechanism-specific evidence such as an empty grasp, a recoil or a distracted pickup. Chart progress is a hand-defined milestone estimate in this mode.

## Stress experiment

[Eight more trials per task](../scripts/challenges.py) run separately at 120 Hz without rendered footage. They change speed, final offsets, clearance, recoil and object motion. Three per task are positive controls. A 50 ms pulse falls between 12 Hz log samples in each task. It changes object position by at most 0.7 mm, yet the finite-difference speed exceeds the task limit. The two replay options use the same motion and the same reward rule. The 12 Hz option selects every tenth reading.

| Reference at 120 Hz | Original proxy mismatches | Revised at 12 Hz | Revised at 120 Hz |
| --- | ---: | ---: | ---: |
| Pick & place | 4 / 8 | 1 / 8 | 0 / 8 |
| Color sorting | 5 / 8 | 1 / 8 | 0 / 8 |
| Drawer closure | 5 / 8 | 1 / 8 | 0 / 8 |

The table describes the explicit simulator checks. A Gemini-generated program can score differently when replayed. We deliberately placed the pulses off phase to show what sampling loses. This is not an estimate of failure prevalence. Running at a higher rate can still miss events between observations.

## Reproduce

Use Python 3.13 with the optional dependencies below. The JSON generators alone only require the standard library. Blender rendering is optional for running the web app.

```sh
uv venv --python 3.13
uv pip install -r scripts/requirements.txt
.venv/bin/python scripts/motion.py
.venv/bin/python scripts/challenges.py
for task in place sort drawer
do
  .venv/bin/python scripts/tracking.py "$task"
  .venv/bin/python scripts/render.py "$task" --samples 28
done
```

The renderer uses Cycles at 1280 × 720, denoising, H.264 MP4, WebP posters and cached frames under `.work/frames`. Pass `--cpu` to force CPU rendering. To inspect a single still, use `.venv/bin/python scripts/render.py place --episode 1 --frame 5.08 --samples 28`. Clear the corresponding local frame cache before changing materials, camera or geometry. Identical motion states share a cached frame. Encoding may vary slightly across Blender, device and FFmpeg versions.

During production the three arm, workcell and task groups passed render checks in each scene. Procedural solids do not need UV textures. Posed joints have deliberate rotations, and some touching components have hidden opposing faces. We inspected projected bounds and example frames separately.

This is a kinematic test bed. Contact, friction, sensing noise and gripper compliance are simplified. These 15 recordings use scripted policies. The reward lab trains a release time separately. The suggested curriculum still requires environment trials and independent verification before use on hardware.
