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

"""Builds the packages and runs all tests in headless Edge or Chrome: the backend, and the widgets and the Figma plugin with
real mouse and keyboard events.
    python dev/test.py [part …]
Pictures of the widgets go to dev/out/."""
import os
import sys
import threading
import time
import traceback
from urllib.parse import quote, urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(1, os.path.dirname(HERE))
sys.dont_write_bytecode = True
from browser import Page  # noqa: E402
from server import make  # noqa: E402
import build  # noqa: E402
import json  # noqa: E402

OUT = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
server = make()
BASE = f'http://127.0.0.1:{server.server_port}/dev/'
F = "document.querySelector('iframe').contentDocument"


def check(value, what):
    if not value:
        raise AssertionError(what)


def open_page(query, ready, width=900, height=900):
    page = Page(width, height)
    page.goto(BASE + 'host.html?' + query, f"document.querySelector('iframe') && {F}.querySelector('{ready}')")
    return page


def shot(page, name):
    time.sleep(0.4)
    page.shot(os.path.join(OUT, name + '.png'))


def backend(query=''):
    page = Page(900, 900)
    try:
        page.goto(BASE + 'test.html' + query, 'window.results')
        results = page.js('window.results')
        bad = [r for r in results if not r['ok']]
        for r in bad:
            print('  FAIL', r['name'], '-', r['error'], r.get('stack', ''))
        check(not bad, f'{len(bad)} of {len(results)} backend tests failed')
        return f'{len(results)} backend tests'
    finally:
        page.log and print('  console:', page.log[:5])
        page.close()


def backend_2025():
    return backend('?old') + ', package for YouTrack Server 2025.3'


def panel():
    page = open_page('widget=designs', '.fd-card')
    try:
        page.until(f"!{F}.querySelector('.fd-busy')")
        check(page.js(f"{F}.querySelectorAll('.fd-card').length") == 4, 'four designs')
        check('Updated' in page.js(f"{F}.querySelector('.fd-card').textContent"), 'a design that changed is marked')
        shot(page, 'panel')
        # add: wrong link, no access, right link with Enter
        page.click('Add design')
        check(page.js(f"{F}.activeElement.id") == 'fd-link', 'the link box has the focus')
        page.text('https://example.com/x')
        page.key('Enter', wait=0.6)
        check('not a link to a Figma design' in page.js(f"{F}.querySelector('.fd-notice').textContent"), 'message for a wrong link')
        page.js(f"(() => {{ const i = {F}.getElementById('fd-link'); i.focus(); i.select(); }})()")
        page.text('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-4')
        shot(page, 'add')
        page.key('Enter', wait=0.8)
        check(page.js(f"{F}.querySelectorAll('.fd-card').length") == 5, 'the design is linked')
        check(page.js(f"{F}.activeElement.textContent") == 'Add design', 'the focus is back on Add design')
        page.until(f"!{F}.querySelector('.fd-busy')")
        check('Order summary' in page.js(f"{F}.getElementById('app').textContent") and page.js(f"{F}.activeElement.textContent") == 'Add design', 'the name arrives, the focus stays')
        # linked twice: nothing happens, and the panel says so
        page.key('Enter')
        page.text('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-4&t=x')
        page.key('Enter', wait=0.5)
        check('is linked already' in page.js(f"{F}.getElementById('app').textContent") and page.js(f"{F}.querySelectorAll('.fd-card').length") == 5, 'known')
        # menu with the keyboard, live view, remove
        page.js(f"{F}.querySelector('[data-focus=\"more:ShopAppKey0000000000001/5:4\"]').focus()")
        page.key('Enter')
        shot(page, 'menu')
        page.key('ArrowDown')
        check(page.js(f"{F}.activeElement.textContent") == 'Copy link', 'arrow keys move in the menu')
        page.key('Escape')
        check(page.js(f"{F}.activeElement.dataset.focus") == 'more:ShopAppKey0000000000001/5:4', 'Escape gives the focus back')
        page.key('Enter')
        page.click('Add live view')
        check(page.js("world.issues[0].made.length") == 1, 'the live view is a comment')
        page.js(f"{F}.querySelector('[data-focus=\"more:ShopAppKey0000000000001/5:4\"]').focus()")
        page.key('Enter')
        page.click('Remove')
        page.click('css:.fd-ask button')
        check(page.js(f"{F}.querySelectorAll('.fd-card').length") == 4, 'the design is gone')
        # people go on typing while a check runs
        page.js('world.wait = 700')
        page.click('Sync')
        page.click('Add design')
        page.text('https://www.fig')
        shot(page, 'checking')
        page.until(f"!{F}.querySelector('.fd-busy')", 40)
        page.text('ma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-5')
        check(page.js(f"{F}.getElementById('fd-link').value").endswith('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-5'), 'a check does not disturb typing')
        page.click('Cancel')
        # a colleague writes a link in a comment while the panel is open
        page.js("world.wait = 60; world.changed(world.issues[0], { comments: world.comment('See https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=9-1') })")
        before = page.js(f"{F}.querySelectorAll('.fd-card').length")
        page.js(f"{F}.dispatchEvent(new Event('visibilitychange'))")
        page.until(f"{F}.querySelectorAll('.fd-card').length === {before + 1}")
        page.until("world.designs(world.issues[0]).items.every((i) => i.checked)")
        page.until(f"!{F}.querySelector('.fd-busy') && !{F}.getElementById('app').textContent.includes('Waiting')")
        # the token stops working. A design that was never checked is asked for once, not every time the panel looks
        page.js('world.settings.figmaToken = { secret: "old" }')
        page.js("world.changed(world.issues[0], { comments: world.comment('See https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=7-3') }); world.figma.log.length = 0")
        for _ in range(4):
            page.js(f"{F}.dispatchEvent(new Event('visibilitychange'))")
            time.sleep(0.4)
        page.until(f"{F}.querySelectorAll('.fd-card').length === {before + 2}")
        asked = page.js("world.figma.log.length")
        check(asked == 1, f'one request after an error, not {asked}')
        # YouTrack refuses to save a new issue, whose links in the description are not stored
        page.js("""(() => { const i = world.issues[0]; window.kept = [i.extensionProperties.fdDesigns, i.description, world.request]; window.refused = 0;
            i.extensionProperties.fdDesigns = null; i.description = 'See https://www.figma.com/design/ShopAppKey0000000000001/Shop-app';
            world.request = (...a) => { if (String(a[1]).includes('refresh')) { window.refused++; throw new Error('500'); } return window.kept[2](...a); }; })()""")
        check(page.js("world.request(world.issues[0], 'backend/designs').unstored") == 1, 'a link that is not stored')
        for _ in range(4):
            page.js(f"{F}.dispatchEvent(new Event('visibilitychange'))")
            time.sleep(0.4)
        check(page.js('window.refused') == 0, 'this panel has asked before')
        page.js("world.issues[0].extensionProperties.fdDesigns = window.kept[0]; world.issues[0].description = window.kept[1]; world.request = window.kept[2]")
        page.js(f"{F}.dispatchEvent(new Event('visibilitychange'))")
        page.until(f"{F}.querySelectorAll('.fd-card').length === {before + 2}")
        page.click('Sync')
        page.until(f"{F}.querySelector('.fd-notice-error')")
        check('access token' in page.js(f"{F}.querySelector('.fd-notice-error').textContent"), 'what is wrong')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # an error without a body and a status, only as a text
    page = open_page('widget=designs&textonly', '.fd-card')
    try:
        page.until(f"!{F}.querySelector('.fd-busy')")
        page.click('Add design')
        page.text('https://example.com/x')
        page.key('Enter', wait=0.6)
        check('not a link to a Figma design' in page.js(f"{F}.querySelector('.fd-notice').textContent"), 'message for a wrong link')
        check(not page.log, page.log[:3])
        return 'panel'
    finally:
        page.close()


def panel_2025():
    """YouTrack Server 2025.3 answers when a whole round is done: no storage, no event for the modal mode, many files."""
    page = open_page('widget=designs&server2025&old', '.fd-card')
    try:
        page.until(f"!{F}.querySelector('.fd-busy')")
        page.js("""(() => { const i = world.issues[0]; for (let n = 0; n < 14; n++) { const key = 'ManyFilesKey00000000' + (100 + n); world.figma.files[key] = world.figma.files.ShopAppKey0000000000001;
            world.request(i, 'backend/designs/link', { method: 'POST', body: { url: 'https://www.figma.com/design/' + key + '/M?node-id=5-3' } }); } world.age(i, 60); window.started = Date.now(); })()""")
        page.click('Sync')
        page.until(f"!{F}.querySelector('.fd-busy')", 30)
        check(page.js("world.designs(world.issues[0]).items.every((i) => i.checked >= window.started)"), 'every design is checked')
        check(page.js(f"{F}.querySelectorAll('.fd-card').length") == 18, 'and shown')
        page.click('Add design')
        page.text('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-4')
        page.key('Enter', wait=0.8)
        check('Order summary' in page.js(f"{F}.getElementById('app').textContent"), 'the name is there at once')
        check(not page.log, page.log[:3])
        return 'panel in YouTrack Server 2025.3'
    finally:
        page.close()


def viewer():
    page = open_page('widget=designs', '.fd-card', 1200, 820)
    try:
        page.until(f"!{F}.querySelector('.fd-busy')")
        page.js(f"{F}.querySelector('[data-focus=\"open:WebsiteKey00000000000002\"]').click()")
        page.until(f"{F}.querySelectorAll('.fd-frames button').length === 2 && {F}.querySelector('.fd-frames img')")
        page.until(f"{F}.querySelector('.fd-stage img').naturalWidth === 2880")
        shot(page, 'viewer')
        level = lambda: int(page.js(f"{F}.querySelector('.fd-zoom-level').textContent").rstrip('%'))
        fitted = level()
        box = page.box('css:.fd-stage')
        page.cmd('Input.dispatchMouseEvent', type='mouseWheel', x=box['x'] + 300, y=box['y'] + 200, deltaX=0, deltaY=-240)
        time.sleep(0.3)
        check(level() > fitted, 'the wheel zooms')
        where = lambda: page.js(f"{F}.querySelector('.fd-stage img').getBoundingClientRect().left")
        before = where()
        for kind, dx in (('mousePressed', 0), ('mouseMoved', 60), ('mouseReleased', 60)):
            page.cmd('Input.dispatchMouseEvent', type=kind, x=box['x'] + 300 + dx, y=box['y'] + 200, button='left', buttons=1, clickCount=1)
        check(abs(where() - before - 60) < 2, 'dragging moves the picture')
        page.js(f"{F}.querySelector('.fd-stage').focus()")
        page.cmd('Input.insertText', text='')
        page.js(f"{F}.querySelector('.fd-stage').dispatchEvent(new KeyboardEvent('keydown', {{ key: '0', bubbles: true }}))")
        check(level() == fitted, '0 fits the picture')
        page.js(f"{F}.querySelectorAll('.fd-frames button')[1].click()")
        page.until(f"{F}.querySelector('.fd-stage img').naturalWidth === 780")
        page.key('Escape', wait=0.5)
        check(page.js(f"!!{F}.querySelector('.fd-card') && !document.querySelector('.modal')"), 'Escape closes the viewer')
        check(page.js(f"{F}.activeElement.dataset.focus") == 'open:WebsiteKey00000000000002', 'the focus is back on the preview')
        # a single frame has no list; a file without access says why
        page.js(f"{F}.querySelector('[data-focus=\"open:PrivateKey00000000000003\"]').click()")
        page.until(f"/no access/.test({F}.querySelector('.fd-stage-message').textContent)")
        shot(page, 'viewer-no-access')
        check(not page.log, page.log[:3])
        return 'viewer'
    finally:
        page.close()


def project():
    page = open_page('widget=project', '.fd-line', 1200, 700)
    try:
        lines = f"{F}.querySelectorAll('.fd-line').length"
        check(page.js(lines) == 5, 'unresolved issues only')
        shot(page, 'project')
        page.click('css:[data-status=ready]')
        check(page.js(lines) == 1, 'filter for ready')
        page.click('css:[data-status=all]')
        page.click('css:.fd-tools input[type=checkbox]')
        check(page.js(lines) == 6, 'with resolved issues')
        page.click('css:.fd-tools input[type=search]')
        page.text('passkey')
        check(page.js(lines) == 1, 'search in the summary')
        page.text(' zzz')
        page.click('Show all designs')
        check(page.js(lines) == 6, 'all again')
        check('YouTrack Bot' in page.js(f"{F}.getElementById('app').textContent"), 'the Figma account')
        check(not page.log, page.log[:3])
        return 'project tab'
    finally:
        page.close()


def old_youtrack():
    """YouTrack 2026.2 does not tell the widget that the modal mode ended."""
    page = open_page('widget=designs&old', '.fd-card', 1200, 820)
    try:
        page.until(f"!{F}.querySelector('.fd-busy')")
        page.js(f"{F}.querySelector('[data-focus=\"open:WebsiteKey00000000000002\"]').click()")
        page.until(f"{F}.querySelector('.fd-stage img').naturalWidth === 2880")
        page.key('Escape', wait=0.5)
        check(page.js(f"!!{F}.querySelector('.fd-card') && !document.querySelector('.modal')"), 'Escape closes the viewer')
        check(not page.log, page.log[:3])
        return 'viewer in YouTrack 2026.2'
    finally:
        page.close()


SERVERS = {'cloud': 'https://acme.youtrack.cloud', 'old-cloud': 'https://acme.myjetbrains.com/youtrack',
           'server': 'http://tools.intern:8080/youtrack'}


def open_plugin(query, ready, width=352, height=512):
    page = Page(width, height)
    page.goto(BASE + 'figma.html?' + query, f"document.querySelector('iframe') && {F}.querySelector('{ready}')")
    return page


def settings(base, project='SHOP'):
    """In the file, and entered by this person."""
    return 'data=' + quote(json.dumps({'settings': json.dumps({'base': base, 'project': project})})) + '&own=' + quote(json.dumps({'settings': {'base': base, 'project': project}}))


def way(name, base):
    """From Figma to YouTrack and back, for one kind of YouTrack."""
    page = open_plugin('x=1', '#base')
    try:
        check(page.js(f"{F}.activeElement.id") == 'base', 'the first start asks for the address')
        page.text(base + '/issue/SHOP-1/Some-issue')
        check(base in page.js(f"{F}.getElementById('base-help').textContent"), 'shows the address it will use')
        page.key('Enter', wait=0.5)
        check(json.loads(page.js('world.data.settings')) == {'base': base, 'project': ''}, 'saved in the file')
        page.js("world.select(['5:3', '5:4'])")
        page.click('Link to issue')
        page.click('Create issue')
        opened = page.js('world.opened')
        check(len(opened) == 2 and all(u.startswith(base + '/') for u in opened), opened)
        check(not page.log, page.log[:3])
    finally:
        page.close()

    page = open_page('widget=link&base=' + quote(base) + '&at=' + quote(urlsplit(opened[0]).query), '.fd-issue', 900, 640)
    try:
        check(page.js(f"[...{F}.querySelectorAll('.fd-designs a')].map((a) => a.textContent).join()") == 'Payment,Order summary', 'the layers arrive')
        path = urlsplit(base).path
        check(page.js(f"{F}.querySelector('.fd-issue a').getAttribute('href')") == path + '/issue/SHOP-42', 'links keep the path of the server')
        page.text('passkey')
        page.until(f"{F}.querySelectorAll('.fd-issue').length === 1")
        page.click('css:.fd-issue button')
        page.until(f"{F}.querySelector('.fd-done')")
        check('Linked to SHOP-37' in page.js(f"{F}.querySelector('h2').textContent"), 'linked')
        page.until("world.figma.dev.filter((d) => d.url.endsWith('/SHOP-37') && d.node_id.startsWith('5:')).length === 2")
        dev = page.js("JSON.stringify(world.figma.dev.filter((d) => d.url.endsWith('/SHOP-37') && d.node_id.startsWith('5:')).map((d) => ({ name: d.name, url: d.url, node: d.node_id })))")
        check(len(json.loads(dev)) == 2, 'both layers have the Dev resource')
        check(not page.log, page.log[:3])
        if name == 'server':
            shot(page, 'link-done')
    finally:
        page.close()

    page = open_plugin(settings(base) + '&dev=' + quote(dev), '.issue')
    try:
        check(page.js(f"{F}.querySelectorAll('.issue').length") == 2, 'the page shows the issues of its layers')
        page.js("world.select(['5:9'])")
        page.until(f"{F}.querySelectorAll('.issue').length === 1 && /Card number/.test({F}.querySelector('h1').textContent)")
        check('On Payment' in page.js(f"{F}.querySelector('.issue').textContent"), 'the issue of the frame around the layer')
        page.click('SHOP-37')
        check(page.js('world.opened') == [base + '/issue/SHOP-37'], 'opens the issue')
        page.click('On Payment')
        check(page.js('world.shown') == ['5:3'], 'goes to the layer')
        check(not page.log, page.log[:3])
    finally:
        page.close()


def way_cloud():
    way('cloud', SERVERS['cloud'])
    return 'Figma > YouTrack > Figma, Cloud'


def way_old_cloud():
    way('old-cloud', SERVERS['old-cloud'])
    return 'Figma > YouTrack > Figma, Cloud with a path'


def way_server():
    way('server', SERVERS['server'])
    return 'Figma > YouTrack > Figma, Server with http, a port and a path'


def plugin():
    # a public plugin does not get the file key and asks for the link; wrong input says what is wrong
    page = open_plugin('key=', '#base')
    try:
        check('Save stores this address in the Figma file' in page.js(f"{F}.getElementById('app').textContent"), 'says where the address goes')
        page.text('nonsense')
        page.key('Enter', wait=0.3)
        check(page.js(f"{F}.activeElement.id") == 'base' and 'Enter the address' in page.js(f"{F}.getElementById('app').textContent"), 'wrong address')
        page.js(f"{F}.getElementById('base').select()")
        page.text('company.com/youtrack')
        page.js(f"{F}.getElementById('project').focus()")
        page.text('Web shop')
        shot(page, 'plugin-setup-wrong')
        page.click('Save')
        check(page.js(f"{F}.activeElement.id") == 'project', 'a name is not an ID')
        page.js(f"{F}.getElementById('project').select()")
        page.text('SHOP')
        page.click('Save')
        check(page.js(f"{F}.activeElement.id") == 'link', 'the link to the file is missing')
        page.text('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=1-2&t=abc')
        page.click('Save')
        page.js("world.select(['5:3'])")
        page.click('Create issue')
        url = page.js('world.opened[0]')
        check(url.startswith('https://company.com/youtrack/newIssue?project=SHOP&summary=Payment&') and 'node-id%3D5-3' in url, url)
        shot(page, 'plugin')
        page.click('No new tab')
        check('Address copied' in page.js(f"{F}.getElementById('app').textContent") or url in page.js(f"{F}.getElementById('app').textContent"), 'the address can be copied')
        # going back to the plugin draws nothing again, so the first click works
        page.js(f"window.before = {F}.querySelector('.button'); {F}.defaultView.dispatchEvent(new Event('focus'))")
        time.sleep(0.4)
        check(page.js(f"window.before === {F}.querySelector('.button')"), 'the buttons stay')
        # more layers than fit
        page.js("world.select(Array.from({ length: 40 }, (x, i) => '8:' + i))")
        page.click('Link to issue')
        check('of 40 layers fit' in page.js(f"{F}.getElementById('app').textContent") and len(page.js('world.opened.at(-1)')) < 2000, 'says what is left out')
        shot(page, 'plugin-many')
        check(not page.log, page.log[:3])
    finally:
        page.close()

    # a copy of a file brings the link of the original along
    data = {'settings': json.dumps({'base': 'https://a.example', 'project': ''}),
            'link': json.dumps({'url': 'https://www.figma.com/design/ShopAppKey0000000000001/Shop-app', 'name': 'Shop app'})}
    page = open_plugin('key=&file=Shop%20app%20(Copy)&data=' + quote(json.dumps(data)), '#base')
    try:
        check('This address comes from the Figma file' in page.js(f"{F}.getElementById('app').textContent"), 'a person without an address agrees first')
        page.click('Save')
        check('If this is a copy' in page.js(f"{F}.getElementById('app').textContent") and not page.js(f"[...{F}.querySelectorAll('button')].some((b) => b.textContent === 'Create issue')"), 'asks first')
        shot(page, 'plugin-copy')
        page.click('The link is right')
        page.click('Create issue')
        check(len(page.js('world.opened')) == 1, 'works after the answer')
        check(not page.log, page.log[:3])
    finally:
        page.close()

    # Dev Mode, a file that cannot be changed, a plan without Dev resources
    page = open_plugin('devmode&readonly&starter', '#base')
    try:
        page.text('acme.youtrack.cloud')
        page.key('Enter', wait=0.5)
        check('cannot change this file' in page.js(f"{F}.getElementById('app').textContent") and page.js('world.own.settings.base') == 'https://acme.youtrack.cloud', 'kept for the person')
        page.click('Create issue')
        check(len(page.js('world.opened')) == 1 and 'node-id%3D0-1' in page.js('world.opened[0]'), 'links the page')
        check(not page.log, page.log[:3])
        return 'Figma plugin'
    finally:
        page.close()


def link_page():
    at = '&at=' + quote('app_url=' + quote('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-4') + '&app_title=Order&app_file=Shop')
    page = open_page('widget=link' + at, '.fd-issue', 900, 640)
    try:
        shot(page, 'link')
        page.text('Login: error')
        page.until(f"/No issue matches/.test({F}.getElementById('app').textContent)")
        page.js(f"{F}.getElementById('fd-find').select()")
        page.text('https://youtrack.example.com/issue/shop-12/New-home-page')
        page.until(f"{F}.querySelectorAll('.fd-issue').length === 1 && /SHOP-12/.test({F}.querySelector('.fd-issue').textContent)")
        new = page.js(f"[...{F}.querySelectorAll('a')].find((a) => /new issue/.test(a.textContent)).getAttribute('href')")
        check(new.startswith('/newIssue?summary=Order&description='), new)
        check(not page.log, page.log[:3])
    finally:
        page.close()
    for query, expected in (('detached', 'is not switched on in the project Web shop'), ('declines', 'did not get your approval'), ('reader', 'You cannot change issues')):
        page = open_page('widget=link&' + query + at, '.fd-issue', 900, 640)
        try:
            page.click('css:.fd-issue button')
            page.until(f"{F}.querySelector('.fd-notice-error')")
            check(expected in page.js(f"{F}.querySelector('.fd-notice-error').textContent"), expected)
            check(not page.js("world.issues.some((i) => /5:4/.test(i.extensionProperties.fdDesigns))"), 'nothing is linked')
        finally:
            page.close()
    # opened from the menu, without a design
    page = open_page('widget=link', '#fd-paste', 900, 640)
    try:
        page.text('hello')
        page.key('Enter', wait=0.3)
        check('not a link' in page.js(f"{F}.getElementById('app').textContent") and page.js(f"{F}.getElementById('fd-paste').value") == 'hello', 'keeps what was typed')
        page.js(f"{F}.getElementById('fd-paste').select()")
        page.text('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-4')
        page.key('Enter', wait=0.3)
        page.until(f"{F}.querySelector('.fd-issue')")
        check(page.js(f"{F}.activeElement.id") == 'fd-find', 'goes on to the issue')
        check(not page.log, page.log[:3])
        return 'link page'
    finally:
        page.close()


def plugin_details():
    """What the review of the plugin found."""
    text = f"{F}.getElementById('app').textContent"
    focused = f"{F}.activeElement.textContent"
    # a layer selected while the window still loads
    for slow in ('', '&slow=300'):
        page = open_plugin('select=5:3' + slow + '&' + settings('https://a.example') + '&dev=' + quote(json.dumps(
            [{'name': '[SHOP-9] Pay', 'url': 'http://a.example/issue/SHOP-9/../../newIssue?project=HR', 'node': '5:3'}])), '.issue')
        try:
            check('Payment' in page.js(f"{F}.querySelector('h1').textContent"), 'the window is not empty')
            # http in Figma, https in the settings: the address of the settings is the one that works
            page.click('SHOP-9')
            check(page.js('world.opened') == ['https://a.example/issue/SHOP-9'], page.js('world.opened'))
            check(not page.log, page.log[:3])
        finally:
            page.close()

    # the keyboard stays where it was
    page = open_plugin(settings('https://a.example'), '.button-main')
    try:
        page.js("world.select(['5:3'])")
        page.until(f"/No linked issues/.test({text})")
        for label, after in (('Create issue', 'Create issue'), ('Link to issue', 'Link to issue'), ('Refresh', 'Refresh'), ('No new tab', 'YouTrack opened')):
            page.js(f"[...{F}.querySelectorAll('button')].find((b) => b.textContent.startsWith('{label}')).focus()")
            page.key('Enter', wait=0.4)
            check(page.js(focused).startswith(after), (label, page.js(focused)))
        # a new link arrives
        page.js(f"[...{F}.querySelectorAll('button')].find((b) => b.textContent === 'Link to issue').focus()")
        page.js("world.dev.push({ name: '[SHOP-9] Pay', url: 'https://a.example/issue/SHOP-9', node: '5:3' })")
        page.js(f"{F}.defaultView.dispatchEvent(new Event('focus'))")
        page.until(f"{F}.querySelector('.issue')")
        check(page.js(focused) == 'Link to issue', 'after a new link')
        # a layer gets another name; the first click after that works
        page.js("world.rename('5:3', 'Payment v2'); world.opened.length = 0")
        page.js(f"window.before = {F}.querySelector('.button-main'); {F}.defaultView.dispatchEvent(new Event('focus'))")
        page.until(f"{F}.querySelector('h1').textContent === 'Payment v2'")
        check(page.js(f"window.before === {F}.querySelector('.button-main')"), 'the button stays')
        page.click('Create issue')
        check('summary=Payment%20v2' in page.js('world.opened[0]'), page.js('world.opened'))
        check(not page.log, page.log[:3])
    finally:
        page.close()

    # a public plugin in a new file: only the link is missing
    own = 'own=' + quote(json.dumps({'settings': {'base': 'https://mine.example', 'project': ''}}))
    page = open_plugin('key=&file=Untitled&' + own, '#link')
    try:
        check(page.js(f"{F}.activeElement.id") == 'link', 'starts at the field that is empty')
        page.text('https://www.figma.com/proto/ShopAppKey0000000000001/Shop-app?node-id=5-3')
        page.key('Enter', wait=0.3)
        check('not a link to a Figma design file' in page.js(text), 'a prototype is refused with a reason')
        page.js(f"{F}.getElementById('link').select()")
        page.text('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app')
        check(page.js(f"{F}.getElementById('link').getAttribute('aria-invalid')") == 'false', 'the mark goes away')
        page.js("world.rename('0:0', 'Shop app')")
        page.click('Save')
        check('If this is a copy' not in page.js(text) and 'Does it open' not in page.js(text), 'the new name of the file is no copy')
        page.click('Create issue')
        check(len(page.js('world.opened')) == 1, 'works at once')
        check(not page.log, page.log[:3])
    finally:
        page.close()

    # a file of somebody else sends nobody to its address, and does not change the person's own one
    link = {'url': 'https://www.figma.com/design/ShopAppKey0000000000001/Shop-app', 'name': 'Shop app'}
    data = {'settings': json.dumps({'base': 'https://client.example', 'project': 'HR'}), 'link': json.dumps(link)}
    foreign = 'key=&' + own + '&data=' + quote(json.dumps(data))
    has_create = f"[...{F}.querySelectorAll('button')].some((b) => b.textContent === 'Create issue')"
    page = open_plugin(foreign, '.notice')
    try:
        check('another YouTrack: client.example. Yours is mine.example' in page.js(text) and not page.js(has_create), page.js(text))
        shot(page, 'plugin-other')
        page.click('Use mine')
        check('Does it open the file' in page.js(text) and not page.js(has_create), 'the link in the file is a question, too')
        page.click('Open it')
        check(page.js('world.opened') == [link['url']], page.js('world.opened'))
        page.click('The link is right')
        page.click('Create issue')
        check(page.js('world.opened')[1].startswith('https://mine.example/newIssue?summary='), page.js('world.opened'))
        check(page.js('world.own.settings.base') == 'https://mine.example' and json.loads(page.js('world.data.settings'))['base'] == 'https://client.example', 'nothing is overwritten')
        saved = page.js('JSON.stringify(world.own)')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # the answers stay, until somebody changes the link in the file
    page = open_plugin('key=&own=' + quote(saved) + '&data=' + quote(json.dumps(data)), '.button-main')
    try:
        check('mine.example' in page.js(f"{F}.querySelector('footer').textContent"), 'no question again')
    finally:
        page.close()
    changed = {**data, 'link': json.dumps({'url': 'https://www.figma.com/design/OtherFileKey00000000009/x', 'name': 'Shop app'})}
    page = open_plugin('key=&own=' + quote(saved) + '&data=' + quote(json.dumps(changed)), '.notice')
    try:
        check('OtherFileKey00000000009' in page.js(text) and not page.js(has_create), 'a changed link is a new question')
    finally:
        page.close()
    page = open_plugin(foreign, '.notice')
    try:
        page.click("Use the file's")
        page.click('The link is right')
        page.click('Create issue')
        check(page.js('world.opened')[0].startswith('https://client.example/newIssue?project=HR&'), page.js('world.opened'))
        check(page.js('world.own.settings.base') == 'https://mine.example', 'the own address stays')
        # saving the settings of this file does not make its address the own one
        page.click('Settings')
        page.click('Save')
        check(page.js('world.own.settings.base') == 'https://mine.example', 'the own address stays after Save')
        check(not page.log, page.log[:3])
    finally:
        page.close()

    # a file that cannot be changed: what the person enters wins
    page = open_plugin('readonly&' + own + '&data=' + quote(json.dumps({'settings': data['settings']})), '.notice')
    try:
        page.click("Use the file's")
        page.click('Settings')
        page.js(f"{F}.getElementById('base').select()")
        page.text('https://third.example')
        page.click('Save')
        check('third.example' in page.js(f"{F}.querySelector('footer').textContent") and page.js('world.own.settings.base') == 'https://third.example', page.js(text))
        check(not page.log, page.log[:3])
    finally:
        page.close()

    # an address that only looks like the own one, and http
    look = 'http://\u0430cme.youtrack.cloud/youtrack'
    page = open_plugin('data=' + quote(json.dumps({'settings': json.dumps({'base': look})})), '#base')
    try:
        check('http://xn--cme-5cd.youtrack.cloud/youtrack' in page.js(text), page.js(text))
        page.click('Save')
        check('http://xn--cme-5cd.youtrack.cloud/youtrack' in page.js(f"{F}.querySelector('footer').textContent"), page.js(text))
        # messages of other windows
        page.js(f"(() => {{ const f = document.createElement('iframe'); document.body.append(f); f.contentWindow.eval('top.frames[0].postMessage({{ pluginMessage: {{ type: \"failed\" }} }}, \"*\")'); }})()")
        time.sleep(0.3)
        check('did not allow' not in page.js(text), 'other windows say nothing here')
        check(not page.log, page.log[:3])
    finally:
        page.close()

    # broken data in the file
    page = open_plugin('key=&data=' + quote(json.dumps({'settings': '{"base":{"a":1},"project":[2]}', 'link': '{"url":5,"name":{}}'})), '#base')
    try:
        check(page.js(f"{F}.getElementById('base').value") == '', 'starts empty')
        check(not page.log, page.log[:3])
        return 'Figma plugin, details'
    finally:
        page.close()


def link_details():
    """What the review of the link page found."""
    text = f"{F}.getElementById('app').textContent"
    file = 'https://www.figma.com/design/ShopAppKey0000000000001/Shop-app'
    # no connection, or the session has ended
    page = open_page('widget=link&at=' + quote('app_url=' + quote(file + '?node-id=5-4 ' + file + '?node-id=9-1') + '&app_title=' + quote('Order\nSign in')), '.fd-issue', 900, 640)
    try:
        page.js('world.down = true')
        page.text('passkey')
        page.until(f"/Something went wrong/.test({text})")
        check('No issue matches' not in page.js(text), 'does not say that there is no such issue')
        shot(page, 'link-down')
        page.js('world.down = false')
        page.click('Try again')
        page.until(f"{F}.querySelectorAll('.fd-issue').length === 1")
        # one approval for all designs; the names come from Figma, not from the address
        page.js("world.issues.find((i) => i.id === 'SHOP-37').extensionProperties.fdDesigns = null; world.approvals = 1")
        page.click('css:.fd-issue button')
        page.until(f"{F}.querySelector('.fd-done')")
        check('Linked to SHOP-37' in page.js(text), page.js(text))
        page.until(f"/Order summary/.test({text}) && {F}.querySelectorAll('.fd-linked img').length === 2")
        shot(page, 'link-both')
        page.js('delete world.approvals')
        page.click('Link to another issue')
        # the issue has only one place left
        page.js("(() => { const i = world.issues.find((x) => x.id === 'SHOP-37'); const s = world.designs(i); s.items = Array.from({ length: 29 }, (x, n) => ({ ...s.items[0], node: '6:' + n, id: s.items[0].key + '/6:' + n })); i.extensionProperties.fdDesigns = JSON.stringify(s); })()")
        check(not page.js(f"{F}.querySelectorAll('.fd-notice-error').length"), 'the old message is gone')
        check(page.js(f"{F}.getElementById('fd-find').value") == '', 'an empty search for the next issue')
        page.js(f"{F}.getElementById('fd-find').focus()")
        page.text('passkey')
        page.until(f"{F}.querySelectorAll('.fd-issue').length === 1")
        page.click('css:.fd-issue button')
        page.until(f"/Linked 1 of 2 designs to SHOP-37/.test({text})")
        check('up to 30 designs' in page.js(text), 'and why')
        shot(page, 'link-part')
        check(not page.log, page.log[:3])
    finally:
        page.close()

    # a prepared address: empty and false names hide nothing
    page = open_page('widget=link&at=' + quote('app_url=' + quote(file + '?node-id=5-4 https://www.figma.com/design/WebsiteKey00000000000002/x') + '&app_title=' + quote('Login\n\u200b\u202e')), '.fd-issue', 900, 640)
    try:
        check('Designs to link: 2' in page.js(text) and 'Layer 5:4 in the file ShopAppKey0000000000001' in page.js(text) and 'The whole file WebsiteKey00000000000002' in page.js(text), page.js(text))
        shot(page, 'link-prepared')
        check(not page.log, page.log[:3])
    finally:
        page.close()

    # pasted: without https, another link afterwards, more than a new issue can take
    page = open_page('widget=link', '#fd-paste', 900, 900)
    try:
        page.text('figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-4')
        page.key('Enter', wait=0.3)
        page.until(f"{F}.querySelector('.fd-issue')")
        page.js(f"{F}.getElementById('fd-paste').focus()")
        page.text(' '.join(f'{file}?node-id=5-{i}' for i in range(30)))
        page.key('Enter', wait=0.3)
        page.until(f"{F}.querySelectorAll('.fd-designs li').length === 30")
        check('of the 30 designs' in page.js(text), 'says what a new issue leaves out')
        shot(page, 'link-many')
        check(not page.log, page.log[:3])
        return 'link page, details'
    finally:
        page.close()


def looks():
    """Other states: dark and Turkish, a reader, nothing linked, no token, a narrow window."""
    for name, query, ready, width in (('dark-tr', 'widget=designs&dark&lang=tr', '.fd-card', 900), ('reader', 'widget=designs&reader', '.fd-card', 900),
                                      ('empty', 'widget=designs&empty', '.fd-head', 900), ('no-token', 'widget=designs&notoken', '.fd-card', 900),
                                      ('narrow', 'widget=designs', '.fd-card', 380), ('project-dark-narrow', 'widget=project&dark&lang=tr', '.fd-line', 480),
                                      ('project-no-answer', 'widget=project&noanswer', '.fd-notice', 1000),
                                      ('link-dark-tr-narrow', 'widget=link&dark&lang=tr&at=' + quote('app_url=' + quote('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-4') + '&app_title=Order%20summary'), '.fd-issue', 420)):
        page = open_page(query, ready, width, 700)
        try:
            page.until(f"!{F}.querySelector('.fd-busy')")
            shot(page, name)
            check(page.js(f"{F}.documentElement.scrollWidth <= {F}.documentElement.clientWidth"), name + ' does not scroll sideways')
            if name == 'reader':
                check(not page.js(f"[...{F}.querySelectorAll('button')].some((b) => /Add design|Sync/.test(b.textContent))"), 'readers get no buttons to change')
            check(not page.log, (name, page.log[:3]))
        finally:
            page.close()
    for name, query, ready in (('plugin-setup-tr', 'lang=tr&key=', '#base'), ('plugin-dark-tr', 'dark&lang=tr&' + settings('https://firma.com/youtrack') + '&dev=' +
                               quote(json.dumps([{'name': '[SHOP-42] Kayıtlı kartla ödeme', 'url': 'https://firma.com/youtrack/issue/SHOP-42', 'node': '5:3'}])), '.issue')):
        page = open_plugin(query, ready)
        try:
            shot(page, name)
            check(page.js(f"{F}.documentElement.scrollWidth <= {F}.documentElement.clientWidth"), name + ' does not scroll sideways')
            check(not page.log, (name, page.log[:3]))
        finally:
            page.close()
    return 'other states'


def sandbox():
    """With the flags of YouTrack's frame the page cannot look inside, so the picture is the check."""
    page = Page(900, 700)
    try:
        page.cmd('Page.navigate', url=BASE + 'host.html?widget=designs&sandbox=1')
        page.until("document.querySelector('iframe') && parseInt(document.querySelector('iframe').style.height) > 250", 20)
        shot(page, 'sandbox')
        return 'sandbox'
    finally:
        page.close()


def main():
    build.main()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    wanted = sys.argv[1:]
    failed = []

    def run(part):
        started = time.time()
        try:
            print(f'ok    {part()} ({time.time() - started:.0f} s)')
        except Exception as e:
            failed.append(part.__name__)
            print(f'FAIL  {part.__name__}: {e}')
            if not isinstance(e, AssertionError):
                traceback.print_exc()

    parts = [p for p in (backend, backend_2025, panel_2025, panel, viewer, old_youtrack, project, way_cloud, way_old_cloud, way_server, plugin, plugin_details, link_page, link_details, looks, sandbox) if not wanted or p.__name__ in wanted]
    # four browsers at a time
    gate = threading.Semaphore(4)

    def guarded(part):
        with gate:
            run(part)

    threads = [threading.Thread(target=guarded, args=(p,)) for p in parts]
    [t.start() for t in threads]
    [t.join() for t in threads]
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
