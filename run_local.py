#!/usr/bin/env python3
"""Run Campora's API and frontend together for local development."""

import os
import signal
import subprocess
import sys
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parent
children: list[subprocess.Popen] = []


def stop_children(*_):
    for child in children:
        if child.poll() is None:
            child.terminate()
    for child in children:
        if child.poll() is None:
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                child.kill()
    raise SystemExit(0)


def main():
    environment = os.environ.copy()
    children.append(subprocess.Popen([sys.executable, "server.py"], cwd=ROOT, env=environment))
    children.append(subprocess.Popen([sys.executable, "frontend_server.py"], cwd=ROOT, env=environment))
    signal.signal(signal.SIGINT, stop_children)
    signal.signal(signal.SIGTERM, stop_children)
    print("Campora is starting. Frontend: http://127.0.0.1:5173 · API: http://127.0.0.1:8000", flush=True)
    try:
        while True:
            stopped = [child for child in children if child.poll() is not None]
            if stopped:
                stop_children()
            time.sleep(0.5)
    except KeyboardInterrupt:
        stop_children()


if __name__ == "__main__":
    main()
