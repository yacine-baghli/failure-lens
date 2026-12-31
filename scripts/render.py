"""Render a frame or all episodes. Python 3.13 + bpy + imageio-ffmpeg + Pillow."""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import time
from pathlib import Path

import bpy
from imageio_ffmpeg import get_ffmpeg_exe
from PIL import Image

from motion import TASKS, FPS, DURATION
from scene import setup


def settings(scene, width, samples, cpu):
    scene.render.engine="CYCLES"
    if not cpu:
        prefs=bpy.context.preferences.addons["cycles"].preferences
        for kind in ["METAL","OPTIX","CUDA","HIP","ONEAPI"]:
            try:
                prefs.compute_device_type=kind
                devices=prefs.get_devices_for_type(kind)
            except (TypeError, RuntimeError):
                continue
            if any(d.type==kind for d in devices):
                for d in devices:
                    d.use=d.type==kind
                scene.cycles.device="GPU"
                break
    scene.cycles.samples=samples
    scene.cycles.max_bounces=5
    scene.cycles.diffuse_bounces=2
    scene.cycles.glossy_bounces=3
    scene.cycles.caustics_reflective=False
    scene.cycles.caustics_refractive=False
    scene.cycles.use_denoising=True
    scene.cycles.denoiser="OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes="RGB_ALBEDO_NORMAL"
    scene.cycles.use_adaptive_sampling=True
    scene.cycles.adaptive_threshold=.038
    scene.render.use_persistent_data=True
    scene.render.resolution_x=width
    scene.render.resolution_y=width*9//16
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGB'
    scene.render.image_settings.compression=15
    scene.render.fps=FPS


def render(scene, path):
    scene.render.filepath=str(path.resolve())
    if bpy.ops.render.render(write_still=True)!={"FINISHED"} or not path.stat().st_size:
        raise RuntimeError(path)


def main():
    p=argparse.ArgumentParser()
    p.add_argument("task",choices=TASKS)
    p.add_argument("--width",type=int,default=1280)
    p.add_argument("--samples",type=int,default=24)
    p.add_argument("--cpu",action="store_true")
    p.add_argument("--episode",type=int,default=0)
    p.add_argument("--frame",type=float)
    p.add_argument("--out",default=".work/still.png")
    args=p.parse_args()
    spec=TASKS[args.task]
    scene,set_pose=setup(args.task)
    settings(scene,args.width,args.samples,args.cpu)
    root=Path(f"public/examples/{args.task}")
    frames=Path(f".work/frames/{args.task}-{args.width}-{args.samples}")
    root.mkdir(parents=True,exist_ok=True)
    frames.mkdir(parents=True,exist_ok=True)
    if args.frame is not None:
        set_pose(spec.policies[max(args.episode-1,0)],args.frame)
        render(scene,Path(args.out))
        return
    # Share identical frames between trials, e.g. all trials have an approach phase.
    for i,mode in enumerate(spec.policies,1):
        if args.episode and args.episode!=i:
            continue
        start=time.monotonic()
        folder=frames/str(i)
        folder.mkdir(exist_ok=True)
        for k in range(FPS*DURATION):
            config=set_pose(mode,k/FPS)
            key=hashlib.sha256(json.dumps(config).encode('utf8')).hexdigest()[:20]
            path=frames/(key+".png")
            if not path.exists():
                render(scene,frames/"next.png")
                os.replace(frames/"next.png",path)
            dst=folder/f"{k:04}.png"
            dst.unlink(missing_ok=True)
            os.link(path,dst)
            if k%24==0:
                print(f"Frame {k+1} / {FPS*DURATION}, episode {i}, {time.monotonic()-start:.2f}s",flush=True)
        poster=folder/f"{round(FPS*spec.poster):04}.png"
        with Image.open(poster) as image:
            image.save(root/f"{i}.webp",quality=92,method=6)
        subprocess.run([get_ffmpeg_exe(),"-y","-loglevel","error","-framerate",str(FPS),
                        "-i",str(folder/"%04d.png"),"-c:v","libx264","-profile:v","high","-preset","slow",
                        "-crf","17","-g",str(FPS//2),"-pix_fmt","yuv420p","-movflags","+faststart",
                        str(root/f"{i}.mp4")],check=True)
        print(f"Written {root}/{i}.mp4 in {time.monotonic()-start:.2f}s",flush=True)


if __name__=="__main__":
    main()
