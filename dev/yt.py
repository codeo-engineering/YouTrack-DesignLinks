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
"""Development only: the app on a real YouTrack Server in Docker, with dev/fake_figma.py in place of Figma.

python dev/yt.py start     creates the container fd-test-youtrack (127.0.0.1:8090) with a new admin password in FOLDER
python dev/yt.py upload    builds the app with the address of the fake Figma and uploads it

YouTrack calls itself BASE. Browsers find it with FLAGS, and requests of this script name it in the Host header.
The app never writes addresses with "localhost" to Figma, so the test needs a name.
"""
import base64
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAME, PORT, IMAGE = 'fd-test-youtrack', 8090, 'jetbrains/youtrack:2025.3.124603'
HOST = 'youtrack.juniperlane.example'
BASE = 'http://' + HOST
FLAGS = [f'--host-resolver-rules=MAP {HOST}:80 127.0.0.1:{PORT}', '--disable-site-isolation-trials', '--disable-features=IsolateSandboxedIframes']
FOLDER = os.environ.get('FD_TEST_FOLDER') or os.path.join(tempfile.gettempdir(), 'fd-test-youtrack')
STATE = os.path.join(FOLDER, 'state.json')


def state(**more):
    data = json.load(open(STATE, encoding='utf-8')) if os.path.exists(STATE) else {}
    if more:
        os.makedirs(FOLDER, exist_ok=True)
        data.update(more)
        json.dump(data, open(STATE, 'w', encoding='utf-8'), indent=1)
    return data


def ask(method, path, body=None, auth=None, raw=None, kind='application/json', quiet=False):
    data = raw if raw is not None else json.dumps(body).encode() if body is not None else None
    q = urllib.request.Request(f'http://127.0.0.1:{PORT}{path}', data=data, method=method)
    q.add_header('Host', HOST)
    q.add_header('Accept', 'application/json')
    if data is not None:
        q.add_header('Content-Type', kind)
    q.add_header('Authorization', auth or 'Bearer ' + state().get('token', ''))
    try:
        with urllib.request.urlopen(q, timeout=90) as r:
            text = r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        text = e.read().decode('utf-8', 'replace')
        if quiet:
            return {'http': e.code, 'text': text}
        raise SystemExit(f'{method} {path}: {e.code} {text[:600]}')
    try:
        return json.loads(text)
    except ValueError:
        return text


def basic(login, password):
    return 'Basic ' + base64.b64encode(f'{login}:{password}'.encode()).decode()


def token(login, password):
    """A permanent token for a user, made by the user."""
    auth = basic(login, password)
    me = ask('GET', '/hub/api/rest/users/me?fields=id,login', auth=auth)
    services = ask('GET', '/hub/api/rest/services?fields=id,name,applicationName', auth=auth)['services']
    scope = [{'id': s['id'], 'name': s['name']} for s in services if s.get('applicationName') in ('YouTrack', 'Hub') or s['name'] in ('YouTrack', 'YouTrack Administration')]
    return ask('POST', f"/hub/api/rest/users/{me['id']}/permanenttokens?fields=token", {'name': 'test ' + uuid.uuid4().hex[:6], 'scope': scope}, auth=auth)['token']


def start():
    password = 'T-' + secrets.token_urlsafe(18)
    state(admin='admin', password=password)
    env = {'JETBRAINS_YOUTRACK_SETUP_UNATTENDED': 'true', 'JETBRAINS_YOUTRACK_SETUP_ADMIN_LOGIN': 'admin',
           'JETBRAINS_YOUTRACK_SETUP_ADMIN_PASSWORD': password, 'JETBRAINS_YOUTRACK_BASEURL': BASE,
           'JETBRAINS_YOUTRACK_OPTS': '-Xmx1500m -XX:MaxMetaspaceSize=500m'}
    args = ['docker', 'run', '-d', '--name', NAME, '--memory', '3500m', '-p', f'127.0.0.1:{PORT}:8080']
    for key, value in env.items():
        args += ['-e', f'{key}={value}']
    subprocess.run(args + [IMAGE], check=True)
    wait()


def wait():
    began = time.time()
    while time.time() - began < 540:
        try:
            q = urllib.request.Request(f'http://127.0.0.1:{PORT}/api/config?fields=version,build', headers={'Host': HOST})
            print('ready after', round(time.time() - began), 's', urllib.request.urlopen(q, timeout=5).read()[:200])
            return
        except Exception:
            time.sleep(3)
    raise SystemExit('YouTrack did not start')


def test_zip(name='design-links-server-2025.zip'):
    """The release ZIP with the address of dev/fake_figma.py in place of Figma, Slack and Teams, and with shorter times. The server is 2025.3, so it
    gets the package for 2025.3."""
    there = b'http://host.docker.internal:8799'
    # file: [(what, new, how often)]
    changes = {
        # and every minute is one in which the designs of a project are checked
        'figma-api.js': [(rb'https://api\.figma\.com', there, 1), (rb'EVERY_MINUTES = 5;', b'EVERY_MINUTES = 1;', 1)],
        'messages.js': [(rb"SLACK = 'https://slack\.com'", b"SLACK = '" + there + b"'", 1),
                        (rb'https:\\/\\/\[a-z0-9-\]\+.*?\(\?::443\)\?', re.escape(there).replace(b'/', b'\\/').replace(b'\\-', b'-'), 1)],
        # files of resolved issues are old after a few seconds
        'sync.js': [(rb'RESOLVED_AGE_MS = [\w *]+;', b'RESOLVED_AGE_MS = 5000;', 1)],
        # a change counts after a minute without another one
        'automation.js': [(rb'15 \* MINUTE_MS', b'MINUTE_MS', 2)],
    }
    source, target = os.path.join(ROOT, name), os.path.join(FOLDER, 'test.zip')
    with zipfile.ZipFile(source) as a, zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as b:
        for name in a.namelist():
            data = a.read(name)
            for old, new, count in changes.get(name, []):
                data, n = re.subn(old, lambda m, new=new: new, data)
                if n != count:
                    raise SystemExit(f'{name}: {old} was found {n} times')
            b.writestr(name, data)
    return target


def upload(name='design-links-server-2025.zip', quiet=False):
    data = open(test_zip(name), 'rb').read()
    edge = uuid.uuid4().hex
    body = (f'--{edge}\r\nContent-Disposition: form-data; name="file"; filename="design-links.zip"\r\n'
            'Content-Type: application/zip\r\n\r\n').encode() + data + f'\r\n--{edge}--\r\n'.encode()
    answer = ask('POST', '/api/admin/apps/import?fields=id,name,version', raw=body, kind='multipart/form-data; boundary=' + edge, quiet=quiet)
    print(answer)
    return answer


if __name__ == '__main__':
    {'start': start, 'wait': wait, 'upload': upload}[sys.argv[1]]()
