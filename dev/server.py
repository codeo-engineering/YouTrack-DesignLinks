# Copyright 2026 Codeo
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

"""Development server.   python dev/server.py [port]
Serves the app folder like YouTrack serves app files (readable for sandboxed frames), and draws the fake designs."""
import html
import os
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def drawing(q):
    w, h, hue = int(q.get('w', ['800'])[0]), int(q.get('h', ['600'])[0]), int(q.get('hue', ['210'])[0])
    k = float(q.get('scale', ['1'])[0])
    name = html.escape(q.get('name', ['Design'])[0])
    u = min(w, h) / 20
    lines = ''.join(f'<rect x="{u*2}" y="{u*(7+i*2)}" width="{(w-u*4)*f}" height="{u}" rx="{u/3}" fill="hsl({hue} 20% 82%)"/>'
                    for i, f in enumerate((.9, .7, .8, .4)))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w*k:.0f}" height="{h*k:.0f}" viewBox="0 0 {w} {h}">'
            f'<rect width="{w}" height="{h}" fill="#fff"/><rect width="{w}" height="{u*4}" fill="hsl({hue} 60% 40%)"/>'
            f'<text x="{u*2}" y="{u*2.6}" font-family="sans-serif" font-size="{u*1.4}" fill="#fff">{name}</text>{lines}'
            f'<rect x="{u*2}" y="{h-u*4}" width="{u*7}" height="{u*2}" rx="{u/2}" fill="hsl({hue} 60% 40%)"/></svg>').encode()


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != '/dev/picture':
            return super().do_GET()
        query = parse_qs(url.query)
        time.sleep(float(query.get('wait', ['0'])[0]))
        data = drawing(query)
        self.send_response(200)
        self.send_header('Content-Type', 'image/svg+xml')
        self.send_header('Content-Length', str(len(data)))
        try:
            self.end_headers()
            self.wfile.write(data)
        except ConnectionError:
            pass  # the viewer no longer needs this picture

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    # several browsers load many small files at once
    request_queue_size = 256


def make(port=0):
    Handler.extensions_map['.js'] = 'text/javascript'
    return Server(('127.0.0.1', port), lambda *a: Handler(*a, directory=ROOT))


if __name__ == '__main__':
    server = make(int(sys.argv[1]) if len(sys.argv) > 1 else 8767)
    print(f'http://127.0.0.1:{server.server_port}/dev/host.html')
    server.serve_forever()
