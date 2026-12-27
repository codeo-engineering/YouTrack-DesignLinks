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
"""Development only: the part of the Figma REST API that the app uses, for a real YouTrack without a Figma account, and what
Slack and a Teams workflow say to messages.

python dev/fake_figma.py [port] [folder with <picture>.png]
python dev/yt.py uploads a build of the app that asks this server instead of api.figma.com and the other two. POST /_do changes
the designs, as a person in Figma would: {"touch": "5:3", "by": "Maya Patel", "picture": "payment", "status": "READY_FOR_DEV"}. With
"file" it does so only in the file with this key. It answers with all requests; messages are in "messages". The channel #nowhere does
not exist, and #broken gives no answer. {"slow": 2} lets every answer take two seconds, so that scripts of the app run at the same time.
{"say": {"file": key, "node": "5:3", "x": 10, "y": 20, "by": "Maya Patel", "text": "…"}} writes a comment, and {"comments": false} takes away the
scope for them. test-token-2 is a second account, which opens only the file of the agency.
"""
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlsplit

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8799
PICTURES = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else ''
TOKEN, TOKEN2, SLACK_TOKEN, TEAMS_SIGNATURE = 'test-token', 'test-token-2', 'xoxb-test', 'test-signature'
iso = lambda minutes: time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - minutes * 60))


def frame(id_, name, w, h, picture, ago, status='', kind='FRAME', children=None):
    node = {'id': id_, 'name': name, 'type': kind, 'absoluteBoundingBox': {'x': 0, 'y': 0, 'width': w, 'height': h},
            'lastModified': iso(ago), 'picture': picture}
    if status:
        node['devStatus'] = {'type': status}
    if children:
        node['children'] = children
    return node


def layer(id_, name, x, y, w, h, note='', shows=(), **more):
    """Something in a frame, best with an annotation: its words and the names of the properties that it shows."""
    node = {'id': id_, 'name': name, 'type': 'FRAME', 'absoluteBoundingBox': {'x': x, 'y': y, 'width': w, 'height': h}, **more}
    if note:
        node['annotations'] = [{'label': note, 'properties': [{'type': one} for one in shows]}]
    return node


def fill(color):
    return [{'type': 'SOLID', 'color': {**{c: int(color[i:i + 2], 16) / 255 for c, i in (('r', 1), ('g', 3), ('b', 5))}, 'a': 1}}]


def comment(id_, by, ago, text, node=None, x=0, y=0, to=''):
    return {'id': id_, 'parent_id': to, 'user': {'handle': by, 'img_url': '', 'id': '1'}, 'created_at': iso(ago), 'resolved_at': None, 'message': text,
            'order_id': id_, 'client_meta': {'node_id': node, 'node_offset': {'x': x, 'y': y}} if node else None, 'reactions': []}


FILES = {
    'JuniperShopApp00000001': {'name': 'Juniper shop app', 'version': '100', 'last_touched_at': iso(125), 'by': 'Maya Patel', 'picture': 'payment-old', 'comments': [
        comment('901', 'Jonas Weber', 190, 'Can people pay one part with a gift card?', '5:3', 250, 332),
        comment('902', 'Maya Patel', 150, 'Yes. The rest goes to the saved card.', to='901')], 'pages': [
        {'id': '0:1', 'name': 'Checkout', 'type': 'CANVAS', 'children': [
            frame('5:3', 'Payment', 390, 844, 'payment-old', 125, children=[
                layer('5:31', 'Pay button', 20, 752, 350, 58, 'Stays at the bottom of the screen, also on small phones', ('height', 'fills', 'cornerRadius'), fills=fill('#207A57'), cornerRadius=14)]), frame('5:4', 'Order summary', 390, 844, 'summary', 900, 'READY_FOR_DEV'),
            frame('5:6', 'Order confirmed', 390, 844, 'confirmed', 35), frame('5:7', 'Empty cart', 390, 844, 'cart', 20),
            frame('7:1', 'Delivery', 1300, 900, 'delivery', 400, 'READY_FOR_DEV', 'SECTION',
                  [frame('7:2', 'Address', 390, 844, 'address', 400), frame('7:3', 'Time slot', 390, 844, 'slot', 460)])]},
        {'id': '0:2', 'name': 'Account', 'type': 'CANVAS', 'children': [frame('9:1', 'Sign in', 1440, 900, 'signin', 5000, 'COMPLETED')]}]},
    'JuniperWebsite00000002': {'name': 'Juniper website', 'version': '7', 'last_touched_at': iso(3000), 'by': 'Jonas Weber', 'picture': 'home', 'pages': [
        {'id': '0:1', 'name': 'Home', 'type': 'CANVAS', 'children': [
            frame('1:2', 'Home, desktop', 1440, 1024, 'home', 3000), frame('1:3', 'Home, phone', 390, 844, 'homephone', 3100)]}]},
    'BrandAssetsLocked00003': None,
    'JuniperAgency000000004': {'name': 'Spring campaign', 'version': '3', 'last_touched_at': iso(700), 'by': 'Lena Berg', 'picture': 'home', 'second': True, 'pages': [
        {'id': '0:1', 'name': 'Campaign', 'type': 'CANVAS', 'children': [frame('3:1', 'Landing page', 1440, 1024, 'home', 700)]}]},
}
dev, log, messages = [], [], []
trouble = {}  # key of a file: [code, how often, seconds for Retry-After]
pace = {'slow': 0, 'comments': True}


def clean(node, depth):
    out = {k: v for k, v in node.items() if k not in ('children', 'picture')}
    if depth > 0 and node.get('children'):
        out['children'] = [clean(c, depth - 1) for c in node['children']]
    return out


def find(node, id_):
    if node['id'] == id_:
        return node
    return next((n for n in (find(c, id_) for c in node.get('children', [])) if n), None)


def path(node, ids, depth):
    """The parents of the nodes, and the nodes with so many levels of children."""
    if node['id'] in ids:
        return clean(node, depth)
    children = [c for c in (path(c, ids, depth) for c in node.get('children', [])) if c]
    return {**clean(node, 0), 'children': children} if children else None


def answer(method, address, query, token, body):
    if token not in (TOKEN, TOKEN2):
        return 403, {'status': 403, 'err': 'Invalid token'}
    parts = [unquote(p) for p in address.strip('/').split('/')][1:]
    if parts == ['me']:
        return 200, {'id': '1', 'handle': 'YouTrack Bot' if token == TOKEN else 'Agency Bot', 'email': 'bot@example.com'}
    if parts == ['dev_resources']:
        r = body['dev_resources'][0]
        if method == 'PUT':
            mine = next((d for d in dev if d['id'] == r['id']), None)
            if not mine:
                return 200, {'links_updated': [], 'errors': [{'id': r['id'], 'error': 'Dev resource not found'}]}
            mine.update(r)
            return 200, {'links_updated': [r['id']], 'errors': []}
        if any(all(d[name] == r[name] for name in ('url', 'node_id', 'file_key')) for d in dev):
            return 200, {'links_created': [], 'errors': [{'error': 'Dev resource already exists'}]}
        dev.append({'id': 'dev%d' % time.time_ns(), **r})
        return 200, {'links_created': [dev[-1]], 'errors': []}
    if len(parts) < 2 or parts[1] not in FILES:
        return 404, {'status': 404, 'err': 'Not found'}
    key, file = parts[1], FILES[parts[1]]
    if trouble.get(key, [0, 0])[1] > 0:
        trouble[key][1] -= 1
        return trouble[key][0], {'status': trouble[key][0], 'err': 'Trouble', 'retry': trouble[key][2]}
    if not file or file.get('second', False) != (token == TOKEN2):
        return 403, {'status': 403, 'err': 'Forbidden'}
    root = {'id': '0:0', 'name': 'Document', 'type': 'DOCUMENT', 'children': file['pages']}
    ids = [i for i in query.get('ids', '').split(',') if i]
    if parts[0] == 'images':
        nodes = {i: find(root, i) for i in ids}
        return 200, {'err': None, 'images': {i: f"http://localhost:{PORT}/picture/{n['picture']}.png?s={query.get('scale')}" if n and n.get('picture') else None for i, n in nodes.items()}}
    rest = parts[2:]
    if rest == ['meta']:
        return 200, {'file': {'name': file['name'], 'version': file['version'], 'last_touched_at': file['last_touched_at'],
                              'last_touched_by': {'handle': file['by']}, 'thumbnail_url': f"http://localhost:{PORT}/picture/{file['picture']}.png"}}
    if rest == ['nodes']:
        return 200, {'nodes': {i: {'document': clean(find(root, i), int(query.get('depth', 9)))} if find(root, i) else None for i in ids}}
    if rest == ['comments']:
        if not pace['comments']:
            return 403, {'status': 403, 'err': 'Invalid scope(s): file_content:read. This endpoint requires the file_comments:read scope'}
        return 200, {'comments': file.get('comments', [])}
    if rest == ['dev_resources']:
        return 200, {'dev_resources': [d for d in dev if d['file_key'] == key]}
    if rest[:1] == ['dev_resources'] and method == 'DELETE':
        dev[:] = [d for d in dev if d['id'] != rest[1]]
        return 200, None
    if rest:
        return 404, {'status': 404, 'err': 'Not found'}
    return 200, {'name': file['name'], 'document': (path(root, ids, int(query.get('depth', 9))) or {'id': '0:0', 'children': []}) if ids else clean(root, int(query.get('depth', 9)))}


def message(address, query, headers, body):
    # the app only wants to know whether the service is there again: no secret and no words
    if not body:
        time.sleep(pace['slow'])
        return (200, {'ok': False, 'error': 'not_authed'}) if address == '/api/chat.postMessage' else (401, {'error': {'code': 'DirectApiAuthorizationRequired'}})
    messages.append({'path': address, 'query': query, 'body': body, 'at': iso(0)})
    time.sleep(pace['slow'])
    if address == '/api/chat.postMessage':
        problem = 'invalid_auth' if headers.get('Authorization') != 'Bearer ' + SLACK_TOKEN else {'#nowhere': 'channel_not_found'}.get(body['channel'])
        return (503, None) if body['channel'] == '#broken' else (200, {'ok': False, 'error': problem} if problem else {'ok': True})
    return (202, None) if query.get('sig') == TEAMS_SIGNATURE else (401, {'error': {'code': 'DirectApiAuthorizationRequired'}})


def change(what):
    for key, file in FILES.items():
        node = file and what.get('file', key) == key and find({'id': '0:0', 'children': file['pages']}, what.get('touch'))
        if node:
            file['version'] = str(int(file['version']) + 1)
            file['last_touched_at'] = node['lastModified'] = iso(what.get('ago', 0))
            file['by'] = what.get('by', file['by'])
            node['name'] = what.get('name', node['name'])
            node['picture'] = what.get('picture', node.get('picture'))
            if 'status' in what:
                node['devStatus'] = {'type': what['status']}
    pace.update({name: what[name] for name in pace if name in what})
    if 'say' in what:
        one = what['say']
        said = FILES[one['file']].setdefault('comments', [])
        said.append(comment(str(910 + len(said)), one['by'], 0, one['text'], one['node'], one['x'], one['y'], one.get('to', '')))
    if 'trouble' in what:
        trouble.update(what['trouble'])
    if what.get('clear'):
        log.clear()
        messages.clear()
    if what.get('forget'):
        dev.clear()
    return {'dev': dev, 'log': log[-200:], 'messages': messages[-50:]}


class Handler(BaseHTTPRequestHandler):
    def do(self):
        url = urlsplit(self.path)
        query = {k: v[0] for k, v in parse_qs(url.query).items()}
        data = self.rfile.read(int(self.headers.get('Content-Length') or 0))
        kind = 'application/json'
        if url.path == '/_do':
            code, body = 200, change(json.loads(data or b'{}'))
        elif url.path.startswith('/picture/'):
            name = os.path.basename(url.path)
            full = os.path.join(PICTURES, name)
            code, body, kind = (200, open(full, 'rb').read(), 'image/png') if os.path.isfile(full) else (404, b'', 'text/plain')
        elif url.path == '/api/chat.postMessage' or url.path.startswith('/workflows/'):
            code, body = message(url.path, query, self.headers, json.loads(data))
        else:
            log.append([self.command, self.path, data.decode('utf-8', 'replace'), dict(self.headers), iso(0)])
            time.sleep(pace['slow'])
            code, body = answer(self.command, url.path, query, self.headers.get('X-Figma-Token'), json.loads(data) if data else None)
        out = body if isinstance(body, bytes) else b'' if body is None else json.dumps(body).encode()
        self.send_response(code)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(out)))
        if code == 429:
            self.send_header('Retry-After', str(body['retry']))
        self.end_headers()
        self.wfile.write(out)

    do_GET = do_POST = do_PUT = do_DELETE = do

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    print(f'http://localhost:{PORT}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
