"""Run with Python 3 and the same FFMPEG used by scripts/pack-compact.py."""
import os
from pathlib import Path
import runpy
import struct
import zlib
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
pack = runpy.run_path(str(ROOT / 'scripts/pack-compact.py'))
ffmpeg = os.environ.get('FFMPEG', 'ffmpeg')


class Cards(unittest.TestCase):
    def test_optional_png_streams_preserve_rows_chunks_and_alpha(self):
        def chunk(kind, data):
            return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))

        header = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 64, 64, 8, 4, 0, 0, 0))
        density = chunk(b'pHYs', struct.pack('>IIB', 2835, 2835, 1))
        # Keep the Sub filter and hidden shades under transparent pixels.
        rows = (b'\1' + b'\1\0' * 64) * 64
        stream = zlib.compress(rows, 0)
        blocks = b''.join(chunk(b'IDAT', stream[i:i+19]) for i in range(0, len(stream), 19))
        original = header + density + blocks + chunk(b'IEND', b'')
        tighten = pack['tighten_png']
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'test.png'
            path.write_bytes(original)
            report = tighten(ffmpeg, path, zlib.compress)
            encoded = path.read_bytes()
            self.assertEqual(report, dict(originalBytes=len(original), compactBytes=len(encoded),
                                          sha256=pack['digest'](encoded)))
            self.assertLess(len(encoded), len(original))
            self.assertTrue(encoded.startswith(header + density))
            chunks = list(pack['png_chunks'](encoded))
            for _, raw in chunks:
                self.assertEqual(raw[-4:], struct.pack('>I', zlib.crc32(raw[4:-4])))
            parts = [raw[8:-4] for key, raw in chunks if key == b'IDAT']
            self.assertLessEqual(max(map(len, parts)), 19)
            self.assertEqual(zlib.decompress(b''.join(parts)), rows)
            self.assertEqual(pack['card_pixels'](ffmpeg, original), pack['card_pixels'](ffmpeg, encoded))
            self.assertIsNone(tighten(ffmpeg, path, lambda data: zlib.compress(data, 0)))
            self.assertEqual(path.read_bytes(), encoded)

    def test_optional_png_rejects_bad_data_and_skips_unknown_layouts(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'test.png'
            png = (ROOT / pack['INTRO'][0]).read_bytes()
            tighten = pack['tighten_png']
            path.write_bytes(png)
            with self.assertRaisesRegex(ValueError, 'scanlines changed'):
                tighten(ffmpeg, path, lambda data: zlib.compress(b'wrong'))
            self.assertEqual(path.read_bytes(), png)
            corrupt = png[:-1] + bytes([png[-1] ^ 1])
            path.write_bytes(corrupt)
            with self.assertRaisesRegex(ValueError, 'Invalid PNG CRC'):
                tighten(ffmpeg, path, zlib.compress)
            self.assertEqual(path.read_bytes(), corrupt)
            extra = b'tEXtComment\0Example'
            unknown = png[:33] + struct.pack('>I', len(extra)-4) + extra + struct.pack('>I', zlib.crc32(extra)) + png[33:]
            path.write_bytes(unknown)
            self.assertIsNone(tighten(ffmpeg, path, zlib.compress))
            self.assertEqual(path.read_bytes(), unknown)

    def test_lossless_idat_repack(self):
        def chunk(kind, payload):
            return struct.pack('>I', len(payload)) + kind + payload + struct.pack('>I', zlib.crc32(kind + payload))

        header = chunk(b'IHDR', struct.pack('>IIBBBBB', 128, 64, 8, 0, 0, 0, 0))
        density = chunk(b'pHYs', struct.pack('>IIB', 1, 1, 0))
        trailer = chunk(b'tEXt', b'Comment\0After image') + chunk(b'IEND', b'')
        rows = b''.join(b'\0' + bytes((x + y) % 256 for x in range(128)) for y in range(64))
        stream = zlib.compress(rows, 0)
        original = (b'\x89PNG\r\n\x1a\n' + header + density
                    + b''.join(chunk(b'IDAT', stream[i:i+128]) for i in range(0, len(stream), 128))
                    + trailer)
        encoded = pack['repack_pixels'](original)
        self.assertLess(len(encoded), len(original))
        self.assertEqual(pack['repack_pixels'](encoded), encoded)
        self.assertEqual(pack['card_pixels'](ffmpeg, encoded), pack['card_pixels'](ffmpeg, original))
        chunks = list(pack['png_chunks'](encoded))
        self.assertEqual(b''.join(raw for kind, raw in chunks if kind != b'IDAT'), header + density + trailer)
        parts = []
        for kind, raw in chunks:
            self.assertEqual(raw[-4:], struct.pack('>I', zlib.crc32(raw[4:-4])))
            if kind == b'IDAT':
                self.assertLessEqual(len(raw[8:-4]), 128)
                parts.append(raw[8:-4])
        self.assertEqual(zlib.decompress(b''.join(parts)), rows)

    def test_threshold_and_alpha(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'card.png'
            for pixel, convert in [((104, 100, 100, 255), True),
                                   ((106, 100, 100, 255), False),
                                   ((100, 100, 100, 254), False)]:
                # One exceptional pixel must be enough to keep the original.
                data = bytes((100, 100, 100, 255)) * 4095 + bytes(pixel)
                subprocess.run([ffmpeg, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt',
                                'rgba', '-s', '64x64', '-i', 'pipe:0', '-frames:v', '1',
                                '-compression_level', '0', path], input=data, check=True)
                original = path.read_bytes()
                result = pack['compact_card'](ffmpeg, path)
                if convert:
                    self.assertEqual(result['maxChannelDelta'], 3)
                    self.assertLess(path.stat().st_size, len(original))
                    size, rgba = pack['card_pixels'](ffmpeg, path.read_bytes())
                    self.assertEqual(size, (64, 64))
                    self.assertEqual(rgba[-4:], bytes((101, 101, 101, 255)))
                    # A second pass that saves nothing must leave the file alone.
                    before = path.read_bytes()
                    self.assertIsNone(pack['compact_card'](ffmpeg, path))
                    self.assertEqual(path.read_bytes(), before)
                else:
                    self.assertIsNone(result)
                    self.assertEqual(path.read_bytes(), original)


class Avatar(unittest.TestCase):
    def test_rgba_density_and_fallbacks(self):
        def chunk(kind, value):
            return (struct.pack('>I', len(value)) + kind + value
                    + struct.pack('>I', zlib.crc32(kind + value)))

        density = chunk(b'pHYs', struct.pack('>IIB', 2835, 2835, 1))
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'avatar.png'
            # A full alpha ramp, including hidden colour under transparent pixels.
            pixels = bytes(v for i in range(4096) for v in (i % 173,)*3 + (i % 256,))
            for variant in ('gray', 'colour', 'metadata'):
                rgba = bytes((1,)) + pixels[1:] if variant == 'colour' else pixels
                subprocess.run([ffmpeg, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt',
                                'rgba', '-s', '64x64', '-i', 'pipe:0', '-frames:v', '1',
                                '-compression_level', '0', path], input=rgba, check=True)
                png = path.read_bytes()
                extra = chunk(b'tEXt', b'Author\0Example') if variant == 'metadata' else b''
                original = png[:8] + b''.join(
                    data + (density + extra if key == b'IHDR' else b'')
                    for key, data in pack['png_chunks'](png) if key != b'pHYs')
                path.write_bytes(original)
                report = pack['compact_avatar'](ffmpeg, path)
                encoded = path.read_bytes()
                if variant == 'gray':
                    self.assertLess(report['compactBytes'], report['originalBytes'])
                    self.assertEqual(encoded[24:26], bytes((8, 4)))
                    self.assertIn(density, encoded)
                    self.assertEqual(pack['card_pixels'](ffmpeg, encoded), ((64, 64), rgba))
                    self.assertIsNone(pack['compact_avatar'](ffmpeg, path))
                    self.assertEqual(path.read_bytes(), encoded)
                else:
                    self.assertIsNone(report)
                    self.assertEqual(encoded, original)


if __name__ == '__main__':
    unittest.main()
