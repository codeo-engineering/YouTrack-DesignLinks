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

"""Builds the release packages.   python build.py

The YouTrack app: copies figma-core.js to widgets/common/, writes dist/ with only the files YouTrack needs, checks them,
and zips them to design-links.zip. Upload that file in YouTrack: Administration > Apps > Add app > Upload ZIP file.

design-links-server-2025.zip is the same app for YouTrack Server 2025.3. That version has no async requests, so the functions
in server-2025/send.js wait for the answers. Its tab with all designs is in the settings of the project. JetBrains Marketplace gets only design-links.zip.

The plugins for Figma (figma-plugin/) and FigJam (figjam-plugin/): puts styles and scripts into their one HTML file (Figma
allows no others), writes dist-figma-plugin/ and dist-figjam-plugin/ and zips them. Import manifest.json from the unpacked
folder in the Figma desktop app. Figma tells only private plugins the address of a file, so the packages that end in -public,
the versions for Figma Community, do not ask for it.
"""
import json
import os
import re
import shutil
import zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(ROOT, 'dist')
ZIP = os.path.join(ROOT, 'design-links.zip')
OLD_DIST = os.path.join(ROOT, 'dist-server-2025')
OLD_ZIP = os.path.join(ROOT, 'design-links-server-2025.zip')
# folder: name of the package
PLUGINS = {'figma-plugin': 'issue-links-for-youtrack', 'figjam-plugin': 'issue-cards-for-youtrack'}
FILES = ['manifest.json', 'settings.json', 'entity-extensions.json', 'backend.js', 'editor.js', 'autolink.js', 'sync.js', 'removed.js', 'changed.js',
         'automation-rule.js', 'pull-requests.js', 'automation.js', 'messages.js', 'design-sync.js', 'checks.js', 'status-field.js', 'remarks.js', 'figma-api.js',
         'turns.js', 'paces.js', 'web.js', 'common.js', 'figma-core.js', 'icon.svg', 'icon-dark.svg', 'LICENSE', 'NOTICE', 'THIRD-PARTY-NOTICES.txt']
FORBIDDEN = ['127.0.0.1', 'localhost:', 'figd_', 'perm:', 'perm-', 'sk_', 'C:\\Users', 'BEGIN PRIVATE']


def main():
    shutil.copyfile(os.path.join(ROOT, 'figma-core.js'), os.path.join(ROOT, 'widgets', 'common', 'figma-core.js'))
    if os.path.isdir(DIST):
        shutil.rmtree(DIST)
    os.makedirs(DIST)
    for name in FILES:
        shutil.copyfile(os.path.join(ROOT, name), os.path.join(DIST, name))
    shutil.copytree(os.path.join(ROOT, 'widgets'), os.path.join(DIST, 'widgets'))

    read = lambda name: open(os.path.join(DIST, name), encoding='utf-8').read()
    manifest = json.loads(read('manifest.json'))
    json.loads(read('settings.json'))
    extensions = json.loads(read('entity-extensions.json'))
    if len(manifest['title']) > 30:
        raise SystemExit('The title must be 30 characters or fewer')
    if len({w['name'] for w in manifest['widgets']}) < len(manifest['widgets']):
        raise SystemExit('Widget names must be unique within the app')
    for w in manifest['widgets']:
        html = os.path.join(DIST, 'widgets', w['indexPath'])
        # YouTrack puts its own script after this exact tag
        if '<head>' not in open(html, encoding='utf-8').read():
            raise SystemExit(w['indexPath'] + ' has no <head>')
    declared = {p for e in extensions['entityTypeExtensions'] for p in e['properties']}
    files = []
    for folder, _, names in os.walk(DIST):
        for name in sorted(names):
            full = os.path.join(folder, name)
            short = os.path.relpath(full, DIST).replace(os.sep, '/')
            if short.startswith('widgets/') and not re.search(r'\.(html|css|js)$', name):
                raise SystemExit(f'{short} does not belong into the package')
            files.append((full, short))
            text = open(full, encoding='utf-8').read()
            for word in FORBIDDEN:
                if word in text:
                    raise SystemExit(f'{short} contains {word!r}')
            for prop in re.findall(r'extensionProperties\.(\w+)', text):
                if prop not in declared:
                    raise SystemExit(f'{short}: extension property {prop} is not declared')
            for ref in re.findall(r"""(?:from|src=|href=)\s*["'](\.{1,2}/[^"']+)["']""", text):
                if not os.path.isfile(os.path.normpath(os.path.join(folder, ref))):
                    raise SystemExit(f'{short}: {ref} is missing')
    core = read('figma-core.js')
    page = re.search(r"LINK_PAGE = '([^']+)'", core).group(1)
    if f"APP = '{manifest['name']}'" not in core or page not in [w['key'] for w in manifest['widgets']]:
        raise SystemExit('The address of the link page in figma-core.js does not match manifest.json')
    pack(ZIP, files)
    print(f'Built {os.path.basename(ZIP)}: {manifest["title"]} {manifest["version"]}, {len(files)} files')
    old_server(files)
    for folder, name in PLUGINS.items():
        plugin(folder, name, manifest['version'])


def old_server(files):
    """The package for YouTrack Server 2025.3."""
    if os.path.isdir(OLD_DIST):
        shutil.rmtree(OLD_DIST)
    shutil.copytree(DIST, OLD_DIST)

    def change(short, *pairs):
        path = os.path.join(OLD_DIST, short)
        text = open(path, encoding='utf-8').read()
        for old, new in pairs:
            text, n = re.subn(old, new, text, flags=re.S)
            if n != 1:
                raise SystemExit(f'{short}: {old} was not found')
        with open(path, 'w', encoding='utf-8', newline='\n') as f:
            f.write(text)
        return text

    send = open(os.path.join(ROOT, 'server-2025', 'send.js'), encoding='utf-8').read().split(' */\n', 1)[1]
    text = change('web.js', (r'/\*\* Keeps what an async function needs\. \*/\n.*?(?=\nmodule\.exports)', lambda m: send), ('const WAITS = false;', 'const WAITS = true;'))
    if 'doAsync' in text or 'invokeAsync' in text:
        raise SystemExit('web.js: there is no async request in 2025.3')
    change('widgets/common/page.js', ('const IS_2025 = false;', 'const IS_2025 = true;'))
    # there are no tabs on the page of a project, only in its settings
    change('manifest.json', (r'"minYouTrackVersion": "[^"]+"', '"minYouTrackVersion": "2025.3.0"'), ('"PROJECT_TAB"', '"PROJECT_SETTINGS"'),
           ('The All designs tab of a project lists', 'The All designs tab in the settings of a project lists'))
    pack(OLD_ZIP, [(os.path.join(OLD_DIST, short), short) for _, short in files])
    print(f'Built {os.path.basename(OLD_ZIP)}, for YouTrack Server 2025.3')


def pack(target, files):
    if os.path.exists(target):
        os.remove(target)
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as z:
        for full, short in files:
            z.write(full, short)


def plugin(folder, name, version):
    source = lambda path: open(os.path.normpath(os.path.join(ROOT, folder, path)), encoding='utf-8').read()
    page = source('ui.html')
    page = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m: '<style>\n' + source(m.group(1)) + '</style>', page)
    page = re.sub(r'<script src="([^"]+)"></script>', lambda m: '<script>\n' + source(m.group(1)) + '</script>', page)
    if re.search(r'(?:src|href)="', page) or page.count('</script>') != page.count('<script>'):
        raise SystemExit(f'{folder}: ui.html still needs other files')
    manifest = json.loads(source('manifest.json'))
    code = source('code.js')
    # the token of a person goes out in one place only: plugin-common/youtrack.js
    if manifest['networkAccess']['allowedDomains'] != ['*'] or not manifest['networkAccess'].get('reasoning'):
        raise SystemExit(f'{folder}: people connect their own YouTrack, so all addresses are allowed, with a reason')
    if 'fetch(' in code or page.count('fetch(') != 1:
        raise SystemExit(f'{folder}: only plugin-common/youtrack.js sends requests')
    for word in ('XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon', 'innerHTML', 'eval('):
        if word in code + page:
            raise SystemExit(f'{folder} contains {word!r}')
    dist = os.path.join(ROOT, 'dist-' + folder)
    if os.path.isdir(dist):
        shutil.rmtree(dist)
    os.makedirs(dist)
    parts = {'manifest.json': source('manifest.json'), 'code.js': code, 'ui.html': page,
             'LICENSE': open(os.path.join(ROOT, 'LICENSE'), encoding='utf-8').read(),
             'NOTICE': open(os.path.join(ROOT, 'plugin-common', 'NOTICE'), encoding='utf-8').read()}
    files = []
    for part, text in parts.items():
        for word in FORBIDDEN:
            if word in text:
                raise SystemExit(f'{folder}, {part} contains {word!r}')
        full = os.path.join(dist, part)
        with open(full, 'w', encoding='utf-8', newline='\n') as f:
            f.write(text)
        files.append((full, name + '/' + part))
    pack(os.path.join(ROOT, name + '.zip'), files)
    public = {k: v for k, v in manifest.items() if k != 'enablePrivatePluginApi'}
    with zipfile.ZipFile(os.path.join(ROOT, name + '-public.zip'), 'w', zipfile.ZIP_DEFLATED) as z:
        for full, short in files:
            if full.endswith('manifest.json'):
                z.writestr(short, json.dumps(public, indent=2) + '\n')
            else:
                z.write(full, short)
    print(f'Built {name}.zip: {manifest["name"]} {version}, {len(files)} files')


if __name__ == '__main__':
    main()
