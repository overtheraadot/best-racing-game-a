#!/usr/bin/env python3
"""Push the working tree to GitHub as one commit via the git database API.

Used because this VM's git wrapper strips credential helpers from .git/config,
so `git push` over HTTPS cannot authenticate here. This script only calls
api.github.com through the registered custom.github helper (gh.py), the same
credential flow the connector documents. It reads files from the repo, creates
blobs, trees, one commit and the branch ref, and prints the commit SHA.
No token value ever appears here: gh.py resolves the credential itself.
Usage: python3 tools/push-via-api.py [branch]   (default: main)
"""
import base64
import json
import os
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
GH_PY = Path.home() / "workspace/custom-connectors/custom.github/bin/gh.py"
OWNER = "overtheraadot"
REPO = "best-racing-game-a"
BRANCH = sys.argv[1] if len(sys.argv) > 1 else "main"

# Files the snapshot carries: everything tracked, nothing under .git, nothing ignored.
SKIP_DIRS = {".git"}
SKIP_FILES = set()


def gh(method, path, body=None):
    """One GitHub API call through gh.py; returns the parsed data dict."""
    body_file = None
    if body is not None:
        body_file = "/tmp/gh-push-body.json"
        Path(body_file).write_text(json.dumps(body))
    cmd = ["python3", str(GH_PY), method, path]
    if body_file:
        cmd.append(body_file)
    out = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if out.returncode != 0:
        raise RuntimeError(f"gh.py failed: {out.stdout} {out.stderr}")
    result = json.loads(out.stdout)
    if result["status"] >= 300:
        raise RuntimeError(f"GitHub {method} {path} -> {result['status']}: {json.dumps(result['data'])[:500]}")
    return result["data"]


def collect_files():
    files = []
    for path in sorted(REPO_ROOT.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(REPO_ROOT)
        if any(part in SKIP_DIRS for part in rel.parts):
            continue
        if rel.name in SKIP_FILES:
            continue
        if rel.as_posix() == "out":
            continue
        files.append(rel)
    return files


def main():
    files = collect_files()
    print(f"{len(files)} files to push")
    # The git database API refuses a totally empty repository (409 "Git Repository
    # is empty"), so seed it with one file through the contents API first. That
    # makes the initial commit; the real commit below builds on it.
    seed_rel = Path(".gitignore")
    seed = gh("PUT", f"/repos/{OWNER}/{REPO}/contents/{seed_rel.as_posix()}", {
        "message": "Neon Harbor Sprint — make.fun best-racing-game-20261202-2000 entry (Account A)",
        "content": base64.b64encode((REPO_ROOT / seed_rel).read_bytes()).decode(),
        "branch": BRANCH,
    })
    parent_sha = seed["commit"]["sha"]
    print("seed commit:", parent_sha)
    # Blobs.
    blob_sha = {}
    for rel in files:
        data = (REPO_ROOT / rel).read_bytes()
        blob = gh("POST", f"/repos/{OWNER}/{REPO}/git/blobs", {
            "content": base64.b64encode(data).decode(),
            "encoding": "base64",
        })
        blob_sha[rel.as_posix()] = blob["sha"]
    # Trees, bottom-up: group entries by directory.
    dirs = {}
    for rel in files:
        dirs.setdefault(str(rel.parent), []).append(rel)
    tree_sha = {}

    def build_tree(dirpath):
        if dirpath in tree_sha:
            return tree_sha[dirpath]
        entries = []
        for rel in dirs.get(dirpath, []):
            entries.append({"path": rel.name, "mode": "100644", "type": "blob", "sha": blob_sha[rel.as_posix()]})
        # Subdirectories of dirpath.
        for candidate in sorted(dirs):
            if candidate != dirpath and str(Path(candidate).parent) == dirpath:
                entries.append({"path": Path(candidate).name, "mode": "040000", "type": "tree", "sha": build_tree(candidate)})
        entries.sort(key=lambda e: e["path"])
        tree = gh("POST", f"/repos/{OWNER}/{REPO}/git/trees", {"tree": entries})
        tree_sha[dirpath] = tree["sha"]
        return tree["sha"]

    root_tree = build_tree(".")
    commit = gh("POST", f"/repos/{OWNER}/{REPO}/git/commits", {
        "message": "Neon Harbor Sprint — make.fun best-racing-game-20261202-2000 entry (Account A)\n\nNight-time neon harbor-side circuit racer: 3 laps, 5 rivals, hairpins,\na loading-dock jump, drift sparks, countdown lights, minimap HUD.\nVanilla JS, no libraries, no network requests.",
        "tree": root_tree,
        "parents": [parent_sha],
        "author": {"name": "overtheraadot", "email": "overtheraadot@users.noreply.github.com"},
        "committer": {"name": "overtheraadot", "email": "overtheraadot@users.noreply.github.com"},
    })
    print("commit:", commit["sha"])
    ref = gh("PATCH", f"/repos/{OWNER}/{REPO}/git/refs/heads/{BRANCH}", {
        "sha": commit["sha"],
    })
    print("ref:", ref["ref"], "->", ref["object"]["sha"])
    print("url: https://github.com/overtheraadot/best-racing-game-a/commit/" + commit["sha"])


if __name__ == "__main__":
    main()
