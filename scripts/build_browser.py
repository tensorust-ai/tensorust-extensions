"""Build the browser extensions into dist/: one folder and one zip per extension and store.

Firefox (AMO) gets an event-page background and gecko settings; Edge and Chrome get a service
worker. Each build stamps its own channel into the upgrade links so sales show their source.
"""
import json
import shutil
import sys
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"

TARGETS = {
    "firefox": "amo",
    "edge": "edge-addons",
    "chrome": "cws",
}

EXTENSIONS = {
    "research-shortlist": {
        "gecko_id": "research-shortlist@tensorust.com",
        "scripts": ["format.js"],
        "icon": ("R", (20, 84, 79), (248, 250, 237)),
    },
    "llm-price-lens": {
        "core": "prices-core.js",
        "gecko_id": "llm-price-lens@tensorust.com",
        "icon": ("$", (124, 196, 255), (11, 13, 18)),
        "data": ("prices.snapshot.json", "prices.json", "prices"),
    },
    "restricted-party-check": {
        "core": "urp-core.js",
        "gecko_id": "restricted-party-check@tensorust.com",
        "icon": ("!", (232, 89, 12), (255, 255, 255)),
        "data": ("urp.snapshot.jsonl", "parties.json", "urp"),
    },
}


def icon(path: Path, size: int, glyph: str, bg, fg):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = max(2, size // 5)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=bg + (255,))
    try:
        font = ImageFont.truetype("arialbd.ttf", int(size * 0.72))
    except OSError:
        font = ImageFont.load_default()
    box = d.textbbox((0, 0), glyph, font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text(((size - w) / 2 - box[0], (size - h) / 2 - box[1]), glyph, font=font, fill=fg + (255,))
    img.save(path)


def data_file(kind: str, src: Path) -> str:
    """Slim the bundled snapshot the same way the extension slims a downloaded table."""
    if kind == "prices":
        doc = json.loads(src.read_text(encoding="utf-8"))
        models = []
        for m in doc["models"]:
            cw = m.get("cache_write")
            if isinstance(cw, dict):
                cw = cw.get("5m", next(iter(cw.values()), None))
            models.append({
                "provider": m["provider"], "model": m["model"], "name": m.get("name") or m["model"],
                "aliases": m.get("aliases") or [], "status": m.get("status") or "listed",
                "input": m.get("input"), "output": m.get("output"), "cache_read": m.get("cache_read"),
                "cache_write": cw if isinstance(cw, (int, float)) else None,
                "batch_input": m.get("batch_input"), "batch_output": m.get("batch_output"),
                "source_url": m.get("source_url"), "checked": m.get("checked") or doc.get("generated"),
            })
        return json.dumps({"generated": doc.get("generated"), "models": models}, separators=(",", ":"))
    parties = []
    for line in src.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        r = json.loads(line)
        names = []
        primary = r.get("NAME_ORG") or r.get("NAME_FULL") or (r.get("NAMES") or [{}])[0].get("NAME_ORG")
        if not primary:
            continue
        names.append(primary)
        for n in r.get("NAMES") or []:
            v = n.get("NAME_ORG") or n.get("NAME_FULL")
            if v and v not in names:
                names.append(v)
        parties.append({
            "id": r.get("RECORD_ID"), "name": primary, "names": names,
            "list": r.get("LIST_NAME") or r.get("DATA_SOURCE"), "source": r.get("DATA_SOURCE"),
            "listed_on": r.get("LISTED_ON"), "source_url": r.get("SOURCE_URL"), "parent": r.get("PARENT_NAME"),
        })
    return json.dumps({"fetched": "bundled", "parties": parties}, separators=(",", ":"))


def build(name: str, target: str) -> Path:
    spec = EXTENSIONS[name]
    channel = TARGETS[target]
    src = ROOT / "browser" / name / "src"
    out = DIST / f"{name}-{target}"
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    for f in src.iterdir():
        if f.name == "manifest.base.json":
            continue
        text = f.read_text(encoding="utf-8").replace("EXT_CHANNEL", channel)
        (out / f.name).write_text(text, encoding="utf-8")
    if "core" in spec:
        shutil.copy(ROOT / "core" / spec["core"], out / spec["core"])
        (out / "data").mkdir()
        snap, dest, kind = spec["data"]
        (out / "data" / dest).write_text(data_file(kind, ROOT / "core" / snap), encoding="utf-8")
    (out / "icons").mkdir()
    glyph, bg, fg = spec["icon"]
    for s in (16, 32, 48, 128):
        icon(out / "icons" / f"icon{s}.png", s, glyph, bg, fg)

    manifest = json.loads((src / "manifest.base.json").read_text(encoding="utf-8").replace("EXT_CHANNEL", channel))
    if target == "firefox":
        scripts = [spec["core"]] if "core" in spec else spec.get("scripts", [])
        manifest["background"] = {"scripts": scripts + ["background.js"]}
        manifest["browser_specific_settings"] = {
            "gecko": {
                "id": spec["gecko_id"],
                "strict_min_version": "128.0",
                "data_collection_permissions": {"required": ["none"]},
            }
        }
    else:
        manifest["background"] = {"service_worker": "background.js"}
        manifest["minimum_chrome_version"] = "110"
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    zpath = DIST / f"{name}-{target}-{manifest['version']}.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(out.rglob("*")):
            if f.is_file():
                z.write(f, f.relative_to(out).as_posix())
    return zpath


def main():
    names = sys.argv[1:] or list(EXTENSIONS)
    for n in names:
        for t in TARGETS:
            print(build(n, t))


if __name__ == "__main__":
    main()
