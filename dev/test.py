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

"""Builds the packages and runs all tests in headless Edge or Chrome: the backend, and the widgets and both Figma plugins with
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
sys.stdout.reconfigure(encoding='utf-8')
from browser import Page  # noqa: E402
from kit import BASE, CLASH, F, check, open_page, server, shot  # noqa: E402
from test_plugin import open_plugin, settings  # noqa: E402
import test_figjam  # noqa: E402
import test_plugin  # noqa: E402
import test_viewer  # noqa: E402
import build  # noqa: E402
import json  # noqa: E402


def backend(query='?part=0/2'):
    page, results = Page(900, 900), []
    start, part = query.split('part=')
    which, parts = (int(n) for n in part.split('/'))
    try:
        # in three steps, because the browser has to answer within two minutes, also on a slow computer
        for step in range(3):
            page.goto(BASE + f'test.html{start}part={which + step * parts}/{3 * parts}', 'window.results')
            results += page.js('window.results')
            page.goto('about:blank')
        bad = [r for r in results if not r['ok']]
        for r in bad:
            print('  FAIL', r['name'], '-', r['error'], r.get('stack', ''))
        check(not bad, f'{len(bad)} of {len(results)} backend tests failed')
        return f'{len(results)} backend tests'
    finally:
        page.log and print('  console:', page.log[:5])
        page.close()


def backend_more():
    return backend('?part=1/2')


def backend_2025():
    return backend('?old&part=0/2') + ', package for YouTrack Server 2025.3'


def backend_2025_more():
    return backend('?old&part=1/2') + ', package for YouTrack Server 2025.3'


def random_days(query='?days=30&part=0/2'):
    return backend(query).replace('backend tests', 'random days')


def random_days_more():
    return random_days('?days=30&part=1/2')


def random_days_2025():
    return random_days('?old&days=30&part=0/2') + ', package for YouTrack Server 2025.3'


def random_days_2025_more():
    return random_days('?old&days=30&part=1/2') + ', package for YouTrack Server 2025.3'


def panel():
    page = open_page('widget=designs', '.fd-card')
    try:
        page.until(f"!{F}.querySelector('.fd-busy')")
        check(page.js(f"{F}.querySelectorAll('.fd-card').length") == 4, 'four designs')
        check('Updated' in page.js(f"{F}.querySelector('.fd-card').textContent"), 'a design that changed is marked')
        check(page.js("JSON.parse(world.people.nora.extensionProperties.fdSeen)[0][1]['ShopAppKey0000000000001/5:3'] === world.designs(world.issues[0]).items[0].at"), 'and now it counts as seen')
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
        menu = f"[...{F}.querySelectorAll('.fd-menu [role=menuitem]')].map((e) => e.textContent + '|' + (e.getAttribute('href') || '')).join(' ')"
        address = 'https://www.figma.com/{}/ShopAppKey0000000000001/Shop-app?node-id=5-4{}'
        check(page.js(menu) == 'Inspect in Figma|' + address.format('design', '&m=dev') + ' Open as prototype|' + address.format('proto', '') +
              ' Add live view as a comment| Add prototype as a comment| Copy link| Add a note| Move to the front| Remove|', page.js(menu))
        page.key('ArrowDown')
        check(page.js(f"{F}.activeElement.textContent") == 'Open as prototype', 'arrow keys move in the menu')
        page.key('Escape')
        check(page.js(f"{F}.activeElement.dataset.focus") == 'more:ShopAppKey0000000000001/5:4', 'Escape gives the focus back')
        page.key('Enter')
        page.click('Add live view')
        check(page.js("world.issues[0].made.length") == 1, 'the live view is a comment')
        page.js(f"{F}.querySelector('[data-focus=\"more:ShopAppKey0000000000001/5:4\"]').focus()")
        page.key('Enter')
        page.click('Add prototype')
        check(page.js("world.issues[0].made[1]") == '![Order summary](' + address.format('proto', '') + ')', 'and the prototype, too')
        page.js(f"{F}.querySelector('[data-focus=\"more:ShopAppKey0000000000001/5:4\"]').focus()")
        page.key('Enter')
        page.click('Remove')
        page.click('css:.fd-ask button')
        check(page.js(f"{F}.querySelectorAll('.fd-card').length") == 4, 'the design is gone')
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
    finally:
        page.close()
    # workflows of the project protect the field and refuse comments
    page = open_page('widget=designs&empty', '.fd-head')
    try:
        page.js("world.refuses = (issue) => (issue.made.length ? 'No comments in this phase' : issue.fields['Design status'] ? 'Only leads change the design status' : '')")
        page.click('Add design')
        page.text('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-4')
        page.key('Enter', wait=0.8)
        page.until(f"{F}.querySelectorAll('.fd-card').length === 1 && !{F}.querySelector('.fd-busy')")
        check(not page.js(f"!!{F}.querySelector('.fd-notice')") and not page.js("world.issues[0].fields['Design status']"), 'the design is linked, and the field is left to the automation')
        page.click('Sync')
        page.until(f"!{F}.querySelector('.fd-busy')")
        check(not page.js(f"!!{F}.querySelector('.fd-notice')"), 'Sync works, too')
        page.js("world.refuses = (issue) => (issue.made.length ? 'No comments in this phase' : issue.fields['Design status'] ? 'The other/rule rule threw an exception when processing the following issue: SHOP-42' : '')")
        page.click('Sync')
        page.until(f"!{F}.querySelector('.fd-busy')")
        check(not page.js(f"!!{F}.querySelector('.fd-notice')"), 'also when a workflow has a mistake')
        page.js(f"{F}.querySelector('[data-focus^=\"more:\"]').focus()")
        page.key('Enter')
        page.click('Add live view')
        check(page.js(f"{F}.querySelector('.fd-notice-error').textContent") == 'A workflow of this project did not allow it: No comments in this phase', 'the words of the workflow')
        shot(page, 'panel-workflow')
        page.js(f"{F}.querySelector('[data-focus^=\"more:\"]').focus()")
        page.key('Enter')
        page.click('Remove')
        page.click('css:.fd-ask button')
        page.until(f"!{F}.querySelector('.fd-card')")
        check(not page.log, page.log[:3])
        return 'panel'
    finally:
        page.close()


def panel_rights():
    """Somebody loses the permission while the panel is open. YouTrack then answers without a word of the app."""
    for query in ('widget=designs', 'widget=designs&textonly'):
        page = open_page(query, '.fd-card')
        try:
            page.until(f"!{F}.querySelector('.fd-busy')")
            page.js("world.permissions = ['READ_ISSUE', 'UPDATE_PROFILE']")
            page.click('Sync')
            page.until(f"{F}.querySelector('.fd-notice-error')")
            said = page.js(f"{F}.querySelector('.fd-notice-error').textContent")
            check('You do not have the permission for this anymore' in said and 'Figma account' not in said, (query, said))
        finally:
            page.close()
    return 'panel after losing a permission'


def panel_more():
    """Several links at once, notes, the order of the designs, large previews and branches."""
    page = open_page('widget=designs', '.fd-card')
    try:
        page.until(f"!{F}.querySelector('.fd-busy')")
        names = f"[...{F}.querySelectorAll('.fd-card .fd-name')].map((e) => e.textContent)"
        text = f"{F}.getElementById('app').textContent"
        focus = f"{F}.activeElement.dataset.focus"
        press = lambda name: page.js(f"(() => {{ const b = {F}.querySelector('[data-focus=\"{name}\"]'); b.focus(); b.click(); }})()")
        shop = 'https://www.figma.com/design/ShopAppKey0000000000001'
        # two links, one of them linked already, and what people have typed between them
        page.click('Add design')
        page.text(f'Order: {shop}/Shop-app?node-id=5-4')
        page.key('Enter', mods=8)
        page.text(f'{shop}/Shop-app?node-id=5-3 and that is all')
        shot(page, 'add-several')
        lines = page.js(f"(() => {{ const b = {F}.getElementById('fd-link'); return [b.value.split('\\n').length, b.scrollHeight <= b.clientHeight + 2]; }})()")
        check(lines == [2, True], ('Shift and Enter make a new line, and the box grows', lines))
        page.key('Enter', wait=0.8)
        page.until(f"{F}.querySelectorAll('.fd-card').length === 5")
        check('Linked: 1. Linked already: 1.' in page.js(text), page.js(text)[:300])
        page.until(f"!{F}.querySelector('.fd-busy') && {F}.querySelector('.fd-cards').textContent.includes('Order summary')")
        # a note: typing goes on while a check changes the panel
        press('more:ShopAppKey0000000000001/7:1')
        page.click('Add a note')
        check(page.js(focus) == 'note', 'the box has the focus')
        page.text('Version for ')
        page.js("world.changed(world.issues[0], { comments: world.comment('See https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=9-1') })")
        page.js(f"{F}.dispatchEvent(new Event('visibilitychange'))")
        time.sleep(0.6)
        page.text('tablets')
        page.key('Enter', wait=0.6)
        page.until(f"[...{F}.querySelectorAll('.fd-note')].map((e) => e.textContent).join() === 'Version for tablets'")
        check(page.js(focus) == 'more:ShopAppKey0000000000001/7:1', 'the focus is back on the menu')
        press('more:ShopAppKey0000000000001/7:1')
        page.click('Edit the note')
        check(page.js(f"{F}.activeElement.value") == 'Version for tablets', 'the note can be changed')
        page.text(' and phones')
        page.key('Escape')
        check(page.js(f"{F}.querySelector('.fd-note').textContent") == 'Version for tablets' and page.js(focus) == 'more:ShopAppKey0000000000001/7:1', 'Escape changes nothing')
        # the most important design comes first
        first = page.js(names)[0]
        press('more:ShopAppKey0000000000001/5:3')
        check('Move to the front' not in page.js(f"{F}.querySelector('.fd-menu').textContent"), 'the first design is in front already')
        page.key('Escape')
        press('more:ShopAppKey0000000000001/7:1')
        page.click('Move to the front')
        page.until(f"{names}[0] === 'Delivery'")
        check(page.js(names)[1] == first and page.js(focus) == 'more:ShopAppKey0000000000001/7:1', page.js(names))
        # large previews, also at the next visit
        press('size')
        page.until(f"{F}.querySelector('.fd-cards-large')")
        page.until(f"{F}.querySelector('.fd-card img').getBoundingClientRect().width > 700")
        shot(page, 'panel-large')
        check(page.js(focus) == 'size' and page.js(f"{F}.activeElement.title") == 'Small previews', page.js(f"{F}.activeElement.title"))
        highest = page.js(f"Math.max(...[...{F}.querySelectorAll('.fd-card img')].map((i) => i.getBoundingClientRect().height))")
        check(300 < highest <= 640, ('no picture is higher than a window', highest))
        check(page.js("JSON.parse(world.people.nora.extensionProperties.fdView).size") == 'large', 'the choice stays in the profile')
        press('size')
        # a branch of a file
        page.js("world.figma.files.BranchKey0000000000009 = world.figma.files.ShopAppKey0000000000001")
        page.click('Add design')
        page.text(shop + '/branch/BranchKey0000000000009/Shop-app?node-id=5-5')
        page.key('Enter', wait=0.8)
        page.until(f"[...{F}.querySelectorAll('.fd-badge')].some((e) => e.textContent === 'Branch')")
        page.until(f"!{F}.querySelector('.fd-busy')")
        shot(page, 'panel-notes')
        check(not page.log, page.log[:3])
        return 'panel, notes and several links'
    finally:
        page.close()


def panel_links():
    """Links to designs of several files at once. Nobody has to wait for the next look of the panel, which comes every half a minute."""
    page = open_page('widget=designs&empty', '.fd-head')
    try:
        files = [f'WebsiteKey0000000000000{n}' for n in (5, 6, 7, 8, 9)]
        page.js(f"{json.dumps(files)}.forEach((key) => {{ world.figma.files[key] = {{ ...world.figma.files.WebsiteKey00000000000002 }}; }}); null")
        page.click('Add design')
        for key in files:
            page.text(f'https://www.figma.com/design/{key}/Website?node-id=1-2')
            page.key('Enter', mods=0 if key == files[-1] else 8)
        page.until(f"[...{F}.querySelectorAll('.fd-card img')].filter((img) => img.naturalWidth).length === 5", 12)
        check('Linked: 5.' in page.js(f"{F}.getElementById('app').textContent"), 'the panel says how many')
        check(not page.log, page.log[:3])
        return 'panel, links to several files'
    finally:
        page.close()


def panel_open():
    """What happens in Figma and in YouTrack while the panel is open."""
    page = open_page('widget=designs', '.fd-card')
    try:
        page.until(f"!{F}.querySelector('.fd-busy')")
        # people go on typing while a check runs
        page.js('world.wait = 700')
        page.click('Sync')
        page.click('Add design')
        page.text('https://www.fig')
        shot(page, 'checking')
        page.until(f"!{F}.querySelector('.fd-busy')", 40)
        page.text('ma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-5')
        check(page.js(f"{F}.getElementById('fd-link').value").endswith('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-5'), 'a check does not disturb typing')
        page.js(f"{F}.getElementById('fd-link').select()")
        page.text('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=7-2')
        cards = page.js(f"{F}.querySelectorAll('.fd-card').length")
        page.js(CLASH % (2, 'designs/link'))
        page.key('Enter')
        page.until(f"{F}.querySelectorAll('.fd-card').length === {cards + 1}")
        check(page.js('window.clashes') == 0 and not page.js(f"!!{F}.querySelector('.fd-notice-error')"), 'two at the same moment: the panel asks again')
        page.until(f"!{F}.querySelector('.fd-busy')")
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
        return 'panel, open for a while'
    finally:
        page.close()


NEWS = """(() => { const file = world.figma.files.ShopAppKey0000000000001; file.version += '1'; file.touched = new Date(world.now()).toISOString();
    Object.assign(file.pages[0].children.find((node) => node.id === '5:3'), { name: '%s', lastModified: file.touched }); })()"""
ASKS = "world.asked.filter((one) => one.method === 'POST' && one.path.endsWith('refresh'))"


def panel_back_2025():
    return panel_back('&server2025&old')


def panel_back(more=''):
    """Somebody comes back to the panel: what is new in Figma is there after some seconds, and nothing else happens."""
    page = open_page('widget=designs' + more, '.fd-card')

    def later(seconds):
        page.js(f"world.ahead += {seconds * 1000}; window.past += {seconds * 1000}; world.asked.length = 0; world.figma.log.length = 0; window.spoke.length = 0")

    def back(event="new Event('visibilitychange')", target=''):
        page.js(f"{F}{target}.dispatchEvent({event})")

    try:
        page.until(f"!{F}.querySelector('.fd-busy')")
        # the panel has a clock of its own, and the test looks all the time whether it says that it is busy
        page.js(f"""(() => {{ const clock = {F}.defaultView.performance; const now = clock.now.bind(clock); window.past = 0; clock.now = () => now() + window.past;
            window.spoke = []; setInterval(() => {{ const busy = {F}.querySelector('.fd-busy'); if (busy) window.spoke.push(busy.textContent); }}, 15); }})()""")
        page.js(NEWS % 'Payment, second version')
        later(2)
        back()
        page.until("world.asked.length === 1")
        time.sleep(0.5)
        check(page.js(f"{ASKS}.length + world.figma.log.length") == 0, 'two seconds later nobody asks Figma')
        page.js("world.wait = 300")
        later(6)
        back()
        page.until(f"{F}.getElementById('app').textContent.includes('second version')")
        page.until("!world.steps.length")
        time.sleep(1.2)
        check(page.js("window.spoke.length") == 0, 'nobody has asked for this check, so the panel says nothing about it')
        check(page.js("world.figma.log.filter((one) => /meta$/.test(one.path)).length") == 3, 'one small request for each file')
        # the pointer crosses the panel, perhaps only on its way to something else
        page.js(NEWS % 'Payment, third version')
        pointer = "new MouseEvent('mouseenter')"
        later(11)
        back(pointer, '.documentElement')
        page.until("world.asked.length === 1")
        time.sleep(0.5)
        check(page.js(f"{ASKS}.length") == 0, 'the panel has asked Figma eleven seconds ago')
        later(11)
        back(pointer, '.documentElement')
        page.until(f"{F}.getElementById('app').textContent.includes('third version')")
        page.until("!world.steps.length")
        time.sleep(1.2)
        # trouble during such a check is no news. After a click on Sync it is
        page.js("world.figma.offline = true; world.wait = 60")
        later(60)
        back()
        page.until(f"{ASKS}.length === 1 && !world.steps.length")
        time.sleep(1.2)
        check(not page.js(f"!!{F}.querySelector('.fd-notice-error')"), 'nobody has asked for this check, so its trouble is no news')
        page.click('Sync')
        page.until(f"{F}.querySelector('.fd-notice-error')")
        page.js("world.figma.offline = false")
        later(900)
        back()
        page.until(f"!{F}.querySelector('.fd-notice-error')")
        page.until("!world.steps.length")
        time.sleep(1.2)
        # somebody else has just opened the issue, and Sync wants more than that
        page.js("world.wait = 250")
        later(60)
        page.js("world.request(world.issues[0], 'backend/designs/refresh', { method: 'POST', body: {} })")
        page.click('Sync')
        # in the package for 2025.3 a check is over with its request, so none is on its way
        page.until(f"{ASKS}.length === {1 if more else 2}")
        check('Sync' in page.js("window.spoke.join()"), 'it says that it is busy')
        page.until(f"!{F}.querySelector('.fd-busy') && !world.steps.length")
        check(page.js("world.figma.log.some((one) => /files.\\w+(.nodes)?$/.test(one.path))"), 'and looks at the frames, although the file has the same version')
        # a tab that nobody sees asks nothing, and the mouse is a sign that somebody is there
        page.js(f"window.isAway = true; Object.defineProperty({F}, 'hidden', {{ configurable: true, get: () => window.isAway }})")
        later(60)
        back()
        time.sleep(0.5)
        check(page.js("world.asked.length") == 0, 'a tab that nobody sees')
        page.js("window.isAway = false")
        back(pointer, '.documentElement')
        page.until(f"{ASKS}.length === 1 && !world.steps.length")
        check(page.js(f"{ASKS}[0].body.idle") is False, 'somebody is there')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # an issue that is only still open gets the smaller part of the requests that all people share
    page = open_page('widget=designs&hurry=20' + more, '.fd-card')
    try:
        page.until(f"!{F}.querySelector('.fd-busy') && !world.steps.length")
        page.js(f"(() => {{ const clock = {F}.defaultView.performance; const now = clock.now.bind(clock); clock.now = () => now() + 300000; }})()")
        page.js("world.ahead += 300000; world.asked.length = 0")
        page.until(f"{ASKS}.length === 1")
        check(page.js(f"{ASKS}[0].body.idle") is True, 'nobody has come back to it')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # a page that was opened in the background waits until somebody looks at it
    page = open_page('widget=designs&aged=5&hidden=1' + more, '.fd-card')
    try:
        time.sleep(0.6)
        check(page.js(f"{ASKS}.length") == 0, 'opened in the background')
        page.js(f"{F}.defaultView.isHidden = false")
        page.js(f"{F}.dispatchEvent(new Event('visibilitychange'))")
        page.until(f"{ASKS}.length === 1")
        check(not page.log, page.log[:3])
    finally:
        page.close()
    page = open_page('widget=designs&aged=5' + more, '.fd-card')
    try:
        page.until(f"{ASKS}.length > 0")
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # the preview in the sidebar shows what the panel has found out
    page = open_page('widget=preview' + more, '.fd-one')
    try:
        time.sleep(0.5)
        page.js(NEWS % 'Payment, third version')
        page.js(f"{F}.dispatchEvent(new Event('visibilitychange'))")
        time.sleep(0.5)
        page.js("world.request(world.issues[0], 'backend/designs/refresh', { method: 'POST', body: { force: true } })")
        page.until(f"{F}.getElementById('app').textContent.includes('third version')", 10)
        check(page.js(f"{ASKS}.length") == 0, 'the preview does not ask Figma itself')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # nobody can check a new design until an administrator enters another token. The preview does not look at it all the time
    page = open_page('widget=preview&hurry=20' + more, '.fd-one')
    try:
        page.js("""world.figma.token = 'another'; world.request(world.issues[0], 'backend/designs/link',
            { method: 'POST', body: { url: 'https://www.figma.com/design/NewFileKey0000000000004/New' } })""")
        page.until("!world.steps.length")
        time.sleep(3.5)
        page.js("world.asked.length = 0")
        time.sleep(6)
        count = page.js("world.asked.length")
        check(page.js("JSON.parse(world.issues[0].extensionProperties.fdDesigns).items.some((one) => !one.checked)") and 2 <= count <= 6, f'{count} requests in two minutes')
        check(not page.log, page.log[:3])
        return 'panel and preview, somebody comes back' + (', 2025.3' if more else '')
    finally:
        page.close()


# the panel has a clock of its own
CLOCK = f"""(() => {{ const clock = {F}.defaultView.performance; const now = clock.now.bind(clock); window.past = 0; clock.now = () => now() + window.past;
    window.later = (seconds) => {{ world.ahead += seconds * 1000; window.past += seconds * 1000; world.asked.length = 0; world.figma.log.length = 0; }}; }})()"""
SOMEBODY_ELSE = "world.request(world.issues[0], 'backend/designs/refresh', { method: 'POST', body: { force: %s } })"


def stays(package=''):
    """An issue stays open for hours, and nobody touches it: the widgets show what others have found out, and hardly ask for anything themselves."""
    page = open_page('widget=preview&hurry=50' + package, '.fd-one')
    try:
        # its first looks are over
        time.sleep(1)
        for n in (1, 2):
            page.js(NEWS % f'Payment, version {n}')
            page.js('world.ahead += 60000; world.asked.length = 0; ' + SOMEBODY_ELSE % 'true')
            page.until(f"{F}.getElementById('app').textContent.includes('version {n}')", 8)
        check(page.js("world.asked.every((one) => one.method === 'GET')"), 'the preview does not ask Figma itself')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    page = open_page('widget=designs&hurry=50' + package, '.fd-card')
    try:
        page.until(f"!{F}.querySelector('.fd-busy') && !world.steps.length")
        page.js(CLOCK)
        page.js(NEWS % 'Payment, found by others')
        page.js('later(30); ' + SOMEBODY_ELSE % 'false')
        page.until(f"{F}.getElementById('app').textContent.includes('found by others')")
        page.until("!world.steps.length")
        page.js('later(100)')
        page.until("world.asked.length > 3")
        check(page.js(f"{ASKS}.length") == 0, 'a minute and a half later the panel leaves the question to the scheduled rule')
        page.js('later(100)')
        page.until(f"{ASKS}.length === 1 && !world.steps.length")
        page.until("world.asked.length > 6")
        check(page.js(f"{ASKS}.length") == 1, 'and after more than three minutes it asks once')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # people keep many issues open in tabs that they do not see
    for widget, ready in (('designs', '.fd-card'), ('preview', '.fd-one')):
        page = open_page(f'widget={widget}&hurry=50{package}', ready)
        try:
            time.sleep(1)
            page.js(f"window.isAway = true; Object.defineProperty({F}, 'hidden', {{ configurable: true, get: () => window.isAway }}); world.asked.length = 0")
            time.sleep(3)
            count = page.js("world.asked.length")
            # one request may have been on its way
            check(count <= 1, f'nobody sees this tab, and the {widget} ask {count} times')
            page.js("window.isAway = false")
            page.until("world.asked.length > 1")
            check(not page.log, page.log[:3])
        finally:
            page.close()
    return 'an issue stays open' + (', 2025.3' if package else '')


def stays_2025():
    return stays('&server2025&old')


def panel_many(package=''):
    """Somebody comes back to an issue with many files that have all changed: the panel needs several rounds, and leaves the requests that Figma
    limits most to the others, too."""
    page = open_page('widget=designs' + package, '.fd-card')
    try:
        page.until(f"!{F}.querySelector('.fd-busy') && !world.steps.length")
        page.js("""(() => { const box = { x: 0, y: 0, width: 9, height: 9 };
            window.many = Array.from({ length: 12 }, (_, n) => 'OtherFileKey00000000' + String(n).padStart(2, '0'));
            window.many.forEach((key) => { world.figma.files[key] = { name: 'f', version: '1', touched: new Date(world.now() - 1e8).toISOString(), by: 'x', hue: 1,
                pages: [{ id: '0:1', name: 'p', type: 'CANVAS', children: [{ id: '1:1', name: 'f', type: 'FRAME', absoluteBoundingBox: box }] }] }; });
            const urls = window.many.map((key) => 'https://www.figma.com/design/' + key + '/x?node-id=1-1');
            world.changed(world.issues[0], { comments: world.comment(urls.join(' ')) }); world.tick(); })()""")
        page.js(CLOCK)
        page.click('Sync')
        page.until(f"!{F}.querySelector('.fd-busy') && !world.steps.length && world.designs(world.issues[0]).items.every((item) => item.checked)", 20)
        page.js("""(() => { window.many.forEach((key) => Object.assign(world.figma.files[key], { version: '2', touched: new Date(world.now()).toISOString() }));
            window.later(600); window.later(60 - (world.now() / 1000) % 60); })()""")
        page.js(f"{F}.dispatchEvent(new Event('visibilitychange'))")
        page.until(f"{ASKS}.length > 1", 20)
        time.sleep(3)
        page.until("!world.steps.length", 20)
        looks = page.js("world.figma.log.filter((one) => /files.\\w+(.nodes)?$/.test(one.path)).length")
        rounds = page.js(f"{ASKS}.length")
        check(0 < looks <= 6, f'{looks} looks at the frames of 12 files in {rounds} rounds')
        check(not page.log, page.log[:3])
        return f'panel, many files have changed: {looks} looks in {rounds} rounds' + (', 2025.3' if package else '')
    finally:
        page.close()


def panel_many_2025():
    return panel_many('&server2025&old')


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
        page.until(f'{lines} === 1')
        page.js(f"{F}.querySelector('input[type=search]').select()")
        page.text('two columns')
        time.sleep(0.3)
        check(page.js(lines) == 1 and 'Only two columns on phones' in page.js(f"{F}.querySelector('.fd-line').textContent"), 'search in the notes, which are in the list')
        page.text(' zzz')
        page.until(f"{F}.querySelector('.fd-none')")
        page.click('Show all designs')
        check(page.js(lines) == 6, 'all again')
        check('Connected to Figma as YouTrack Bot' in page.js(f"{F}.getElementById('app').textContent"), 'the Figma account')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # Figma may take long: the list is there at once, and what somebody types meanwhile stays
    page = open_page('widget=project&slow=2500', '.fd-line', 1200, 700)
    account = f"/YouTrack Bot/.test({F}.getElementById('app').textContent)"
    try:
        check(not page.js(account), 'the list does not wait for Figma')
        page.click('css:.fd-tools input[type=search]')
        page.text('pass')
        page.until(account)
        page.text('key')
        page.until(f'{lines} === 1')
        check(page.js(f"[{F}.activeElement.value, {F}.querySelectorAll('.fd-line').length]") == ['passkey', 1], 'the search goes on')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    for query, expected in (('second', 'Connected to Figma as YouTrack Bot · Connected to Figma as Agency Bot'), ('second=old', 'Second Figma account: Figma refused the access token')):
        page = open_page('widget=project&' + query, '.fd-line', 1200, 700)
        try:
            page.until(f"/YouTrack Bot/.test({F}.getElementById('app').textContent)")
            check(expected in page.js(f"{F}.getElementById('app').textContent"), page.js(f"{F}.getElementById('app').textContent")[:400])
            check(not page.log, page.log[:3])
        finally:
            page.close()
    return 'project tab'


def automation():
    page = open_page('widget=project', '.fd-tabs', 1100, 900)
    rules = f"[...{F}.querySelectorAll('.fd-auto-rules:last-child .fd-auto-text')].map((e) => [...e.children].map((c) => c.textContent).join(' / '))"
    said = f"[...{F}.querySelectorAll('.fd-notice')].map((e) => e.textContent).join(' ')"

    def says(words):
        try:
            page.until(f"{said}.includes({json.dumps(words)})")
        except TimeoutError:
            raise AssertionError(f"'{words}' is not there, but: {page.js(said)!r}; focus: {page.js(F + '.activeElement.outerHTML.slice(0, 120)')}")
    choose = lambda name, value: page.js(f"(() => {{ const s = {F}.getElementById('fd-{name}'); s.value = {json.dumps(value)}; s.dispatchEvent(new Event('change')); }})()")
    template = lambda n: page.js(f"{F}.querySelectorAll('[data-focus=template]')[{n}].click()")
    try:
        page.click('Automation')
        check(page.js(f"{F}.querySelectorAll('[data-focus=template]').length") == 8, 'seven templates and a free rule')
        check(page.js(f"{F}.getElementById('fd-designs').getClientRects().length") == 0, 'the designs are hidden')
        shot(page, 'automation-templates')
        # a template needs one more click
        template(0)
        check(page.js(f"{F}.activeElement.id") == 'fd-when' and page.js(f"{F}.getElementById('fd-tag').value") == 'Design', 'the form with the values of the template')
        page.click('Save rule')
        says('was saved')
        check(page.js(rules) == ['When a design is linked, add the tag Design. / Has not acted yet'], page.js(rules))
        page.until('world.tags.length === 1')
        check(page.js("world.tags.map((tag) => [tag.name, tag.owner.login, tag.shareGroup.name, tag.byPermission].join()).join()") == 'Design,nora,All Users,true', 'the tag that everybody can use')
        # YouTrack does not allow it: the rule is there nevertheless
        page.js('world.declines = true')
        page.click('Edit')
        page.js(f"{F}.getElementById('fd-tag').select()")
        page.text('Other')
        page.click('Save rule')
        says('The rule was saved. YouTrack did not let you create the tag, so the rule creates its own.')
        check(page.js(rules)[0].startswith('When a design is linked, add the tag Other. /') and page.js("world.asked.filter((one) => one.path === 'tags').length") == 2, page.js(rules))
        # and not with a tag of somebody else that nobody sees
        page.js("world.tags.push({ name: 'Secret', owner: world.people.jonas, shareGroup: null })")
        page.click('Edit')
        page.js(f"{F}.getElementById('fd-tag').select()")
        page.text('Secret')
        page.click('Save rule')
        says('There is a tag with this name already, but not everybody sees it')
        check(page.js("JSON.parse(world.project.extensionProperties.fdRules).rules[0].tag") == 'Other', 'the rule is as it was')
        page.click('Cancel')
        page.js("delete world.declines; world.tags.push({ name: 'Only mine', owner: world.people.nora, shareGroup: null })")
        # nobody else would see an own tag that is not shared, and YouTrack makes no second one
        page.click('Edit')
        page.js(f"{F}.getElementById('fd-tag').select()")
        page.text('Only mine')
        page.click('Save rule')
        says('There is a tag with this name already, but not everybody sees it')
        check(page.js(f"{F}.getElementById('fd-tag').value") == 'Only mine' and page.js("world.asked.filter((one) => one.path === 'tags').length") == 3, 'the form stays open')
        shot(page, 'automation-hidden-tag')
        page.click('Cancel')
        page.click('Edit')
        page.js(f"{F}.getElementById('fd-tag').select()")
        page.text('Design')
        page.click('Save rule')
        page.until(f"!{F}.getElementById('fd-tag')")
        check(page.js("world.asked.filter((one) => one.path === 'tags').length") == 3, 'a tag that is there is not made again')
        # what the rule needs to know
        page.click('Add rule')
        template(3)
        page.click('Save rule')
        says('Choose a field and a value')
        choose('field', 'State')
        choose('value', 'Open')
        choose('only', 'Priority')
        choose('onlyValue', 'Major')
        shot(page, 'automation-form')
        page.click('Save rule')
        page.until(f"{F}.querySelectorAll('.fd-switch').length === 2")
        check('When a design becomes ready for development and Priority is Major, set State to Open. / Has not acted yet' in page.js(rules), page.js(rules))
        page.click('Add rule')
        template(5)
        check(page.js(f"[{F}.getElementById('fd-only').value, {F}.getElementById('fd-onlyValue').value, {F}.getElementById('fd-to').value].join()") == 'State,In Progress,Assignee', 'while the issue is in progress')
        page.key('Escape')
        check(page.js(f"{F}.activeElement.textContent") == 'Add rule', 'Escape closes the form')
        # Slack: first without a token
        page.click('Add rule')
        template(6)
        says('no Slack token')
        check(page.js(f"{F}.querySelector('[data-focus=test]').disabled"), 'what is missing')
        page.js(f"{F}.getElementById('fd-channel').focus()")
        page.text('no channel')
        page.key('Enter', wait=0.6)
        says('Enter the name or the ID of a channel')
        page.js(f"{F}.getElementById('fd-channel').select()")
        page.text('#design')
        page.key('Enter', wait=0.6)
        page.until(f"{F}.querySelectorAll('.fd-switch').length === 3")
        check(page.js(rules)[2] == 'When there is a new pull request for an issue with a design, post to #design in Slack. / Has not acted yet / The app has no Slack token yet. A YouTrack administrator enters it in the settings of the app.', page.js(rules)[2])
        page.js("world.settings.slackToken = { secret: 'xoxb-1' }")
        page.js(f"{F}.querySelectorAll('.fd-switch')[2].click()")
        page.until(f"{F}.querySelectorAll('.fd-switch')[2].getAttribute('aria-checked') === 'false'")
        check(page.js(f"{F}.activeElement.getAttribute('role')") in ('switch', None) and len(page.js(rules)[2].split(' / ')) == 2, 'off, and the token is there')
        page.js(f"{F}.querySelectorAll('[data-focus^=edit]')[2].click()")
        page.click('Save rule')
        says('The rule was saved. It is switched off.')
        page.js(f"{F}.querySelectorAll('[data-focus^=edit]')[2].click()")
        page.click('Send a test message')
        says('has arrived')
        check(page.js('world.messages.length') == 1, 'one message')
        page.js("world.channel = () => ({ code: 200, body: { ok: false, error: 'not_in_channel' } })")
        page.click('Send a test message')
        says('was not invited to it')
        shot(page, 'automation-slack')
        page.click('Cancel')
        # the rules at work
        page.js("world.request(world.issues[0], 'backend/designs/link', { method: 'POST', body: { url: 'https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-4' } }); world.flush(); world.minutes(3)")
        page.click('Designs')
        page.click('Automation')
        page.until(f"{F}.querySelector('.fd-auto-rule').textContent.includes('Acted ')")
        page.js(f"{F}.querySelectorAll('.fd-switch')[2].click()")
        page.until(f"{F}.querySelectorAll('.fd-switch')[2].getAttribute('aria-checked') === 'true'")
        check(page.js(rules)[0].startswith('When a design is linked, add the tag Design. / Acted ') and page.js(rules)[0].endswith(' in SHOP-42'), page.js(rules)[0])
        check(page.js(f"{F}.querySelector('.fd-auto-rule a').getAttribute('href')").endswith('/issue/SHOP-42'), 'a link to the issue')
        shot(page, 'automation')
        # a message that waits, and one that was lost before
        page.js("(() => { const p = world.project.extensionProperties; const log = JSON.parse(p.fdRuleLog || '{}'); const id = JSON.parse(p.fdRules).rules[2].id;"
                " log[id] = { at: Date.now() - 60000, issue: 'SHOP-42', problem: 'again', failed: { at: Date.now() - 86400000, issue: 'SHOP-37', problem: 'noAnswer' } }; p.fdRuleLog = JSON.stringify(log); })()")
        page.click('Designs')
        page.click('Automation')
        page.until(f"/send it again/.test({F}.querySelectorAll('.fd-auto-rule')[2].textContent)")
        check(page.js(rules)[2].endswith('SHOP-42, 1 minute ago: The message may not have arrived yet. The app will send it again. / SHOP-37, yesterday: The message may not have arrived: the service did not answer in time, or it had a problem. The log of the app has the details.'), page.js(rules)[2])
        shot(page, 'automation-lost')
        page.js("world.app.extensionProperties.fdServices = JSON.stringify({ slack: { since: Date.now() - 1200000, until: Date.now() + 60000 } })")
        page.click('Designs')
        page.click('Automation')
        page.until(f"/stopped answering/.test({F}.querySelectorAll('.fd-auto-rule')[2].textContent)")
        check(page.js(rules)[2].endswith('Slack stopped answering 20 minutes ago. The messages wait for up to a day and go out when it answers again.'), page.js(rules)[2])
        check(sum('stopped answering' in one for one in page.js(rules)) == 1, 'only the rule that writes to Slack')
        shot(page, 'automation-silent')
        # deleting asks first; somebody else may have been faster
        page.js(f"{F}.querySelectorAll('[data-focus^=ask]')[0].click()")
        check('Delete this rule?' in page.js(f"{F}.querySelector('.fd-auto-ask').textContent"), 'the question')
        page.key('Escape')
        check(page.js(f"!{F}.querySelector('.fd-auto-ask') && {F}.activeElement.textContent") == 'Delete', 'Escape keeps the rule')
        page.js(f"{F}.querySelectorAll('[data-focus^=ask]')[0].click()")
        page.js(f"{F}.querySelector('[data-focus=delete]').click()")
        page.until(f"{F}.querySelectorAll('.fd-switch').length === 2")
        page.js(f"{F}.querySelectorAll('[data-focus^=edit]')[0].click(); world.project.extensionProperties.fdRules = null")
        time.sleep(0.5)
        page.click('Save rule')
        says('Somebody else has deleted this rule')
        page.click('Cancel')
        # the tabs with the keyboard
        page.js(f"{F}.getElementById('fd-tab-automation').focus()")
        page.js(f"{F}.activeElement.dispatchEvent(new KeyboardEvent('keydown', {{ key: 'ArrowLeft', bubbles: true }}))")
        check(page.js(f"{F}.activeElement.id") == 'fd-tab-designs' and page.js(f"{F}.querySelectorAll('.fd-line').length") == 5, 'back to the designs')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    page = open_page('widget=project&reader', '.fd-line', 900, 600)
    try:
        check(not page.js(f"!!{F}.querySelector('.fd-tabs')"), 'only project admins see the automation')
        check(not page.log, page.log[:3])
        return 'automation'
    finally:
        page.close()


def old_youtrack():
    """YouTrack 2026.2 does not tell the widget that the modal mode ended."""
    page = open_page('widget=designs&old', '.fd-card', 1200, 820)
    try:
        page.until(f"!{F}.querySelector('.fd-busy')")
        page.js(f"{F}.querySelector('[data-focus=\"open:WebsiteKey00000000000002\"]').click()")
        page.until(f"{F}.querySelector('.fd-stage img').naturalWidth === 1440")
        page.key('Escape', wait=0.5)
        check(page.js(f"!!{F}.querySelector('.fd-card') && !document.querySelector('.modal')"), 'Escape closes the viewer')
        check(not page.log, page.log[:3])
        return 'viewer in YouTrack 2026.2'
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
    # a workflow of the project protects the custom field
    page = open_page('widget=link' + at, '.fd-issue', 900, 640)
    try:
        page.js("world.refuses = (issue) => (JSON.stringify(issue.fields['Design status']) !== before[issue.id] ? 'Only leads change the design status' : ''); before = Object.fromEntries(world.issues.map((i) => [i.id, JSON.stringify(i.fields['Design status'])]))")
        page.js(CLASH % (1, 'designs/link'))
        page.js(f"[...{F}.querySelectorAll('.fd-issue')].find((e) => /SHOP-37/.test(e.textContent)).querySelector('button').click()")
        page.until(f"{F}.querySelector('.fd-done')")
        check(page.js("world.designs(world.issues.find((i) => i.id === 'SHOP-37')).items.length") == 2 and page.js('window.clashes') == 0, 'linked all the same')
        check(not page.log, page.log[:3])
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
        page.key('Enter', mods=8)
        page.text('https://www.figma.com/design/WebsiteKey00000000000002/Website-2027')
        page.key('Enter', wait=0.3)
        page.until(f"{F}.querySelector('.fd-issue')")
        check(page.js(f"{F}.querySelectorAll('.fd-designs li').length") == 2, 'both designs')
        check(page.js(f"{F}.activeElement.id") == 'fd-find', 'goes on to the issue')
        check(not page.log, page.log[:3])
        return 'link page'
    finally:
        page.close()


def link_names():
    """After linking the page shows names, previews and problems, in both packages. YouTrack Server 2025.3 asks Figma only when somebody asks for it."""
    many = [f'WebsiteKey0000000000000{n}' for n in (5, 6, 7, 8)]
    # links to several files in one text
    links = ' '.join(f'https://www.figma.com/design/{key}/Website?node-id=1-2' for key in many)
    single = 'https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=9-1'
    pictures = f"[...{F}.querySelectorAll('.fd-linked img')].filter((img) => img.naturalWidth).length"
    for query, text, ready in (('&server2025', single, pictures + ' === 1'), ('&server2025&notoken', single, f"{F}.querySelector('#fd-linked .fd-notice')"),
                               ('', links, pictures + ' === 4'), ('&server2025', links, pictures + ' === 4')):
        page = open_page('widget=link' + query, '#fd-paste', 900, 640)
        try:
            page.js(f"{json.dumps(many)}.forEach((key) => {{ world.figma.files[key] = {{ ...world.figma.files.WebsiteKey00000000000002 }}; }});"
                    "world.issues.find((i) => i.id === 'SHOP-37').extensionProperties.fdDesigns = null")
            page.text(text)
            page.key('Enter')
            page.until(f"{F}.querySelector('.fd-issue')")
            page.js(f"[...{F}.querySelectorAll('.fd-issue')].find((e) => /SHOP-37/.test(e.textContent)).querySelector('button').click()")
            page.until(ready, 15)
            if text == single:
                check(page.js(f"{F}.querySelector('#fd-linked bdi').textContent") == ('Shop app' if 'notoken' in query else 'Sign in'), 'the name comes from Figma')
            check(not page.log, page.log[:3])
        finally:
            page.close()
    return 'link page, names and previews'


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
                                      ('automation-dark-tr-narrow', 'widget=project&dark&lang=tr&rules', '.fd-tabs', 480), ('automation-tr', 'widget=project&lang=tr&rules', '.fd-tabs', 1000),
                                      ('project-no-answer', 'widget=project&noanswer', '.fd-notice', 1000), ('project-no-scope', 'widget=project&noscope', '.fd-notice', 1000),
                                      ('link-dark-tr-narrow', 'widget=link&dark&lang=tr&at=' + quote('app_url=' + quote('https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-4') + '&app_title=Order%20summary'), '.fd-issue', 420)):
        page = open_page(query, ready, width, 700)
        try:
            page.until(f"!{F}.querySelector('.fd-busy')")
            if name.startswith('automation'):
                page.js(f"{F}.getElementById('fd-tab-automation').click()")
                page.js(f"{F}.querySelectorAll('[data-focus^=edit]')[2].click()")
            shot(page, name)
            check(page.js(f"{F}.documentElement.scrollWidth <= {F}.documentElement.clientWidth"), name + ' does not scroll sideways')
            if name == 'project-no-scope':
                check('file_dev_resources:write' in page.js(f"{F}.querySelector('.fd-notice-error').textContent"), 'project admins learn what the token may not do')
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

    every = (backend, backend_more, backend_2025, backend_2025_more, random_days, random_days_more, random_days_2025, random_days_2025_more,
             panel_2025, panel, panel_more, panel_links, panel_rights, panel_open, panel_back, panel_back_2025, panel_many, panel_many_2025, stays, stays_2025,
             old_youtrack, project, automation, link_page, link_names, link_details, looks, sandbox) + test_viewer.PARTS + test_plugin.PARTS + test_figjam.PARTS
    parts = [p for p in every if not wanted or p.__name__ in wanted]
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
