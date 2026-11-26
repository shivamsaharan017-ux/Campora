#!/usr/bin/env python3
"""Static frontend server for Campora; API requests go to server.py."""

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parent
HOST = os.environ.get("CAMPORA_FRONTEND_HOST", "127.0.0.1")
PORT = int(os.environ.get("CAMPORA_FRONTEND_PORT", "5173"))
API_BASE = os.environ.get("CAMPORA_PUBLIC_API_BASE", "http://127.0.0.1:8000").rstrip("/")
STATIC_FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/firebase-config.js": ("firebase-config.js", "text/javascript; charset=utf-8"),
    "/firebase-cloud.js": ("firebase-cloud.js", "text/javascript; charset=utf-8"),
    "/starter-guides.json": ("starter-guides.json", "application/json; charset=utf-8"),
}


class FrontendHandler(BaseHTTPRequestHandler):
    server_version = "CamporaFrontend/1.0"
    sys_version = ""

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/config.js":
            body = f"window.CAMPORA_API_BASE = {json.dumps(API_BASE)};\n".encode("utf-8")
            self.send_bytes(body, "text/javascript; charset=utf-8")
            return
        item = STATIC_FILES.get(path)
        if not item:
            self.send_error(404, "Frontend file not found")
            return
        filename, content_type = item
        data = (ROOT / filename).read_bytes()
        self.send_bytes(data, content_type)

    def send_bytes(self, data: bytes, content_type: str):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt, *args):
        super().log_message(fmt, *args)


def main():
    server = ThreadingHTTPServer((HOST, PORT), FrontendHandler)
    server.daemon_threads = True
    print(f"Campora frontend is running at http://{HOST}:{PORT}")
    print(f"API base: {API_BASE}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Campora frontend.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
