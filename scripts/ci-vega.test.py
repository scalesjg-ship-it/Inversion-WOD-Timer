#!/usr/bin/env python3
"""Checks that GitHub CI typechecks and tests the Vega project."""

from __future__ import annotations

import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORKFLOW = (ROOT / ".github" / "workflows" / "ci.yml").read_text()


class VegaCiWorkflowTests(unittest.TestCase):
    def test_root_job_still_lints_typechecks_and_tests(self):
        self.assertIn("name: Lint, typecheck, and test", WORKFLOW)
        self.assertIn("run: npm run lint", WORKFLOW)
        self.assertIn("run: npm run typecheck", WORKFLOW)
        self.assertIn("run: npm test", WORKFLOW)

    def test_vega_job_is_separate_and_uses_both_lockfiles(self):
        self.assertIn("name: Vega typecheck and test", WORKFLOW)
        self.assertIn("node-version: 22", WORKFLOW)
        self.assertIn("package-lock.json", WORKFLOW)
        self.assertIn("vega/package-lock.json", WORKFLOW)
        self.assertIn("run: npm ci", WORKFLOW)
        self.assertIn("run: npm --prefix vega ci", WORKFLOW)
        self.assertIn("run: npm --prefix vega run typecheck", WORKFLOW)
        self.assertIn("run: npm --prefix vega test", WORKFLOW)

    def test_vega_job_does_not_require_the_amazon_sdk_binary(self):
        vega_job = WORKFLOW.split("name: Vega typecheck and test", 1)[1]
        self.assertNotIn("kepler", vega_job.lower())
        self.assertNotIn("vega sdk", vega_job.lower())
        self.assertNotIn("build-vega", vega_job)


if __name__ == "__main__":
    unittest.main()
