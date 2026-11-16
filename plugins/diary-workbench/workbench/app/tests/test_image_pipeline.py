import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from PIL import Image, ImageDraw, ImageOps

app = Path(__file__).resolve().parents[1]
roots = [Path(os.environ['DIARY_SKILL_PATH']).parent] if os.environ.get('DIARY_SKILL_PATH') else []
roots += [app.parents[1] / 'cartoon-diary-journal', app.parents[1] / 'skills/cartoon-diary-journal']
skill = next(p for p in roots if (p / 'scripts/process_diary_image.py').is_file())
sys.path.insert(0, str(skill / 'scripts'))
from diary_images import compare_pixels
from process_diary_image import process
from archive_diary_photos import archive
from build_diary_document import build


class ImagePipeline(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.addCleanup(self.temp.cleanup)

    def picture(self):
        im = Image.new('RGB', (600, 400))
        draw = ImageDraw.Draw(im)
        for y in range(400):
            draw.line((0, y, 599, y), fill=(y % 256, 120, 230))
        draw.rectangle((10, 10, 130, 150), fill='red')
        p = self.root / 'source.png'; im.save(p)
        return p

    def test_black_output_rejected_even_when_decodable(self):
        source = Image.open(self.picture()).convert('RGBA')
        with self.assertRaisesRegex(ValueError, 'black/blank'):
            compare_pixels(source, Image.new('RGBA', source.size, 'black'))
        dark = Image.new('RGB', (50, 30), (3, 4, 5))
        with self.assertRaises(ValueError): compare_pixels(dark, Image.new('RGB', dark.size))
        self.assertEqual(compare_pixels(dark, dark), 0)
        self.assertEqual(compare_pixels(Image.new('RGB', (4, 4)), Image.new('RGB', (4, 4))), 0)

    def test_transparency_cannot_be_replaced_with_black(self):
        im = Image.new('RGBA', (80, 40), (255, 255, 255, 0))
        with self.assertRaises(ValueError): compare_pixels(im, im.convert('RGB'))

    def test_compression_is_checked_and_idempotent(self):
        src = self.picture(); before = src.read_bytes()
        r = process(src, self.root / 'first')
        output = self.root / 'first' / r['file']
        self.assertEqual(src.read_bytes(), before)
        self.assertTrue(r['validation']['redecoded'])
        self.assertEqual(len(list((self.root / 'first').iterdir())), 1)
        self.assertLessEqual(output.stat().st_size, src.stat().st_size)
        again = process(output, self.root / 'again')
        self.assertEqual((self.root / 'again' / again['file']).read_bytes(), output.read_bytes())

    def test_bad_encoder_never_publishes_black_candidate(self):
        src = self.picture(); original = src.read_bytes(); save = Image.Image.save
        def broken(im, fp, *args, **kwargs):
            return save(Image.new('RGB', im.size), fp, 'PNG')
        with patch.object(Image.Image, 'save', broken):
            result = process(src, self.root / 'bad')
        self.assertEqual(src.read_bytes(), original)
        self.assertTrue(result['rejectedCandidate'])
        self.assertTrue(result['retainedInput'])
        self.assertEqual((self.root / 'bad' / result['file']).read_bytes(), original)
        self.assertEqual(len(list((self.root / 'bad').iterdir())), 1)

    def test_exif_rotation_and_alpha_survive(self):
        im = Image.new('RGB', (120, 60), 'blue'); exif = Image.Exif(); exif[274] = 6
        source = self.root / 'rotated.jpg'; im.save(source, exif=exif)
        r = process(source, self.root / 'rotated', preview=True)
        self.assertEqual((r['width'], r['height']), (60, 120))
        alpha = Image.new('RGBA', (200, 100), (0, 0, 0, 0)); ImageDraw.Draw(alpha).rectangle((30, 20, 170, 80), fill=(240, 20, 30, 255))
        source = self.root / 'alpha.png'; alpha.save(source)
        r = process(source, self.root / 'alpha')
        with Image.open(self.root / 'alpha' / r['file']) as actual:
            self.assertEqual(actual.convert('RGBA').getpixel((0, 0))[3], 0)

    def test_single_version_note_reuses_one_photo_without_original_or_gallery_copy(self):
        source = self.picture(); photo = process(source, self.root / 'processed')
        manifest = archive('2026-01-01', 'test', [self.root / 'processed' / photo['file']], self.root / 'archive', True)
        self.assertEqual(manifest['photos'][0]['originalPath'], manifest['photos'][0]['compressedPath'])
        poster = self.root / 'poster.png'; Image.new('RGB', (1200, 1600), 'white').save(poster)
        input = self.root / 'document.json'; input.write_text(json.dumps({'date': '2026-01-01', 'sourceText': 'test', 'body': 'test', 'title': 'test', 'events': [], 'poster': str(poster), 'photoArchive': str(self.root / 'archive/archive-manifest.json')}))
        note = build(input, self.root / 'notes')
        self.assertIn('|---|---|---|', note.read_text())
        photos = list((self.root / 'notes/attachments').rglob('*照片*'))
        self.assertEqual(len(photos), 1)
        self.assertFalse(list((self.root / 'notes/attachments').rglob('original')))


if __name__ == '__main__': unittest.main()
