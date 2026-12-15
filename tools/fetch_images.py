"""Copy the images the app needs from a checkout of github.com/Brawlify/CDN into site/img/,
so the site serves them itself instead of depending on cdn.brawlify.com.

Usage: python tools/fetch_images.py <cdn checkout> <site dir>
Reads site/data/meta.json and site/data/players/*.json to know which files are used.
Maps are shrunk to 480 px wide when Pillow is installed (they are shown at most ~360 px wide).
"""
import json
import shutil
import sys
from pathlib import Path

MAP_WIDTH = 480


def main(cdn: Path, site: Path) -> None:
    meta = json.loads((site / "data/meta.json").read_text(encoding="utf-8"))
    out = site / "img"
    wanted: list[str] = []
    for b in meta["brawlers"]:
        wanted.append(f"brawlers/borderless/{b['id']}.png")
        wanted += [f"gadgets/borderless/{g['id']}.png" for g in b.get("gadgets", [])]
        wanted += [f"star-powers/borderless/{s['id']}.png" for s in b.get("starPowers", [])]
    for folder in ("game-modes/regular", "gears/regular"):
        wanted += [f"{folder}/{p.name}" for p in (cdn / folder).glob("*.png")]
    for p in (site / "data/players").glob("*.json"):
        icon = json.loads(p.read_text(encoding="utf-8")).get("profile", {}).get("icon")
        if icon:
            wanted.append(f"profile-icons/regular/{icon}.png")
    maps = set(meta["events"]) | {str(r["id"]) for r in meta.get("rotation", [])}

    copied = missing = 0
    for rel in wanted:
        src = cdn / rel
        if not src.exists():
            missing += 1
            continue
        dst = out / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)
        copied += 1

    try:
        from PIL import Image
    except ImportError:
        Image = None
    (out / "maps/regular").mkdir(parents=True, exist_ok=True)
    for mid in sorted(maps):
        src = cdn / f"maps/regular/{mid}.png"
        if not src.exists():
            missing += 1
            continue
        dst = out / f"maps/regular/{mid}.png"
        if Image:
            with Image.open(src) as im:
                if im.width > MAP_WIDTH:
                    im = im.resize((MAP_WIDTH, round(im.height * MAP_WIDTH / im.width)), Image.LANCZOS)
                im.save(dst, optimize=True)
        else:
            shutil.copyfile(src, dst)
        copied += 1

    size = sum(f.stat().st_size for f in out.rglob("*.png")) / 1e6
    print(f"images : {copied} copiées, {missing} absentes du CDN, {size:.1f} Mo dans {out}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
