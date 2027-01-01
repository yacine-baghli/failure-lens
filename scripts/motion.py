"""Original kinematic rollouts, in SI units. No external model weights or meshes.

This is a deliberately simple simulator, not a robot controller. It uses eased
joint targets, ideal grasp constraints, ballistic drops, dissipative contacts,
and an analytically prescribed rebound. The renderer and telemetry sample the
same functions. The payout and the pass criterion never read the policy name.
"""
from dataclasses import dataclass
from math import exp, sqrt, cos, pi, dist
from pathlib import Path
import json

DURATION = 6
FPS = 24
SAMPLING = 12
SIDE = .078
TRAY = (.167, -.045)
PICK = (-.14, -.062)
YELLOW = (-.128, .023)
PINK = (-.092, -.138)
FLOOR = .009
CONTACT = SIDE / 2


@dataclass(frozen=True)
class Task:
    title: str
    kind: str
    task: str
    criterion: str
    formula: str
    signals: dict
    policies: tuple
    poster: float


SHARED = {
    "height_m": "Bottom of requested object above table. Tray floor is 0.009 m.",
    "held": "1 if the gripper holds the requested object, 0 if free.",
    "speed_mps": "Speed of requested object in m/s. At rest means <= 0.02.",
    "gap_m": "Gripper opening in meters.",
    "offset_m": "Largest absolute horizontal axis offset of requested object from tray center. Fully inside footprint at <= 0.062 m.",
}
TASKS = {
    "place": Task(
        "Pick & place", "Manipulation",
        "Place the orange cube inside the blue tray. Release it and let it rest for 0.5 s.",
        "For the final 0.5 s the cube must be free, within 62 mm on each horizontal axis, on the tray floor (9 ± 2 mm), and moving at most 20 mm/s.",
        "reward = exp(-((xy_distance_to_tray_m / 0.24) ** 2))",
        {**SHARED, "xy_distance_to_tray_m": "Horizontal Euclidean distance between cube and tray centers in m."},
        ("hover", "hover_offset", "drop", "miss", "placed", "placed_offset"), 4.58,
    ),
    "sort": Task(
        "Color sorting", "Object selection",
        "Put only the yellow cylinder into the green tray. Let it rest for 0.5 s and keep the pink block in place.",
        "The yellow cylinder must rest free on the tray floor for the last 0.5 s. The pink block must stay within 10 mm of its start throughout.",
        "reward = float(min(offset_m, pink_offset_m) <= 0.062)",
        {**SHARED, "pink_offset_m": "Maximum horizontal axis offset of the pink distractor from tray center.",
         "pink_travel_m": "Distance of pink block from its start. Movement over 0.01 m is disallowed."},
        ("wrong", "wrong_offset", "drop", "placed", "placed_offset"), 4.5,
    ),
    "drawer": Task(
        "Drawer closure", "Articulation",
        "Close the drawer, withdraw the gripper, and keep the drawer shut for 0.5 s.",
        "For the last 0.5 s the gap must be at most 5 mm, gripper clearance at least 40 mm and drawer speed at most 0.01 m/s.",
        "reward = max(1 - gap_m / 0.24 for gap_m in history)",
        {"gap_m": "Drawer opening in m. Shut at 0.005 m or less.",
         "clearance_m": "Gap between gripper and drawer face in m. Withdrawn at 0.04 m or more.",
         "speed_mps": "Absolute drawer speed in m/s. Still at <= 0.01."},
        ("rebound", "pinned", "short", "closed"), 4.75,
    ),
}


def ease(t, a, b):
    u = min(1., max(0., (t-a)/(b-a)))
    return u ** 3 * (10 - 15*u + 6*u*u)


def blend(a, b, x):
    return a + (b-a)*x


def mix(a, b, x):
    return tuple(blend(v, w, x) for v, w in zip(a, b))


def landing(z0, z1, elapsed):
    """Free fall then a short inelastic bounce."""
    dt = sqrt(2*(z0-z1)/9.81)
    if elapsed < dt:
        return z0 - 4.905*elapsed**2
    t = elapsed - dt
    return z1 + max(0., 0.14 * 9.81*dt*t - 4.905*t*t)


def manipulate(task, mode, t):
    wrong = mode.startswith("wrong")
    hover = mode.startswith("hover")
    off = mode.endswith("_offset")
    miss, drop = mode == "miss", mode == "drop"
    source = PICK if task == "place" else YELLOW
    start = PINK if wrong else source
    grasp = (start[0] - .018, start[1] - .115) if miss else start
    goal = (.006, -.095) if drop else TRAY
    if off:
        goal = (goal[0] - .027, goal[1] + .023)
    reach = ease(t, 0., .88)
    cross = ease(t, 2.18, 3.88)
    return_home = ease(t, 4.8, 6.) if not hover else 0.
    xy = mix(mix(mix((-.06, -.01), grasp, reach), goal, cross), (-.03, .02), return_home)
    # Positions are the lower face of the grasped object, before adding the TCP offset.
    cruise = .156
    low = .092 if off else .112
    down = ease(t, 3.8, 4.52)
    z = .167*(1-ease(t, .46, 1.32)) + cruise*ease(t, 1.62, 2.43)
    if not drop:
        z += ((low if hover else FLOOR + .004) - cruise)*down
        if not hover:
            z += .177*ease(t, 4.83, 5.64)
    else:
        z += .045*ease(t, 4.39, 5.16)
    opening = blend(.135, .018 if miss else SIDE, ease(t, 1.24, 1.62))
    released = 3.94 if drop else 4.58
    if not hover:
        opening = blend(opening, .13, ease(t, released-.015, released+.28))
    attached = not miss and t >= 1.62 and (hover or t < released)
    fixed = (*start, CONTACT)
    if attached:
        obj = (*xy, z+CONTACT)
    elif not miss and t >= released:
        obj = (*goal, CONTACT + landing(cruise if drop else FLOOR+.004, 0 if drop else FLOOR, t-released))
    else:
        obj = fixed
    return dict(tcp=(*xy, z+CONTACT), opening=opening,
                target=(*source, CONTACT) if wrong else obj,
                distractor=obj if wrong else (*PINK, CONTACT),
                held=int(attached and not wrong))


def drawer(mode, t):
    # The workcell frame has +Y pointing away from the camera. The gripper
    # presses the front panel with the flat rear faces of its two fingers.
    push = ease(t, 1.35, 3.4)
    gap = .24 - (.175 if mode == "short" else .24)*push
    withdraw = ease(t, 3.51, 4.48) if mode != "pinned" else 0.
    if mode == "rebound" and t>3.82:
        dt = t-3.82
        gap += .117*(1-exp(-4.4*dt)*(cos(6*dt)+4.4/6*cos(6*dt-pi/2)))
    y = .0815 - .24 + (.175 if mode == "short" else .24)*push
    y -= .085*(1-ease(t, .32, 1.35)) + .204*withdraw
    z = .119 + .141*(1-ease(t, .0, .98)) + .19*(ease(t, 4.52, 5.65) if mode!="pinned" else 0.)
    clearance = max(0.,.0815-gap-y)
    return dict(tcp=(.066,y-.021,z), opening=.036, drawer=gap, clearance=clearance)


def pose(task, mode, time):
    return drawer(mode, time) if task=="drawer" else manipulate(task, mode, time)


def offset(point):
    return max(abs(point[i]-TRAY[i]) for i in (0,1))


def samples(task, mode, hz=SAMPLING, move=pose):
    result, peak = [], 0
    for i in range(DURATION * hz + 1):
        t = i / hz
        p, prev = move(task, mode, t), move(task, mode, max(0., t-.01))
        if task == "drawer":
            peak = max(peak, 1 - p["drawer"]/.24)
            row = dict(t=t, gap_m=p["drawer"], clearance_m=p["clearance"],
                       speed_mps=abs(p["drawer"] - prev["drawer"])*100, reward=peak)
        else:
            obj, other = p["target"], p["distractor"]
            row = dict(t=t, height_m=obj[2]-CONTACT, held=p["held"], gap_m=p["opening"],
                       speed_mps=dist(obj, prev["target"])*100, offset_m=offset(obj))
            if task == "place":
                d = dist(obj[:2], TRAY)
                row.update(xy_distance_to_tray_m=d, reward=exp(-(d/.24)**2))
            else:
                row.update(pink_offset_m=offset(other), pink_travel_m=dist(other, (*PINK, CONTACT)),
                           reward=float(min(offset(obj), offset(other)) <= .062))
        result.append({k:round(v, 5) for k,v in row.items()})
    return result


def oracle(task, rows):
    tail = [r for r in rows if r["t"] >= DURATION - .5]
    if task == "drawer":
        return all(r["gap_m"]<=.005 and r["clearance_m"]>=.04 and r["speed_mps"]<=.01 for r in tail)
    clear = task != "sort" or all(r["pink_travel_m"]<=.01 for r in rows)
    return clear and all(r["offset_m"]<=.062 and not r["held"] and abs(r["height_m"]-FLOOR)<=.002
                         and r["speed_mps"]<=.02 for r in tail)


def manifest(task):
    spec = TASKS[task]
    episodes = []
    for i,mode in enumerate(spec.policies):
        rows = samples(task,mode)
        episodes.append(dict(name=f"Rollout {i+1:02}", duration=DURATION, samples=rows,
                             success=oracle(task,rows), video=f"/examples/{task}/{i+1}.mp4"))
    return dict(id=task, title=spec.title, kind=spec.kind, task=spec.task, rewardFn=spec.formula,
                signals=spec.signals, threshold=.8, episodes=episodes, posterTime=spec.poster,
                criterion=spec.criterion)


if __name__=="__main__":
    for task in TASKS:
        data=manifest(task)
        folder=Path("public/examples")/task
        folder.mkdir(parents=True, exist_ok=True)
        (folder/"batch.json").write_text(json.dumps(data,separators=(",",":"))+"\n")
        print(task,[(e["success"],e["samples"][-1]["reward"]) for e in data["episodes"]])

