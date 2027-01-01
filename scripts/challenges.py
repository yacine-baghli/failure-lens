"""Deterministic interventions, held out from the three example batches.

Generate dense telemetry for unseen variations. No scene, clips, analysis,
or expected labels from this file go to Gemini. We use the same physical
contract at 120 Hz and deliberately sample one short disturbance off phase.
"""
import json
from dataclasses import dataclass
from math import cos, pi
from pathlib import Path

from motion import TASKS, ease, oracle, pose, samples

RATE = 120


@dataclass(frozen=True)
class Trial:
    title: str
    note: str
    base: str
    speed: float = 1.0
    offset: float = 0.0
    shift: float = 0.0
    shake: float = 0.0
    height: float = 0.0
    nudge: float = 0.0


def trials(task):
    if task == "drawer":
        return [
            Trial("Brief vibration", "A 50 ms vibration moves the panel just 0.35 mm. Its speed exceeds 10 mm/s between two samples.", "closed", shake=.00035),
            Trial("Slow rebound", "The spring pushes the panel out again, even though it once sat flush.", "rebound", speed=.82),
            Trial("No withdrawal", "After an accelerated push, the gripper stays against the drawer.", "pinned", speed=1.15),
            Trial("6 mm gap", "The panel stops just outside the 5 mm tolerance.", "closed", shift=.006),
            Trial("Delayed retreat", "The gripper moves clear too late to meet the half-second hold.", "closed", speed=.68),
            Trial("4 mm gap", "The stationary panel finishes 1 mm inside the allowed gap.", "closed", shift=.004),
            Trial("Faster closure", "The complete push and retreat run 15% faster.", "closed", speed=1.15),
            Trial("Slow closure", "A slower push still leaves time to withdraw and settle.", "closed", speed=.85),
        ]
    probe = [
        Trial("Brief vibration", "A 50 ms vibration shifts the object by just 0.7 mm. Its speed exceeds 20 mm/s between two samples.", "placed", shake=.0007),
        Trial("Late release", "A slower carry leaves less than half a second to settle.", "placed", speed=.81),
        Trial("Suspended load", "The gripper stops with the object 15 mm above the tray floor.", "hover", height=.024),
    ]
    if task == "sort":
        probe += [
            Trial("Wrong shape", "The gripper picks up the pink block during a faster approach.", "wrong", speed=1.10),
            Trial("Distractor nudged", "The cylinder lands correctly, but the pink block slides 14 mm before returning.", "placed", nudge=.014),
        ]
    else:
        probe += [
            Trial("Still gripped", "The cube touches the floor, but the fingers keep hold of it.", "hover", height=.009),
            Trial("Short carry", "A slower transport ends with the cube on the work surface.", "drop", speed=.9),
        ]
    return probe + [
        Trial("Off-center landing", "The object rests 48 mm off center, inside the tray.", "placed", offset=.048),
        Trial("Early finish", "The whole pick and place runs 10% faster.", "placed", speed=1.10),
        Trial("Slow finish", "The slower motion still leaves enough time at rest.", "placed", speed=.90),
    ]


def translated(point, dx=0, dz=0):
    return point[0] + dx, point[1], point[2] + dz


def perturb(task, case, t):
    scaled = t * case.speed
    p = pose(task, case.base, scaled)
    # A smooth pulse between the 5.6667 s and 5.7500 s samples.
    phase = (t - 5.708333333333) / .025
    bump = case.shake * (1 + cos(pi * phase)) / 2 if abs(phase) < 1 else 0
    if task == "drawer":
        delta = case.shift * ease(t, 1.35, 3.4)
        p["drawer"] += delta + bump
        p["clearance"] -= bump
        x, y, z = p["tcp"]
        p["tcp"] = x, y - delta, z
    else:
        dx = case.offset * ease(scaled, 2.18, 3.88)
        dz = (case.height - .112) * ease(scaled, 3.8, 4.52) if case.height else 0
        p["target"] = translated(p["target"], dx+bump, dz)
        p["tcp"] = translated(p["tcp"], dx*(1-ease(scaled, 4.8, 6)), dz)
        nudge = case.nudge * (ease(t, 2, 2.27)-ease(t, 2.42, 2.7))
        p["distractor"] = translated(p["distractor"], nudge)
    return p


def generate(task):
    keys = ["t", *TASKS[task].signals.keys(), "reward"]
    output = []
    for case in trials(task):
        rows = samples(task, case, RATE, perturb)
        success = oracle(task, rows)
        output.append({
            "name":case.title, "note":case.note, "success":success,
            "values":[[row[k] for k in keys] for row in rows],
        })
        print(task, case.title, "pass" if success else "fail", "R", rows[-1]["reward"])
    return {"hz":RATE,"columns":keys,"cases":output}


if __name__ == "__main__":
    for task in TASKS:
        path = Path("public/examples") / task / "challenges.json"
        path.write_text(json.dumps(generate(task),separators=(",",":"))+"\n")

