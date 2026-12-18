#!/usr/bin/env python3
"""Local web server for SHENZHEN SOLITAIRE.

Usage:
    python server.py                # http://0.0.0.0:45987, opens the browser
    python server.py --no-browser   # do not open a browser automatically
    python server.py --port 45987 --host 0.0.0.0

Only the Python standard library is required.
"""

from __future__ import annotations

import argparse
import functools
import http.server
import socket
import socketserver
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DEFAULT_HOST = "0.0.0.0"
DEFAULT_PORT = 45987


class GameRequestHandler(http.server.SimpleHTTPRequestHandler):
    """Static files with friendly MIME types and no-cache headers for development."""

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".webp": "image/webp",
        ".woff2": "font/woff2",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".ico": "image/x-icon",
    }

    def end_headers(self) -> None:  # noqa: D401 - http.server API
        # Always serve fresh files while the clone is being tweaked.
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:  # keep the console tidy
        if "--verbose" in sys.argv:
            super().log_message(fmt, *args)


class GameServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def lan_addresses() -> list[str]:
    """Best-effort list of this machine's LAN IPv4 addresses (no external traffic)."""
    found: list[str] = []

    def add(ip: str) -> None:
        if ip and not ip.startswith("127.") and ip not in found:
            found.append(ip)

    # The routing trick: a UDP socket connect() does not send any packets but
    # tells us which local interface would be used to reach the outside world.
    for probe in ("10.255.255.255", "192.168.0.1", "8.8.8.8"):
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            sock.connect((probe, 1))
            add(sock.getsockname()[0])
        except OSError:
            pass
        finally:
            sock.close()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            add(info[4][0])
    except OSError:
        pass

    def sort_key(ip: str) -> tuple[int, int, int, int]:
        try:
            return tuple(int(part) for part in ip.split("."))  # type: ignore[return-value]
        except ValueError:
            return (999, 999, 999, 999)

    # Prefer ordinary home LAN ranges (192.168.* first, then 10.*, then others).
    def priority(ip: str) -> tuple[int, tuple[int, int, int, int]]:
        if ip.startswith("192.168."):
            p = 0
        elif ip.startswith("10."):
            p = 1
        elif ip.startswith("172."):
            p = 2
        else:
            p = 3
        return (p, sort_key(ip))

    return sorted(found, key=priority)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Serve the SHENZHEN SOLITAIRE clone on the local network."
    )
    parser.add_argument(
        "--host",
        default=DEFAULT_HOST,
        help=f"interface to bind (default: {DEFAULT_HOST})",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_PORT,
        help=f"TCP port (default: {DEFAULT_PORT})",
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="do not open the default browser automatically",
    )
    parser.add_argument("--verbose", action="store_true", help="log every HTTP request")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if not (ROOT / "index.html").is_file():
        print(
            f"error: index.html was not found next to server.py ({ROOT})",
            file=sys.stderr,
        )
        return 1

    handler = functools.partial(GameRequestHandler, directory=str(ROOT))
    try:
        server = GameServer((args.host, args.port), handler)
    except OSError as exc:
        print(
            f"error: cannot listen on {args.host}:{args.port}: {exc}", file=sys.stderr
        )
        print(
            "Is another program already using this port? Try: python server.py --port 45988",
            file=sys.stderr,
        )
        return 1

    local_url = f"http://127.0.0.1:{args.port}/"
    print("=" * 62)
    print("  SHENZHEN SOLITAIRE - local server is running")
    print("=" * 62)
    print(f"  Local:    {local_url}")
    if args.host in ("0.0.0.0", "::", ""):
        addresses = lan_addresses()
        if addresses:
            for index, ip in enumerate(addresses):
                label = "Network: " if index == 0 else "          "
                print(f"  {label} http://{ip}:{args.port}/")
        else:
            print(f"  Network:  http://<this-PC-IP>:{args.port}/")
    else:
        print(f"  Network:  http://{args.host}:{args.port}/")
    print("-" * 62)
    print("  Press Ctrl+C to stop.")
    print("=" * 62, flush=True)

    if not args.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(local_url)).start()

    try:
        server.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        print("\nStopping server...")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
