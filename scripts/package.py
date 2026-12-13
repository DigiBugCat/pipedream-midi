"""Package distributable artifacts and verify the split SoundFont."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

site = Path("dist/site")
out = Path("dist/release")
out.mkdir(exist_ok=True)
bank = Path("node_modules/generaluser/GeneralUser.sf2")
files = sorted(f for f in site.rglob("*") if f.is_file())
parts = sorted((site / "assets").glob("GeneralUser-*.bin"))
if b"".join(p.read_bytes() for p in parts) != bank.read_bytes():
    raise RuntimeError("The bank cannot be reassembled from the web build.")
for f in files:
    if f.stat().st_size > 25 * 1024**2 or f.suffix not in {
        ".js", ".css", ".html", ".mid", ".bin", ".sf2", ".woff2",
        ".jpg", ".svg", ".webp", ".txt"
    }:
        raise RuntimeError(f"Unexpected web asset: {f}")
    if f.suffix in {".js", ".html"} and b"performance.m4a" in f.read_bytes():
        raise RuntimeError("Local recording in the public build")
if (site / "Clockwork-Overture.mid").read_bytes() != Path("public/Clockwork-Overture.mid").read_bytes():
    raise RuntimeError("Missing demo")

def archive(name, items):
    with ZipFile(out / name, "w") as z:
        for path, dest in items:
            z.writestr(ZipInfo(str(dest)), path.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=6)

archive("pipedream-web.zip", [(f, f.relative_to(site)) for f in files])
visuals = sorted(f for folder in ["src/assets", "assets"] for f in Path(folder).rglob("*")
                 if f.suffix in {".webp", ".jpg", ".svg", ".sf2"})
archive("pipedream-assets.zip", [
    *((f, f) for f in visuals),
    (bank, "GeneralUser.sf2"),
    (site / "NOTICES.txt", "NOTICES.txt"),
    (site / "Clockwork-Overture.mid", "Clockwork-Overture.mid"),
    (Path("dist/performances/Pipe Dream - MIDI cues.mid"), "Pipe-Dream-cues.mid"),
    (Path("src/music/film.json"), "film.json"),
])
offline = Path("dist/portable/Pipe Dream.html").read_bytes()
if b"performance.m4a" in offline or b"data:audio/mp4;base64," in offline:
    raise RuntimeError("Private recording in the offline build")
(out / "Pipe-Dream.html").write_bytes(offline)
(out / "Clockwork-Overture.mid").write_bytes((site / "Clockwork-Overture.mid").read_bytes())
for name in ("pipedream-web.zip", "pipedream-assets.zip", "Pipe-Dream.html", "Clockwork-Overture.mid"):
    print(sha256((out / name).read_bytes()).hexdigest(), name)
