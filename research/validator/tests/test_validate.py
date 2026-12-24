import json
import unittest

from validator import SCHEMA_DIR, validate


def example(name: str) -> dict:
    return json.loads((SCHEMA_DIR / "examples" / f"{name}.json").read_text("utf-8"))


class ValidateTest(unittest.TestCase):
    def test_examples_are_valid(self):
        for name in ("strategy", "trial"):
            self.assertEqual(validate(name, example(name)), [])

    def test_approval_requires_who_and_when(self):
        record = example("trial") | {"decision": {"status": "approved"}}
        self.assertTrue(validate("trial", record))

    def test_live_mode_is_rejected(self):
        self.assertTrue(validate("trial", example("trial") | {"mode": "live"}))

    def test_timestamp_must_be_utc(self):
        record = example("strategy") | {"created_at": "2026-01-02T12:00:00+09:00"}
        self.assertTrue(validate("strategy", record))

    def test_unknown_field_is_rejected(self):
        record = example("strategy") | {"private_key": "x"}
        self.assertTrue(validate("strategy", record))


if __name__ == "__main__":
    unittest.main()
