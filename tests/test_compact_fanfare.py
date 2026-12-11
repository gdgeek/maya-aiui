"""Check the shipped glasses fanfare and catch errors hidden by track averages."""
import hashlib
import os
from pathlib import Path
import runpy
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
pack = runpy.run_path(str(ROOT / 'scripts/pack-compact.py'))
check = pack['check_fanfare']
encoder = os.environ.get('FFMPEG', 'ffmpeg')
master = ROOT / 'assets/music/clear.wav'
release = master.with_suffix('.ogg')


class Fanfare(unittest.TestCase):
    def test_release_matches_master(self):
        report = check(encoder, master, release)
        self.assertEqual(report['samples48k'], 74400)
        self.assertGreaterEqual(report['minCorrelation'], .95)
        self.assertLessEqual(report['maxDeltaDb'], .5)
        self.assertEqual(report['sha256'], hashlib.sha256(release.read_bytes()).hexdigest())

    def test_truncation_and_local_damage(self):
        pcm = list(pack['decode'](encoder, master))
        for fault, damaged, message in [
            ('tail', pcm[:-1], 'last 1.55'),
            ('missing beat', pcm[:24000] + [0.0]*2400 + pcm[26400:], 'Missing'),
            ('quiet beat', pcm[:24000] + [x*.7 for x in pcm[24000:26400]] + pcm[26400:], '0.50s'),
        ]:
            with self.subTest(fault=fault), patch.dict(check.__globals__, {
                'decode': lambda _, path: pcm if path == master else damaged
            }), self.assertRaisesRegex(ValueError, message):
                check(encoder, master, release)
