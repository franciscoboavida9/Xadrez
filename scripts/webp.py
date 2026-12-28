"""Makes an animated WebP of recorded frames: python scripts/webp.py <folder with frames.json> <file.webp>

Needs Pillow. frames.json has [file, milliseconds] for each frame. readme-shots.ts calls this.
"""

import json
import sys
from pathlib import Path

from PIL import Image

folder, target = Path(sys.argv[1]), sys.argv[2]
WIDTH = 1200

listed = json.loads((folder / "frames.json").read_text())
images = []
for name, _ in listed:
    image = Image.open(folder / name).convert("RGB")
    images.append(image.resize((WIDTH, round(image.height * WIDTH / image.width)), Image.LANCZOS))
images[0].save(
    target,
    save_all=True,
    append_images=images[1:],
    duration=[ms for _, ms in listed],
    loop=0,
    quality=72,
    method=3,
)
print(target, len(images), "frames", round(sum(ms for _, ms in listed) / 1000, 1), "s")
