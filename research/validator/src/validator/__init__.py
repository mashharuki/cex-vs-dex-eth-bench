"""schemas/ の JSON Schema で記録を検査する。"""

import json
from pathlib import Path

from jsonschema import Draft7Validator

SCHEMA_DIR = Path(__file__).resolve().parents[4] / "schemas"


def validate(schema_name: str, record: object) -> list[str]:
    """record を schemas/<schema_name>.schema.json で検査し、エラーの一覧を返す。"""
    path = SCHEMA_DIR / f"{schema_name}.schema.json"
    schema = json.loads(path.read_text(encoding="utf-8"))
    Draft7Validator.check_schema(schema)
    return [
        f"{error.json_path}: {error.message}"
        for error in Draft7Validator(schema).iter_errors(record)
    ]
