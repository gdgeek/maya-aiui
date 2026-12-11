"""Exercise the optional outer compression without requiring Zopfli."""
import io
import json
from pathlib import Path
import runpy
import unittest
import zipfile
import zlib

pack = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/pack-compact.py'))
tighten = pack['tighten_archive']
manifest_name = pack['MANIFEST']


def sample(comment=b'', extra=None, **fields):
    files = {'VERSION': b'1234', 'pages/游戏.js': b'const cue = 1;\n' * 4000,
             'assets/icon.png': bytes(range(256))}
    if extra:
        files.update(extra)
    manifest = dict(format='aix', version='test', agent_id='test', engine='test',
                    algorithm='ed25519', digest='sha256', key_id='', package_id='test',
                    entries=[dict(path=n, size=len(data), sha256=pack['digest'](data))
                             for n, data in files.items()])
    manifest.update(fields)
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=1) as archive:
        archive.comment = comment
        archive.writestr(manifest_name, json.dumps(manifest))
        for name, data in files.items():
            method = zipfile.ZIP_STORED if name.endswith('.png') else zipfile.ZIP_DEFLATED
            archive.writestr(name, data, compress_type=method)
    return out.getvalue()


class CompactArchive(unittest.TestCase):
    def test_round_trip_preserves_all_content_order_and_metadata(self):
        raw = sample()
        small, changed = tighten(raw, zlib.compress)
        self.assertLess(len(small), len(raw))
        self.assertGreater(changed, 0)
        with zipfile.ZipFile(io.BytesIO(raw)) as a, zipfile.ZipFile(io.BytesIO(small)) as b:
            self.assertEqual(a.namelist(), b.namelist())
            self.assertIsNone(b.testzip())
            for name in a.namelist():
                self.assertEqual(a.read(name), b.read(name))
                old, new = a.getinfo(name), b.getinfo(name)
                self.assertLessEqual(new.compress_size, old.compress_size)
                for key in ('date_time', 'external_attr', 'compress_type', 'flag_bits', 'CRC'):
                    self.assertEqual(getattr(old, key), getattr(new, key))
        self.assertEqual(tighten(small, zlib.compress), (small, 0))

    def test_larger_candidates_are_ignored_byte_for_byte(self):
        raw = sample()
        self.assertEqual(tighten(raw, lambda data: zlib.compress(data, 0)), (raw, 0))

    def test_bad_replacement_is_rejected(self):
        with self.assertRaisesRegex(ValueError, 'Invalid replacement'):
            tighten(sample(), lambda data: zlib.compress(b'wrong'))

    def test_unfamiliar_envelopes_are_never_stripped(self):
        raw = sample()
        for data in (sample(key_id='signed'), sample(signature='unknown'),
                     sample(extra={'META-INF/aix/signature': b'x'}), sample(comment=b'keep'),
                     b'prefix' + raw, raw + b'trailer', raw[:-1], b''):
            with self.assertRaises(ValueError):
                tighten(data, zlib.compress)


if __name__ == '__main__':
    unittest.main()
