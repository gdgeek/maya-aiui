"""Exercise the same FFmpeg path used by the offline glasses build."""
import math
import os
from pathlib import Path
import runpy
import struct
import tempfile
import unittest
import wave

ROOT = Path(__file__).resolve().parents[1]
pack = runpy.run_path(str(ROOT / 'scripts/pack-compact.py'))
ffmpeg = os.environ.get('FFMPEG', 'ffmpeg')


class StarBars(unittest.TestCase):
    def test_each_release_bar_keeps_all_eight_beats_and_exact_duration(self):
        with tempfile.TemporaryDirectory() as tmp:
            for name in pack['STARS']:
                path = Path(tmp) / 'bar.wav'
                path.write_bytes((ROOT / name).read_bytes())
                report = pack['compact_star'](ffmpeg, path)
                self.assertGreaterEqual(report['minBeatSnrDb'], 70)
                with wave.open(str(path)) as wav:
                    self.assertEqual((wav.getnchannels(), wav.getsampwidth()), (1, 2))
                    self.assertEqual((wav.getnframes(), wav.getframerate()), (16000, 16000))
                compact = path.read_bytes()
                self.assertEqual(report['sha256'], pack['digest'](compact))
                self.assertIsNone(pack['compact_star'](ffmpeg, path))
                self.assertEqual(path.read_bytes(), compact)

    def test_changed_format_or_lost_quiet_warning_keeps_the_original(self):
        # A quiet high note disappears at 16 kHz. The loud bass in the
        # other seven beats must not mask that loss in a whole-bar average.
        values = [round(22000*math.sin(2*math.pi*320*i/22050)) if i<19294 else
                  round(4*math.sin(2*math.pi*9200*i/22050)) for i in range(22050)]
        pcm = struct.pack('<22050h', *values)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'bar.wav'
            for original in (pack['pcm_bar'](22050, pcm), pack['pcm_bar'](22050, pcm[:-2]),
                             pack['pcm_bar'](44100, pcm), pack['pcm_bar'](22050, pcm)+b'metadata'):
                path.write_bytes(original)
                self.assertIsNone(pack['compact_star'](ffmpeg, path))
                self.assertEqual(path.read_bytes(), original)


if __name__ == '__main__':
    unittest.main()
