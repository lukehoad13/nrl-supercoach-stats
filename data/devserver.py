"""Local static file server with caching disabled, for iterating on site/ without stale-cache surprises."""
import functools
import http.server
import sys

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        super().end_headers()


handler = functools.partial(NoCacheHandler, directory="../site")
http.server.ThreadingHTTPServer(("", port), handler).serve_forever()
