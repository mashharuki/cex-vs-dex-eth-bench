"""使い方: python -m validator <strategy|trial> <file.json>..."""

import json
import sys
from pathlib import Path

from validator import validate


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__, file=sys.stderr)
        return 2
    schema_name, *files = argv
    failed = False
    for file in files:
        record = json.loads(Path(file).read_text(encoding="utf-8"))
        errors = validate(schema_name, record)
        failed = failed or bool(errors)
        print(f"{file}: {'NG' if errors else 'OK'}")
        for error in errors:
            print(f"  {error}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
