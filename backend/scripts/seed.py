"""CLI script to initialize, seed, or reset the SEVA-LEDGER database."""

import argparse
from pathlib import Path
import sys

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.database import Base, SessionLocal, engine  # noqa: E402
from app.services.seed_service import seed_demo_data  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description="Seed or reset SEVA-LEDGER demo database.")
    parser.add_argument("--reset", action="store_true", help="Drop and recreate all tables before seeding.")
    args = parser.parse_args()

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        result = seed_demo_data(db, reset=args.reset)
        print(result)
    finally:
        db.close()


if __name__ == "__main__":
    main()
