"""Replicate an external benchmark baseline. Never used as live Gemini output.

Join published scores to our frozen sample on video identity. Check the human
reference, task text and original video name, failing on mismatches.
"""
import concurrent.futures
import json
import re
import subprocess
from pathlib import Path

BASE = "https://storage.googleapis.com/crfm-helm-public/robo-reward-bench/benchmark_output/runs/v0.0.1/"
MODELS = ("gemini-3-pro-preview","gemini-3-flash-preview")
CACHE = Path(".work/helm")
CACHE.mkdir(parents=True,exist_ok=True)
SAMPLE = json.loads(Path("eval/sample.json").read_text())


def read(group,model,file):
    path=CACHE/f"{group}-{model}-{file}.json"
    url=f"{BASE}robo_reward_bench:subset={group},model=google_{model},groups={group}/{file}.json"
    if not path.exists():
        subprocess.run(["curl","-fsSL","--retry","2","--max-time","60",url,"-o",str(path)],check=True)
    return json.loads(path.read_text())


def group_scores(group):
    rows=[x for x in SAMPLE if x["file"].split("/")[0]==group]
    scores={r["index"]:[] for r in rows}
    for model in MODELS:
        instances=read(group,model,"instances")
        predictions={x["instance_id"]:x["predicted_text"] for x in read(group,model,"display_predictions")}
        for r in rows:
            idx=r["index"]
            filename=r["file"].split("/")[-1]
            def matches(ex):
                objects=ex["input"]["multimedia_content"]["media_objects"]
                basename=objects[-1]["location"].split("/")[-1]
                return (basename in (filename,filename.removesuffix("_1.mp4")+".mp4") and
                        objects[0]["text"].split("Task: ")[-1].strip()==r["task"].strip() and
                        int(ex["references"][0]["output"]["text"])==r["grade"])
            matches_list=list(filter(matches,instances))
            if len(matches_list)!=1:
                print("no unique match",idx,filename,len(matches_list),instances[0]["id"])
                scores[idx].append(None)
                continue
            example=matches_list[0]
            evidence=example["input"]["multimedia_content"]["media_objects"]
            task=evidence[0]["text"].split("Task: ")[-1].strip()
            video=evidence[-1]["location"].split("/")[-1]
            grade=int(example["references"][0]["output"]["text"])
            assert task==r["task"].strip(), (idx, task, r["task"])
            assert grade==r["grade"], (idx,grade,r["grade"])
            if video!=filename:
                # The dataset release disambiguates some shared filenames with _1.
                # Verify that the video used by HELM matches our original byte-for-byte.
                location=evidence[-1]["location"]
                url=BASE.split("runs/")[0]+location.lstrip("/")
                external=CACHE/f"{idx}.mp4"
                if not external.exists():
                    subprocess.run(["curl","-fsSL","--retry","2",url,"-o",str(external)],check=True)
                assert external.read_bytes()==Path(f".work/eval/{idx}.mp4").read_bytes()
            match=re.findall(r"ANSWER\s*:\s*\**([1-5])\b",predictions[example["id"]],flags=re.I)
            scores[idx].append(int(match[-1]) if match else None)
    return scores


if __name__=="__main__":
    groups=sorted({x["file"].split("/")[0] for x in SAMPLE})
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        results={i:pair for record in pool.map(group_scores,groups) for i,pair in record.items()}
    assert len(results)==len(SAMPLE)
    Path("eval/helm.json").write_text(json.dumps(dict(models=MODELS,scores=results),indent=2)+"\n")
    print(f"Matched {len(results)} videos. Blank predictions: {sum(r.count(None) for r in results.values())}")
