"""Image normalization and source-relative validation (requires Pillow)."""
try:
    from PIL import Image, ImageChops, ImageOps, ImageStat
except ImportError as exc:
    raise ImportError('Diary image processing requires Pillow: python3 -m pip install Pillow') from exc

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pass  # Legacy PNG/JPEG-only standalone runs remain supported.


def rgba(path):
    with Image.open(path) as image:
        return ImageOps.exif_transpose(image).convert('RGBA')


def compare_pixels(before, after, tolerance=18):
    """Compare decoded pixels; legitimate dark sources are not rejected as black."""
    def white(image):
        image = image.convert('RGBA')
        return Image.alpha_composite(Image.new('RGBA', image.size, 'white'), image).convert('RGB')
    a, b = white(before).resize((128, 128)), white(after).resize((128, 128))
    error = sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3
    source_mean = sum(ImageStat.Stat(a).mean) / 3
    result_mean = sum(ImageStat.Stat(b).mean) / 3
    if error > tolerance or (source_mean > .25 and result_mean < .1):
        raise ValueError('decoded copy differs from source (black/blank/distorted)')
    # Alpha must survive too; compositing alone would miss transparent white pixels.
    alpha_error = ImageStat.Stat(ImageChops.difference(before.convert('RGBA').getchannel('A').resize((128, 128)),
                                                     after.convert('RGBA').getchannel('A').resize((128, 128)))).mean[0]
    if alpha_error > 2:
        raise ValueError('compressed image transparency changed')
    return round(error, 3)


def normalized(path):
    image = rgba(path)
    background = Image.new('RGBA', image.size, 'white')
    return Image.alpha_composite(background, image).convert('RGB')


def validate_copy(source, destination):
    before, after = normalized(source), normalized(destination)
    from pathlib import Path
    if Path(source).resolve() == Path(destination).resolve():
        return {'width': after.width, 'height': after.height, 'meanAbsoluteError': 0,
                'status': 'passed', 'storagePolicy': 'single-version-v1', 'visualReviewRequired': True}
    if max(after.size) > 2048 or after.width > before.width or after.height > before.height:
        raise ValueError('compressed image was enlarged or exceeds 2048px')
    expected = before.copy()
    expected.thumbnail((2048, 2048), Image.Resampling.LANCZOS)
    if after.size != expected.size:
        raise ValueError('compressed image dimensions or orientation changed')
    error = compare_pixels(expected, after)
    return {'width': after.width, 'height': after.height, 'meanAbsoluteError': round(error, 3),
            'status': 'passed', 'visualReviewRequired': True}
