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

"""Tests of the Figma plugin Issue Links for YouTrack. dev/test.py runs them, each function of PARTS as a part of its own."""
import json
import os
import re
import time
from contextlib import contextmanager
from urllib.parse import quote, urlsplit

from browser import Page
from kit import BASE, F, HERE, check, open_page, shot


SERVERS = {'cloud': 'https://acme.youtrack.cloud', 'old-cloud': 'https://acme.myjetbrains.com/youtrack',
           'server': 'http://tools.intern:8080/youtrack'}
TEXT = f"{F}.getElementById('app').textContent"
FOCUSED = f"{F}.activeElement.textContent"
HAS_CREATE = f"[...{F}.querySelectorAll('button')].some((b) => b.textContent === 'Create issue')"
# a person with a YouTrack, and a file of somebody who has another one
OWN = 'own=' + quote(json.dumps({'settings': {'base': 'https://mine.example', 'project': ''}}))
LINK = {'url': 'https://www.figma.com/design/ShopAppKey0000000000001/Shop-app', 'name': 'Shop app'}
DATA = {'settings': json.dumps({'base': 'https://client.example', 'project': 'HR'}), 'link': json.dumps(LINK)}
# the YouTrack of dev/rest.js, and a person who has connected the plugin with it
REST = 'https://youtrack.example.com'
TOKEN = 'good-token'
MAYA = {REST: {'token': TOKEN, 'login': 'maya', 'name': 'Maya Patel'}}


def open_plugin(query, ready, width=372, height=592):
    page = Page(width, height)
    page.goto(BASE + 'figma.html?' + query, f"document.querySelector('iframe') && {F}.querySelector('{ready}')")
    return page


def prove(page):
    """No errors, no request to anybody but the connected YouTrack (and none at all without `rest`), and the token is in the storage of the
    person and nowhere else: not in the file, an address, the text of a request or the page."""
    check(not page.log, page.log[:3])
    check(page.js('world.rest.wrong') == [], page.js('world.rest.wrong'))
    check(TOKEN not in page.js(f"JSON.stringify([world.data, {{ ...world.own, accounts: 0 }}, world.opened, world.rest.log]) + {F}.documentElement.outerHTML"), 'the token got out')


@contextmanager
def window(query, ready='.issues-head'):
    """The plugin in its window, with the proof at the end."""
    page = open_plugin(query, ready)
    try:
        yield page
        prove(page)
    finally:
        page.close()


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
    with window('key=', '#base') as page:
        check('Save stores this address in the Figma file' in page.js(TEXT), 'says where the address goes')
        page.text('nonsense')
        page.key('Enter', wait=0.3)
        check(page.js(f"{F}.activeElement.id") == 'base' and 'Enter the address' in page.js(TEXT), 'wrong address')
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
        check('Address copied' in page.js(TEXT) or url in page.js(TEXT), 'the address can be copied')
        # going back to the plugin draws nothing again, so the first click works
        page.js(f"window.before = {F}.querySelector('.button'); {F}.defaultView.dispatchEvent(new Event('focus'))")
        time.sleep(0.4)
        check(page.js(f"window.before === {F}.querySelector('.button')"), 'the buttons stay')
        # more layers than fit
        page.js("world.select(Array.from({ length: 40 }, (x, i) => '8:' + i))")
        page.click('Link to issue')
        check('of 40 layers fit' in page.js(TEXT) and len(page.js('world.opened.at(-1)')) < 2000, 'says what is left out')
        shot(page, 'plugin-many')
    return 'Figma plugin'


def plugin_copy():
    # a copy of a file brings the link of the original along
    data = {'settings': json.dumps({'base': 'https://a.example', 'project': ''}),
            'link': json.dumps({'url': 'https://www.figma.com/design/ShopAppKey0000000000001/Shop-app', 'name': 'Shop app'})}
    with window('key=&file=Shop%20app%20(Copy)&data=' + quote(json.dumps(data)), '#base') as page:
        check('This address comes from the Figma file' in page.js(TEXT), 'a person without an address agrees first')
        page.click('Save')
        check('If this is a copy' in page.js(TEXT) and not page.js(HAS_CREATE), 'asks first')
        shot(page, 'plugin-copy')
        page.click('The link is right')
        page.click('Create issue')
        check(len(page.js('world.opened')) == 1, 'works after the answer')

    # Dev Mode, a file that cannot be changed, a plan without Dev resources
    with window('devmode&readonly&starter', '#base') as page:
        page.text('acme.youtrack.cloud')
        page.key('Enter', wait=0.5)
        check('cannot change this file' in page.js(TEXT) and page.js('world.own.settings.base') == 'https://acme.youtrack.cloud', 'kept for the person')
        page.click('Create issue')
        check(len(page.js('world.opened')) == 1 and 'node-id%3D0-1' in page.js('world.opened[0]'), 'links the page')
    return 'Figma plugin, a copy and Dev Mode'


# ---------------------------------------------------------------------- what the review of the plugin found

def plugin_start():
    # a layer selected while the window still loads
    for slow in ('', '&slow=300'):
        with window('select=5:3' + slow + '&' + settings('https://a.example') + '&dev=' + quote(json.dumps(
                [{'name': '[SHOP-9] Pay', 'url': 'http://a.example/issue/SHOP-9/../../newIssue?project=HR', 'node': '5:3'}])), '.issue') as page:
            check('Payment' in page.js(f"{F}.querySelector('h1').textContent"), 'the window is not empty')
            # http in Figma, https in the settings: the address of the settings is the one that works
            page.click('SHOP-9')
            check(page.js('world.opened') == ['https://a.example/issue/SHOP-9'], page.js('world.opened'))

    # a public plugin in a new file: only the link is missing
    with window('key=&file=Untitled&' + OWN, '#link') as page:
        check(page.js(f"{F}.activeElement.id") == 'link', 'starts at the field that is empty')
        page.text('https://www.figma.com/proto/ShopAppKey0000000000001/Shop-app?node-id=5-3')
        page.key('Enter', wait=0.3)
        check('not a link to a Figma design file' in page.js(TEXT), 'a prototype is refused with a reason')
        page.js(f"{F}.getElementById('link').select()")
        page.text('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app')
        check(page.js(f"{F}.getElementById('link').getAttribute('aria-invalid')") == 'false', 'the mark goes away')
        page.js("world.rename('0:0', 'Shop app')")
        page.click('Save')
        check('If this is a copy' not in page.js(TEXT) and 'Does it open' not in page.js(TEXT), 'the new name of the file is no copy')
        page.click('Create issue')
        check(len(page.js('world.opened')) == 1, 'works at once')
    return 'Figma plugin, start'


def plugin_keyboard():
    # the keyboard stays where it was
    with window(settings('https://a.example'), '.button-main') as page:
        page.js("world.select(['5:3'])")
        page.until(f"/No linked issues/.test({TEXT})")
        for label, after in (('Create issue', 'Create issue'), ('Link to issue', 'Link to issue'), ('Refresh', 'Refresh'), ('No new tab', 'YouTrack opened')):
            page.js(f"[...{F}.querySelectorAll('button')].find((b) => b.textContent.startsWith('{label}')).focus()")
            page.key('Enter', wait=0.4)
            check(page.js(FOCUSED).startswith(after), (label, page.js(FOCUSED)))
        # a new link arrives
        page.js(f"[...{F}.querySelectorAll('button')].find((b) => b.textContent === 'Link to issue').focus()")
        page.js("world.dev.push({ name: '[SHOP-9] Pay', url: 'https://a.example/issue/SHOP-9', node: '5:3' })")
        page.js(f"{F}.defaultView.dispatchEvent(new Event('focus'))")
        page.until(f"{F}.querySelector('.issue')")
        check(page.js(FOCUSED) == 'Link to issue', 'after a new link')
        # a layer gets another name; the first click after that works
        page.js("world.rename('5:3', 'Payment v2'); world.opened.length = 0")
        page.js(f"window.before = {F}.querySelector('.button-main'); {F}.defaultView.dispatchEvent(new Event('focus'))")
        page.until(f"{F}.querySelector('h1').textContent === 'Payment v2'")
        check(page.js(f"window.before === {F}.querySelector('.button-main')"), 'the button stays')
        page.click('Create issue')
        check('summary=Payment%20v2' in page.js('world.opened[0]'), page.js('world.opened'))
    return 'Figma plugin, keyboard'


def plugin_other():
    # a file of somebody else sends nobody to its address, and does not change the person's own one
    with window('key=&' + OWN + '&data=' + quote(json.dumps(DATA)), '.notice') as page:
        check('another YouTrack: client.example. Yours is mine.example' in page.js(TEXT) and not page.js(HAS_CREATE), page.js(TEXT))
        shot(page, 'plugin-other')
        page.click('Use mine')
        check('Does it open the file' in page.js(TEXT) and not page.js(HAS_CREATE), 'the link in the file is a question, too')
        page.click('Open it')
        check(page.js('world.opened') == [LINK['url']], page.js('world.opened'))
        page.click('The link is right')
        page.click('Create issue')
        check(page.js('world.opened')[1].startswith('https://mine.example/newIssue?summary='), page.js('world.opened'))
        check(page.js('world.own.settings.base') == 'https://mine.example' and json.loads(page.js('world.data.settings'))['base'] == 'https://client.example', 'nothing is overwritten')
        saved = page.js('JSON.stringify(world.own)')
    # the answers stay, until somebody changes the link in the file
    with window('key=&own=' + quote(saved) + '&data=' + quote(json.dumps(DATA)), '.button-main') as page:
        check('mine.example' in page.js(f"{F}.querySelector('footer').textContent"), 'no question again')
    changed = {**DATA, 'link': json.dumps({'url': 'https://www.figma.com/design/OtherFileKey00000000009/x', 'name': 'Shop app'})}
    with window('key=&own=' + quote(saved) + '&data=' + quote(json.dumps(changed)), '.notice') as page:
        check('OtherFileKey00000000009' in page.js(TEXT) and not page.js(HAS_CREATE), 'a changed link is a new question')
    return "Figma plugin, somebody else's file"


def plugin_choice():
    with window('key=&' + OWN + '&data=' + quote(json.dumps(DATA)), '.notice') as page:
        page.click("Use the file's")
        page.click('The link is right')
        page.click('Create issue')
        check(page.js('world.opened')[0].startswith('https://client.example/newIssue?project=HR&'), page.js('world.opened'))
        check(page.js('world.own.settings.base') == 'https://mine.example', 'the own address stays')
        # saving the settings of this file does not make its address the own one
        page.click('Settings')
        page.click('Save')
        check(page.js('world.own.settings.base') == 'https://mine.example', 'the own address stays after Save')

    # a file that cannot be changed: what the person enters wins
    with window('readonly&' + OWN + '&data=' + quote(json.dumps({'settings': DATA['settings']})), '.notice') as page:
        page.click("Use the file's")
        page.click('Settings')
        page.js(f"{F}.getElementById('base').select()")
        page.text('https://third.example')
        page.click('Save')
        check('third.example' in page.js(f"{F}.querySelector('footer').textContent") and page.js('world.own.settings.base') == 'https://third.example', page.js(TEXT))
    return 'Figma plugin, whose address counts'


def plugin_data():
    # an address that only looks like the own one, and http
    look = 'http://\u0430cme.youtrack.cloud/youtrack'
    with window('data=' + quote(json.dumps({'settings': json.dumps({'base': look})})), '#base') as page:
        check('http://xn--cme-5cd.youtrack.cloud/youtrack' in page.js(TEXT), page.js(TEXT))
        page.click('Save')
        check('http://xn--cme-5cd.youtrack.cloud/youtrack' in page.js(f"{F}.querySelector('footer').textContent"), page.js(TEXT))
        # messages of other windows
        page.js(f"(() => {{ const f = document.createElement('iframe'); document.body.append(f); f.contentWindow.eval('top.frames[0].postMessage({{ pluginMessage: {{ type: \"failed\" }} }}, \"*\")'); }})()")
        time.sleep(0.3)
        check('did not allow' not in page.js(TEXT), 'other windows say nothing here')

    # broken data in the file
    with window('key=&data=' + quote(json.dumps({'settings': '{"base":{"a":1},"project":[2]}', 'link': '{"url":5,"name":{}}'})), '#base') as page:
        check(page.js(f"{F}.getElementById('base').value") == '', 'starts empty')

    # half an emoji cannot be a part of an address, and the file knows it for everybody who uses the same YouTrack
    with window(settings('https://acme.youtrack.cloud', '\ud83d')) as page:
        page.click('Create issue')
        opened = page.js('world.opened')
        check(len(opened) == 1 and opened[0].startswith('https://acme.youtrack.cloud/newIssue?summary='), ('the button does something', opened))
    return 'Figma plugin, strange data'


# ---------------------------------------------------------------------- people who have connected the plugin with a token

def connected(more='', project='', **own):
    """The query for a person who has connected the plugin with the YouTrack of dev/rest.js."""
    data = {'settings': json.dumps({'base': REST, 'project': project})}
    mine = {'settings': {'base': REST, 'project': project}, 'accounts': MAYA, **own}
    return 'rest&data=' + quote(json.dumps(data)) + '&own=' + quote(json.dumps(mine)) + more


def see(page, words):
    """Waits until the words are in the window."""
    end = time.time() + 6
    while words not in page.js(TEXT):
        check(time.time() < end, f'"{words}" is not in: {page.js(TEXT)}')
        time.sleep(0.1)


def expect(page, *wanted):
    """Waits until the list of linked issues has exactly these rows."""
    rows = f"[...{F}.querySelectorAll('.issue')].map((row) => row.textContent)"
    end = time.time() + 6
    while page.js(rows) != list(wanted):
        check(time.time() < end, page.js(rows))
        time.sleep(0.1)


def focus(page):
    """Where the keyboard is: the ID of the control, or its words."""
    return page.js(f"{F}.activeElement.id || {F}.activeElement.textContent")


def pick(page, selector, name):
    """Chooses an option. The select has the focus, as it has with the mouse and with the keyboard."""
    page.until(f"[...{F}.querySelector('{selector}').options].some((o) => o.textContent === '{name}')")
    page.js(f"""((select) => {{ select.focus(); select.value = [...select.options].find((o) => o.textContent === '{name}').value;
        select.dispatchEvent(new Event('change', {{ bubbles: true }})); }})({F}.querySelector('{selector}'))""")


def double_click(page, selector):
    """The second click goes to the same place, whatever is there by then."""
    box = page.box(selector)
    for count in (1, 2):
        for kind in ('mousePressed', 'mouseReleased'):
            page.cmd('Input.dispatchMouseEvent', type=kind, x=box['x'] + min(box['w'] / 2, 40), y=box['y'] + box['h'] / 2, button='left', clickCount=count)


def go_to_file(page):
    """A click next to the window of the plugin, where the file is in Figma. The plugin remembers its button and must not take the keyboard back."""
    for kind in ('mousePressed', 'mouseReleased'):
        page.cmd('Input.dispatchMouseEvent', type=kind, x=4, y=4, button='left', clickCount=1)
    check(page.js(IN_FILE), 'the click did not reach the file')


IN_FILE = f"document.activeElement === document.body && !{F}.hasFocus()"
STATE, ASSIGNEE = '#field-177-46', '#field-177-47'
# answers of YouTrack to a request for the link, instead of the ones that dev/rest.js has
ANSWER = "world.rest.answer = ((answer) => (method, path, query, body) => (path.endsWith('designs/link') ? %s : answer(method, path, query, body)))(world.rest.answer)"
# YouTrack needs longer to store something than to read it, as in the real one with its workflows
SLOW = """world.quick = world.rest.fetch; world.rest.fetch = async (address, init) => {
  if (init.method === 'POST') await new Promise((done) => { setTimeout(done, 700); });
  return world.quick(address, init); }"""
# the state in the window, and whether people have to wait
NOW = f"((select) => select.selectedOptions[0].textContent + (select.disabled ? ', saving' : ''))({F}.querySelector('{STATE}'))"
# what happens when people click into the window of the plugin again
COME_BACK = f"{F}.defaultView.dispatchEvent(new Event('focus'))"


def connect():
    with window('rest&' + settings(REST, '')) as page:
        see(page, 'You can also see and change issues here.')
        page.click('css:#connect', 0.3)
        check(page.js(f"{F}.activeElement.type") == 'password', 'starts in the field for the token')
        page.text(TOKEN)
        # whatever people select in the file, the window stays as it is
        page.js("world.select(['5:3']); world.select([])")
        time.sleep(0.2)
        page.click('css:.button-main', 0.2)
        see(page, 'Connected to youtrack.example.com as Maya Patel')
        check(page.js('world.own.accounts') == MAYA, page.js('world.own.accounts'))
        check(focus(page) == 'news' and 'Maya Patel' in page.js(f"{F}.querySelector('footer').textContent"), focus(page))
        see(page, 'SHOP-3')
        shot(page, 'plugin-connected')
        prove(page)
        page.click('Settings', 0.3)
        see(page, 'Connected to youtrack.example.com as Maya Patel')
        page.js(f"{F}.getElementById('project').focus()")
        page.text('SHOP')
        page.click('Disconnect', 0.3)
        see(page, 'Disconnected.')
        check(focus(page) == 'connection' and page.js('world.own.accounts') == {}, 'the token is deleted')
        check(page.js(f"{F}.getElementById('project').value") == 'SHOP', 'what people have typed in the settings stays')
        # and once more, from the settings
        page.click('css:#connect', 0.3)
        page.click('\u2039 Back', 0.2)
        check(focus(page) == 'connect', focus(page))
        page.key('Enter')
        page.text(TOKEN)
        page.key('Enter')
        see(page, 'Connected to youtrack.example.com as Maya Patel')
        check(focus(page) == 'connection' and page.js(f"{F}.getElementById('project').value") == 'SHOP' and page.js('world.own.accounts') == MAYA, focus(page))
        page.click('Disconnect', 0.3)
        asked = page.js('world.rest.log.length')
        page.click('Cancel', 0.3)
        see(page, 'You can also see and change issues here.')
        page.click('Refresh', 0.3)
        page.click('Create issue', 0.3)
        check(page.js('world.rest.log.length') == asked and len(page.js('world.opened')) == 1, 'without a token the plugin asks nobody')
    return 'Figma plugin, connect and disconnect'


def connect_trouble():
    """The token is kept only when YouTrack accepts it, people still want it, and Figma stores it."""
    with window('rest&' + settings(REST, '')) as page:
        page.click('css:#connect', 0.3)
        page.key('Enter')
        see(page, 'Paste the token.')
        # something else was in the clipboard. It is not even sent
        page.text('yanl\u0131\u015f metin')
        page.key('Enter')
        see(page, 'YouTrack does not accept the token')
        check(page.js('world.rest.log') == [], page.js('world.rest.log'))
        page.js(f"{F}.activeElement.select()")
        page.text('wrong-token')
        page.key('Enter')
        page.until('world.rest.log.length === 1')
        see(page, 'YouTrack does not accept the token')
        shot(page, 'plugin-connect')
        check(page.js(f"{F}.activeElement.type") == 'password', 'people can correct it at once')
        # back before the answer
        page.js(f"world.rest.wait = 600; {F}.activeElement.select()")
        page.text(TOKEN)
        page.key('Enter')
        page.click('\u2039 Back', 0.1)
        check(focus(page) == 'connect', focus(page))
        page.until('world.rest.log.length === 2')
        time.sleep(0.3)
        check(not page.js("'accounts' in world.own") and 'Connected' not in page.js(TEXT), 'nobody is connected')

    # Figma does not store it: from the main screen, and from the settings
    with window('rest&full&' + settings(REST, '')) as page:
        for start in (None, 'Settings'):
            if start:
                page.click(start, 0.2)
            page.click('css:#connect', 0.3)
            page.text(TOKEN)
            page.key('Enter')
            see(page, 'Figma could not save this change')
            check(focus(page) == 'news', focus(page))
        check(page.js('world.rest.log.map((r) => r[1])') == ['users/me'] * 2, 'then nobody is connected')
        page.click('Save', 0.2)
        see(page, 'Saved for everybody who uses the plugin in this file.')
        check('could not save' not in page.js(TEXT) and page.js(f"{F}.querySelectorAll('.notice').length") == 1, 'one message at a time')
    return 'Figma plugin, connect with trouble'


def restart(page, base, own=REST, accounts=MAYA):
    """The same person starts the plugin in another file, which says that its YouTrack is `base`."""
    page.js('world.rest.log.length = 0; world.opened.length = 0')
    page.js(f"world.restart({json.dumps({'settings': {'base': own, 'project': ''}, 'accounts': accounts})}, {json.dumps({'settings': json.dumps({'base': base, 'project': ''})})})")
    time.sleep(0.2)
    page.until(f"{F}.querySelector('.issues-head')")
    time.sleep(0.3)


def connect_address():
    """An address that is not exactly the connected one gets nothing, whoever wrote it into the file."""
    with window(connected()) as page:
        for base in ('https://evil.example', REST + '.evil.example', REST + ':8443', REST + '/youtrack'):
            restart(page, base)
            see(page, 'This file uses another YouTrack: ' + base[8:])
            check(page.js('world.rest.log') == [] and not page.js(f"!!{F}.getElementById('connect')"), 'the question comes first')
            page.click("Use the file's", 0.3)
            see(page, 'You can also see and change issues here.')
            page.click('Refresh', 0.2)
            page.click('Create issue', 0.2)
            check(page.js('world.opened')[0].startswith(base + '/newIssue?') and page.js('world.rest.log') == [], (base, page.js('world.opened'), page.js('world.rest.log')))
    return 'Figma plugin, only the connected address gets the token'


def connect_question():
    """When the token is not used although the address looks right."""
    with window(connected()) as page:
        # http in the file, https in the own settings; and an address that nobody can read: the own one counts
        for base in (REST.replace('https', 'http'), REST + '%2F@evil.example'):
            restart(page, base)
            expect(page, *LIST)
        restart(page, 'https://client.example')
        page.click('Use mine', 0.2)
        expect(page, *LIST)
        # http is not allowed, even with a token for it
        http = REST.replace('https', 'http')
        restart(page, http, http, {**MAYA, http: MAYA[REST]})
        check(page.js('world.rest.log') == [] and not page.js(f"!!{F}.getElementById('connect')"), 'nothing is asked over http')
        page.click('Settings', 0.3)
        see(page, 'Not connected. Issues open in your browser. Figma allows only connections with https, and http://youtrack.example.com has http.')
        # this computer needs no https, but not every address that begins like it is this computer
        for base, offered in (('http://localhost:8080/youtrack', True), ('http://localhost.evil.example', False)):
            restart(page, base, base, {})
            check(page.js(f"!!{F}.getElementById('connect')") == offered, base)
        # broken entries in the storage
        for accounts in ({REST: {'token': 5, 'login': 'maya', 'name': 'Maya'}}, {REST: TOKEN}, [1], 'x'):
            restart(page, REST, REST, accounts)
            see(page, 'You can also see and change issues here.')
            check(page.js('world.rest.log') == [], accounts)

    # a public plugin: the link in the file is a question, too
    with window(connected('&key=').replace('data=', 'data=' + quote(json.dumps({'settings': json.dumps({'base': REST}), 'link': json.dumps(LINK)})) + '&x=', 1), '.notice') as page:
        check('Does it open the file' in page.js(TEXT) and page.js('world.rest.log') == [], 'the question comes first')
        page.click('The link is right', 0.3)
        expect(page, *LIST)
    return 'Figma plugin, http, strange tokens and a link to confirm'


LIST = ('SHOP-1 Let shoppers pay with a saved cardIn ProgressMaya PatelOn Payment', 'SHOP-2 Show the order summary before payingSubmittedJonas WeberOn Order summary',
        'SHOP-3 Choose a delivery time slotSubmittedOn DeliveryOn the whole file')


def linked():
    """The list of linked issues: of the file, of a selection, of the frames around a layer."""
    with window(connected()) as page:
        expect(page, *LIST)
        colors = page.js(f"[...{F}.querySelectorAll('.chip')].map((chip) => chip.getAttribute('style'))")
        check(colors == ['background:#7dbd36;color:#fff', None, None], colors)
        cut = page.js(f"[...{F}.querySelectorAll('.issue .text-button')].filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent)")
        check(cut == [], ('cut off although there is room', cut))
        whole = 'SHOP-3 Choose a delivery time slotSubmittedOn the whole file'
        for ids, wanted in ((['5:9'], (LIST[0], whole)), (['5:3'], (LIST[0].replace('On Payment', ''), whole)), (['5:3', '5:4'], (LIST[0], LIST[1], whole)), (['7:1'], (whole,)), ([], LIST)):
            page.js(f'world.select({json.dumps(ids)})')
            expect(page, *wanted)
        page.click('On Payment', 0.3)
        check(page.js('world.shown') == ['5:3'] and page.js(f"{F}.querySelector('h1').textContent") == 'Payment', 'goes to the layer')
        shot(page, 'plugin-list')
        # an issue for a layer on another page, and texts that want to be more than text
        page.js("""world.select([]);
          world.rest.add('SHOP-9', '<img src=x onerror="top.hacked = 1">', { designs: ['9:1', '9:1'], values: { State: { ...world.rest.pick('State', 'Open'), color: { background: 'red;position:fixed', foreground: '#fff' } } } })""")
        page.js(f"[...{F}.querySelectorAll('button')].find((b) => b.textContent === 'Refresh').focus()")
        page.key('Enter')
        expect(page, *LIST, 'SHOP-9 <img src=x onerror="top.hacked = 1">OpenOn Old payment')
        check(focus(page) == 'Refresh' and not page.js('window.hacked') and page.js(f"[...{F}.querySelectorAll('.chip')].at(-1).getAttribute('style')") is None, 'text stays text')
        page.click('On Old payment', 0.3)
        check(page.js('world.shown.at(-1)') == '9:1' and page.js(f"{F}.querySelector('h1').textContent") == 'Old payment', 'goes to the other page')
        expect(page, whole, 'SHOP-9 <img src=x onerror="top.hacked = 1">Open')
    return 'Figma plugin, linked issues'


def linked_many():
    dev = '&dev=' + quote(json.dumps([{'name': '[SHOP-9] Pay', 'url': REST + '/issue/SHOP-9', 'node': '5:3'}]))
    with window(connected(dev)) as page:
        expect(page, *LIST)
        page.js("for (let i = 1; i <= 35; i++) world.rest.add('SHOP-' + (100 + i), 'One of many ' + i, { designs: ['5:4'] }); world.rest.log.length = 0")
        page.click('Refresh', 0.2)
        page.until(f"{F}.querySelectorAll('.issue .chip').length === 30")
        check(page.js('world.rest.log.length') == 31, 'the list, and the issues that people see')
        page.click('Show all 38 issues', 0.2)
        check(focus(page) == 'issue-SHOP-128', 'the keyboard goes on at the first new one')
        page.until(f"{F}.querySelectorAll('.issue .chip').length === 38")
        # somebody else changes an issue. People who come back see it, but they do not cost requests with every click
        page.js("world.rest.issues[0].values.State = world.rest.pick('State', 'Fixed'); world.rest.log.length = 0")
        page.js(COME_BACK)
        time.sleep(0.3)
        check(page.js('world.rest.log.length') == 0, 'not with every click')
        page.js(f"((date) => {{ const now = date.now; date.now = () => now() + 11000; }})({F}.defaultView.Date); window.before = {F}.getElementById('issue-SHOP-128')")
        page.js(COME_BACK)
        page.until(f"{F}.querySelector('.issue').textContent.includes('Fixed')")
        check(focus(page) == 'issue-SHOP-128', focus(page))
        # without a change nothing is drawn, so a click on its way finds its button
        page.js(f"((date) => {{ const now = date.now; date.now = () => now() + 11000; }})({F}.defaultView.Date); window.before = {F}.getElementById('issue-SHOP-128'); world.rest.log.length = 0")
        page.js(COME_BACK)
        page.until('world.rest.log.length === 39')
        time.sleep(0.3)
        check(page.js(f"window.before === {F}.getElementById('issue-SHOP-128')"), 'the buttons stay')
        # a big file: every layer has its button, however many there are
        page.js("world.rest.issues.length = 0; for (let i = 0; i < 100; i++) world.rest.add('SHOP-' + (200 + i), 'One of many ' + i, { designs: ['8:' + i, '8:' + (i + 100), '8:' + (i + 200)] })")
        page.click('Refresh', 0.3)
        page.until(f"{F}.querySelectorAll('.issue .chip').length === 100 && {F}.querySelectorAll('.issue .text-button').length === 300")
        check('changed last' not in page.js(TEXT), 'all of them are there')
        page.js('world.rest.more = true')
        page.click('Refresh', 0.3)
        see(page, 'Only the 100 issues that changed last are shown.')
        # the app in YouTrack is older than the list: the Dev resources, as without a token
        page.js('world.rest.detached = true')
        page.click('Refresh', 0.2)
        expect(page, 'SHOP-9 PayOn Payment')
        # an ID in the file that YouTrack cannot read. The other issues still have their state
        page.js(f"""world.rest.add('SHOP-500', 'Pay later'); for (const id of ['SHOP-0', 'SHOP-500']) world.dev.push({{ name: '[' + id + '] Pay', url: '{REST}/issue/' + id, node: '5:3' }});
          world.rest.answer = ((answer) => (...asked) => (asked[1] === 'issues/SHOP-0' ? {{ status: 400, body: {{ error: 'Bad Request' }} }} : answer(...asked)))(world.rest.answer)""")
        page.click('Refresh', 0.2)
        expect(page, 'SHOP-9 PayOn Payment', 'SHOP-0 PayOn Payment', 'SHOP-500 Pay laterSubmittedOn Payment')
        check('refused' not in page.js(TEXT), 'an ID that cannot be read is no error for people')
        page.js("world.select(['5:4'])")
        see(page, 'No linked issues. After you link one')
    return 'Figma plugin, many linked issues, coming back, an older app'


def issue_edit():
    """One issue: change the state and the assignee, write a comment."""
    with window(connected()) as page:
        expect(page, *LIST)
        page.click('SHOP-1', 0.2)
        see(page, 'The button needs more contrast. <b>Really</b>')
        see(page, 'Juniper Shop / SHOP-1')
        page.js(r"world.rest.issues[0].comments[0].text = 'Now \\<b\\> \\*\\*new\\*\\*\\, see \\[the frame\\] **a \\& b** `a\\_b` C:\\temp [Pay \\[new\\]](https://www.figma.com/design/ShopAppKey0000000000001/Shop\\_app)'")
        page.click('Refresh', 0.2)
        see(page, 'Now <b> **new**, see [the frame] a & b a\\_b C:\\temp Pay [new]')
        check(page.js(f"[...{F}.querySelectorAll('.comment strong, .comment code')].map((el) => el.textContent)") == ['Jonas Weber', 'a & b', 'a\\_b'], 'a sign after a backslash is only a sign')
        check(page.js(f"{F}.querySelector('.comment .link').title") == 'https://www.figma.com/design/ShopAppKey0000000000001/Shop_app', 'also in an address')
        page.js("world.rest.issues[0].comments[0].text = '![Delivery](https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=7-1) and ![](screen.png){width=50%}'")
        page.click('Refresh', 0.2)
        see(page, 'Delivery and screen.png')
        check(page.js(f"[...{F}.querySelectorAll('.comment .link')].map((el) => el.title)") == ['https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=7-1'], 'the live view of a design is a link, a file of the issue is only named')
        page.js("world.rest.issues[0].comments[0].text = 'The button needs more contrast. <b>Really</b>'")
        page.click('Refresh', 0.2)
        see(page, 'The button needs more contrast. <b>Really</b>')
        pick(page, STATE, 'Fixed')
        page.until(f"world.rest.issues[0].values.State.name === 'Fixed' && {F}.querySelector('h1.resolved')")
        check(focus(page) == STATE[1:], focus(page))
        pick(page, ASSIGNEE, 'Nora Ellis')
        page.until("world.rest.issues[0].values.Assignee.login === 'nora'")
        time.sleep(0.2)
        shot(page, 'plugin-issue')
        # what people write stays, whatever they select in the file and whatever is read again
        page.js(f"{F}.getElementById('comment').focus()")
        page.text('Looks good. ')
        page.js("world.select(['5:4'])")
        time.sleep(0.3)
        page.text('Ship it')
        page.js("world.rest.issues[0].summary = 'Pay with a saved card'; world.rest.users.push({ id: '2-9', login: 'omar', fullName: 'Omar Haddad', banned: false })")
        page.js(f"[...{F}.querySelectorAll('button')].find((b) => b.textContent === 'Refresh').focus()")
        page.key('Enter')
        see(page, 'Pay with a saved card')
        check(focus(page) == 'Refresh', focus(page))
        page.until(f"[...{F}.querySelector('{ASSIGNEE}').options].some((o) => o.textContent === 'Omar Haddad')")
        page.js(f"{F}.getElementById('comment').focus()")
        page.key('Enter', 2, 0.1)
        page.until("world.rest.issues[0].comments.length === 2")
        check(page.js("world.rest.issues[0].comments[1].text") == 'Looks good. Ship it', 'the whole comment')
        page.until(f"{F}.getElementById('comment').value === '' && {F}.querySelectorAll('.comment').length === 2")
        check(focus(page) == 'comment', focus(page))
        page.js(f"{F}.scrollingElement.scrollTo(0, 9999)")
        shot(page, 'plugin-comments')
        page.click('Open in YouTrack', 0.2)
        check(page.js('world.opened') == [REST + '/issue/SHOP-1'], page.js('world.opened'))
        # back: what was selected in the meantime. The issue is not in this list, so the keyboard goes on at the top
        page.click('\u2039 Back', 0.2)
        expect(page, LIST[1].replace('On Order summary', ''), LIST[2].replace('On Delivery', ''))
        check(focus(page) == 'heading', focus(page))
        page.js('world.select([])')
        expect(page, 'SHOP-1 Pay with a saved cardFixedNora EllisOn Payment', *LIST[1:])
        # nobody is assigned anymore
        page.click('SHOP-1', 0.2)
        pick(page, ASSIGNEE, 'Unassigned')
        page.until('world.rest.issues[0].values.Assignee === null')
        page.click('\u2039 Back', 0.2)
        expect(page, 'SHOP-1 Pay with a saved cardFixedOn Payment', *LIST[1:])
        check(focus(page) == 'issue-SHOP-1', focus(page))
        # the button for the empty fields goes away, and the keyboard goes on at the first of them
        page.click('SHOP-1', 0.4)
        page.js(f"[...{F}.querySelectorAll('button')].find((b) => b.textContent === 'Show empty fields').focus()")
        page.key('Enter')
        page.until(f"[...{F}.querySelectorAll('.row label')].some((label) => label.textContent === 'Subsystem') && !{F}.getElementById('field-177-48').disabled")
        check(focus(page) == 'field-177-48', focus(page))
    return 'Figma plugin, one issue'


def issue_keys():
    """The arrow keys pass other values on the way to the right one. YouTrack hears about the last one only."""
    with window(connected()) as page:
        expect(page, *LIST)
        page.click('SHOP-2', 0.2)
        page.until(f"{F}.querySelector('{STATE}') && !{F}.querySelector('{STATE}').disabled")
        page.js(f"{F}.querySelector('{STATE}').focus(); world.rest.log.length = 0")
        page.key('ArrowDown', wait=0.2)
        page.key('ArrowDown', wait=0.2)
        page.until("world.rest.issues[1].values.State.name === 'In Progress'")
        page.until(f"{F}.activeElement.id === '{STATE[1:]}'")
        # Tab does not wait, and it arrives at the next field
        page.key('ArrowDown', wait=0.1)
        page.key('Tab', wait=0.3)
        check(page.js("world.rest.log.map((r) => r[3].customFields[0].value.id)") == ['155-2', '155-3'] and focus(page) == ASSIGNEE[1:], (page.js('world.rest.log'), focus(page)))
        # with the mouse a change counts at once, also after the keyboard was used
        page.key('Escape')
        page.js(f"{F}.querySelector('{ASSIGNEE}').dispatchEvent(new Event('pointerdown'))")
        pick(page, ASSIGNEE, 'Nora Ellis')
        page.until("world.rest.issues[1].values.Assignee.login === 'nora'", 0.5)
    return 'Figma plugin, one issue with the arrow keys'


def issue_late():
    """Answers that arrive when people are somewhere else by then."""
    with window(connected()) as page:
        expect(page, *LIST)
        page.js('world.rest.wait = 600')
        # an issue that people have left already
        page.click('SHOP-1', 0.1)
        page.click('\u2039 Back', 0.1)
        page.click('SHOP-2', 0.1)
        page.until(f"{F}.querySelector('h1') && {F}.querySelector('h1').textContent === 'Show the order summary before paying'")
        time.sleep(0.7)
        check(page.js(f"{F}.querySelectorAll('h1').length") == 1 and 'Let shoppers' not in page.js(TEXT), 'one screen')
        # people write a comment while YouTrack stores the state. The keyboard stays with them
        pick(page, STATE, 'Open')
        page.js(f"{F}.getElementById('comment').focus()")
        page.text('Fixed')
        page.until("world.rest.issues[1].values.State.name === 'Open'")
        page.until(f"!{F}.querySelector('{STATE}').disabled")
        check(focus(page) == 'comment' and page.js(f"{F}.getElementById('comment').value") == 'Fixed', focus(page))
        # they go on in the file
        pick(page, STATE, 'Submitted')
        go_to_file(page)
        page.until("world.rest.issues[1].values.State.name === 'Submitted'")
        page.until(f"!{F}.querySelector('{STATE}').disabled")
        check(page.js(IN_FILE), 'the keyboard stays in the file')
        page.click('\u2039 Back', 0.2)
        page.click('Link to issue', 0.1)
        see(page, 'SHOP-2')
        page.click('Link', 0.1)
        go_to_file(page)
        see(page, 'Linked to SHOP-1.')
        check(page.js(IN_FILE), 'the keyboard stays in the file after a link')
        # an issue is made after people have left the form: they hear about it where they are
        page.js("world.select(['5:4'])")
        page.click('Create issue', 0.1)
        page.until(f"!{F}.querySelector('.field select').disabled")
        page.key('Enter', wait=0.1)
        page.click('\u2039 Back', 0.1)
        page.click('Settings', 0.1)
        page.js(f"{F}.getElementById('project').focus()")
        page.text('SHOP')
        page.until("world.rest.issues.at(-1).designs.includes('5:4')")
        time.sleep(1)
        check(focus(page) == 'project' and page.js(f"{F}.activeElement.value") == 'SHOP', 'the settings stay')
        page.click('Cancel', 0.2)
        see(page, 'HOTEL-11 was created and linked.')
    return 'Figma plugin, late answers'


def issue_slow():
    """YouTrack needs its time to store a change, and people do not wait for it."""
    with window(connected()) as page:
        expect(page, *LIST)
        page.click('SHOP-1', 0.3)
        page.js(SLOW)
        # what Refresh brings is older than the change
        pick(page, STATE, 'Fixed')
        page.click('Refresh', 0.2)
        check(page.js(NOW) == 'Fixed, saving', page.js(NOW))
        page.until("world.rest.issues[0].values.State.name === 'Fixed'")
        time.sleep(0.4)
        check(page.js(NOW) == 'Fixed' and focus(page) == 'Refresh', (page.js(NOW), focus(page)))
        # the list learns about it after people have gone back
        pick(page, STATE, 'Open')
        page.click('\u2039 Back', 0.1)
        expect(page, LIST[0].replace('In Progress', 'Open'), *LIST[1:])
        # YouTrack refuses the change, and nobody looks at the issue anymore
        page.js('world.rest.issues[0].readonly = true')
        page.click('SHOP-1', 0.3)
        pick(page, STATE, 'Fixed')
        page.click('\u2039 Back', 0.1)
        see(page, 'Your last change in SHOP-1 was not saved. You cannot do this in YouTrack')
        # and a comment, while people are in another issue. That one is not interrupted
        page.click('SHOP-1', 0.3)
        page.js(f"{F}.getElementById('comment').focus()")
        page.text('May I')
        page.click('Comment', 0.1)
        page.click('\u2039 Back', 0.1)
        page.click('SHOP-2', 1)
        check('not saved' not in page.js(TEXT) and 'Show the order summary' in page.js(f"{F}.querySelector('h1').textContent"), page.js(TEXT))
        page.click('\u2039 Back', 0.1)
        see(page, 'Your last change in SHOP-1 was not saved.')
    return 'Figma plugin, changes that take their time'


def twice():
    """People click twice while YouTrack needs a moment. Everything happens once."""
    with window(connected()) as page:
        expect(page, *LIST)
        page.js(SLOW)
        page.click('SHOP-1', 0.4)
        page.js(f"{F}.getElementById('comment').focus()")
        page.text('Ship it')
        double_click(page, 'Comment')
        page.until("world.rest.issues[0].comments.length === 2")
        page.click('\u2039 Back', 0.9)
        check(page.js('world.rest.issues[0].comments.length') == 2, 'one comment')
        page.click('Create issue', 0.4)
        double_click(page, 'css:.stick .button-main')
        see(page, ' was created and linked.')
        page.click('\u2039 Back', 0.9)
        check(page.js('world.rest.issues.length') == 6, 'one issue')
        page.click('Link to issue', 0.4)
        page.js('world.rest.log.length = 0')
        double_click(page, 'css:.found button')
        see(page, 'Linked to ')
        time.sleep(0.9)
        check(page.js("world.rest.log.filter((r) => r[0] === 'POST').length") == 1, 'one link')
        # it does not work, and people have gone back by then
        page.js(ANSWER % "{ status: 403, body: { error: 'Forbidden' } }")
        page.click('Link to issue', 0.4)
        page.click('css:.found button', 0.1)
        page.click('\u2039 Back', 0.1)
        see(page, 'Your last change in SHOP-1 was not saved. You cannot do this in YouTrack')
    return 'Figma plugin, two clicks'


def hold(page, path, act, ms=900):
    """What act asks for arrives late, with what is true now."""
    page.js("""world.held || (world.quick = world.rest.fetch, world.rest.fetch = async (address, init) => {
      const ms = world.held.path && address.includes(world.held.path) ? world.held.ms : 0;
      const answer = await world.quick(address, init);
      if (ms) await new Promise((done) => { setTimeout(done, ms); });
      return answer; })""")
    page.js(f"world.held = {{ path: '{path}', ms: {ms} }}")
    act()
    page.js("world.held = {}")


def late_answers():
    """An older answer that arrives after a newer one changes nothing: the list and the issue."""
    with window(connected()) as page:
        expect(page, *LIST)
        # the list
        hold(page, 'backend/file', lambda: page.click('Refresh', 0.1))
        page.js("world.rest.add('SHOP-9', 'Pay later', { designs: ['5:4'] })")
        page.click('Refresh', 1.2)
        late = 'SHOP-9 Pay laterSubmittedOn Order summary'
        expect(page, *LIST, late)
        # the state of an issue that people change in the meantime
        hold(page, '/issues/', lambda: page.click('Refresh', 0.2))
        page.click('SHOP-1', 0.2)
        pick(page, STATE, 'Fixed')
        page.until("world.rest.issues[0].values.State.name === 'Fixed'")
        page.click('\u2039 Back', 1)
        expect(page, LIST[0].replace('In Progress', 'Fixed'), *LIST[1:], late)
        # the issue itself
        page.click('SHOP-2', 0.3)
        hold(page, '/issues/SHOP-2?', lambda: page.click('Refresh', 0.1), 300)
        page.js(f"{F}.querySelector('{STATE}').focus()")
        time.sleep(0.6)
        check(focus(page) == STATE[1:], 'people go on before Refresh has its answer')
        hold(page, '/customFields/', lambda: page.click('Refresh', 0.2), 500)
        page.js(f"window.before = {F}.querySelector('{STATE}')")
        time.sleep(0.6)
        check(page.js(f"window.before === {F}.querySelector('{STATE}') && !window.before.disabled"), 'the choices are the same, so a list that people have opened stays open')
        hold(page, '/issues/SHOP-2?', lambda: page.click('Refresh', 0.1))
        pick(page, STATE, 'Open')
        time.sleep(1.1)
        check(page.js(NOW) == 'Open', page.js(NOW))
        # what the empty fields can be arrives while a change is on its way
        hold(page, '/customFields/', lambda: page.click('Show empty fields', 0.1))
        hold(page, '/issues/SHOP-2?', lambda: pick(page, STATE, 'Fixed'), 1800)
        page.until(f"{F}.querySelectorAll('.fields select').length === 5")
        time.sleep(1.1)
        check(page.js(NOW) == 'Fixed, saving', page.js(NOW))
        page.until(f"{NOW} === 'Fixed'")
        page.click('\u2039 Back', 0.2)
        # an answer of the connection before this one, where SHOP-1 may be something else
        hold(page, '/issues/SHOP-1?', lambda: page.click('SHOP-1', 0.1), 2000)
        page.click('\u2039 Back', 0.1)
        page.click('Settings', 0.1)
        page.click('Disconnect', 0.2)
        page.js("world.rest.issues[0].summary = 'Pay with points'")
        page.click('css:#connect', 0.2)
        page.text(TOKEN)
        page.key('Enter')
        see(page, 'Connected to')
        page.click('Cancel', 0.1)
        now = ('SHOP-1 Pay with pointsFixedMaya PatelOn Payment', LIST[1].replace('Submitted', 'Fixed'), LIST[2], late)
        expect(page, *now)
        time.sleep(2)
        expect(page, *now)
    return 'Figma plugin, answers in the wrong order'


def late_forms():
    """The same for the forms, and nothing is read again while somebody types."""
    with window(connected()) as page:
        expect(page, *LIST)
        page.click('Link to issue', 0.3)
        hold(page, '/issues?', lambda: (page.text('pay'), page.key('Enter')))
        page.js(f"{F}.activeElement.select()")
        page.text('password')
        page.key('Enter')
        time.sleep(1)
        check(page.js(f"[...{F}.querySelectorAll('.found strong')].map((id) => id.textContent)") == ['SHOP-4'], page.js(TEXT))
        page.click('\u2039 Back', 0.2)
        # the fields of a project. This one has only a type
        page.js("""world.rest.answer = ((answer) => (method, path, query, body) => {
          const said = answer(method, path, query, body);
          if (path === 'issues' && String(query.query).includes('HOTEL')) said.body.forEach((issue) => { issue.customFields = issue.customFields.filter((f) => f.name === 'Type'); });
          return said; })(world.rest.answer)""")
        page.click('Create issue', 0.4)
        hold(page, '/issues?', lambda: pick(page, '.field select', 'Juniper Shop (SHOP)'))
        pick(page, '.field select', 'Grand Antalya (HOTEL)')
        time.sleep(1.1)
        check(page.js(f"[...{F}.querySelectorAll('.fields label')].map((label) => label.textContent)") == ['Type'], page.js(TEXT))
        # people come back to the window. Only the main screen is read again
        page.js(f"((date) => {{ const now = date.now; date.now = () => now() + 11000; }})({F}.defaultView.Date); world.rest.log.length = 0")
        page.js(COME_BACK)
        time.sleep(0.3)
        check(page.js('world.rest.log') == [], 'nothing is asked while somebody types')
        page.click('\u2039 Back', 0.3)
        page.js('world.rest.log.length = 0')
        page.js(COME_BACK)
        page.until('world.rest.log.length === 4')
    return 'Figma plugin, answers in the wrong order and forms'


def create_issue():
    with window(connected()) as page:
        expect(page, *LIST)
        page.js("world.select(['5:3', '5:4'])")
        page.click('Create issue', 0.2)
        see(page, 'Will be linked: Payment, Order summary')
        check(page.js(f"{F}.activeElement.value") == 'Payment +1', page.js(f"{F}.activeElement.value"))
        page.text(' ')
        page.key('Enter')
        see(page, 'Enter a summary.')
        page.js(f"{F}.activeElement.select()")
        page.text('Pay with one tap')
        pick(page, '.field select', 'Juniper Shop (SHOP)')
        # the form stays while people select something else
        page.js("world.select(['7:1'])")
        page.js(f"{F}.querySelector('textarea').focus()")
        page.text('Shoppers come back')
        # all fields of the project
        page.until(f"{F}.querySelectorAll('.fields select').length === 3")
        page.js(f"[...{F}.querySelectorAll('button')].find((b) => b.textContent === 'More fields').focus()")
        page.key('Enter')
        page.until(f"{F}.querySelectorAll('.fields select').length === 4 && {F}.activeElement.closest('.fields')")
        pick(page, '.fields .row:nth-child(1) select', 'Critical')
        shot(page, 'plugin-create')
        page.click('css:.stick .button-main', 0.2)
        see(page, 'SHOP-11 was created and linked.')
        check(focus(page) == 'news', focus(page))
        made = page.js("(({ summary, description, designs, values }) => [summary, description, designs.join(), values.Priority.name])(world.rest.issues.at(-1))")
        check(made == ['Pay with one tap', 'Shoppers come back', '5:3,5:4', 'Critical'], made)
        page.until(f"!{F}.querySelector('{ASSIGNEE}').disabled")
        shot(page, 'plugin-created')
        page.click('\u2039 Back', 0.2)
        check(focus(page) == 'do-create' and page.js(f"{F}.querySelector('h1').textContent") == 'Delivery', focus(page))
        # the page, and the project of the last time
        page.js('world.select([])')
        expect(page, *LIST, 'SHOP-11 Pay with one tapSubmittedOn PaymentOn Order summary')
        page.click('Create issue', 0.2)
        page.until(f"!{F}.querySelector('.field select').disabled")
        check(page.js(f"{F}.querySelector('.field select').selectedOptions[0].textContent") == 'Juniper Shop (SHOP)' and page.js('world.own.projects') == {REST: 'SHOP'}, 'the project of the last time')
        check(page.js(f"{F}.activeElement.value") == 'Checkout', 'the name of the page')
        page.key('Enter')
        see(page, 'SHOP-12 was created and linked.')
        check(page.js('world.rest.issues.at(-1).designs') == ['0:1'], 'links the page')
        check('accounts' not in page.js('Object.keys(world.data).join()'), 'nothing of the person is in the file')

    # the project of the settings wins
    with window(connected(project='SHOP', projects={REST: 'HOTEL'})) as page:
        page.click('Create issue', 0.2)
        page.until(f"!{F}.querySelector('.field select').disabled")
        check(page.js(f"{F}.querySelector('.field select').selectedOptions[0].textContent") == 'Juniper Shop (SHOP)', 'the project of the settings')
        # a project without issues: nobody knows its fields, and the first issue can be made all the same
        page.until(f"{F}.querySelectorAll('.fields select').length === 3")
        page.js("world.rest.issues.splice(4, 1)")
        pick(page, '.field select', 'Grand Antalya (HOTEL)')
        page.until(f"!{F}.querySelector('.fields select')")
        page.click('css:.stick .button-main', 0.2)
        see(page, 'HOTEL-11 was created and linked.')
    return 'Figma plugin, new issue'


def create_trouble():
    """The issue is there, and the designs are not linked. Or there is no issue."""
    with window(connected(project='SHOP')) as page:
        expect(page, *LIST)

        def create(id):
            page.click('Create issue', 0.2)
            page.until(f"!{F}.querySelector('.field select').disabled")
            page.click('css:.stick .button-main', 0.2)
            see(page, id + ' was created')

        # somebody holds the Enter key. That opens the form, and it does not make an issue
        page.js(f"{F}.getElementById('do-create').focus()")
        for again in (False, True, True, True):
            page.cmd('Input.dispatchKeyEvent', type='keyDown', key='Enter', code='Enter', windowsVirtualKeyCode=13, text='\r', autoRepeat=again)
            time.sleep(0.3)
        page.cmd('Input.dispatchKeyEvent', type='keyUp', key='Enter', code='Enter', windowsVirtualKeyCode=13)
        check(page.js('world.rest.issues.length') == 5 and 'New issue' in page.js(TEXT), page.js(TEXT))
        page.click('\u2039 Back', 0.2)
        # the projects take their time, or do not come at all
        projects = f"{F}.querySelector('.field select').textContent"
        page.js('world.rest.wait = 500')
        page.click('Create issue', 0.1)
        check(page.js(projects) == 'Loading\u2026', page.js(projects))
        page.click('\u2039 Back', 0.6)
        page.js('world.rest.wait = 20; world.rest.blocked = true')
        page.click('Create issue', 0.2)
        see(page, 'No answer from youtrack.example.com')
        check(page.js(projects) == '', page.js(projects))
        page.js('world.rest.blocked = false')
        page.click('\u2039 Back', 0.2)
        expect(page, *LIST)

        page.js('world.rest.detached = true')
        create('SHOP-11')
        see(page, 'SHOP-11 was created, but it is not linked to the design. The YouTrack app Design Links for Figma is not switched on in the project Juniper Shop.')
        check(focus(page) == 'news', focus(page))
        shot(page, 'plugin-create-trouble')
        page.js('world.rest.detached = false')
        page.click('\u2039 Back', 0.2)
        # more layers than an issue can have
        page.js("world.select(Array.from({ length: 40 }, (x, i) => '8:' + i))")
        create('SHOP-12')
        see(page, 'SHOP-12 was created and linked. An issue can have up to 30 designs. Left out: 10 of 40 layers.')
        check(page.js('[world.rest.issues.at(-1).designs.length, world.rest.issues.at(-1).summary]') == [30, 'Screen with a rather long name 0 +29'], page.js('world.rest.issues.at(-1)'))
        page.click('\u2039 Back', 0.2)
        page.js("world.select(['5:3'])")
        page.js(ANSWER % "{ status: 403, body: { error: 'Forbidden' } }")
        create('SHOP-13')
        see(page, 'SHOP-13 was created, but it is not linked to the design. You cannot do this in YouTrack: your rights in this project do not allow it.')
        page.click('\u2039 Back', 0.2)
        # YouTrack does not make the issue. The form stays with everything in it
        page.js("world.rest.answer = ((answer) => (method, path, query, body) => (method === 'POST' && path === 'issues' ? { status: 400, body: { error: 'Bad Request', error_description: 'Subsystem is required' } } : answer(method, path, query, body)))(world.rest.answer)")
        page.click('Create issue', 0.2)
        page.until(f"!{F}.querySelector('.field select').disabled")
        page.text('Pay later')
        page.key('Enter')
        see(page, 'YouTrack refused: Subsystem is required')
        shot(page, 'plugin-create-refused')
        # the token is taken back in the middle
        page.js("world.rest.token = 'another-token'")
        page.key('Enter')
        see(page, 'YouTrack does not accept the token.')
        check(page.js(f"{F}.activeElement.value") == 'Pay later', 'the form stays')
    return 'Figma plugin, new issue with trouble'


def link_issue():
    with window(connected()) as page:
        expect(page, *LIST)
        page.js('world.answer = world.rest.answer')
        page.js("world.select(['5:3', '5:4'])")
        page.click('Link to issue', 0.2)
        see(page, 'Will be linked: Payment, Order summary')
        see(page, 'SHOP-3')
        check(focus(page) == 'find', focus(page))
        # other results arrive while the keyboard is on one of the old ones
        page.js('world.rest.wait = 500')
        page.text('password')
        page.js(f"{F}.querySelector('.found button').focus()")
        page.until(f"{F}.querySelectorAll('.found').length === 1")
        page.js('world.rest.wait = 20')
        check(focus(page) == 'find', focus(page))
        shot(page, 'plugin-link')
        # the designs are those of the moment when the form was opened
        page.js("world.select(['5:3'])")
        page.click('Link', 0.2)
        see(page, 'Linked to SHOP-4.')
        check(page.js('world.rest.issues[3].designs') == ['5:3', '5:4'] and focus(page) == 'news', (page.js('world.rest.issues[3].designs'), focus(page)))
        expect(page, LIST[0].replace('On Payment', ''), 'SHOP-3 Choose a delivery time slotSubmittedOn the whole file', 'SHOP-4 Sign in with a link instead of a passwordFixed')
        # nothing, and more than fits
        page.js("for (let i = 0; i < 60; i++) world.rest.add('SHOP-' + (200 + i), 'One of many')")
        page.click('Link to issue', 0.2)
        see(page, 'The first 50. Add a word to find others.')
        page.text('nobody has written this')
        see(page, 'No issue matches.')
        check(page.js(f"{F}.querySelectorAll('.found').length") == 0, 'an empty list')
        page.click('\u2039 Back', 0.2)
        # an address, and a design that is there already
        page.click('Link to issue', 0.2)
        page.text(REST + '/issue/SHOP-4/Sign-in-with-a-link')
        page.until(f"{F}.querySelectorAll('.found').length === 1")
        page.js(f"{F}.querySelector('.found button').focus()")
        page.key('Enter')
        see(page, 'Already linked to SHOP-4.')

        def answer(what, words, stays=True, picture=None):
            page.js(ANSWER % what)
            page.click('Link to issue', 0.2)
            see(page, 'SHOP-2')
            page.click('Link', 0.2)
            see(page, words)
            check(page.js(f"!!{F}.getElementById('find')") == stays, 'people can choose another issue' if stays else 'back on the main screen')
            if picture:
                shot(page, picture)
            if stays:
                page.click('\u2039 Back', 0.2)
                check(focus(page) == 'do-link', focus(page))

        answer("{ status: 200, body: { items: [], already: [], full: 0 } }", 'Linked to SHOP-1.', False)
        answer("{ status: 409, body: { error: 'full' } }", 'SHOP-1 has 30 designs already, and an issue cannot have more. Choose another issue.', picture='plugin-link-full')
        answer("{ status: 404, body: { error: 'Not Found' } }", 'The YouTrack app Design Links for Figma is not switched on in the project Juniper Shop.')
        answer("{ status: 404, body: { error: 'Not Found', error_description: \"The HTTP handler 'backend' is restricted by the app settings\" } }",
               'The YouTrack app Design Links for Figma is not visible to you. An administrator of YouTrack can change this in the settings of the app, under Access.')
        page.js("world.select(['5:3', '5:4', '7:1'])")
        answer("{ status: 200, body: { items: [], already: ['x'], full: 1 } }", 'Linked to SHOP-1. An issue can have up to 30 designs. Left out: 1 of 3 layers.', False)
        shot(page, 'plugin-linked')
        sent = "world.rest.log.filter((one) => one[1].includes('/designs/')).map((one) => [one[1].split('/').pop(), one[3].later || one[3].since || 0])"
        page.js("world.rest.answer = world.answer; world.rest.log.length = 0; world.rest.protects = 'Only leads change the design status'; world.select(['8:1'])")
        page.click('Link to issue', 0.2)
        see(page, 'SHOP-2')
        page.click('Link', 0.2)
        see(page, 'Linked to SHOP-1.')
        check(page.js(sent) == [['link', 0], ['link', True]], ('a workflow protects the field of the app, so the app writes it later', page.js(sent)))
        page.js("world.rest.log.length = 0; world.rest.protects = 'The other/rule rule threw an exception when processing the following issue: SHOP-1'; world.select(['8:3'])")
        page.click('Link to issue', 0.2)
        see(page, 'SHOP-2')
        page.click('Link', 0.2)
        see(page, 'Linked to SHOP-1.')
        check(page.js(sent) == [['link', 0], ['link', True]], ('a workflow has a mistake', page.js(sent)))
        page.js("world.rest.log.length = 0; world.rest.protects = ''; world.rest.old = true; world.select(['8:2'])")
        page.click('Link to issue', 0.2)
        see(page, 'SHOP-2')
        page.click('Link', 0.3)
        see(page, 'Linked to SHOP-1.')
        page.until("world.rest.log.some((one) => one[1].endsWith('/designs/refresh'))")
        check(page.js(sent) == [['link', 0], ['refresh', 1]], ('YouTrack Server 2025.3 looks at Figma in a request of its own', page.js(sent)))
        page.js("world.rest.log.length = 0; world.rest.old = false; world.rest.clashes = 2; world.select(['8:4'])")
        page.click('Link to issue', 0.2)
        see(page, 'SHOP-2')
        page.click('Link', 0.2)
        see(page, 'Linked to SHOP-1.')
        check(page.js(sent) == [['link', 0]] * 3, ('something else was stored at the same moment, so it asks again', page.js(sent)))
        page.js("world.rest.log.length = 0; world.rest.clashes = 3; world.select(['8:5'])")
        page.click('Link to issue', 0.2)
        see(page, 'SHOP-2')
        page.click('Link', 0.2)
        see(page, 'YouTrack had a problem. Try again later.')
        check(page.js(sent) == [['link', 0]] * 3 and '30 designs' not in page.js(TEXT), ('three times is enough', page.js(sent)))
        page.click('\u2039 Back', 0.2)
        page.js("world.select(['8:4'])")
        see(page, 'SHOP-1')
        page.click('SHOP-1', 0.3)
        page.js('world.rest.clashes = 2; world.rest.log.length = 0')
        page.js(f"{F}.getElementById('comment').focus()")
        page.text('Compare the new frame')
        page.click('Comment', 0.3)
        page.until("world.rest.issues[0].comments.some((one) => one.text === 'Compare the new frame')")
        check(page.js("[world.rest.log.filter((one) => one[0] === 'POST').length, world.rest.issues[0].comments.filter((one) => one.text === 'Compare the new frame').length].join()") == '3,1',
              ('a comment is there once', page.js("world.rest.log.map((one) => one.slice(0, 2).join(' '))")))
        page.click('\u2039 Back', 0.2)
        answer("{ status: 400, body: { error: 'Assertion failed', error_description: 'This issue is closed' } }", 'YouTrack refused: This issue is closed')
        answer("{ status: 500, body: { error: 'Workflow runtime error', error_description: 'The other/rule rule threw an exception', error_rule_name: 'other/rule' } }", 'YouTrack refused: The other/rule rule threw an exception')
    return 'Figma plugin, link to an issue'


def trouble():
    """Each kind of error, and what people can do then."""
    with window(connected()) as page:
        expect(page, *LIST)
        for off, on, words in (('world.rest.blocked = true', 'world.rest.blocked = false', 'No answer from youtrack.example.com. If the address is right'),
                               ('world.rest.page = true', 'world.rest.page = false', 'YouTrack had a problem. Try again later.')):
            page.js(off)
            page.click('Refresh', 0.2)
            see(page, words)
            page.js(on)
            page.click('Refresh', 0.2)
            expect(page, *LIST)
        # states that arrive after the list has failed do not hide why
        page.js("""world.real = world.rest.fetch;
          world.rest.fetch = async (address, init) => {
            if (!address.includes('/issues/')) return world.busy ? { status: 503, text: '{}' } : world.real(address, init);
            await new Promise((done) => { setTimeout(done, 900); });
            return world.real(address, init);
          }""")
        page.click('Refresh', 0.3)
        page.js('world.busy = true')
        page.click('Refresh', 1.2)
        see(page, 'YouTrack had a problem. Try again later.')
        page.js('world.rest.fetch = world.real')
        page.click('Refresh', 0.2)
        expect(page, *LIST)
        # rights: the field shows what YouTrack has
        page.js('world.rest.issues[0].readonly = true')
        page.click('SHOP-1', 0.2)
        pick(page, STATE, 'Open')
        see(page, 'You cannot do this in YouTrack: your rights in this project do not allow it.')
        check(page.js(f"{F}.querySelector('{STATE}').selectedOptions[0].textContent") == 'In Progress' and focus(page) == STATE[1:], focus(page))
        page.js(f"{F}.getElementById('comment').focus()")
        page.text('May I')
        page.click('Comment', 0.3)
        check(page.js(f"{F}.getElementById('comment').value") == 'May I' and page.js(f"{F}.querySelectorAll('.notice-bad').length") == 2, 'the comment is not lost')
        # refused, with the words of YouTrack, and without the token that a proxy repeats in them
        page.js("""world.rest.issues[0].readonly = false; world.rest.issues[0].machine = true;
          world.rest.answer = ((answer) => (method, path, query, body) => (method === 'POST' && path === 'issues/SHOP-1'
            ? { status: 400, body: { error_description: 'Write a comment first. Authorization: Bearer good-token' } } : answer(method, path, query, body)))(world.rest.answer)""")
        page.click('Refresh', 0.2)
        pick(page, STATE, 'start work')
        see(page, 'YouTrack refused: Write a comment first. Authorization: Bearer \u2026')
        page.click('\u2039 Back', 0.2)
        # gone in the meantime
        page.js('world.rest.issues[1].hidden = true')
        page.click('SHOP-2', 0.2)
        see(page, 'This issue does not exist, or you cannot see it.')
        page.click('\u2039 Back', 0.2)
        expect(page, LIST[0], LIST[2])
        # YouTrack does not know the token anymore
        page.js("world.rest.token = 'another-token'")
        page.click('Refresh', 0.2)
        see(page, 'YouTrack does not accept the token. Create a new one and connect again.')
        shot(page, 'plugin-trouble')
        page.click('Connect again', 0.3)
        page.text('another-token')
        page.key('Enter')
        see(page, 'Connected to youtrack.example.com as Maya Patel')
        expect(page, LIST[0], LIST[2])
        check(page.js(f"world.own.accounts['{REST}'].token") == 'another-token', 'the new token')
        # it was refused only for a while
        page.js("world.rest.token = 'locked'")
        page.click('Refresh', 0.2)
        see(page, 'YouTrack does not accept the token.')
        page.js("world.rest.token = 'another-token'")
        page.click('Connect again', 0.3)
        page.text('another-token')
        page.key('Enter')
        expect(page, LIST[0], LIST[2])
    return 'Figma plugin, errors'


def connected_dev_mode():
    """In Dev Mode the file cannot be changed, and the plugin does not need to."""
    with window(connected('&devmode&readonly&starter')) as page:
        before = page.js('JSON.stringify([world.data, world.own.accounts])')
        expect(page, *LIST)
        page.js("world.select(['5:9'])")
        page.click('SHOP-1', 0.2)
        pick(page, STATE, 'Open')
        page.until("world.rest.issues[0].values.State.name === 'Open'")
        page.click('\u2039 Back', 0.2)
        page.click('Link to issue', 0.2)
        see(page, 'SHOP-2')
        page.click('Link', 0.2)
        see(page, 'Linked to SHOP-1.')
        page.click('Create issue', 0.2)
        page.until(f"!{F}.querySelector('.field select').disabled")
        page.key('Enter')
        see(page, 'HOTEL-11 was created and linked.')
        check(page.js('JSON.stringify([world.data, world.own.accounts])') == before, 'nothing is written into the file')
    return 'Figma plugin with a token, Dev Mode'


def looks(language, dark):
    """Every screen in a window of 240 px, the narrowest one that has to work."""
    words = {'tr': ('Kayıt oluştur', 'Kayda bağla', 'Ayarlar', 'Bağlantıyı kes', '\u2039 Geri'), 'en': ('Create issue', 'Link to issue', 'Settings', 'Disconnect', '\u2039 Back')}[language]
    with window(connected('&lang=' + language + ('&dark' if dark else ''))) as page:
        page.js("document.querySelector('iframe').style.width = '240px'")
        page.until(f"{F}.querySelectorAll('.issue .chip').length === 3")

        def look(name):
            time.sleep(0.3)
            check(page.js(f"{F}.documentElement.scrollWidth <= 240"), name + ' does not scroll sideways')
            wide = page.js(f"[...{F}.querySelectorAll('#app *')].filter((el) => el.getBoundingClientRect().right > 240.5).map((el) => el.outerHTML.slice(0, 120))")
            check(wide == [], (name, wide))
            check(page.js(f"[...{F}.querySelectorAll('input, select, textarea')].filter((el) => !el.labels.length && !el.getAttribute('aria-label')).length") == 0, name + ': labels')
            ids = page.js(f"[...{F}.querySelectorAll('[id]')].map((el) => el.id)")
            check(len(ids) == len(set(ids)), (name, ids))
            shot(page, f'plugin-{name}-{language}')

        look('main')
        # texts in Figma have all their words as their name
        page.js("""world.rename('5:3', 'Bestellübersicht mit allen Artikeln, Preisen, Rabatten und der voraussichtlichen Lieferzeit. '.repeat(5));
          world.rename('5:4', 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerk'.repeat(3)); world.select(['5:3', '5:4'])""")
        page.click('css:.issues-head button', 0.4)
        look('long')
        check(page.js(f"Math.max(...[...{F}.querySelectorAll('.chosen, .issue .text-button')].map((el) => el.offsetHeight))") <= 48, 'long names do not fill the window')
        page.js("world.rename('5:3', 'Payment'); world.rename('5:4', 'Order summary'); world.select([])")
        page.click('css:.issues-head button', 0.4)
        page.click(words[0], 0.5)
        look('create')
        page.click(words[4], 0.2)
        page.click(words[1], 0.5)
        look('link')
        page.click(words[4], 0.2)
        page.click('SHOP-1', 0.5)
        page.until(f"{F}.querySelectorAll('.comment').length === 1")
        look('issue')
        page.click(words[4], 0.2)
        page.click(words[2], 0.2)
        page.js(f"{F}.querySelector('.connection').scrollIntoView()")
        look('settings')
        page.click(words[3], 0.3)
        look('disconnected')
        page.click('css:#connect', 0.3)
        look('connect')


def looks_tr():
    looks('tr', True)
    return 'Figma plugin with a token, narrow, Turkish and dark'


def looks_en():
    looks('en', False)
    return 'Figma plugin with a token, narrow'


def plugin_texts():
    """Both languages have the same texts, all of them are used, and the plugin writes nothing into the console."""
    page = Page(400, 400)
    try:
        page.goto(BASE + 'figma.html', "document.querySelector('iframe')")
        both = page.js("""(async () => {
          const read = async (file, known) => { const w = { TEXTS: known }; new Function('window', await (await fetch(file)).text())(w); return w.TEXTS; };
          return [await read('/plugin-common/texts.js'), await read('/figma-plugin/texts.js', { en: {}, tr: {} })];
        })()""")
    finally:
        page.close()
    common, mine = both
    for texts in both:
        check(list(texts['en']) == list(texts['tr']), set(texts['en']) ^ set(texts['tr']))
        for key, words in texts['en'].items():
            check(sorted(re.findall(r'\{\w+\}', words)) == sorted(re.findall(r'\{\w+\}', texts['tr'][key])), key)
            check(words.strip() and texts['tr'][key].strip() and '!' not in words + texts['tr'][key], key)
    check(not set(common['en']) & set(mine['en']), set(common['en']) & set(mine['en']))
    root = os.path.dirname(HERE)
    code = ''.join(open(os.path.join(root, 'figma-plugin', name), encoding='utf-8').read() for name in ('ui.js', 'connected.js'))
    check([key for key in mine['en'] if f"'{key}'" not in code] == [], 'texts that nobody sees')
    check([key for key in re.findall(r"\bt\('(\w+)'", code) if key not in {**common['en'], **mine['en']}] == [], 'texts that are missing')
    check('console.' not in ''.join(open(os.path.join(root, 'dist-figma-plugin', name), encoding='utf-8').read() for name in ('ui.html', 'code.js')), 'nothing goes into the console')
    return 'Figma plugin, texts'


def connect_former():
    """The token for an address that the person has replaced can be seen and deleted."""
    with window(connected()) as page:
        expect(page, *LIST)
        page.click('Settings', 0.3)
        page.js(f"{F}.getElementById('base').select()")
        page.text('https://new.example.com')
        page.click('Save', 0.5)
        page.click('Settings', 0.3)
        see(page, 'Connected to youtrack.example.com as Maya Patel')
        page.click('Disconnect', 0.4)
        check(page.js('world.own.accounts') == {}, ('the token is still there', page.js('world.own.accounts')))
        check('Connected to youtrack.example.com' not in page.js(TEXT), page.js(TEXT))
    # connected with this address and with a former one: each has a button of its own
    old = 'https://old.example.com/youtrack'
    with window(connected(accounts={**MAYA, old: {'token': 'old-token', 'login': 'maya', 'name': 'Maya Patel'}})) as page:
        expect(page, *LIST)
        page.click('Settings', 0.3)
        see(page, 'Connected to old.example.com/youtrack as Maya Patel')
        page.click(f'css:[id="disconnect-{old}"]', 0.4)
        check(page.js('world.own.accounts') == MAYA, page.js('world.own.accounts'))
        check('old.example.com' not in page.js(TEXT) and 'Connected to youtrack.example.com as Maya Patel' in page.js(TEXT), page.js(TEXT))
        check(focus(page) == 'connection', focus(page))
    return 'Figma plugin, token of a former address'


PARTS = (way_cloud, way_old_cloud, way_server, plugin, plugin_copy, plugin_start, plugin_keyboard, plugin_other, plugin_choice, plugin_data, plugin_texts,
         connect, connect_trouble, connect_address, connect_former, connect_question, linked, linked_many, issue_edit, issue_keys, issue_late, issue_slow, twice, late_answers, late_forms,
         create_issue, create_trouble, link_issue, trouble, connected_dev_mode, looks_tr, looks_en)
