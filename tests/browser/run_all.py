"""Run local browser tests against a temporary Worker and synthetic accounts.

    python tests/browser/run_all.py
    python tests/browser/run_all.py tracker

Build first. Live AI checks require their own explicit environment switches.
This runner never starts, stops or uses the developer's preview on port 8766.
"""
import os
from pathlib import Path
import re
import subprocess
import sys
import time

from ats_fixture import worker

HERE = Path(__file__).resolve().parent
RETIRED = {"auto_apply", "batch_apply", "auto_apply_options", "auto_apply_more",
           "card_actions", "daily_run", "regional_auto_apply", "copilot", "copilot_install"}
LIVE = {"ai_output_quality": "TEST_LIVE_AI_QUALITY", "ats_optimize_live": "TEST_LIVE_ATS_OPTIMIZE",
        "live_build_timing": "TEST_LIVE_BUILD_TIMING", "live_multilingual": "TEST_LIVE_MULTILINGUAL"}
FAILURE = re.compile(r"^(?:FAIL(?:ED|URES?)?\b|ERRORS?:)|\bTEST FAILED\b", re.M)


def run(test, base, db):
    start = time.monotonic()
    env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PREVIEW_URL": base,
           "APP_CHECK_URL": base, "LOCALAPPDATA": str(db.parents[2]),
           "OP_TEST_SESSION": "free" if test.stem == "test_free_plan" else "pro"}
    if env.get("PLAYWRIGHT_PACKAGES"):
        env["PYTHONPATH"] = os.pathsep.join(filter(None, [env["PLAYWRIGHT_PACKAGES"], env.get("PYTHONPATH")]))
    try:
        proc = subprocess.run([sys.executable, str(test)], cwd=HERE, capture_output=True,
                              encoding="utf-8", errors="replace", timeout=900, env=env)
        output = proc.stdout + "\n" + proc.stderr
        ok = proc.returncode == 0 and not FAILURE.search(output)
    except subprocess.TimeoutExpired:
        ok, output = False, "Timed out after 900 seconds"
    print(f"{'PASS' if ok else 'FAIL'}  {test.name:<36} {time.monotonic()-start:6.1f}s", flush=True)
    if not ok:
        lines = output.strip().splitlines()
        actions = [line for line in lines if line.startswith("    ") and ("page." in line or "cover." in line) and not line.lstrip().startswith("File ")]
        for line in ([line for line in lines if FAILURE.search(line)] or actions[:2] + lines[-10:])[:12]:
            print("  " + line[:240], flush=True)
    return ok


def main():
    pattern = sys.argv[1] if len(sys.argv) > 1 else ""
    tests = []
    for path in sorted(HERE.glob("test_*.py")):
        name = path.stem[5:]
        if pattern not in path.name or name in RETIRED:
            continue
        if name in LIVE and os.getenv(LIVE[name]) != "1":
            print(f"SKIP  {path.name} requires {LIVE[name]}=1")
            continue
        tests.append(path)
    if not tests:
        raise SystemExit("No enabled tests matched")
    with worker() as (base, db):
        passed = sum(run(test, base, db) for test in tests)
    print(f"{passed} of {len(tests)} browser test files passed.")
    return 0 if passed == len(tests) else 1


if __name__ == "__main__":
    sys.exit(main())
