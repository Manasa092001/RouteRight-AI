"""One-command local runner for RouteRight AI.

Starts both the FastAPI backend (port 8000) and Vite frontend (port 5173).
Usage: python run_local.py
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time


def main() -> None:
    root = os.path.dirname(os.path.abspath(__file__))
    npm_bin = shutil.which("npm.cmd") or shutil.which("npm")
    if not npm_bin:
        print("Error: npm not found on PATH. Please install Node.js.")
        sys.exit(1)

    print("Starting RouteRight AI backend on http://127.0.0.1:8000 ...")
    backend_proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8000"],
        cwd=root,
    )

    print("Starting RouteRight AI frontend on http://127.0.0.1:5173 ...")
    frontend_proc = subprocess.Popen(
        [npm_bin, "run", "dev:frontend"],
        cwd=root,
    )

    try:
        while True:
            if backend_proc.poll() is not None or frontend_proc.poll() is not None:
                break
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nShutting down RouteRight AI...")
    finally:
        for proc in (frontend_proc, backend_proc):
            if proc.poll() is None:
                proc.terminate()


if __name__ == "__main__":
    main()
