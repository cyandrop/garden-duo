"""Build a self-contained HTML file from the static game with the standard library."""
import argparse
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TYPES = {".webp": "image/webp", ".wav": "audio/wav", ".mp3": "audio/mpeg"}


def build():
    index = (ROOT / "index.html").read_text(encoding="utf-8")
    files = {}
    for directory in ("art", "audio"):
        for path in sorted((ROOT / "assets" / directory).iterdir()):
            if path.suffix in TYPES and path.is_file():
                files[directory + "/" + path.name] = [
                    TYPES[path.suffix], base64.b64encode(path.read_bytes()).decode("ascii")
                ]
    source = """
(function () {
  const encoded = ASSETS;
  const local = Object.create(null);
  for (const [name, [mime, data]] of Object.entries(encoded)) {
    const bytes = Uint8Array.from(atob(data), ch => ch.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], {type:mime}));
    local[name] = url;
    if (name.startsWith("art/")) {
      document.documentElement.style.setProperty("--offline-"+name.slice(4,-5),"url("+url+")");
    }
  }
  window.GardenAsset = name => local[name];
  document.querySelectorAll("img[data-offline]").forEach(el=>el.src=local[el.dataset.offline]);
  const ico=document.createElement("link");
  ico.rel="icon";ico.href=local["art/berry.webp"];document.head.append(ico);
})();
""".replace("ASSETS", json.dumps(files, separators=(",", ":")))

    def css(match):
        content = (ROOT / match[1]).read_text(encoding="utf-8")
        content = re.sub(r"url\(\.\./assets/art/(\w+)\.webp\)", r"var(--offline-\1)", content)
        return "<style>\n" + content + "\n</style>"

    scripts = re.findall(r'<script defer src="(src/\w+\.js)"></script>', index)
    index = re.sub(r' *<script defer src="src/\w+\.js"></script>\n', "", index)
    index = re.sub(r' *<link rel="(?:preload|icon)" [^>]+>\n', "", index)
    index = re.sub(r'<link rel="stylesheet" href="(src/\w+\.css)">', css, index)
    index = re.sub(r'src="assets/(art/\w+\.webp)"', r'data-offline="\1"', index)
    for ref in scripts:
        if ref != "src/assets.js":
            source += "\n;\n" + (ROOT / ref).read_text(encoding="utf-8")
    if "</script" in source.lower() or 'src="src/' in index or 'url(../assets/' in index:
        raise ValueError("The page structure has changed. Review the packer.")
    return index.replace("</body>", "<script>\n" + source + "\n</script>\n</body>")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("path", nargs="?", type=Path, default=ROOT / "dist" / "garden-duo.html")
    args = parser.parse_args()
    result = build()
    args.path.parent.mkdir(parents=True, exist_ok=True)
    args.path.write_bytes(result.encode("utf-8"))
    print("Offline game:", args.path, args.path.stat().st_size, "bytes")
