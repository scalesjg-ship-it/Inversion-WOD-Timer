"""Load the hyphenated CI test files for `python3 -m unittest`.

`unittest` splits names on `.` and skips modules whose names contain `-`, so
`python3 -m unittest scripts/ci-ios-signing.test.py` never collects these tests.
"""

from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path

_FILES = (
    "ci-ios-signing.test.py",
    "ci-tvos-signing.test.py",
    "ci-watch-screenshots.test.py",
    "ci-vega.test.py",
)


def _load(filename: str):
    path = Path(__file__).with_name(filename)
    name = filename.removesuffix(".py").replace("-", "_").replace(".", "_")
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise ImportError(f"cannot load {path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def load_tests(loader: unittest.TestLoader, tests: unittest.TestSuite, pattern: str | None) -> unittest.TestSuite:
    del tests, pattern
    suite = unittest.TestSuite()
    for filename in _FILES:
        suite.addTests(loader.loadTestsFromModule(_load(filename)))
    return suite
