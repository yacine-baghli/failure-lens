"""Pair the published HELM test runs and export the 2,807 non-sample rows.

Inputs are the public test metadata and per-run JSON. No videos, generated
explanations or API credentials are needed for this aggregate comparison.
"""
import concurrent.futures
import json
import re
import subprocess
from collections import defaultdict
from pathlib import Path

from helm import CACHE, MODELS, SAMPLE, read

REVISION = "469b9af76e8539e8d2ac553b081307738fd92ca5"
METADATA = f"https://huggingface.co/datasets/teetone/RoboReward/resolve/{REVISION}/test/metadata.jsonl"


def metadata():
    source = CACHE / f"{REVISION}.jsonl"
    if not source.exists():
        tmp = source.with_suffix(".part")
        subprocess.run(["curl", "-fsSL", "--retry", "3", "--max-time", "90",
                        METADATA, "-o", str(tmp)], check=True)
        tmp.rename(source)
    items = [json.loads(line) for line in source.read_text().splitlines()]
    assert len(items) == 2831
    return items


def paired_group(item):
    """Require a bijection between both prediction sets and the human references."""
    group, rows = item
    joined = {i: [i, row["reward"]] for i, row in rows}
    evidence = {}
    renamed = set()
    for model in MODELS:
        instances = read(group, model, "instances")
        predictions = read(group, model, "display_predictions")
        lookup = {p["instance_id"]: p["predicted_text"] for p in predictions}
        assert len(lookup) == len(predictions) == len(instances) == len(rows)
        keys = defaultdict(list)
        contents = {}
        for entry in instances:
            assert entry["split"] == "test"
            objects = entry["input"]["multimedia_content"]["media_objects"]
            contents[entry["id"]] = objects
            task = objects[0]["text"].split("Task: ")[-1].strip()
            grade = int(entry["references"][0]["output"]["text"])
            name = Path(objects[-1]["location"]).stem
            keys[(task, grade)].append((name, entry["id"]))
        seen = set()
        for i, row in rows:
            filename = Path(row["file_name"]).stem
            candidates = keys[(row["task"].strip(), row["reward"])]
            # The dataset release adds a numeric disambiguator to some basenames.
            hits = [(name, key) for name, key in candidates if
                    filename == name or re.fullmatch(re.escape(name) + r"_\d+", filename)]
            assert len(hits) == 1, (group, i, hits)
            name, key = hits[0]
            if name != filename:
                renamed.add(i)
            # Numeric suffixes are local to each HELM run. Compare the entire
            # shared text and video input, then look up each run by its own ID.
            assert contents[key] == evidence.setdefault(i, contents[key])
            assert key not in seen
            seen.add(key)
            scores = re.findall(r"ANSWER\s*:\s*\**([1-5])\b", lookup[key] or "", flags=re.I)
            assert len(scores) == 1 or not lookup[key], (group, key)
            joined[i].append(int(scores[0]) if scores else None)
        assert seen == lookup.keys()
    return list(joined.values()), len(renamed)


def main():
    groups = defaultdict(list)
    labels = metadata()
    for i, row in enumerate(labels):
        groups[row["file_name"].split("/")[0]].append((i, row))
    frozen = {r["index"]: r for r in SAMPLE}
    original = json.loads(Path("eval/helm.json").read_text())
    assert list(MODELS) == original["models"] and len(frozen) == 24
    rows, suffixes = [], 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for matched, count in pool.map(paired_group, sorted(groups.items())):
            suffixes += count
            for i, grade, pro, flash in matched:
                if i in frozen:
                    assert labels[i]["file_name"] == frozen[i]["file"]
                    assert labels[i]["task"] == frozen[i]["task"]
                    assert grade == frozen[i]["grade"]
                    assert [pro, flash] == original["scores"][str(i)]
                else:
                    rows.append([i, grade, pro, flash])
    assert len(rows) == 2807
    assert {r[0] for r in rows} == set(range(len(labels))) - frozen.keys()
    result = dict(revision=REVISION, models=MODELS, version="v0.0.1",
                  columns=["index", "human", "pro", "flash"], rows=sorted(rows))
    output = Path("public/benchmark.json")
    output.write_text(json.dumps(result, separators=(",", ":")) + "\n")
    print(f"Verified {len(labels)} references in {len(groups)} groups, including {suffixes} renamed files.")
    print(f"Excluded all {len(frozen)} sample rows. Exported {len(rows)} other paired items to {output}.")


if __name__ == "__main__":
    main()
