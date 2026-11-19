# Local production performance benchmark

`benchmark-performance.py` measures the built application without modifying its source or adding analytics. It uses Python Playwright and psutil already available on the measurement machine, plus the project's installed `socket.io-client` for silent bots. Chrome is launched headless from `C:\Program Files\Google\Chrome\Application\chrome.exe`.

On another Windows machine, install Node project dependencies with `npm ci` and the optional measurement tools with `python -m pip install playwright psutil`. These Python tools are only for local measurements and are not shipped in the web app or Docker runtime. Install Chrome at the path above, or adjust `CHROME` in the script for that machine.

```powershell
python scripts/benchmark-performance.py --help
python scripts/benchmark-performance.py --app-dir .cache/performance/baseline --label baseline-measurement
python scripts/benchmark-performance.py --label optimized-measurement
python scripts/benchmark-compare.py .cache/performance/baseline-measurement .cache/performance/optimized-measurement
```

Build first in a separate step. For a frozen comparison, copy `client/dist`, `dist`, and `package.json` beneath one snapshot directory inside this repository; its server resolves the existing parent `node_modules`. The script starts and closes its own Node server on port 4321. Do not run other builds, browser tests, or benchmarks at the same time. Windows execution environments that deny loopback sockets must permit Python, Chrome, and Node to access localhost.

Each run covers anfield/tottenham, 1440×900 desktop/390×844 mobile viewport, and 1/20 participants. A 20-participant case has one browser and 19 Socket.IO bots, each sending validated movement at 10 Hz. Bots do not enable voice. Every case gets a fresh browser context, waits for the playable video and all participants, warms up for 5 seconds, then measures a 15-second near-stand scenario: sit and face the screen, stand, walk forward/back with keyboard input, and rotate the camera with mouse or emulated touch. The mobile scenario uses the same keyboard movement to hold the movement workload constant; it is not a touch-control acceptance test.

Mobile scenario version 2 aligns the entire canvas inside the viewport before warmup, after each control click, and before camera gestures. It records scrollY, canvas CSS bounds, viewport size, and hit-tested touch start/end points. A clipped canvas, a touch outside the canvas, or document scrolling during the camera gesture fails the run. The 500 ms render samples also verify that the canvas remains visible throughout measurement.

Earlier mobile observations lacked alignment evidence and may include different page scroll positions; treat them as exploratory observations rather than controlled comparisons. The comparison script rejects them, while `--devices pc` can still compare the unchanged desktop scenarios. For the corrected mobile comparison, run these commands sequentially after all other tests/builds have stopped:

```powershell
python scripts/benchmark-performance.py --app-dir .cache/performance/baseline --label baseline-mobile-aligned --devices mobile
python scripts/benchmark-performance.py --label final-mobile-aligned --devices mobile
python scripts/benchmark-compare.py .cache/performance/baseline-mobile-aligned .cache/performance/final-mobile-aligned
python scripts/benchmark-compare.py .cache/performance/baseline-measurement .cache/performance/final-measurement --devices pc
```

Output beneath `.cache/performance/<label>` includes raw rAF intervals, frame percentiles, Long Tasks, renderer/driver, draw-call and triangle diagnostics, effective canvas DPR, CDP CPU timing, server CPU time/RSS, video progression, console/page errors, screenshots, and bot correction/packet counters. Screenshots are captured after the measurement window. `--profile` adds a separate anfield desktop 20-person CPU profile; never combine its timing with unprofiled results.

These are observations on one local Windows PC and its reported hardware GPU. Mobile uses DPR 1, with no CPU/network throttling, and measures a smaller viewport on that same PC. It does not measure real phone frame rates, thermal behavior, mobile data, or multi-person microphone quality. rAF rate can exceed 60 Hz on a high-refresh-rate host; it is not a guaranteed end-user FPS. The 15-second scenario is a repeatable diagnostic, not a capacity certification.

The comparison rejects changed renderers, unexpected participants, voice/profile measurements, page/console errors, stopped video, changed DPR, legacy mobile measurements, and mismatched mobile viewport geometry. For an explicitly separate adaptive-resolution experiment, `--allow-quality-change` permits only DPR differences and includes the measured DPR range and an equal-quality disclaimer. Keep its output separate from the fixed-DPR comparison. The optional benchmark `--device-scale-factor` sets the emulated display DPR; the application may clamp its actual rendering DPR, so always inspect the measured value.
