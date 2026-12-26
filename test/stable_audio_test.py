"""Run with the optional Stable Audio environment. No model or GPU required."""

import runpy
import unittest
from pathlib import Path

import numpy as np

shape_take = runpy.run_path(str(Path(__file__).resolve().parents[1] / "lib" / "stable_audio.py"))["shape_take"]


class ShortTake(unittest.TestCase):
    def test_excerpt_keeps_delayed_attack_and_stereo_image(self):
        source = np.zeros((24000, 2), dtype=np.float32)
        source[16000:, 0] = .3
        source[16000:, 1] = -.15
        result = shape_take(source, 4000, 8000, np)
        self.assertEqual(result.shape, (4000, 2))
        self.assertEqual(np.argmax(result[:, 0]), 80)
        self.assertTrue(np.array_equal(result[:, 0], -2 * result[:, 1]))
        self.assertTrue(np.all(result[[0, -1]] == 0))
        self.assertGreater(source[-1, 0], .29)
        self.assertLessEqual(float(np.max(np.abs(result))), .781)

    def test_quiet_source_and_joint_headroom(self):
        normal = np.zeros((44100, 1), dtype=np.float32)
        normal[50] = .74
        self.assertTrue(np.array_equal(shape_take(normal, len(normal), 44100, np), normal))
        normal[80] = 2
        output = shape_take(normal, len(normal), 44100, np)
        self.assertAlmostEqual(float(output.max()), .98, places=5)
        self.assertAlmostEqual(float(output[50, 0]), .74 * .49, places=5)

    def test_excerpt_leaves_resampling_headroom(self):
        source = np.zeros((24000, 2), dtype=np.float32)
        source[1000, 0] = 1.2
        excerpt = shape_take(source, 4000, 8000, np)
        self.assertAlmostEqual(float(np.max(excerpt)), .78, places=5)

    def test_reject_failed_decodes(self):
        for value in (np.nan, np.inf, 0, -1.5, 2.0):
            with self.assertRaises(ValueError):
                shape_take(np.full((24000, 2), value, dtype=np.float32), 8000, 8000, np)


if __name__ == "__main__":
    unittest.main()
