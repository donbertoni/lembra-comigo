"""Build a dependency-free, self-contained production frontend."""
from pathlib import Path
import shutil
from build_standalone import build as build_standalone

ROOT = Path(__file__).parent
FILES = ("index.html", "styles.css", "extensions.css", "extensions.js", "report-model.js", "app.js", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon-v2.png", "og-image-v2.png", "logo-light.png", "logo-dark.png", "manifest.webmanifest")

if __name__ == "__main__":
    (ROOT / "dist").mkdir(exist_ok=True)
    for filename in FILES:
        shutil.copyfile(ROOT / "public" / filename, ROOT / "dist" / filename)
    shutil.copytree(ROOT / "public" / "fonts", ROOT / "dist" / "fonts", dirs_exist_ok=True)
    build_standalone()
    print("Build pronto em dist/.")
