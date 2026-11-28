# Photo tools

Download freely usable photos and convert them into XI/blueprint slide art with
the existing `backend/app/art_engine.py`. Stdlib only for downloading; the art
engine's numpy/Pillow are already installed.

Run from repo root (`xi-studio/`):

```bash
python3 tools/download_photos.py --count 200 --out backend/static/assets/_sources --width 1280 --height 720
python3 tools/build_art_batch.py --sources backend/static/assets/_sources --out backend/static/assets/gen --filters stipple,two_tone_stipple,ascii_art,grain,bayer_dither,halftone,edge_blueprint
```

Smoke test first:

```bash
python3 tools/download_photos.py --count 2 --out backend/static/assets/_sources
python3 tools/build_art_batch.py --sources backend/static/assets/_sources --out backend/static/assets/gen --limit 4
```

Sources are deterministic Picsum seeds `xi-1..xi-N` (`<seed>/1280/720.jpg`),
throttled 0.5 s, with retries, timeout and a byte cap; existing non-empty files
are skipped. Outputs are `<slug>-<sha8>-<filter>.png`; both dirs carry
`manifest.json` with URL, id, author, Unsplash page, sha256 and license.
Existing outputs are skipped, so re-running is idempotent — delete a specific
file (or the generated dir) to regenerate it.

**License:** Lorem Picsum photos are Unsplash-licensed — free for commercial use,
no attribution required; do not sell unaltered photos. Keep the license fields
in the manifests when reusing art. The untracked `gt3rs_*` / `hellcat_*` files in
`backend/static/assets/` are user-owned with unknown license: these tools never
read, move, overwrite or scan them.

To regenerate with different art settings, pass e.g. `--max-side 700` to
`build_art_batch.py` and `--width/--height` to `download_photos.py`; hashes in
filenames change with sources, so keep the manifests alongside outputs.
