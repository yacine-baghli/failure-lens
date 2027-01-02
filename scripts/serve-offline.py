"""Local demo server for the packaged static site. Python 3.9+, no dependencies."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
from urllib.parse import unquote
import webbrowser

WEB = Path(__file__).resolve().parent / "web"
TYPES = {
    ".css": "text/css", ".html": "text/html", ".js": "text/javascript",
    ".json": "application/json", ".wasm": "application/wasm",
    ".mp4": "video/mp4", ".vtt": "text/vtt", ".srt": "application/x-subrip",
    ".glb": "model/gltf-binary",
    ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg",
    ".woff2": "font/woff2", ".txt": "text/plain",
}


def interval(size, header):
    """HTML video uses single byte ranges to seek, including Safari's first probe."""
    if not header:
        return 0, size
    m = re.fullmatch(r"bytes=(\d{0,18})-(\d{0,18})", header)
    if not m or not any(m.groups()):
        return None
    a, b = m.groups()
    if a:
        start, stop = int(a), min(size, int(b) + 1) if b else size
    else:
        start, stop = max(0, size - int(b)), size
    return (start, stop) if start < stop else None


class Preview(ThreadingHTTPServer):
    # A page can request a worker, WebAssembly, fonts, video and the rig at
    # once. Python 3.9's default listen queue allows only five connections.
    request_queue_size = 128


class Asset(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 25

    def handle(self):
        try:
            super().handle()
        except (BrokenPipeError, ConnectionResetError):
            pass  # The viewer scrubbed or switched tabs.

    def do_GET(self):
        self.send_file(True)

    def do_HEAD(self):
        self.send_file(False)

    def send_file(self, include_body):
        route = unquote(self.path.split("?", 1)[0])
        path = self.server.files.get(route)
        if path is None or not path.is_file():
            self.send_error(404)
            return
        size = path.stat().st_size
        part = self.headers.get("Range")
        span = interval(size, part)
        if span is None:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        start, stop = span
        self.send_response(206 if part else 200)
        if part:
            self.send_header("Content-Range", f"bytes {start}-{stop-1}/{size}")
        self.send_header("Content-Type", TYPES[path.suffix])
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(stop - start))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if include_body:
            with path.open("rb") as f:
                f.seek(start)
                while start < stop:
                    chunk = f.read(min(256 * 1024, stop - start))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    start += len(chunk)

    def log_message(self, *args):
        pass


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--no-open", action="store_true", help="Print the local URL only")
    args.add_argument("--port", default=0, type=int, help="By default use a free port")
    options = args.parse_args()
    if not (WEB / "index.html").is_file():
        raise SystemExit("Extract the entire offline archive before launching.")
    # Only share the bundled web assets on this computer. No uploads or API.
    with Preview(("127.0.0.1", options.port), Asset) as server:
        server.files = {
            "/" + f.relative_to(WEB).as_posix(): f for f in WEB.rglob("*")
            if f.is_file() and f.suffix in TYPES and not f.is_symlink()
            and WEB in f.resolve().parents
        }
        server.files["/"] = server.files["/index.html"]
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Failure Lens\n{url}\nKeep this window open. Press Ctrl+C to finish.", flush=True)
        if not options.no_open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
