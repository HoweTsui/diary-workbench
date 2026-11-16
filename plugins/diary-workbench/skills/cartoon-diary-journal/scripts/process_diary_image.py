#!/usr/bin/env python3
"""One portable photo pipeline. Publish an output only after decoding it again."""
import argparse
import hashlib
import json
import shutil
from pathlib import Path
from PIL import Image, ImageOps, ImageStat, UnidentifiedImageError
from diary_images import compare_pixels

TYPES = {'JPEG': ('jpg', 'image/jpeg'), 'PNG': ('png', 'image/png'),
         'WEBP': ('webp', 'image/webp'), 'GIF': ('gif', 'image/gif'),
         'TIFF': ('tiff', 'image/tiff'), 'HEIF': ('heic', 'image/heic'),
         'AVIF': ('avif', 'image/avif'), 'BMP': ('bmp', 'image/bmp')}


def process(source, output, preview=False):
    source, output = Path(source), Path(output)
    output.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as opened:
        kind, frames = opened.format, getattr(opened, 'n_frames', 1)
        profile = opened.info.get('icc_profile')
        before = ImageOps.exif_transpose(opened).convert('RGBA')
    # A failed native HEIF decode can be a correctly-sized, completely black image.
    # Ask the caller to independently decode before accepting such a source.
    stats = ImageStat.Stat(before.resize((64, 64)).convert('RGB'))
    if kind == 'HEIF' and max(stats.mean) < 1 and max(stats.stddev) < 1:
        raise ValueError('SUSPICIOUS_HEIF_DECODE')
    target = ImageOps.contain(before, (2048, 2048), Image.Resampling.LANCZOS) if max(before.size) > 2048 else before.copy()
    if not preview and kind == 'WEBP' and max(before.size) <= 2048:
        destination = output / 'image.webp'
        shutil.copyfile(source, destination)
        return {'file': destination.name, 'type': 'image/webp', 'width': before.width, 'height': before.height,
                'sourceBytes': source.stat().st_size, 'bytes': destination.stat().st_size,
                'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
                'sha256': hashlib.sha256(destination.read_bytes()).hexdigest(),
                'storagePolicy': 'single-version-v1', 'retainedInput': True,
                'validation': {'status': 'passed', 'meanAbsoluteError': 0, 'redecoded': True, 'alphaChecked': True}}
    candidate = output / ('image.png' if preview else 'image.webp')
    rejected = False
    try:
        if preview:
            target.save(candidate, 'PNG', **({'icc_profile': profile} if profile else {}))
        else:
            target.save(candidate, 'WEBP', quality=90, method=4, exact=True, **({'icc_profile': profile} if profile else {}))
        with Image.open(candidate) as decoded:
            after = decoded.convert('RGBA')
        if after.size != target.size:
            raise ValueError('compressed image dimensions/orientation changed')
        error = compare_pixels(target, after, tolerance=8)
    except (ValueError, UnidentifiedImageError):
        candidate.unlink(missing_ok=True)
        if preview or kind not in TYPES:
            raise
        # Retain the successfully decoded input instead of publishing a bad
        # compressed frame. This also preserves a genuinely very dark photo.
        rejected, after, error = True, before, 0
    except Exception:
        candidate.unlink(missing_ok=True)
        raise
    retained = False
    # Keep one original-sized version if compression offers no storage benefit,
    # or if a multi-frame file would lose content. Never silently flatten animation.
    if not preview and (rejected or (candidate.stat().st_size >= source.stat().st_size and kind in TYPES) or frames > 1):
        candidate.unlink(missing_ok=True)
        suffix, mime = TYPES.get(kind, (source.suffix.lstrip('.'), 'application/octet-stream'))
        candidate = output / ('image.' + suffix)
        shutil.copyfile(source, candidate)
        retained = True
        width, height = before.size
    else:
        mime = 'image/png' if preview else 'image/webp'
        width, height = after.size
    return {'file': candidate.name, 'type': mime, 'width': width, 'height': height,
            'sourceBytes': source.stat().st_size, 'bytes': candidate.stat().st_size,
            'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
            'sha256': hashlib.sha256(candidate.read_bytes()).hexdigest(),
            'storagePolicy': 'single-version-v1', 'retainedInput': retained, 'rejectedCandidate': rejected,
            'validation': {'status': 'passed', 'meanAbsoluteError': error,
                           'redecoded': True, 'orientation': 'exif-transposed', 'alphaChecked': True}}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--output-dir', type=Path, required=True)
    parser.add_argument('--preview', action='store_true')
    args = parser.parse_args()
    print(json.dumps(process(args.source, args.output_dir, args.preview)))
