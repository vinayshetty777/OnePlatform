"""Runs every browser test against the local preview and prints a summary.

    python tests/browser/run_all.py            all tests
    python tests/browser/run_all.py tracker    only tests whose file name contains "tracker"

Starts `node preview.mjs --cv` when nothing is listening on port 8766, and stops it afterwards. The free-plan test
and auto-apply tests need the preview started with --free-plan or --mail-sink, so they run last against a preview restarted with that flag; a preview
that was already running is restarted normally afterwards. Needs Playwright with Microsoft Edge (see common.py).
"""
import os, sys, subprocess, socket, time, pathlib

HERE = pathlib.Path(__file__).resolve().parent
PROJECT = HERE.parents[1]
PORT = 8766

def listening():
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", PORT)) == 0

def stop_preview():
    if os.name == "nt":
        subprocess.run(["powershell", "-NoProfile", "-Command",
            f"Get-NetTCPConnection -LocalPort {PORT} -State Listen -ErrorAction SilentlyContinue | "
            "Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force }"], capture_output=True)
    else:
        subprocess.run(["sh", "-c", f"kill $(lsof -t -i:{PORT}) 2>/dev/null"], capture_output=True)
    for _ in range(40):
        if not listening(): return
        time.sleep(0.25)

LOG = HERE / "output" / "preview.log"

def start_preview(*flags):
    LOG.parent.mkdir(exist_ok=True)
    proc = subprocess.Popen(["node", "preview.mjs", "--cv", *flags], cwd=PROJECT,
                            stdout=open(LOG, "w", encoding="utf8"), stderr=subprocess.STDOUT)
    for _ in range(60):
        if listening(): return proc
        time.sleep(0.25)
    raise SystemExit("The preview did not start on port %d." % PORT)

def ok_guess(lines, out):
    return out is not None and out.returncode == 0 and bool(lines) and "PASSED" in lines[-1]

def run(test):
    start = time.time()
    env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PREVIEW_LOG": str(LOG)}
    try:
        out = subprocess.run([sys.executable, str(test)], cwd=HERE, capture_output=True, text=True, encoding="utf-8", timeout=900, env=env)
        text = (out.stdout or "") + (out.stderr or "")
    except subprocess.TimeoutExpired:
        text, out = "TIMEOUT", None
    lines = [l for l in text.strip().splitlines() if l.strip()]
    last = lines[-1] if lines else ""
    ok = out is not None and out.returncode == 0 and ("PASSED" in last or "ALL" in last) and "FAIL" not in last
    failures = [l for l in lines if l.startswith("FAIL")][:5] or ([] if ok_guess(lines, out) else lines[-8:])
    return ok, last, failures, time.time() - start

def main():
    pattern = sys.argv[1] if len(sys.argv) > 1 else ""
    tests = sorted(t for t in HERE.glob("test_*.py") if pattern in t.name)
    # Auto Apply is paused; its archived feature tests require the retired routes.
    paused = {"test_auto_apply.py","test_batch_apply.py","test_auto_apply_options.py","test_auto_apply_more.py",
              "test_card_actions.py","test_daily_run.py","test_regional_auto_apply.py","test_copilot.py","test_copilot_install.py"}
    tests = [t for t in tests if t.name not in paused]
    special = {"test_free_plan.py": ["--free-plan"]}
    normal = [t for t in tests if t.name not in special]
    flagged = [t for t in tests if t.name in special]
    was_running = listening()
    if not was_running: start_preview()
    results = []
    for test in normal:
        ok, last, failures, secs = run(test)
        results.append((test.name, ok, last, failures, secs))
        print(f"{'PASS' if ok else 'FAIL'}  {test.name:<32} {secs:5.0f}s  {'' if ok else last[:120]}", flush=True)
        for f in failures: print("        " + f)
    for test in flagged:
        stop_preview(); start_preview(*special[test.name])
        ok, last, failures, secs = run(test)
        results.append((test.name, ok, last, failures, secs))
        print(f"{'PASS' if ok else 'FAIL'}  {test.name:<32} {secs:5.0f}s  {'' if ok else last[:120]}", flush=True)
        for f in failures: print("        " + f)
    if flagged:
        stop_preview()
        if was_running: start_preview()
    elif not was_running:
        stop_preview()
    passed = sum(1 for r in results if r[1])
    print(f"\n{passed} of {len(results)} browser test files passed.")
    sys.exit(0 if passed == len(results) else 1)

if __name__ == "__main__":
    main()
