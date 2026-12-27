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
import json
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


def type_key(page, key):
    page.js(f"{STAGE}.dispatchEvent(new KeyboardEvent('keydown', {{ key: '{key}', bubbles: true }}))")


def on_stage(page):
    """The picture that people see: its frame and its scale."""
    return page.js(f"(() => {{ const i = {IMAGE}; if (!i || i.hidden || !i.naturalWidth) return ''; const q = new URL(i.src).searchParams; return q.get('name') + ' ' + q.get('scale'); }})()")


def words(page):
    return page.js(f"{F}.querySelector('.fd-stage-message').textContent")


def choose(page, name):
    page.js(f"[...{F}.querySelectorAll('.fd-frames button')].find((b) => b.title === {name!r}).click()")


def questions(page, since=0):
    """What the app has asked Figma for pictures: how many frames, scale and format."""
    return page.js(f"world.figma.log.slice({since}).filter((r) => r.path.startsWith('/v1/images/')).map((r) => r.query.ids.split(',').length + ' at ' + r.query.scale + ' ' + r.query.format)")


def with_frames(page, frames):
    """Other frames in the file of the website: (id, name, width, height)."""
    page.js("world.figma.files.%s.pages[0].children = %s.map(([id, name, width, height]) => ({ id, name, type: 'FRAME', lastModified: '2026-01-01T00:00:00Z', absoluteBoundingBox: { x: 0, y: 0, width, height } }))"
            % (SITE, json.dumps(frames)))


def panel_page(query='', width=1200, height=820):
    page = open_page('widget=designs' + query, '.fd-card', width, height)
    page.until(f"!{F}.querySelector('.fd-busy')")
    return page


def viewer():
    page = panel_page()
    try:
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames button').length === 2 && {F}.querySelector('.fd-frames img')")
        page.until(f"{IMAGE}.naturalWidth === 1440")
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
        type_key(page, '0')
        before = place(page)
        box = page.box('css:.fd-stage')
        for kind, dx in (('mousePressed', 0), ('mouseMoved', 60), ('mouseReleased', 60)):
            page.cmd('Input.dispatchMouseEvent', type=kind, x=box['x'] + 300 + dx, y=box['y'] + 200, button='left', buttons=1, clickCount=1)
        check(abs(place(page)['x'] - before['x'] - 60) < 2, 'dragging moves the picture')
        type_key(page, '0')
        check(level(page) == fitted and place(page) == before, '0 fits the picture')
        page.js(f"{F}.querySelectorAll('.fd-frames button')[1].click()")
        page.until(f"{IMAGE}.naturalWidth === 390")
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
        page.until(f"{F}.querySelectorAll('.fd-frames img').length === 2 && {IMAGE}.naturalWidth === 1440")
        page.js(f"{F}.querySelectorAll('.fd-frames button')[1].click()")
        page.until(f"{IMAGE}.naturalWidth === 390")
        check(page.js('world.figma.log.length') == asked, page.js(f'world.figma.log.slice({asked}).map((r) => r.path)'))
        page.key('Escape', wait=0.5)
        page.click('Sync')
        page.until(f"!{F}.querySelector('.fd-busy')")
        asked = page.js('world.figma.log.length')
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames img').length === 2 && {IMAGE}.naturalWidth === 1440")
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


def viewer_quick():
    """Figma needs seconds for a large picture. So a frame is on the screen at once with the picture that is there, and never with the one of another frame."""
    page = panel_page()
    try:
        with_frames(page, [('1:2', 'Home, desktop', 1440, 1024), ('1:3', 'Home, phone', 390, 844), ('1:4', 'Icon', 24, 24)])
        page.js("world.figma.slow = { 1: 2.5 }")
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames img').length === 3 && {IMAGE}.naturalWidth === 475")
        check(words(page) == 'Loading a sharper picture…', words(page))
        before = place(page)
        page.until(f"{IMAGE}.naturalWidth === 1440")
        after = place(page)
        check(words(page) == '' and all(abs(after[k] - before[k]) < 2 for k in before), ('the sharper one takes the same place', before, after, words(page)))
        # the small picture is in the list already
        choose(page, 'Home, phone')
        time.sleep(0.25)
        check(on_stage(page) == 'Home, phone 0.33', ('at once', on_stage(page)))
        page.until(f"{IMAGE}.naturalWidth === 390")
        # and back again: nobody waits for what was there before
        choose(page, 'Home, desktop')
        time.sleep(0.25)
        check(on_stage(page) == 'Home, desktop 1' and words(page) == '', ('back at once', on_stage(page), words(page)))
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # a frame without any picture so far
    page = panel_page()
    try:
        with_frames(page, [('1:2', 'Home, desktop', 1440, 1024), ('1:3', 'Home, phone', 390, 844), ('1:4', 'Icon', 24, 24)])
        page.js("world.figma.slow = { 1: 2.5 }")
        press(page, 'open:' + SITE)
        page.until(f"{IMAGE}.naturalWidth === 475")
        choose(page, 'Icon')
        time.sleep(0.4)
        check(on_stage(page) == '' and words(page) == 'Loading the picture…', ('another frame must not look like this one', on_stage(page), words(page)))
        # the sharper one is faster here, and the other one does not take its place later
        page.until(f"{IMAGE}.naturalWidth === 48")
        time.sleep(2.5)
        check(abs(place(page)['w'] - 48) < 1, 'an icon is twice as large as in Figma, and sharp')
        shot(page, 'viewer-icon')
        wide = page.js(f"[...{F}.querySelectorAll('.fd-frames img')].map((i) => [i.naturalWidth, getComputedStyle(i).objectFit])")
        check(wide[2] == [24, 'scale-down'], ('the list does not blow it up', wide))
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # in the narrow window of YouTrack the small pictures have enough: nobody asks for more until somebody zooms in
    page = panel_page('&narrow', 1440, 810)
    try:
        with_frames(page, [('1:2', 'Home, desktop', 1440, 1024), ('1:5', 'Prices', 1440, 1024)])
        asked = page.js('world.figma.log.length')
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames img').length === 2 && {IMAGE}.naturalWidth === 475")
        choose(page, 'Prices')
        time.sleep(0.8)
        check(on_stage(page) == 'Prices 0.33' and words(page) == '' and questions(page, asked) == ['1 at 0.33 png', '2 at 0.33 png'], ('the frame on the stage goes first', on_stage(page), words(page), questions(page, asked)))
        page.js("world.figma.slow = { 1: 1.5 }")
        for _ in range(4):
            wheel(page, -240, mods=2)
        before, zoomed = place(page), level(page)
        page.until(f"/sharper/.test({F}.querySelector('.fd-stage-message').textContent)")
        page.until(f"{IMAGE}.naturalWidth >= 1440")
        after = place(page)
        check(all(abs(after[k] - before[k]) < 3 for k in before) and abs(level(page) - zoomed) <= 1, ('the design stays where it is', before, after, zoomed, level(page)))
        check(words(page) == '' and len(questions(page, asked)) == 3, (words(page), questions(page, asked)))
        # what people have to read stays while a picture comes
        page.js("world.figma.slow = { 1: 1.5, 2: 1.5 }")
        page.click('Link this frame')
        page.until(f"/is linked to the issue now/.test({F}.querySelector('.fd-stage-message').textContent)")
        for _ in range(4):
            wheel(page, -240, mods=2)
        page.until(f"{IMAGE}.naturalWidth === 2880")
        time.sleep(0.8)
        check('is linked to the issue now' in words(page), words(page))
        # Figma says no: the picture stays, and the message says why
        page.js("world.figma.limited = 40")
        choose(page, 'Home, desktop')
        for _ in range(4):
            wheel(page, -240, mods=2)
        page.until(f"/limit/i.test({F}.querySelector('.fd-stage-message').textContent)")
        time.sleep(1)
        refused = page.js("world.figma.log.length")
        wheel(page, 60)
        time.sleep(1)
        check(on_stage(page) == 'Home, desktop 0.33' and page.js("world.figma.log.length") == refused, ('and nobody asks again and again', on_stage(page)))
        check(not page.log, page.log[:3])
        return 'viewer with a slow Figma'
    finally:
        page.close()


def viewer_many():
    """A file with many frames: Figma answers only a few questions about pictures a minute."""
    page = panel_page()
    try:
        with_frames(page, [(f'2:{n}', f'Step {n}', 390, 844) for n in range(1, 71)])
        page.js("world.figma.slow = { 1: 0.4 }")
        asked = page.js('world.figma.log.length')
        press(page, 'open:' + SITE)
        page.until(f"{IMAGE}.naturalWidth === 390 && {F}.querySelectorAll('.fd-frames img').length === 12")
        check(questions(page, asked) == ['1 at 1 png', '12 at 0.57 png'], questions(page, asked))
        # somebody goes through them, one after the other
        for n in range(2, 13):
            choose(page, f'Step {n}')
            time.sleep(0.2)
            check(on_stage(page).startswith(f'Step {n} '), (f'step {n} at once', on_stage(page)))
            page.until(f"{IMAGE}.naturalWidth === 390")
            time.sleep(0.5)
        since = questions(page, asked)[2:]
        check(len(since) <= 5, ('the next ones are asked for together', since))
        # rows have their height from the beginning, so nobody hits another frame while pictures come
        high = page.js(f"[...{F}.querySelectorAll('.fd-frames button')].map((b) => Math.round(b.getBoundingClientRect().height))")
        check(len(set(high)) == 1 and high[0] > 90, high)
        # the other end of the list
        before = page.js('world.figma.log.length')
        page.js(f"{F}.querySelector('.fd-frames').scrollTop = 1e6")
        last = f"{F}.querySelector('.fd-frames button:last-of-type')"
        page.until(f"!!{last}.querySelector('img')")
        time.sleep(1)
        ids = page.js(f"world.figma.log.slice({before}).filter((r) => r.path.startsWith('/v1/images/')).map((r) => r.query.ids)")
        check(len(ids) == 1 and ids[0].endswith('2:70') and '2:30,' not in ids[0], ('only the ones that people see', ids))
        choose(page, 'Step 70')
        time.sleep(0.25)
        check(on_stage(page).startswith('Step 70 '), on_stage(page))
        shot(page, 'viewer-many')
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # photos: a picture with so many pixels would take ten seconds as a PNG
    page = panel_page('', 1920, 1000)
    try:
        with_frames(page, [('1:2', 'Beach', 1920, 1080), ('1:3', 'Hotel', 1920, 1080)])
        asked = page.js('world.figma.log.length')
        press(page, 'open:' + SITE)
        page.until(f"{IMAGE}.naturalWidth === 1920")
        check(questions(page, asked) == ['1 at 1 jpg', '2 at 0.25 png'], questions(page, asked))
        check(not page.log, page.log[:3])
        return 'viewer of a file with many frames'
    finally:
        page.close()


def viewer_trouble():
    """Pictures that do not come. Figma counts the questions of all people together, so the viewer asks once more at most."""
    page = panel_page()
    try:
        with_frames(page, [('1:2', 'Home, desktop', 1440, 1024), ('1:3', 'Home, phone', 390, 844), ('1:4', 'Prices', 1440, 1024), ('1:5', 'Terms', 1440, 1024)])
        # a computer without internet access: only the server reaches Figma
        page.cmd('Network.enable')
        page.cmd('Network.setBlockedURLs', urls=['*/dev/picture?*'])
        asked = page.js('world.figma.log.length')
        press(page, 'open:' + SITE)
        page.until(f"/could not load the picture/.test({F}.querySelector('.fd-stage-message').textContent)")
        for dy in (-120, 60, 60, -120):
            wheel(page, dy, mods=2)
            time.sleep(0.7)
        check(len(questions(page, asked)) == 3 and 'could not load' in words(page), ('two for the picture, one for the list', questions(page, asked), words(page)))
        choose(page, 'Prices')
        page.until(f"/could not load the picture/.test({F}.querySelector('.fd-stage-message').textContent)")
        time.sleep(1.5)
        check(len(questions(page, asked)) == 3, ('and none for the next frame', questions(page, asked)))
        # the internet is there again
        page.cmd('Network.setBlockedURLs', urls=[])
        choose(page, 'Home, phone')
        page.until(f"{IMAGE}.naturalWidth === 390")
        check(on_stage(page) == 'Home, phone 1' and words(page) == '', (on_stage(page), words(page)))
        # the download of the sharp picture breaks off once
        choose(page, 'Prices')
        page.until(f"{IMAGE}.naturalWidth === 1440")
        page.js("(() => { let left = 1; world.figma.blocked = (scale) => scale === 2 && left-- > 0; })()")
        asked = page.js('world.figma.log.length')
        for _ in range(4):
            wheel(page, -240, mods=2)
        page.until(f"{IMAGE}.naturalWidth === 2880")
        check(on_stage(page) == 'Prices 2' and words(page) == '' and questions(page, asked) == ['1 at 2 jpg'] * 2, (on_stage(page), words(page), questions(page, asked)))
        page.js("world.figma.blocked = null")
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # a frame that Figma cannot draw follows the one on the stage
    page = panel_page()
    try:
        with_frames(page, [('1:2', 'Home, desktop', 1440, 1024), ('1:3', 'Home, phone', 390, 844), ('1:4', 'Empty', 1440, 1024), ('1:5', 'Prices', 1440, 1024)])
        page.js(f"world.figma.files.{SITE}.pages[0].children[2].hidden = true")
        press(page, 'open:' + SITE)
        page.until(f"{IMAGE}.naturalWidth === 1440")
        choose(page, 'Home, phone')
        page.until(f"{IMAGE}.naturalWidth === 390")
        time.sleep(1)
        asked = page.js('world.figma.log.length')
        for dy in (60, -60, 60, -60):
            wheel(page, dy)
            time.sleep(0.7)
        check(questions(page, asked) == [], ('nobody asks for it again and again', questions(page, asked)))
        choose(page, 'Empty')
        page.until(f"/has no picture/.test({F}.querySelector('.fd-stage-message').textContent)")
        check(on_stage(page) == '', on_stage(page))
        # a limit of Figma: the message comes back, and the viewer goes on by itself
        choose(page, 'Home, desktop')
        page.until(f"{IMAGE}.naturalWidth === 1440")
        # the stand-in for YouTrack has a clock of its own, which is ahead. It has to be right for the end of the pause
        page.js("world.clock = Date.now() - world.ahead; world.figma.limited = 2")
        for _ in range(4):
            wheel(page, -240, mods=2)
        page.until(f"/limit/i.test({F}.querySelector('.fd-stage-message').textContent)")
        type_key(page, '0')
        time.sleep(0.9)
        check(words(page) == '', ('this picture is enough for the whole design', words(page)))
        for _ in range(4):
            wheel(page, -240, mods=2)
        page.until(f"/limit/i.test({F}.querySelector('.fd-stage-message').textContent)")
        page.js("world.clock = 0; world.figma.limited = 0")
        page.until(f"{IMAGE}.naturalWidth === 2880", 20)
        check(words(page) == '', words(page))
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # somebody opens a file during a limit: its frames come by themselves, too
    page = panel_page()
    try:
        page.js("world.clock = Date.now() - world.ahead; world.figma.limited = 2")
        press(page, 'open:' + SITE)
        page.until(f"/limit/i.test({F}.querySelector('.fd-stage-message').textContent)")
        page.js("world.clock = 0; world.figma.limited = 0")
        page.until(f"{F}.querySelectorAll('.fd-frames img').length === 2 && {IMAGE}.naturalWidth === 1440", 25)
        check(on_stage(page) == 'Home, desktop 1' and words(page) == '', (on_stage(page), words(page)))
        check(not page.log, page.log[:3])
        return 'viewer without pictures'
    finally:
        page.close()


def viewer_lists():
    """Long lists, and designs of unusual sizes."""
    page = panel_page()
    try:
        # every fifth one is an icon, so there are two kinds of questions
        with_frames(page, [(f'2:{n}', f'Step {n}', *((24, 24) if n % 5 == 0 else (390, 844))) for n in range(1, 201)])
        asked = page.js('world.figma.log.length')
        press(page, 'open:' + SITE)
        page.until(f"{IMAGE}.naturalWidth === 390")
        for n in range(1, 21):
            page.js(f"{F}.querySelector('.fd-frames').scrollTop = {n} * 900")
            time.sleep(0.5)
        many = questions(page, asked)
        rows = page.js(f"{F}.querySelectorAll('.fd-frames img').length")
        check(len(many) <= 7 and rows >= 80, ('six questions a minute for the list, and one for the stage', many, rows))
        # whoever chooses a frame does not wait for the list
        choose(page, 'Step 199')
        page.until(f"{IMAGE}.naturalWidth === 390")
        check(on_stage(page) == 'Step 199 1', on_stage(page))
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # for a question of somebody who only reads the issue, the app asks first which frames the link shows. Figma counts both
    page = panel_page('&reader')
    try:
        page.js(f"world.figma.files.{SHOP}.pages[0].children[2].children = Array.from({{ length: 200 }}, (x, n) => ({{ id: '8:' + n, name: 'Slot ' + n, type: 'FRAME', "
                "absoluteBoundingBox: { x: 0, y: 0, width: 390, height: 844 } }))")
        asked = page.js('world.figma.log.length')
        press(page, f'open:{SHOP}/7:1')
        page.until(f"{F}.querySelectorAll('.fd-frames img').length >= 12")
        for n in range(1, 21):
            page.js(f"{F}.querySelector('.fd-frames').scrollTop = {n} * 900")
            time.sleep(0.5)
        sent = page.js(f"world.figma.log.slice({asked}).map((r) => r.path)")
        check(len(sent) <= 10, ('six for the list, and the rest for the stage and the names', len(sent), sent))
        check(not page.log, page.log[:3])
    finally:
        page.close()
    page = panel_page()
    try:
        with_frames(page, [('3:1', 'Map', 12000, 4000), ('3:2', 'Flow', 9000, 3000), ('3:3', 'Phone', 390, 844), ('3:4', 'Wall', 60000, 20000), ('3:5', 'Tablet', 1024, 768)])
        asked = page.js('world.figma.log.length')
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames img').length === 5")
        check([one for one in questions(page, asked) if one.startswith('5')] == ['5 at 0.07 jpg'], ('a very large one does not get too many pixels', questions(page, asked)))
        # very wide: the whole design is in the window, and nothing gets larger with "Zoom out"
        choose(page, 'Wall')
        page.until(f"{IMAGE}.naturalWidth >= 4000")
        time.sleep(0.8)
        at = place(page)
        check(at['w'] <= at['wide'] - 23 and at['x'] >= 11, at)
        tool(page, 'Zoom out')
        check(place(page)['w'] <= at['w'] + 1, (at, place(page)))
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # a low design stays where people have moved it when the sharp picture comes
    page = panel_page()
    try:
        with_frames(page, [('3:5', 'Banner', 1440, 400), ('3:6', 'Footer', 1440, 400)])
        page.js("world.figma.slow = { 1: 3 }")
        press(page, 'open:' + SITE)
        page.until(f"{IMAGE}.naturalWidth === 475")
        tool(page, 'Fill the width')
        wheel(page, 90)
        before = place(page)
        page.until(f"{IMAGE}.naturalWidth === 1440")
        after = place(page)
        check(all(abs(after[k] - before[k]) < 2 for k in before), (before, after))
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # a file without frames, such as a whiteboard: its cover, and no empty box on it
    page = panel_page()
    try:
        with_frames(page, [])
        press(page, 'open:' + SITE)
        page.until(f"{IMAGE}.naturalWidth > 0")
        time.sleep(1)
        check(page.js(f"{F}.querySelector('.fd-stage-message').hidden"), words(page))
        check(not page.log, page.log[:3])
    finally:
        page.close()
    # somebody goes through the frames quickly while Figma sends slowly
    page = panel_page()
    try:
        with_frames(page, [(f'2:{n}', f'Step {n}', 390, 844) for n in range(1, 13)])
        press(page, 'open:' + SITE)
        page.until(f"{F}.querySelectorAll('.fd-frames img').length === 12")
        page.js("world.figma.slow = { 1: 2 }")
        for n in range(2, 13):
            choose(page, f'Step {n}')
            time.sleep(0.15)
        began = time.time()
        page.until(f"{IMAGE}.naturalWidth === 390")
        check(on_stage(page) == 'Step 12 1' and time.time() - began < 3.2, ('nobody waits for the pictures of the others', on_stage(page), time.time() - began))
        check(not page.log, page.log[:3])
        return 'viewer, long lists and unusual sizes'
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
        # the small picture of the list has enough for this window
        page.until(f"{F}.querySelectorAll('.fd-frames img').length === 2 && {IMAGE}.naturalWidth === 475")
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


PARTS = (viewer, viewer_quick, viewer_many, viewer_trouble, viewer_lists, viewer_size, viewer_more, reader_asks, viewer_prototype, large_page, large_page_2025, preview)
