"""Original ten-second illustration of the stakes. The mug uses the closed
grasp's prescribed path. It illustrates a hypothetical assistive task.
Run with the same Blender environment as cell.py.
"""

import argparse
import json
import random
import time
from math import cos, pi, sin
from pathlib import Path

import bpy
import cell  # imports the project's Blender helpers
from editions import CUT_TO_CLOSEUP, FPS, INTRO_FRAMES
from mathutils import Vector

# isort: split
import scene as s
from render import render, settings

ROOT = Path(".work/cinema")
N = INTRO_FRAMES
X, Y = cell.TRAY
Z = Vector((0.0, 0.0, 1.0))


def bsdf(m):
    return next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def texture(m, a, b, freq, amount, scale=(1, 1, 1), detail=3, distortion=0.15):
    tree = m.node_tree
    new = tree.nodes.new
    link = tree.links.new
    coord = new("ShaderNodeTexCoord")
    move = new("ShaderNodeVectorMath")
    move.operation = "MULTIPLY"
    move.inputs[1].default_value = scale
    noise = new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = freq
    noise.inputs["Detail"].default_value = detail
    noise.inputs["Distortion"].default_value = distortion
    gradient = new("ShaderNodeValToRGB")
    for e, c, p in zip(gradient.color_ramp.elements, [a, b], [0.27, 0.73]):
        e.color = s.color(c)
        e.position = p
    bump = new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.46
    bump.inputs["Distance"].default_value = amount
    link(coord.outputs["Object"], move.inputs[0])
    link(move.outputs[0], noise.inputs["Vector"])
    link(noise.outputs["Fac"], gradient.inputs["Fac"])
    link(gradient.outputs["Color"], bsdf(m).inputs["Base Color"])
    link(noise.outputs["Fac"], bump.inputs["Height"])
    link(bump.outputs["Normal"], bsdf(m).inputs["Normal"])
    return m


def mug():
    # Vertical tangent at the fingers, rolled lip, concave foot, glazed lining.
    clay = texture(s.mat("Mandarin", "EF5706", 0.25), "E5590B", "FF7416", 900, 0.000012)
    bsdf(clay).inputs["Coat Weight"].default_value = 0.24
    bsdf(clay).inputs["Coat Roughness"].default_value = 0.17
    cream = s.mat("Inner glaze", "FFF2DC", 0.215)
    raw = texture(s.mat("Stoneware", "CFA57B", 0.61), "B68150", "F7D7AB", 1560, 0.000046)
    shell = [
        (-43.5, 14),
        (-43.5, 23),
        (-44.2, 24.6),
        (-45, 25),
        (-45, 28.8),
        (-44, 30),
        (-42.5, 30.6),
        (-42.3, 31.4),
        (-42, 33),
        (-41, 35),
        (-39.5, 36.6),
        (-37, 38),
        (-34, 38.8),
        (-30, 39),
        (-24, 39),
        (25, 39),
        (36, 39),
        (41.8, 39),
        (42.7, 38.8),
        (43.48, 38.17),
        (43.8, 37.2),
        (43.54, 36.2),
        (42.8, 35.53),
        (41.8, 35.25),
        (38, 35.25),
        (-28, 35.25),
        (-32.5, 34.6),
        (-35.2, 33.3),
        (-37.4, 31.6),
        (-38.7, 28.5),
        (-39, 24.2),
        (-39, 10),
    ]
    pot = s.turn((0, 0, 0), [(z * 0.001, r * 0.001) for z, r in shell], clay, n=176, name="DrinkingCup")
    pot.data.materials.append(cream)
    pot.data.materials.append(raw)
    for i, f in enumerate(pot.data.polygons):
        k = (i - 2) // 176
        f.material_index = 1 if i == 1 or k >= 19 else 2 if k <= 6 else 0

    def point(r, h):
        return (0.000635 * r, -0.000772513 * r, h * 0.001)

    # The handle faces the viewer's right while clearing the pads at +/-39 mm.
    s.pipe(
        [
            point(r, h)
            for r, h in [
                (36.5, 26),
                (48, 26.8),
                (63, 22),
                (69.3, 10),
                (67, -6),
                (57.5, -19),
                (44, -25.5),
                (37, -25.5),
            ]
        ],
        0.0059,
        clay,
        pot,
        "Handle",
    )
    water = s.mat("Water", "D2EDF3", 0.035)
    bsdf(water).inputs["IOR"].default_value = 1.333
    bsdf(water).inputs["Transmission Weight"].default_value = 1.0
    s.turn(
        (0, 0, 0),
        [
            (-0.037, 0.030),
            (-0.032, 0.0349),
            (0.024, 0.035),
            (0.026, 0.0352),
            (0.0242, 0.034),
            (0.024, 0.029),
        ],
        water,
        pot,
        n=112,
        name="Water",
    )
    return pot


def leaf_cluster(x, y, z, seed=12, wide=1):
    rng = random.Random(seed)
    greens = [
        s.mat("Leaf" + str(seed) + str(i), v, 0.37)
        for i, v in enumerate(["426439", "3A634B", "638449", "61814E", "7A9248"])
    ]
    stem = s.mat("Stem" + str(seed), "4F6B3C", 0.6)
    for i in range(15):
        a = i * 2.399 + seed
        dist = wide * rng.uniform(0.031, 0.12)
        start = Vector((x, y, z))
        root = start + Vector((cos(a) * dist, sin(a) * dist, wide * rng.uniform(0.07, 0.31)))
        bend = start.lerp(root, 0.48) + Z * 0.017
        s.pipe([start, bend, root], 0.0018, stem)
        w = wide * rng.uniform(0.02, 0.046)
        length = rng.uniform(0.09, 0.156) * wide
        direction = Vector((cos(a), sin(a), rng.uniform(-0.52, 0.57)))
        across = Vector((-sin(a), cos(a), rng.uniform(-0.4, 0.4)))
        verts = []
        faces = []
        for j in range(15):
            u = j / 14
            for v in [-1, -0.62, 0, 0.62, 1]:
                vert = (
                    root
                    + direction * length * u
                    + across * v * w * (sin(pi * u) ** 0.66)
                    + Z * (0.043 * sin(pi * u) + abs(v) * 0.009)
                )
                verts.append(vert)
            if j:
                for k in range(4):
                    t = (j - 1) * 5 + k
                    faces.append((t, t + 5, t + 6, t + 1))
        s.mesh("Ficus", verts, faces, (0, 0, 0), greens[i % len(greens)], smooth=True)


def plant(x, y, z, seed, size):
    pot = texture(s.mat("Pot" + str(seed), "C5B8A4", 0.56), "937B67", "CBB797", 440, 0.00016)
    soil = s.mat("Soil" + str(seed), "382E26", 0.85)
    s.turn(
        (x, y, z),
        [
            (h * size, r * size)
            for h, r in [
                (0, 0.043),
                (0.006, 0.046),
                (0.100, 0.059),
                (0.104, 0.058),
                (0.104, 0.054),
                (0.090, 0.053),
            ]
        ],
        pot,
        n=64,
        name="Pot",
    )
    s.cyl((x, y, z + 0.095 * size), 0.053 * size, 0.005, soil)
    leaf_cluster(x, y, z + 0.096 * size, seed, size)


def props():
    # A reading table, two clothbound volumes and a pair of reading glasses.
    s.coll("Home table")
    wood = texture(
        s.mat("Oak", "C29970", 0.49), "784B2F", "C79A64", 4.5, 0.00039, (1.35, 42.0, 7.5), 6, 0.77
    )
    s.box((0, 0.09, -0.019), (1.56, 1.068, 0.038), wood, 0.009, name="OakTop")
    ceramic = s.mat("Saucer", "154382", 0.45)
    bsdf(ceramic).inputs["Specular IOR Level"].default_value = 0.049
    s.turn(
        (X, Y, 0),
        [
            (0, 0.051),
            (0, 0.061),
            (0.002, 0.064),
            (0.003, 0.071),
            (0.005, 0.081),
            (0.008, 0.091),
            (0.012, 0.098),
            (0.014, 0.099),
            (0.015, 0.098),
            (0.0154, 0.0965),
            (0.0148, 0.094),
            (0.011, 0.084),
            (0.008, 0.075),
            (0.006, 0.062),
            (0.006, 0.050),
            (0.0064, 0.045),
            (0.006, 0.043),
            (0.006, 0.010),
        ],
        ceramic,
        n=192,
        name="Saucer",
    )
    stack = s.node("Reading", pos=(0.462, -0.057, 0.001))
    stack.rotation_euler.z = -0.31
    paper = texture(s.mat("Paper", "EFDEBB", 0.77), "DBCAAF", "FFEBCC", 73, 0.00015, (0.15, 0.13, 20.0))
    for i, tint in enumerate(["483328", "173E42"]):
        cover = texture(
            s.mat("Linen" + str(i), tint, 0.67), tint, "597668" if i else "724D38", 790, 0.000077
        )
        book = s.node("Volume", stack, (0, 0, i * 0.029))
        book.rotation_euler.z = 0.17 * i
        for z in (0.0015, 0.0275):
            s.box((0, 0, z), (0.167, 0.225, 0.003), cover, 0.0011, book)
        s.box((0, 0, 0.0145), (0.163, 0.217, 0.023), paper, 0.0006, book)
        s.box((-0.082, 0, 0.0145), (0.006, 0.224, 0.027), cover, 0.0029, book)
    frame = s.mat("Walnut frames", "401D11", 0.24, 0.18)
    brass = s.mat("Brass", "D6A967", 0.32, 0.67)
    specs = s.node("Glasses", stack, (0.003, -0.013, 0.074))
    specs.rotation_euler.z = 0.32
    for sign in (-1, 1):
        points = []
        for j in range(21):
            t = 2 * pi * j / 20
            points.append((sign * 0.035 + cos(t) * 0.028, 0.021 * sin(t), 0.006 * sin(t)))
        s.pipe(points, 0.0021, frame, specs)
        s.pipe(
            [
                (sign * 0.060, 0.01, 0.003),
                (sign * 0.067, 0.004, -0.006),
                (-sign * 0.033, -0.006, -0.009),
                (-sign * 0.06, -0.023, -0.011),
            ],
            0.0016,
            frame,
            specs,
        )
        s.cyl((sign * 0.062, 0.008, 0.0017), 0.0024, 0.004, brass, 0.0005, specs)
    s.pipe([(-0.009, 0.003, 0), (0, 0.008, 0.005), (0.009, 0.003, 0)], 0.00167, brass, specs)
    plant(0.622, 0.219, 0, 24, 1.21)
    plant(-0.722, 0.372, 0, 76, 1.12)
    s.coll("Room")
    wall = s.mat("Slate wall", "556969", 0.78)
    trim = s.mat("Window frame", "E7DABE", 0.73)
    clear = s.mat("Daylight", "FFF6DC", 0.5, 0, 3.3)
    s.box((0, 1.92, 0.71), (7, 0.12, 4), wall, 0)
    s.box((-0.038, 1.76, 0.53), (1.5, 0.08, 1.9), clear, 0)
    for x in (-0.808, -0.36, 0.08, 0.535, 0.73):
        s.box((x, 1.69, 0.56), (0.027, 0.05, 1.78), trim, 0.003)
    for z in (-0.31, 0.33, 0.98, 1.46):
        s.box((-0.02, 1.69, z), (1.57, 0.05, 0.017), trim, 0.003)
    s.box((-0.024, 1.32, -0.137), (4.8, 0.54, 0.4), wood, 0.007)
    s.box((-0.024, 1.32, 0.074), (4.82, 0.55, 0.025), wood, 0.003)
    plant(-0.345, 1.135, 0.087, 71, 1.65)
    plant(0.70, 1.17, 0.087, 97, 0.93)
    for j in range(20):
        s.box((-0.02, 1.66, -0.176 + j * 0.062), (1.58, 0.036, 0.018), trim, 0.0014, rot=(0.3, 0, 0))
    return mug()


def morning(sc):
    lamps = [o for o in sc.objects if o.type == "LIGHT"]
    for lamp, location, power, w, h, tint in zip(
        lamps,
        [
            (-0.53, -0.30, 0.69),
            (0.63, -0.55, 0.56),
            (0.17, 0.8, 0.59),
            (-0.68, 0.42, 0.44),
            (-0.119, -0.68, 0.37),
        ],
        [8.6, 3.1, 18.3, 10, 0.51],
        [0.45, 0.41, 0.65, 0.3, 0.036],
        [0.46, 0.31, 0.42, 0.4, 0.56],
        [(1.0, 0.84, 0.71), (0.746, 0.83, 1.0), (1.0, 0.72, 0.49), (0.88, 0.935, 1.0), (1, 0.91, 0.816)],
    ):
        lamp.data.color = tint
        lamp.data.energy = power
        lamp.location = location
        lamp.data.shape = "RECTANGLE"
        lamp.data.size = w
        lamp.data.size_y = h
        lamp.rotation_euler = (
            (Vector((0.041, Y, 0.140)) - lamp.location).to_track_quat("-Z", "Y").to_euler()
        )
    sc.world.color = (0.13, 0.134, 0.145)
    sc.view_settings.exposure = -0.78
    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy = 2.1
    sun.color = (1, 0.792, 0.53)
    sun.angle = 0.094
    beam = s.obj("Afternoon", sun, (1, 0.33, 0.59))
    beam.rotation_euler = Vector((-0.90, -0.53, -0.375)).to_track_quat("-Z", "Y").to_euler()
    for j in range(12):
        s.box(
            (1.017, 0.14, -0.013 + 0.109 * j),
            (0.063, 2.66, 0.024),
            s.black,
            0.002,
            rot=(0, -0.12, 0),
            name="Slat",
        )
    for y in (-0.37, 0.30, 0.68):
        s.box((1.02, y, 0.52), (0.028, 0.057, 1.22), s.black, 0.003, name="Mullion")


def compose(sc, p, i):
    x, y, z = p["target"]
    cam = sc.camera
    # A moving wide establishes the task. A cut on the horizontal movement
    # makes the daylight between the cup and the saucer visible.
    if i < CUT_TO_CLOSEUP:
        u = i / (CUT_TO_CLOSEUP - 1)
        yaw = cell.lerp(0.23, -0.225, u)
        elevation = 0.269 - 0.111 * u
        width = 1.04 - 0.32 * u
        at = Vector((-0.053 + 0.14 * u, -0.004 - 0.038 * u, 0.141 - 0.048 * u))
        lens, stop = 54, 4.7
    else:
        u = (i - CUT_TO_CLOSEUP) / (N - CUT_TO_CLOSEUP - 1)
        yaw = cell.lerp(-0.625, -0.2, cell.ease(u))
        elevation = 0.093 + 0.072 * u
        width = 0.517 - 0.045 * cell.ease(u)
        at = Vector((0.61 * x + 0.39 * X + 0.011, Y, 0.073 - 0.001 * u))
        lens, stop = 79, 7.1
    delta = Vector((sin(yaw) * cos(elevation), -cos(yaw) * cos(elevation), sin(elevation)))
    cam.location = at + delta * width * lens / 36.0
    cam.rotation_euler = (-delta).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    cam.data.dof.aperture_fstop = stop
    cam.data.dof.focus_distance = (cam.location - Vector((x, y - 0.026, z - 0.011))).dot(delta)
    bpy.context.view_layer.update()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--preview", action="store_true")
    p.add_argument("--width", type=int, default=1920)
    p.add_argument("--samples", type=int, default=48)
    p.add_argument("--cpu", action="store_true")
    p.add_argument("--frames", type=int, nargs="+")
    args = p.parse_args()
    sc, update = s.setup("place", lab=True)
    cell.light(sc)
    for name in ("ASSET_Workcell", "ASSET_Task"):
        bpy.data.collections[name].hide_render = True
    cup = props()
    morning(sc)
    settings(sc, args.width, args.samples, args.cpu)
    sc.cycles.adaptive_threshold = 0.025 if not args.preview else 0.052
    sc.render.threads_mode = "FIXED"
    sc.render.threads = 12
    sc.render.image_settings.compression = 10
    directory = ROOT / (("proof-" if args.preview else "") + f"cup-{args.width}-{args.samples}")
    directory.mkdir(parents=True, exist_ok=True)
    print("Using", sc.cycles.device, flush=True)
    trace = json.loads(Path(".work/lab/baseline.json").read_text())["pair"][0]
    for i in (
        args.frames
        if args.frames
        else ([0, 53, CUT_TO_CLOSEUP - 1, CUT_TO_CLOSEUP, 148, 187, N - 1] if args.preview else range(N))
    ):
        filename = directory / f"{i:04}.png"
        if not args.preview and filename.exists() and filename.stat().st_size > 1024:
            continue
        started = time.perf_counter()
        t = min(1.6, 0.263 + i / FPS * 0.129)
        pose = cell.sample(trace, t)
        assert abs(pose["opening"] - 0.078) < 1e-6
        update(pose)
        cup.location = Vector(pose["target"]) - Z * 0.008
        compose(sc, pose, i)
        render(sc, filename)
        print(i, "of", N, round(t, 4), "took", round(time.perf_counter() - started, 2), flush=True)


if __name__ == "__main__":
    main()
