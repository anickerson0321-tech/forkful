"""Prepare static, pinned local video dependencies without executing downloaded code."""
from pathlib import Path
import concurrent.futures
import hashlib
import json
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent.parent
DEST = ROOT / "assets" / "video-v1"
MANIFEST = json.loads((ROOT / "scripts" / "video-assets.json").read_text())

def verified(path, info):
    return (path.is_file() and path.stat().st_size == info["bytes"]
            and hashlib.sha256(path.read_bytes()).hexdigest() == info["sha256"])

def prepare(entry):
    name, info = entry
    dest = DEST / name
    if not dest.resolve().is_relative_to(DEST.resolve()):
        raise ValueError(f"Invalid asset path: {name}")
    if verified(dest, info):
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as temp:
        candidate = Path(temp) / "download"
        subprocess.run(["curl", "--fail", "--silent", "--show-error", "--location",
                        "--proto", "=https", "--proto-redir", "=https", "--retry", "2",
                        "--max-time", "120", info["url"], "-o", str(candidate)], check=True)
        if not verified(candidate, info):
            raise ValueError(f"Checksum or length mismatch: {name}")
        candidate.replace(dest)

with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    list(pool.map(prepare, MANIFEST.items()))
print(f"Verified {len(MANIFEST)} on-device video assets ({sum(x['bytes'] for x in MANIFEST.values()) / 1_000_000:.1f} MB)")
