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

"""Tests of the viewer in its three places: opened from the panel, from the preview above the fields, and in the whole window."""
import time
from urllib.parse import quote

from kit import F, check, open_page, shot

SHOP = 'ShopAppKey0000000000001'
SITE = 'WebsiteKey00000000000002'
IMAGE = f"{F}.querySelector('.fd-stage img')"
STAGE = f"{F}.querySelector('.fd-stage')"


def press(page, name):
    page.js(f"{F}.querySelector('[data-focus=\"{name}\"]').click()")


def tool(page, name):
    """A button of the viewer by its name for screen readers."""
    page.js(f"[...{F}.querySelectorAll('.fd-viewer-head button, .fd-viewer-head a')].find((b) => (b.getAttribute('aria-label') || b.textContent) === {name!r}).click()")


def level(page):
    return int(page.js(f"{F}.querySelector('.fd-zoom-level').textContent").rstrip('%'))


def place(page):
    """The picture on the screen, from the corner of the stage."""
    return page.js(f"(() => {{ const [i, s] = [{IMAGE}.getBoundingClientRect(), {STAGE}.getBoundingClientRect()]; return {{ x: i.x - s.x, y: i.y - s.y, w: i.width, h: i.height, wide: s.width, high: s.height }}; }})()")


def wheel(page, dy, dx=0, mods=0):
    box = page.box('css:.fd-stage')
    page.cmd('Input.dispatchMouseEvent', type='mouseWheel', x=box['x'] + 300, y=box['y'] + 200, deltaX=dx, deltaY=dy, modifiers=mods)
    time.sleep(0.3)


def on_stage(page, key):
    page.js(f"{STAGE}.dispatchEvent(new KeyboardEvent('keydown', {{ key: '{key}', bubbles: true }}))")


def panel_page(query='', width=1200, height=820):
    page = open_page('widget=designs' + query, '.fd-card', width, height)
    page.until(f"!{F}.querySelector('.fd-busy')")
    return page


def viewer():
    page = panel_page()
    try:
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames button').length === 2 && {F}.querySelector('.fd-frames img')")
        page.until(f"{IMAGE}.naturalWidth === 2880")
        shot(page, 'viewer')
        pages = f"[...{F}.querySelectorAll('.fd-viewer-tools a.fd-button')].filter((a) => !a.hidden).map((a) => a.textContent + ' ' + a.href.replace('https://www.figma.com/', '')).join(', ')"
        site = SITE + '/Website-2027?node-id='
        check(page.js(pages) == f'Inspect in Figma design/{site}1-2&m=dev, Open as prototype proto/{site}1-2, Open in Figma design/{site}1-2', page.js(pages))
        fitted, before = level(page), place(page)
        check(before['h'] <= before['high'] and before['w'] <= before['wide'], 'the whole picture is on the screen')
        wheel(page, -240, mods=2)
        check(level(page) > fitted, 'Ctrl and the wheel zoom')
        before = place(page)
        wheel(page, 90)
        check(abs(place(page)['y'] - before['y'] + 90) < 2 and place(page)['w'] == before['w'], 'the wheel alone moves')
        wheel(page, 0, dx=70)
        check(abs(place(page)['x'] - before['x'] + 70) < 2, 'also to the side')
        wheel(page, 9000)
        check(place(page)['y'] + place(page)['h'] >= 50, 'the picture never leaves the screen')
        on_stage(page, '0')
        before = place(page)
        box = page.box('css:.fd-stage')
        for kind, dx in (('mousePressed', 0), ('mouseMoved', 60), ('mouseReleased', 60)):
            page.cmd('Input.dispatchMouseEvent', type=kind, x=box['x'] + 300 + dx, y=box['y'] + 200, button='left', buttons=1, clickCount=1)
        check(abs(place(page)['x'] - before['x'] - 60) < 2, 'dragging moves the picture')
        on_stage(page, '0')
        check(level(page) == fitted and place(page) == before, '0 fits the picture')
        page.js(f"{F}.querySelectorAll('.fd-frames button')[1].click()")
        page.until(f"{IMAGE}.naturalWidth === 780")
        check(f'Open in Figma design/{site}1-3' in page.js(pages), 'the links follow the frame: ' + page.js(pages))
        page.key('Escape', wait=0.5)
        check(page.js(f"!!{F}.querySelector('.fd-card') && !document.querySelector('.modal')"), 'Escape closes the viewer')
        check(page.js(f"{F}.activeElement.dataset.focus") == 'open:' + SITE, 'the focus is back on the preview')
        # a single frame has no list; a file without access says why
        press(page, 'open:PrivateKey00000000000003')
        page.until(f"/no access/.test({F}.querySelector('.fd-stage-message').textContent)")
        shot(page, 'viewer-no-access')
        page.key('Escape', wait=0.5)
        # Figma answers only a few requests a minute, so nothing is asked twice
        asked = page.js('world.figma.log.length')
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames img').length === 2 && {IMAGE}.naturalWidth === 2880")
        page.js(f"{F}.querySelectorAll('.fd-frames button')[1].click()")
        page.until(f"{IMAGE}.naturalWidth === 780")
        check(page.js('world.figma.log.length') == asked, page.js(f'world.figma.log.slice({asked}).map((r) => r.path)'))
        page.key('Escape', wait=0.5)
        page.click('Sync')
        page.until(f"!{F}.querySelector('.fd-busy')")
        asked = page.js('world.figma.log.length')
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames img').length === 2 && {IMAGE}.naturalWidth === 2880")
        check(page.js('world.figma.log.length') == asked + 3, 'after Sync everything is asked for again')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # somebody without an account
    page = open_page('widget=designs&guest', '.fd-card', 1200, 820)
    try:
        check(not page.js(f"[...{F}.querySelectorAll('button')].some((b) => /Add design|Sync/.test(b.textContent))"), 'guests change nothing')
        press(page, 'open:' + SITE)
        page.until(f"/Sign in to see more/.test({F}.querySelector('.fd-stage-message').textContent)")
        check(not page.js(f"!!{F}.querySelector('[data-focus=comments], .fd-button-main, [aria-label=\"Open in the whole window\"]')"), 'and have no comments, no page of the app and no frames to link')
        shot(page, 'viewer-guest')
        check(not page.log, page.log[:3])
        return 'viewer'
    finally:
        page.close()


def viewer_size():
    """Fits: the whole picture, the width of the window, 100%."""
    page = panel_page()
    try:
        press(page, f'open:{SHOP}/5:3')
        page.until(f"{IMAGE}.naturalWidth === 780")
        tool(page, 'Fill the width')
        at = place(page)
        check(abs(at['w'] - at['wide'] + 24) < 2 and abs(at['y'] - 12) < 2, at)
        shot(page, 'viewer-width')
        wheel(page, 300)
        check(abs(place(page)['y'] + 288) < 2 and abs(place(page)['x'] - at['x']) < 2, 'scrolls down')
        check(page.js(f"{F}.querySelector('[aria-label=\"Fill the width\"]').getAttribute('aria-pressed')") == 'true', 'and still fills the width')
        page.size(1000, 820)
        page.until(f"Math.abs({IMAGE}.getBoundingClientRect().width - {STAGE}.clientWidth + 24) < 2")
        now = place(page)
        check(abs(now['y'] / now['h'] + 288 / at['h']) < 0.02, 'a smaller window shows the same part')
        page.js(f"{F}.querySelector('.fd-zoom-level').click()")
        check(level(page) == 100 and abs(place(page)['w'] - 390) < 1, 'as large as in Figma')
        page.key('Escape', wait=0.5)
        check(page.js("JSON.parse(world.people.nora.extensionProperties.fdView)") == {'size': 'small', 'fit': 'width'}, 'the choice stays in the profile')
        press(page, f'open:{SHOP}/7:1')
        page.until(f"{IMAGE}.naturalWidth > 1000")
        check(abs(place(page)['w'] - place(page)['wide'] + 24) < 2, 'for the next design, too')
        page.key('Escape', wait=0.5)
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # the window of YouTrack 2026.3 is 600 pixels wide
    page = panel_page('&narrow', 1440, 810)
    try:
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames img').length === 2 && {IMAGE}.naturalWidth === 2880")
        press(page, 'comments')
        page.until(f"/No open comments/.test({F}.querySelector('.fd-remarks').textContent)")
        shot(page, 'viewer-narrow')
        sizes = page.js(f"['.fd-frames', '.fd-stage', '.fd-remarks', '.fd-viewer-head'].map((s) => {{ const b = {F}.querySelector(s).getBoundingClientRect(); return [b.width, b.height]; }})")
        check(all(w > 120 and h > 60 for w, h in sizes) and sizes[1][1] > 300, sizes)
        outside = page.js(f"[...{F}.querySelectorAll('.fd-viewer-head > *, .fd-viewer-tools > *')].filter((e) => !e.hidden && e.getBoundingClientRect().right > 600).length")
        check(outside == 0 and page.js(f"{F}.documentElement.scrollWidth") <= 600, 'every button is on the screen')
        check(not page.log, page.log[:3])
        return 'viewer, sizes'
    finally:
        page.close()


def viewer_more():
    """The other designs of the issue, comments and annotations from Figma, and linking a frame."""
    page = panel_page()
    try:
        name = f"{F}.querySelector('.fd-viewer-name strong').textContent"
        press(page, f'open:{SHOP}/5:3')
        page.until(f"{IMAGE}.naturalWidth === 780")
        press(page, 'step1')
        check(page.js(name) == 'Delivery' and page.js(f"{F}.activeElement.dataset.focus") == 'step1', 'the next design, and the focus stays on the arrow')
        check(page.js("document.querySelectorAll('.modal').length") == 1, 'in the same window')
        press(page, 'step-1')
        press(page, 'step-1')
        check(page.js(name) == 'Brand assets' and '4 / 4' in page.js(f"{F}.querySelector('.fd-viewer-name').textContent"), 'before the first one comes the last')
        press(page, 'step1')
        # comments and annotations
        page.until(f"{IMAGE}.naturalWidth === 780")
        press(page, 'comments')
        page.until(f"{F}.querySelectorAll('.fd-remarks .fd-remark').length === 3")
        asked = page.js(f"world.figma.log.filter((r) => r.path.endsWith('/comments') || (r.query.ids && r.query.depth === undefined && r.path.includes('/files/'))).map((r) => r.path + ' ' + (r.query.ids || ''))")
        check(asked == [f'/v1/files/{SHOP} 5:3', f'/v1/files/{SHOP}/comments '], asked)
        words = page.js(f"{F}.querySelector('.fd-remarks').innerText")
        check(all(word in words for word in ('Comments 2', 'Maya Patel', 'The button needs more contrast.', 'Ayşe Demir', 'Yes, they are part of the answer.', 'Annotations 1', 'Pay button', 'Disabled until a card is chosen', '#3366FF')), words)
        check('Done' not in words, 'without the resolved ones')
        reply = page.js(f"{F}.querySelector('.fd-remark a').href")
        check(reply == f'https://www.figma.com/design/{SHOP}/Shop-app?node-id=5-3#903', reply)
        # each pin is where people have put it: the first one in the middle at 786 of 844
        pin = page.js(f"(() => {{ const p = {F}.querySelector('.fd-pin[data-remark=c0]').getBoundingClientRect(); const i = {IMAGE}.getBoundingClientRect(); return [(p.left - i.left) / i.width, (p.bottom - i.top) / i.height]; }})()")
        check(abs(pin[0] - 0.5) < 0.02 and abs(pin[1] - 786 / 844) < 0.02, pin)
        shot(page, 'viewer-comments')
        page.js(f"{F}.querySelector('.fd-pin[data-remark=c1]').click()")
        check(page.js(f"{F}.querySelector('.fd-remark.fd-selected').dataset.remark") == 'c1', 'a click on a pin finds the comment')
        tool(page, 'Fill the width')
        page.js(f"{F}.querySelector('.fd-remark .fd-pin-note').click()")
        seen = page.js(f"(() => {{ const p = {F}.querySelector('.fd-pin.fd-pin-note').getBoundingClientRect(); const s = {STAGE}.getBoundingClientRect(); return p.top > s.top && p.bottom < s.bottom; }})()")
        check(seen, 'a click in the list brings its place on the screen')
        press(page, 'step1')
        page.until(f"/No open comments/.test({F}.querySelector('.fd-remarks').textContent)")
        press(page, 'step-1')
        page.until(f"{F}.querySelectorAll('.fd-remarks .fd-remark').length === 3")
        # a name without a space, like an e-mail address
        page.js(f"world.figma.files.{SHOP}.comments.forEach((c) => {{ c.user.handle = 'maximilian.hohenstaufen@design.company.example'; }})")
        page.js(f"{F}.querySelector('.fd-remarks [aria-label=\"Sync\"]').click()")
        page.until(f"/^maximilian/.test(({F}.querySelector('.fd-remark strong') || {{}}).textContent)")
        wide = page.js(f"['scrollWidth', 'clientWidth'].map((name) => {F}.querySelector('.fd-remarks')[name])")
        check(wide[0] == wide[1], ('a long name does not make the comments wider', wide))
        page.js(f"{F}.querySelector('[aria-label=\"Hide comments\"]').click()")
        check(page.js(f"{F}.querySelector('.fd-remarks').hidden && !{F}.querySelector('.fd-pin')") and page.js(f"{F}.activeElement.dataset.focus") == 'comments', 'hidden again')
        page.key('Escape', wait=0.5)
        # another frame of a file that is linked as a whole
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames button').length === 2")
        page.js(f"{F}.querySelectorAll('.fd-frames button')[1].click()")
        page.click('Link this frame')
        page.until(f"/is linked to the issue now/.test({F}.querySelector('.fd-stage-message').textContent)")
        check(page.js(f"{F}.querySelector('.fd-viewer .fd-button-main').hidden"), 'it is linked now')
        shot(page, 'viewer-linked')
        page.key('Escape', wait=0.5)
        page.until(f"{F}.querySelectorAll('.fd-card').length === 5 && /Home, phone/.test({F}.getElementById('app').textContent)")
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # the token of the app may not read comments; the annotations are there all the same
    page = panel_page('&nocomments')
    try:
        press(page, f'open:{SHOP}/5:3')
        press(page, 'comments')
        page.until(f"{F}.querySelectorAll('.fd-remarks .fd-remark').length === 1")
        check('file_comments:read' in page.js(f"{F}.querySelector('.fd-remarks').textContent"), 'what an administrator can do')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # a workflow refuses the change
    page = panel_page()
    try:
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames button').length === 2")
        page.js("world.permissions = ['READ_ISSUE', 'UPDATE_PROFILE']")
        page.click('Link this frame')
        page.until(f"{F}.querySelector('.fd-stage-message').textContent.length > 3")
        check('is linked to' not in page.js(f"{F}.querySelector('.fd-stage-message').textContent") and not page.js(f"{F}.querySelector('.fd-viewer .fd-button-main').disabled"), 'the viewer says why')
        check(page.js("world.designs(world.issues[0]).items.length") == 4, 'and nothing is linked')
        return 'viewer, comments and other designs'
    finally:
        page.close()


def reader_asks():
    """People who only read the issue ask for nothing that is refused."""
    page = panel_page('&reader')
    try:
        press(page, f'open:{SHOP}/5:3')
        page.until(f"{IMAGE}.naturalWidth === 780")
        check(not page.js(f"!!{F}.querySelector('[data-focus=comments], .fd-button-main, [aria-label=\"Open in the whole window\"]')"), 'no comments, no page of the app and no frames to link')
        tool(page, 'Fill the width')
        page.key('Escape', wait=0.5)
        press(page, f'more:{SHOP}/5:3')
        entries = page.js(f"[...{F}.querySelectorAll('.fd-menu [role=menuitem]')].map((e) => e.textContent)")
        check(entries == ['Inspect in Figma', 'Open as prototype', 'Copy link'], entries)
        refused = page.js("world.asked.filter((one) => one.problem)")
        check(refused == [], refused)
        check(page.js("JSON.parse(world.people.nora.extensionProperties.fdView).fit") == 'width', 'their choice stays, too')
        check(not page.log, page.log[:3])
        return 'viewer for people who only read'
    finally:
        page.close()


def large_page():
    """A design in the whole window. The page only reads: YouTrack asks people when a page of an app wants to change something."""
    at = lambda issue, design: '&at=' + quote(f'app_view={issue}&app_design=' + quote(design, safe=''))
    page = open_page('widget=link' + at('SHOP-42', SHOP + '/7:1'), '.fd-stage img', 1440, 810)
    try:
        page.until(f"{IMAGE}.naturalWidth > 1000 && {F}.querySelectorAll('.fd-frames img').length === 3")
        shot(page, 'large-page')
        back = page.js(f"(() => {{ const a = {F}.querySelector('.fd-viewer-close'); return [a.textContent, a.getAttribute('href'), a.target]; }})()")
        check(back == ['Back to SHOP-42', '/issue/SHOP-42', '_top'], back)
        check(page.js(f"{F}.querySelector('.fd-viewer').getBoundingClientRect().height") == 810, 'the whole window')
        press(page, 'step-1')
        page.until(f"{IMAGE}.naturalWidth === 780")
        press(page, 'comments')
        page.until(f"{F}.querySelectorAll('.fd-remarks .fd-remark').length === 3")
        tool(page, 'Fill the width')
        writes = page.js("world.asked.filter((one) => one.method !== 'GET')")
        check(writes == [], writes)
        page.key('Escape')
        check(page.js(f"!!{F}.querySelector('.fd-viewer')"), 'there is nothing to close')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    for issue, design, expected in (('SHOP-42', 'gone', '1 / 4'), ('SHOP-9', 'x', 'You cannot open the issue SHOP-9'), ('SHOP-50', 'x', 'No designs yet')):
        page = open_page('widget=link&bare' + at(issue, design), '#app > *', 1000, 600)
        try:
            page.until(f"{F}.getElementById('app').textContent.includes({expected!r})")
            check(not page.log, page.log[:3])
        finally:
            page.close()
    return 'design in the whole window'


def large_page_2025():
    """YouTrack Server 2025.3 does not tell the page its address: it asks the window with the issue, which has opened it."""
    page = open_page('widget=designs&server2025&old', '.fd-card')
    try:
        page.until(f"!{F}.querySelector('.fd-busy')")
        page.js(f"{F}.querySelector('[data-focus=\"open:{SHOP}/7:1\"]').click()")
        page.until(f"{IMAGE}.naturalWidth > 1000")
        # the page of the tests has another address than the one of YouTrack
        page.js(f"(() => {{ const w = {F}.defaultView, open = w.open.bind(w);"
                "w.open = (address, name) => { window.address = address; return (window.popup = open('/dev/host.html?widget=link&server2025', name)); }; })()")
        # browsers open windows only after a real click
        page.click('css:.fd-viewer-tools a[aria-label="Open in the whole window"]')
        page.until("window.popup && popup.document.querySelector('iframe') && popup.document.querySelector('iframe').contentDocument.querySelector('.fd-viewer strong')", 15)
        check(page.js("address").endswith('/app/design-links/link-design?app_view=SHOP-42&app_design=' + quote(SHOP + '/7:1', safe='')), page.js("address"))
        shown = page.js("popup.document.querySelector('iframe').contentDocument.querySelector('.fd-viewer-name').textContent")
        check(shown.startswith('2 / 4'), shown)
        # the page is only as high as its content there
        page.until("popup.document.querySelector('iframe').getBoundingClientRect().height === Math.max(popup.outerHeight - 190, 480)")
        # nobody else gets an answer
        page.js("window.heard = []; addEventListener('message', ({ data }) => heard.push(JSON.stringify(data)));"
                f"{F}.defaultView.postMessage('design-links: which design?', '*')")
        page.js("new Promise((r) => setTimeout(r, 300))")
        check(not page.js("heard.some((text) => /SHOP-42/.test(text))"), 'other windows learn nothing')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # opened from the menu, or by the plugin
    page = open_page('widget=link&server2025&at=' + quote('app_view=SHOP-42&app_design=x'), '#fd-paste', 900, 640)
    try:
        check(not page.log, page.log[:3])
        return 'design in the whole window of YouTrack Server 2025.3'
    finally:
        page.close()


def preview():
    """The small widget above the fields of the issue."""
    page = open_page('widget=preview', '.fd-one img', 900, 700)
    try:
        page.until("world.designs(world.issues[0]).items.length === 4")
        shot(page, 'preview')
        check(page.js("document.querySelector('iframe').getBoundingClientRect().height") == 190 and page.js(f"{F}.documentElement.scrollHeight") <= 190, 'everything has room')
        step = f"{F}.querySelector('[data-focus=step1]').getBoundingClientRect().top"
        before = page.js(step)
        press(page, 'step1')
        check('Delivery' in page.js(f"{F}.getElementById('app').textContent") and 'Ready for dev' in page.js(f"{F}.getElementById('app').textContent"), 'the next design and its status')
        check(page.js(step) == before and page.js(f"{F}.activeElement.dataset.focus") == 'step1', 'the arrows stay where they are')
        press(page, 'open')
        page.until(f"{IMAGE}.naturalWidth > 1000 && {F}.querySelectorAll('.fd-frames img').length === 3")
        press(page, 'step-1')
        page.until(f"{IMAGE}.naturalWidth === 780")
        page.key('Escape', wait=0.5)
        check('Payment' in page.js(f"{F}.getElementById('app').textContent") and not page.js("!!document.querySelector('.modal')"), 'back, with the design that was on the screen')
        writes = page.js("world.asked.filter((one) => one.method !== 'GET')")
        check(writes == [], writes)
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # without a token there is no news to wait for
    page = open_page('widget=preview&notoken', '.fd-one', 900, 700)
    try:
        time.sleep(3.5)
        asked = page.js("world.asked.map((one) => one.path)")
        check(len(asked) == 1 and page.js("world.designs(world.issues[0]).items.every((item) => !item.checked)"), asked)
        page.js(f"{F}.dispatchEvent(new Event('visibilitychange'))")
        page.until("world.asked.length === 2")
        return 'preview above the fields'
    finally:
        page.close()


def viewer_prototype():
    """A linked prototype opens as somebody has shared it: with its page, the frame where it starts, and the scaling."""
    page = panel_page()
    try:
        address = f'https://www.figma.com/proto/{SHOP}/Shop-app?node-id=5-4&page-id=0%3A1&starting-point-node-id=5%3A3&scaling=scale-down'
        page.click('Add design')
        page.text(address + '&t=x')
        page.key('Enter', wait=0.8)
        page.until(f"{F}.querySelectorAll('.fd-card').length === 5 && !{F}.querySelector('.fd-busy')")
        card = page.js(f"[...{F}.querySelectorAll('.fd-card .fd-name')].map((a) => a.getAttribute('href')).filter((url) => url.includes('/proto/'))")
        check(card == [address], card)
        press(page, f'open:{SHOP}/5:4/proto')
        page.until(f"{IMAGE}.naturalWidth > 0 && !{F}.querySelector('.fd-stage-message').textContent")
        pages = page.js(f"[...{F}.querySelectorAll('.fd-viewer-tools a.fd-button')].filter((a) => !a.hidden).map((a) => a.textContent + ' ' + a.getAttribute('href'))")
        check(pages == ['Open as prototype ' + address, 'Open in Figma ' + address], pages)
        check(not page.log, page.log[:3])
        return 'viewer of a prototype'
    finally:
        page.close()


PARTS = (viewer, viewer_size, viewer_more, reader_asks, viewer_prototype, large_page, large_page_2025, preview)
