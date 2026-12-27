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

"""Tests of the plugin Issue Cards for YouTrack in the small FigJam of dev/figjam-host.js. dev/test.py runs them."""
import json
import re
import time
from contextlib import contextmanager
from urllib.parse import quote, urlencode

from browser import Page
from kit import BASE, F, check, shot

YT = 'https://youtrack.example.com'
OTHER = 'https://other.example.com/youtrack'
ACCOUNT = {'base': YT, 'token': 'good-token', 'login': 'maya', 'name': 'Maya Patel'}
KEY = 'ShopAppKey0000000000001'


@contextmanager
def figjam(ready, board=(), connected=True, size=(1240, 640), **query):
    """The plugin next to a board. connected: the person has used it before. At the end: no errors, no request that YouTrack should not
    get, and the token is nowhere in the file."""
    if connected:
        query['own'] = json.dumps({'account': ACCOUNT})
    page = Page(*size)
    page.goto(BASE + 'figjam.html?' + urlencode({**query, 'board': json.dumps(list(board))}), f"document.querySelector('iframe') && {F}.querySelector('{ready}')")
    try:
        yield page
        check(not page.log, page.log[:3])
        check(page.js('world.rest.wrong') == [], page.js('world.rest.wrong'))
        check(ACCOUNT['token'] not in page.js('world.file()'), 'the token is in the file')
    finally:
        page.close()


# ------------------------------------------------------------------ what lies on a board

def sticky(id, text, x=0, y=0, **more):
    return {'type': 'STICKY', 'id': id, 'text': text, 'x': x, 'y': y, **more}


def text(id, words, x=0, y=0):
    return {'type': 'TEXT', 'id': id, 'text': words, 'x': x, 'y': y}


def card(id, issue, x=0, y=0, base=YT, kind='issue', **more):
    """A card that says nothing yet, so everything on it comes from the plugin."""
    return {'type': 'CARD', 'id': id, 'x': x, 'y': y, 'card': {'base': base, 'id': issue, 'kind': kind, 'drawn': ''}, **more}


def node(page, id):
    return json.loads(page.js(f"JSON.stringify(world.node('{id}'))"))


def says(page, id):
    return [line['text'] for line in node(page, id)['lines']]


# ------------------------------------------------------------------ what the window shows

def find(page, selector, what='textContent'):
    """Something about the first element; None when there is none."""
    return page.js(f"(({F}.querySelector({json.dumps(selector)}) || {{}}).{what})")


def shows(page, *words):
    shown = find(page, '#app')
    for one in words:
        check(one in shown, f'{one!r} is not in {shown!r}')


def appears(page, words, selector='#app'):
    page.until(f"({F}.querySelector({json.dumps(selector)}) || {{ textContent: '' }}).textContent.includes({json.dumps(words)})")


def focus(page):
    """The ID of what has the focus, or its words."""
    return page.js(f"(({{ id, textContent }}) => id || textContent)({F}.activeElement)")


def choose(page, label, value):
    """Picks a value in the select with this label."""
    page.js(f"""(() => {{
      const label = [...{F}.querySelectorAll('label')].find((one) => one.textContent === {json.dumps(label)});
      const select = {F}.getElementById(label.htmlFor);
      select.focus();
      select.value = [...select.options].find((option) => option.textContent === {json.dumps(value)}).value;
      select.dispatchEvent(new Event('change'));
    }})()""")


# ------------------------------------------------------------------ what happens in YouTrack

def edit(id, change):
    """Somebody else changes an issue."""
    return f"Object.assign(world.rest.issues.find((i) => i.idReadable === '{id}'), {json.dumps(change)});"


def instead(fits, status, body='{}'):
    """YouTrack answers this to the requests that fit. fits: JavaScript with method, path and body."""
    return f"""world.real = world.real || world.rest.answer;
      world.rest.answer = (method, path, query, body) => ({fits} ? {{ status: {status}, body: {body} }} : world.real(method, path, query, body));"""


NORMAL = 'world.rest.answer = world.real;'


# ------------------------------------------------------------------ the parts

def figjam_connect():
    board = [card('1:1', 'SHOP-1', -500), card('1:2', 'SHOP-2', -500, 160), card('1:3', 'X-1', -500, 320, base=OTHER)]
    with figjam('[type=password]', board, connected=False) as page:
        check(find(page, 'input', 'value') == YT, 'offers the address that most cards have')
        shows(page, 'This address comes from the cards on this page', 'your own YouTrack')
        about = page.js(f"{F}.activeElement.getAttribute('aria-describedby').split(' ').map((id) => {F}.getElementById(id).textContent).join(' ')")
        check(page.js(f"{F}.activeElement.value") == YT and 'your own YouTrack' in about, ('people look at the address of the file first, and hear the line about it', about))
        check(page.js('world.rest.log') == [], 'nothing is sent before the person connects')
        shot(page, 'figjam-connect')
        page.key('Tab')
        page.text('not a token…')
        page.key('Enter')
        appears(page, 'does not accept the token', '[role=alert]')
        page.js('world.rest.blocked = true')
        page.js(f"{F}.querySelector('[type=password]').select()")
        page.text('wrong-token')
        page.key('Enter')
        appears(page, 'No answer from youtrack.example.com', '[role=alert]')
        page.js('world.rest.blocked = false')
        page.key('Enter')
        appears(page, 'does not accept the token', '[role=alert]')
        check('wrong-token' not in find(page, '#app') and page.js('world.own') == {}, 'a wrong token is not kept')
        page.js(f"{F}.querySelector('[type=password]').select()")
        page.text('good-token')
        page.key('Enter')
        appears(page, 'Connected to youtrack.example.com as Maya Patel', 'footer')
        check(page.js('world.own') == {'account': ACCOUNT}, page.js('world.own'))
        check(focus(page) == 'go-find', 'the focus is on the first button')
        shows(page, '3 cards on this page', '1 card belongs to another YouTrack and stays as it is: other.example.com/youtrack')
        shot(page, 'figjam-main')
        page.js("world.goTo('0:2')")
        appears(page, 'No cards on this page')
        page.js("world.goTo('0:1')")
        appears(page, '3 cards on this page')
        page.click('Disconnect', wait=0.3)
        check(page.js('world.own') == {} and find(page, 'input', 'value') == YT, 'the token is deleted, the address stays to begin with')
        check('comes from the cards' not in find(page, '#app') and find(page, 'footer', 'hidden'), 'this address is the own one')
        check(page.js(f"{F}.activeElement.type") == 'password', 'only the token is missing')
    return 'FigJam: connect and disconnect'


def figjam_add():
    board = [card('1:1', 'SHOP-1', -160, -50), sticky('1:3', 'Hidden', -160, 300, visible=False),
             {'type': 'SECTION', 'id': '2:1', 'name': 'Ideas', 'x': 180, 'y': 0, 'width': 300, 'height': 300, 'layers': [sticky('1:2', 'A note', 20, 40)]},
             {'type': 'CONNECTOR', 'id': '3:1', 'from': '1:1', 'to': '1:2', 'x': -160, 'y': 0, 'width': 400, 'height': 500}]
    with figjam('#go-find', board) as page:
        page.click('Add issues')
        check(focus(page) == 'find', 'people can type at once')
        page.text('Sign: in')
        page.key('Enter')
        # YouTrack refuses this as a query, so it is searched as a text
        appears(page, 'No issue matches.', '.view [role=status]')
        page.js(f"{F}.getElementById('find').select()")
        page.js("world.rest.add('HOTEL-10', 'Another one')")
        page.text('HOTEL-1')
        page.key('Enter')
        appears(page, '1 found', '.view [role=status]')
        page.js(f"{F}.getElementById('find').select()")
        page.text('project: SHOP #Unresolved')
        page.key('Enter')
        page.until(f"{F}.querySelectorAll('.found').length === 3")
        for i in (1, 2, 3):
            page.click(f'css:.found:nth-child({i + 1}) input', wait=0.2)
        shot(page, 'figjam-find')
        page.click('Add 3 cards')
        appears(page, '3 cards added.', '[role=status]')
        ids = page.js('world.selected()')
        check(len(ids) == 3 and page.js('world.cards().length') == 4, 'the new cards are selected')
        boxes = [node(page, id)['box'] for id in ids + ['1:1', '1:2']]
        apart = lambda a, b, at, size: a[at] + a[size] <= b[at] or b[at] + b[size] <= a[at]
        for i, a in enumerate(boxes):
            check(all(apart(a, b, 'x', 'width') or apart(a, b, 'y', 'height') for b in boxes[i + 1:]), ('one covers another', boxes))
        check(min(box['y'] for box in boxes[:3]) == 304, 'right below the note in the section, as if the hidden one and the arrow were not there')
        check(page.js('world.shown') == [ids], 'people see them')
        check(page.js('world.undo') == 1 and focus(page) == 'go-find', 'one step to undo, and the focus is back')
        shot(page, 'figjam-added')
    return 'FigJam: add issues'


def figjam_many():
    """More issues than the list shows, and a board with many cards."""
    with figjam('#go-find') as page:
        page.js("for (let i = 101; i <= 300; i += 1) world.rest.add('SHOP-' + i, 'Number ' + i)")
        page.click('Add issues')
        page.text('project: SHOP nothing like this')
        page.key('Enter')
        appears(page, 'No issue matches.', '.view [role=status]')
        page.js(f"{F}.getElementById('find').select()")
        page.text('project: SHOP Number')
        page.key('Enter')
        appears(page, 'The first 50. Add a word to find others.', '.view [role=status]')
        # the answer for older words comes last
        page.js(f"world.rest.wait = 700; {F}.getElementById('find').select()")
        page.text('project: SHOP nothing like this')
        page.key('Enter', wait=0)
        page.js(f"world.rest.wait = 20; {F}.getElementById('find').select()")
        page.text('project: SHOP Number')
        page.key('Enter', wait=0.8)
        check(page.js(f"{F}.querySelectorAll('.found').length") == 50, 'the list fits the words')
        page.click('Select all', wait=0.1)
        # a second click must not add them twice
        page.js(f"[1, 2].forEach(() => {F}.querySelector('.stick button').click())")
        appears(page, '50 cards added.', '[role=status]')
        boxes = page.js("world.cards().map((id) => world.node(id).box)")
        check(len(boxes) == 50 and len({(b['x'], b['y']) for b in boxes}) == 50, 'each card has its own place')
        check(max(b['x'] for b in boxes) - min(b['x'] for b in boxes) < 2000 and max(b['y'] for b in boxes) - min(b['y'] for b in boxes) < 1400, 'in rows, not in one line')
        page.js("world.rest.busy = 0; world.rest.most = 0; world.touched = {}")
        page.js("""(() => {
          const { fetch } = world.rest;
          world.rest.fetch = async (...args) => {
            world.rest.busy += 1;
            world.rest.most = Math.max(world.rest.most, world.rest.busy);
            const answer = await fetch(...args);
            world.rest.busy -= 1;
            return answer;
          };
        })()""")
        page.js('world.rest.log = []')
        page.click('Sync cards', wait=0)
        page.click('css:#go-sync', wait=0.05)
        check(find(page, '#go-sync') == 'Syncing…' and focus(page) == 'go-sync', 'people see that it works')
        appears(page, '50 cards are as they were.', '#result')
        check(page.js('world.rest.most') == 6 and page.js('world.touched') == {}, ('a few requests at a time', page.js('world.rest.most')))
        check(page.js('world.rest.log.length') == 50, ('and each issue once, although somebody has pressed twice', page.js('world.rest.log.length')))
    return 'FigJam: many issues'


# states with other colors than those of rest.js: pale, dark, three digits, and one that is no color at all
LOOKS = """(() => {
  const { rest } = world;
  const add = (id, summary, state, background, more) => rest.add(id, summary, { values: { Assignee: rest.users[3], ...more,
    State: { id: '155-' + state, name: state, color: { background, foreground: background === '#f82' ? 'red;background:url(//y)' : '#444' }, isResolved: false } } });
  add('SHOP-20', 'Keep the basket when somebody signs in on another device, and tell them which of the products have become more expensive since then', 'To be discussed', '#e6f6cf');
  add('SHOP-21', 'Refund', 'Blocked', '#9a0007');
  add('SHOP-22', 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft', 'Review', '#f82');
  add('SHOP-23', 'Nothing but a summary <b>&amp; signs</b> \\u202e', 'Odd', 'url(//x)', { Assignee: null, Priority: null, Type: null });
})()"""
COLORS = {'SHOP-1': '7dbd36', 'SHOP-20': 'e6f6cf', 'SHOP-21': '9a0007', 'SHOP-22': 'ff8822'}


def look(editor, kind, shape):
    with figjam('#go-find', size=(1500, 760), editor=editor) as page:
        page.js(LOOKS)
        page.click('Add issues')
        page.text('project: SHOP')
        page.key('Enter')
        page.until(f"{F}.querySelectorAll('.found').length === 8")
        styles = page.js(f"[...{F}.querySelectorAll('.found [style]')].map((el) => el.getAttribute('style'))")
        # white is what YouTrack says for a value without a color
        check(len(styles) == 4 and all(re.fullmatch('background:#[0-9a-f]{3,6};color:#[0-9a-f]{3,6}', one) for one in styles), ('nothing but colors gets into a style', styles))
        page.click('Select all', wait=0.2)
        page.click('Add 8 cards')
        page.until('world.cards().length === 8')
        cards = {n['data']['id']: n for n in (node(page, id) for id in page.js('world.cards()'))}
        rgb = lambda paints: [paints[0]['color'][c] for c in 'rgb']
        for id, n in cards.items():
            check(n['type'] == kind and n.get('shapeType') == shape and n['box']['width'] == 320, (id, 'the kind and the width of the card'))
            # a frame grows with its texts by itself
            check(kind == 'FRAME' or 32 <= n['box']['height'] - n['textHeight'] < 92, (id, 'the text fits', n['box'], n['textHeight']))
            light, border = rgb(n['fills']), rgb(n['strokes'])
            check(all(c >= 0.8 for c in light) and (light != [1, 1, 1]) == (id in COLORS), (id, 'a light background, white without a color', light))
            check([round(c * 255) for c in border] == list(bytes.fromhex(COLORS.get(id, 'b3b3b3'))), (id, 'the border has the color, or it is grey', border))
            head, title = n['lines'][:2]
            check(head['text'].startswith(id) and head['first']['link'] == {'type': 'URL', 'value': f'{YT}/issue/{id}'}, (id, 'the ID is the link', head))
            check(head['last']['link'] is None and title['first']['link'] is None, (id, 'nothing else is a link'))
            check(title['first']['size'] > head['first']['size'] and title['first']['font']['style'] == 'Bold', (id, 'the summary stands out'))
            check((title['first']['decoration'] == 'STRIKETHROUGH') == (id == 'SHOP-4'), (id, 'a resolved issue is struck through'))
            check(all(c < 0.2 for c in rgb(title['first']['fills'])), (id, 'dark text'))
            check(n['relaunch'] == {'open': '', 'sync': ''} and n['data']['base'] == YT and n['data']['kind'] == 'issue', (id, n['relaunch'], n['data']))
        first, last = ([line['text'] for line in cards[id]['lines']] for id in ('SHOP-1', 'SHOP-23'))
        check(first == ['SHOP-1 · In Progress', 'Let shoppers pay with a saved card', 'Maya Patel · Major · Feature'], first)
        check(last == ['SHOP-23 · Odd', 'Nothing but a summary <b>&amp; signs</b>'], last)
        page.js('world.select([])')
        shot(page, 'figjam-look' if editor == 'figjam' else 'figjam-look-design')
        # somebody empties three fields. In a design file a click can select a text of the card
        page.js("Object.assign(world.rest.issues[0].values, { Assignee: null, Priority: null, Type: null })")
        id = cards['SHOP-1']['id']
        page.js(f"world.select([world.children('{id}')[1] || '{id}'])")
        page.until(f"world.node('{id}').lines.length === 2")
        check(find(page, 'h1') == 'Let shoppers pay with a saved card', 'its issue is open')
        check(page.js(f"world.children('{id}').length") == (2 if kind == 'FRAME' else 0), 'the card has one line less')


def figjam_look():
    look('figjam', 'SHAPE_WITH_TEXT', 'ROUNDED_RECTANGLE')
    return 'FigJam: the look of cards'


def figjam_look_design():
    look('figma', 'FRAME', None)
    return 'Figma design: the look of cards'


def figjam_change():
    board = [card('1:1', 'SHOP-1', -500, -250), card('1:2', 'SHOP-1', -500, 0), card('1:3', 'SHOP-2', -500, 200)]
    with figjam('.fields select', board, select='1:1') as page:
        page.until("world.node('1:2').lines.length === 3")
        check(says(page, '1:1') == says(page, '1:2') and says(page, '1:1')[0] == 'SHOP-1 · In Progress', 'both cards say what YouTrack says')
        page.js('world.touched = {}')
        # the window has the focus only after a click
        page.click('css:h1', wait=0.1)
        choose(page, 'State', 'Fixed')
        page.until("world.node('1:2').lines[0].text === 'SHOP-1 · Fixed'")
        head, title, about = node(page, '1:1')['lines']
        check(head['text'] == 'SHOP-1 · Fixed' and title['first']['decoration'] == 'STRIKETHROUGH', 'the card shows the change')
        check(head['first']['link'] and not any(one['link'] for one in (head['last'], title['first'], title['last'], about['first'])), 'the ID is still the only link')
        check('1:3' not in page.js('Object.keys(world.touched)'), 'other cards are not touched')
        check(page.js('world.rest.issues[0].values.State.name') == 'Fixed', 'YouTrack has the change')
        check(focus(page) == 'field-177-46', 'the focus stays on the field')
        shot(page, 'figjam-issue')

        # somebody gives a state another name
        page.js("world.rest.pick('State', 'Open').name = 'Ready'")
        page.click('Refresh', wait=0.4)
        check(focus(page) == 'Refresh' and page.js(f"{F}.querySelectorAll('.fields select').length") == 4, 'the focus stays on Refresh')
        check('Ready' in find(page, '#field-177-46') and 'Open' not in find(page, '#field-177-46'), 'what can be chosen is read again')
        page.js('world.rest.blocked = true')
        page.click('Refresh', wait=0.2)
        appears(page, 'No answer', '.view [role=alert]')
        page.js('world.rest.blocked = false')
        page.click('css:.view > div > .button', wait=0.4)
        check(focus(page) == 'Refresh' and find(page, '.view [role=alert]') is None, 'the focus is not lost with the message')

        page.js("world.select(['1:3'])")
        appears(page, 'Show the order summary before paying', 'h1')
        page.click('‹ Back', wait=0.2)
        check(focus(page) == 'go-again' and find(page, '#go-again') == 'Back to SHOP-2', 'the way back to the card')

        # people work on the board. In Figma the window still knows then which of its buttons had the focus
        page.js(f"{F}.hasFocus = () => false; {F}.defaultView.HTMLElement.prototype.focus = () => {{ world.stolen = true; }}")
        # the answer for the first card comes after the second one was selected
        page.js("world.rest.wait = 500; world.rest.log = []; world.select(['1:1'])")
        time.sleep(0.2)
        page.js("world.select(['1:3'])")
        page.until(f"{F}.querySelectorAll('.fields select').length > 3")
        check(not page.js('world.stolen'), 'the window does not take the focus from the board')
        time.sleep(0.6)
        check(find(page, 'h1') == 'Show the order summary before paying' and says(page, '1:3')[0] == 'SHOP-2 · Submitted', 'a late answer changes nothing')
        asked = [one[1] for one in page.js('world.rest.log') if 'SHOP-1' in one[1]]
        check(asked == ['issues/SHOP-1'], ('and nothing more is read for a screen that is gone', asked))
        choose(page, 'State', 'Fixed')
        page.js('world.stolen = false')
        page.until("world.node('1:3').lines[0].text === 'SHOP-2 · Fixed'")
        check(not page.js('world.stolen'), 'nor does it take the focus when a change is saved')
    return 'FigJam: change an issue on its card'


def figjam_comment():
    """A comment is never lost and never sent twice, whatever is selected and however long YouTrack needs."""
    with figjam('.fields select', [card('1:1', 'SHOP-1', -500, -250), card('1:3', 'SHOP-2', -500, 0)], select='1:1') as page:
        page.click('css:#comment', wait=0.3)
        page.text('Please check the contrast')
        page.js("world.select(['1:3'])")
        appears(page, 'This issue stays open so that your comment is not lost', '[role=status]')
        check(find(page, '#comment', 'value') == 'Please check the contrast', 'the comment is still there')
        shot(page, 'figjam-comment')
        page.js("world.select(['1:1'])")
        time.sleep(0.3)
        check(find(page, '.say') == '', 'nothing to say when this card is selected again')
        page.js("world.select(['1:3'])")
        # YouTrack needs long to save a comment
        page.js("""(() => {
          const { fetch } = world.rest;
          world.rest.fetch = async (address, init) => {
            if (init.method === 'POST') await new Promise((resolve) => { setTimeout(resolve, 700); });
            return fetch(address, init);
          };
        })()""")
        page.click('Comment', wait=0)
        page.click('Saving…', wait=1.5)
        check(page.js('world.rest.issues[0].comments.length') == 2 and find(page, '#comment', 'value') == '', 'the comment is sent once, also after two clicks')
        # somebody presses Refresh meanwhile, and goes on writing
        page.text('Sent once')
        page.click('Comment', wait=0.1)
        page.click('Refresh', wait=0.2)
        page.click('css:#comment', wait=0)
        page.js(f"{F}.getElementById('comment').setSelectionRange(99, 99)")
        page.text(' And later')
        page.until("world.rest.issues[0].comments.length === 3")
        time.sleep(0.2)
        check(find(page, '#comment', 'value') == 'And later' and focus(page) == 'comment', ('only what is sent goes away', find(page, '#comment', 'value'), focus(page)))
        page.js(f"{F}.getElementById('comment').value = ''")
        check(page.js(f"[...{F}.querySelectorAll('.comment')].map((el) => el.textContent.includes('Sent once'))") == [False, False, True], 'each comment is there once')
        # Refresh, and a comment that is sent before the old ones have arrived
        page.js("""(() => {
          const { fetch } = world.rest;
          world.rest.fetch = async (address, init) => {
            const answer = await fetch(address, init);
            if (init.method === 'GET' && address.includes('/comments')) await new Promise((resolve) => { setTimeout(resolve, 1500); });
            return answer;
          };
        })()""")
        page.click('Refresh', wait=0.1)
        page.click('css:#comment', wait=0)
        page.text('And one more')
        page.click('Comment', wait=0)
        page.until("world.rest.issues[0].comments.length === 4")
        time.sleep(1.2)
        check('And one more' in find(page, '#app'), 'an old answer does not hide the new comment')
        # and one that is written while they arrive
        page.click('Refresh', wait=0.1)
        page.click('css:#comment', wait=0)
        page.text('Half a sen')
        time.sleep(1.5)
        page.text('tence')
        check(find(page, '#comment', 'value') == 'Half a sentence' and focus(page) == 'comment', 'the box stays as it is')
        page.click('‹ Back', wait=0.2)
        appears(page, 'Show the order summary before paying', 'h1')
    return 'FigJam: comments'


def figjam_keys():
    """On Windows the arrow keys change a closed list at every step."""
    with figjam('.fields select', [card('1:1', 'SHOP-1', -500, -250)], select='1:1') as page:
        page.until(f"{F}.getElementById('comment')")
        page.click('css:h1', wait=0.1)
        page.js(f"""(() => {{
          const {{ fetch }} = world.rest;
          let posts = 0;
          Object.assign(world, {{ most: 0, late: 0 }});
          world.rest.log = [];
          world.rest.fetch = async (address, init) => {{
            if (init.method !== 'POST') {{
              const answer = await fetch(address, init);
              await new Promise((resolve) => {{ setTimeout(resolve, world.late); }});
              return answer;
            }}
            posts += 1;
            world.most = Math.max(world.most, posts);
            await new Promise((resolve) => {{ setTimeout(resolve, 600); }});
            const answer = await fetch(address, init);
            posts -= 1;
            return answer;
          }};
          // nobody can go on in a field while another one is saved
          const field = async (id) => {{
            while ({F}.getElementById(id).disabled) await new Promise((resolve) => {{ setTimeout(resolve, 50); }});
            return {F}.getElementById(id);
          }};
          world.press = async (id, ...names) => {{
            (await field(id)).focus();
            const list = await field(id);
            for (const name of names) {{
              list.dispatchEvent(new KeyboardEvent('keydown', {{ key: 'ArrowUp', bubbles: true }}));
              list.value = [...list.options].find((option) => option.textContent === name).value;
              list.dispatchEvent(new Event('change'));
              await new Promise((resolve) => {{ setTimeout(resolve, 250); }});
            }}
          }};
        }})()""")
        page.js("world.press('field-177-46', 'To be discussed', 'In Progress', 'Open').then(() => world.press('field-177-44', 'Critical')).then(() => world.press('field-177-45'))")
        page.until("world.node('1:1').lines[2].text.includes('Critical')")
        check(says(page, '1:1')[0] == 'SHOP-1 · Open', says(page, '1:1'))
        saved = page.js("world.rest.log.filter((one) => one[0] === 'POST').map((one) => one[3].customFields[0].value.id)")
        check(saved == ['155-1', '153-0'], ('only the last step of each field is saved', saved))
        check(page.js('world.most') == 1, 'one change at a time, so that each answer has the ones before it')
        time.sleep(0.2)
        check(focus(page) == 'field-177-45', ('the focus stays where the person is now', focus(page)))
        # Refresh in the middle of a change, and a change in the middle of a Refresh. What YouTrack has read before comes last
        page.js('world.late = 900')
        choose(page, 'Type', 'Bug')
        page.click('Refresh', wait=1.2)
        check(says(page, '1:1')[2] == 'Maya Patel · Critical · Bug' and find(page, '#field-177-45', 'selectedOptions[0].textContent') == 'Bug', ('the change stays', says(page, '1:1')))
        page.click('Refresh', wait=0)
        choose(page, 'Type', 'Task')
        time.sleep(1.2)
        check(says(page, '1:1')[2] == 'Maya Patel · Critical · Task' and find(page, '#field-177-45', 'selectedOptions[0].textContent') == 'Task', ('the change stays', says(page, '1:1')))
        page.js('world.late = 0')
        # the person goes on in the comment while a change is saved
        choose(page, 'Type', 'Feature')
        page.click('css:#comment', wait=0)
        page.text('Looks good')
        page.until("world.node('1:1').lines[2].text.includes('Feature')")
        time.sleep(0.2)
        check(focus(page) == 'comment', ('what people type next must not change a field', focus(page)))
    return 'FigJam: change fields with the keyboard'


def figjam_new():
    """A new issue with its card. What people type there is safe, whatever happens on the board."""
    board = [card('1:1', 'SHOP-1', -560, -250), card('1:2', 'SHOP-2', -560, -100)]
    with figjam('#go-new', board) as page:
        page.click('Sync cards', wait=0.2)
        appears(page, '2 cards changed.', '#result')
        # Figma needs a moment for a card, and the person does something else already
        page.click('Add issues', wait=0.4)
        page.click('css:.found:nth-child(2) input', wait=0.2)
        page.js('world.slow = 600')
        page.click('Add 1 card', wait=0.05)
        page.click('‹ Back', wait=0.05)
        page.click('New issue', wait=0.3)
        page.text('Show the price with taxes')
        page.until('world.cards().length === 3')
        time.sleep(0.4)
        check(page.js(f"{F}.activeElement.value") == 'Show the price with taxes', 'the form stays open')
        page.js('world.slow = 0')
        check(find(page, 'select', 'selectedOptions[0].textContent') == 'Juniper Shop (SHOP)', 'the project of most cards')
        choose(page, 'Project', 'Grand Antalya (HOTEL)')
        time.sleep(0.3)
        choose(page, 'Priority', 'Major')
        shot(page, 'figjam-new')
        page.js(f"[1, 2].forEach(() => {F}.querySelector('.stick button').click())")
        appears(page, '1 issue created.', '[role=status]')
        page.until(f"{F}.querySelector('.fields select')")
        check(find(page, 'h1') == 'Show the price with taxes', 'its issue is open')
        [made] = page.js('world.rest.issues.slice(5).map((i) => [i.idReadable, i.values.Priority.name, i.designs])')
        [id] = page.js('world.selected()')
        check(made == ['HOTEL-11', 'Major', [id]] and says(page, id)[0] == 'HOTEL-11 · Submitted', ('one issue, with a link to its card', made))
        page.click('‹ Back', wait=0.2)
        check(find(page, '#result', 'children.length') == 0, 'the result of the last sync is gone')
        page.click('New issue', wait=0.4)
        check(find(page, 'select', 'selectedOptions[0].textContent') == 'Grand Antalya (HOTEL)', 'the project of the last issue')
        page.click('Create issue', wait=0.2)
        appears(page, 'Enter a summary.', '[role=alert]')
        check(page.js(f"{F}.activeElement.type") == 'text' and page.js('world.rest.issues.length') == 6, 'the focus is on the summary')
        page.click('‹ Back', wait=0.2)
        check(focus(page) == 'go-new', 'the focus is back')

        page.click('New issue', wait=0.4)
        page.text('The last one')
        page.js('world.rest.log = []; world.rest.wait = 300')
        page.key('Enter')
        page.click('Disconnect', wait=0.9)
        check(find(page, '[type=password]', 'type') == 'password' and [one[1] for one in page.js('world.rest.log')] == ['issues'], 'after Disconnect nothing more is asked')
        check(len(page.js('world.cards()')) == 5, 'the issue that was on its way still gets its card')
    return 'FigJam: a new issue'


def figjam_sync():
    board = [card('1:1', 'SHOP-1', -560, -250), card('1:2', 'SHOP-2', -560, -100), card('1:3', 'SHOP-3', -560, 50, width=400), card('1:4', 'HOTEL-1', -560, 200),
             card('1:5', 'SHOP-99', -120, -250), card('1:6', 'X-1', -120, -100, base=OTHER), card('1:7', 'SHOP-4', -120, 50, fixed=True)]
    with figjam('#go-sync', board) as page:
        page.js(edit('HOTEL-1', {'hidden': True}) + instead("path === 'issues/SHOP-99'", 403))
        page.click('Sync cards', wait=0.2)
        appears(page, '3 cards changed.', '#result')
        shows(page, 'Figma did not let 1 card change.', 'Show SHOP-4', 'Gone from YouTrack, or not visible to you. These cards stay', 'Show HOTEL-1', 'Show SHOP-99')
        check(node(page, '1:3')['box']['width'] == 400, 'a card keeps the width that people gave it')
        check(says(page, '1:3')[0] == 'SHOP-3 · Submitted' and all(says(page, id) == [''] for id in ('1:4', '1:5', '1:6')), 'cards of issues that are gone stay as they are')

        page.js('world.touched = {}; world.undo = 0;' + edit('SHOP-2', {'summary': 'Show the total before paying'}))
        page.click('Sync cards', wait=0.2)
        appears(page, '1 card changed. 2 cards are as they were.', '#result')
        touched = set(page.js('Object.keys(world.touched)'))
        check('1:2' in touched and not touched & {'1:1', '1:3', '1:4', '1:5', '1:6'}, ('only the changed card is touched', touched))
        check(says(page, '1:2')[1] == 'Show the total before paying' and page.js('world.undo') == 1, 'the card has the new summary')
        check(focus(page) == 'go-sync', 'the focus stays on the button')

        page.js("world.type('1:3', 'Oops')")
        page.click('Sync cards', wait=0.4)
        check(says(page, '1:3')[1] == 'Choose a delivery time slot', 'a card that somebody typed on is repaired')
        links = lambda id: [(line['first']['link'] or {}).get('value') for line in node(page, id)['lines']]
        for words, address in (('SHOP-3', 'https://evil.example/issue/SHOP-3'), ('SHOP-3', None), ('Choose a delivery', 'https://evil.example')):
            page.js(f"world.relink('1:3', {json.dumps(words)}, {json.dumps(address)})")
            page.click('Sync cards', wait=0.4)
            check(links('1:3') == [YT + '/issue/SHOP-3', None, None], ('and so is a link that somebody changed', words, address, links('1:3')))
        page.js('world.touched = {}; world.undo = 0')
        page.click('Sync cards', wait=0.4)
        shows(page, '3 cards are as they were.')
        check(page.js('world.touched') == {} and page.js('world.undo') == 0, ('nothing is touched', page.js('world.touched')))

        for id, one in (('1:7', 'SHOP-4'), ('1:5', 'SHOP-99')):
            page.click('Show ' + one, wait=0.4)
            check(page.js('world.selected()') == [id] and page.js('world.shown.slice(-1)[0]') == [id] and page.js('world.zoom()') == 1, 'shows the card, not larger than it is')
            check(focus(page) == 'show-' + one and find(page, '#show-HOTEL-1') and 'Back to' not in find(page, '#app'), 'the list stays as it is')
        shot(page, 'figjam-sync')
        page.js(f"world.remove('1:4'); {F}.defaultView.dispatchEvent(new Event('focus'))")
        page.until(f"!{F}.getElementById('show-HOTEL-1')")

        # somebody changes an issue while the others are still being read
        page.js("""(() => {
          const { fetch } = world.rest;
          world.rest.fetch = async (address, init) => {
            if (address.includes('issues/SHOP-3')) await new Promise((resolve) => { setTimeout(resolve, 1600); });
            return fetch(address, init);
          };
        })()""")
        page.click('Sync cards', wait=0.3)
        page.js("world.select(['1:1'])")
        page.until(f"{F}.getElementById('field-177-46') && !{F}.getElementById('field-177-46').disabled")
        choose(page, 'State', 'Fixed')
        page.until("world.node('1:1').lines[0].text === 'SHOP-1 · Fixed'")
        page.click('‹ Back', wait=0.2)
        page.until(f"{F}.getElementById('go-sync').textContent === 'Sync cards'")
        time.sleep(0.2)
        check(says(page, '1:1')[0] == 'SHOP-1 · Fixed', ('the sync does not bring back what it has read before', says(page, '1:1')))

        page.js("world.goTo('0:2')")
        appears(page, 'No cards on this page')
        check(find(page, '#result', 'children.length') == 0, 'the result belongs to the other page')
        page.js("world.goTo('0:1'); world.select([])")
        page.js('world.rest.blocked = true')
        page.click('Sync cards', wait=0.2)
        appears(page, 'No answer from youtrack.example.com', '#result')
        page.js('world.rest.wait = 300')
        page.click('Sync cards', wait=0.1)
        page.js("world.goTo('0:2')")
        time.sleep(0.6)
        check(find(page, '#result', 'children.length') == 0, 'also when it comes later')
    # in a design file a card is a frame with texts
    with figjam('#go-sync', [card('1:1', 'SHOP-1')], editor='figma') as page:
        page.click('Sync cards', wait=0.4)
        page.js("world.relink('1:1', 'SHOP-1', 'https://evil.example/issue/SHOP-1')")
        page.click('Sync cards', wait=0.4)
        check(node(page, '1:1')['lines'][0]['first']['link']['value'] == YT + '/issue/SHOP-1', 'a link that somebody changed is repaired there, too')
        page.js('world.touched = {}')
        page.click('Sync cards', wait=0.4)
        shows(page, '1 card is as it was.')
        check(page.js('world.touched') == {}, 'and nothing is touched after that')
    return 'FigJam: sync cards'


def figjam_trouble():
    """Rights that are missing, an issue that is gone while it is open, a token that is taken back, Disconnect in the middle."""
    board = [card(f'1:{i}', f'SHOP-{i}', -560 + i % 3 * 340, i // 3 * 130 - 280, fixed=i == 3) for i in range(1, 12)]
    with figjam('.fields select', board, select='1:1') as page:
        page.until("world.node('1:1').lines.length === 3")
        # the first Refresh fails after the second one has worked
        page.js("""(() => {
          const { fetch } = world.rest;
          world.rest.fetch = async () => {
            world.rest.fetch = fetch;
            await new Promise((resolve) => { setTimeout(resolve, 400); });
            throw new TypeError('Failed to fetch');
          };
        })()""")
        page.click('Refresh', wait=0.1)
        page.click('Refresh', wait=0.6)
        check(find(page, '.view [role=alert]') is None, 'an old failure does not cover newer data')
        page.js("world.select(['1:3'])")
        appears(page, 'Figma did not let 1 card change. Delete it and add a new one.', '.say [role=alert]')
        page.js("world.select(['1:1'])")
        page.until(f"{F}.getElementById('field-177-46')")
        time.sleep(0.3)
        page.js(edit('SHOP-1', {'readonly': True}))
        choose(page, 'State', 'Fixed')
        appears(page, 'You cannot do this in YouTrack', '.view [role=alert]')
        check(says(page, '1:1')[0] == 'SHOP-1 · In Progress' and find(page, '#field-177-46', 'selectedOptions[0].textContent') == 'In Progress', 'nothing has changed')
        check(focus(page) == 'field-177-46', 'the focus stays on the field')
        page.js('world.rest.wait = 300')
        choose(page, 'State', 'Fixed')
        page.js("world.select(['1:2'])")
        appears(page, 'SHOP-1: You cannot do this in YouTrack', '.say [role=alert]')
        check(find(page, '.view .muted').endswith('SHOP-2'), 'the answer comes when another issue is open, and people hear about it')
        page.js("world.rest.wait = 20; world.select(['1:1']);" + edit('SHOP-1', {'hidden': True, 'readonly': False}))
        appears(page, 'This issue does not exist, or you cannot see it.', '.view [role=alert]')
        page.js(edit('SHOP-1', {'hidden': False}))
        page.click('css:.view > div > .button', wait=0.4)
        page.js(edit('SHOP-1', {'hidden': True}))
        page.click('Refresh', wait=0.2)
        appears(page, 'This issue does not exist, or you cannot see it.', '.view [role=alert]')
        check(says(page, '1:1')[0] == 'SHOP-1 · In Progress', 'the card stays as it was')
        page.click('css:.view > div > .button', wait=0.3)
        check(focus(page) == 'Refresh', 'the focus stays there to try again')

        # somebody moves an issue to another project, where it gets a new ID. YouTrack still knows the old one
        page.js("""(() => {
          const { answer, issues, projects } = world.rest;
          Object.assign(issues[1], { idReadable: 'HOTEL-9', project: projects[1] });
          world.rest.answer = (method, path, ...more) => answer(method, path.replace('issues/SHOP-2', 'issues/HOTEL-9'), ...more);
          world.select(['1:2']);
        })()""")
        page.until("world.node('1:2').data.id === 'HOTEL-9'")
        time.sleep(0.2)
        choose(page, 'State', 'Fixed')
        page.until("world.node('1:2').lines[0].text === 'HOTEL-9 · Fixed'")

        page.click('‹ Back', wait=0.2)
        page.js("world.touched = {}; world.rest.token = 'another-token'")
        page.click('Sync cards', wait=0.2)
        appears(page, 'YouTrack does not accept the token. Create a new one and connect again.', '#result')
        page.js("world.rest.token = 'good-token'; world.rest.wait = 700; world.rest.sent = 0")
        page.click('Sync cards', wait=0)
        page.until('world.rest.sent')
        page.click('Disconnect', wait=0)
        asked = page.js('world.rest.sent')
        time.sleep(1.8)
        after = page.js('[world.rest.sent, world.touched]')
        check(after == [asked, {}] and 0 < asked < 11, ('nothing more is asked with this token, and no card changes', asked, after))
        check(find(page, 'input', 'value') == YT, 'the first screen')
        page.js('world.rest.wait = 20; world.select([])')
        page.text('good-token')
        page.key('Enter')
        appears(page, '11 cards on this page')
        check(find(page, '#result', 'children.length') == 0 and find(page, '#go-sync') == 'Sync cards', 'and a new start')
    return 'FigJam: rights, a token and an issue that are gone'


def figjam_relaunch():
    """The two buttons that Figma shows for a selected card."""
    board = [card('1:1', 'SHOP-1', -500, -250), card('1:2', 'SHOP-2', -500, 0), card('1:3', 'SHOP-3', -500, 200)]
    with figjam('#result p', board, command='sync', select='1:1,1:2') as page:
        shows(page, '2 cards changed.')
        check(says(page, '1:3') == [''], 'syncs only what is selected')
    with figjam('.fields select', board, command='open', select='1:3', slow='200') as page:
        check(find(page, 'h1') == 'Choose a delivery time slot', 'shows the issue')
        page.click('SHOP-3', wait=0.4)
        check(page.js('world.opened') == [YT + '/issue/SHOP-3'], page.js('world.opened'))
    with figjam('[type=password]', [card('1:1', 'SHOP-99')], connected=False, command='sync', select='1:1') as page:
        page.key('Tab')
        page.text('good-token')
        page.key('Enter')
        # it was asked for before the person had to connect
        appears(page, 'This card stays as it is:Show SHOP-99', '#result')
        page.js(f"world.remove('1:1'); {F}.defaultView.dispatchEvent(new Event('focus'))")
        appears(page, 'No cards on this page')
        check(find(page, '#result', 'children.length') == 0, 'no empty box is left')
    return 'FigJam: buttons of a selected card'


BLACK = [{'type': 'SOLID', 'color': {'r': 0, 'g': 0, 'b': 0}}]
# a pasted text can begin with a sign that nobody sees
BASKET = '\u200b\nShow the basket'


def figjam_notes():
    """Sticky notes, a shape and a section become issues. The second one fails at first."""
    board = [sticky('1:1', 'Shoppers forget their address\nKeep it for the next time', -590, -280), sticky('1:2', 'Pay later', -310, -280), sticky('1:3', ' \n ', -30, -280),
             {'type': 'SHAPE_WITH_TEXT', 'id': '1:4', 'text': 'Gift', 'x': -590, 'y': 20, 'width': 300, 'height': 120, 'strokes': BLACK},
             {'type': 'SECTION', 'id': '2:1', 'name': 'Ideas', 'x': -250, 'y': 0, 'width': 300, 'height': 290, 'layers': [sticky('2:2', BASKET, 30, 35)]},
             {'type': 'CONNECTOR', 'id': '3:1', 'from': '1:1', 'to': '1:2'}, {'type': 'CONNECTOR', 'id': '3:2', 'from': '1:4', 'to': '1:1', 'line': 'STRAIGHT'},
             {'type': 'STAMP', 'id': '4:1', 'on': '1:1', 'x': -390, 'y': -90}]
    with figjam('#go-turn', board, select='2:1,1:4,1:3,1:2,1:1') as page:
        shows(page, '5 notes selected', '1 empty note is left out.')
        shot(page, 'figjam-notes')
        page.js(instead("method === 'POST' && path === 'issues' && body.summary === 'Pay later'", 500))
        page.js("document.querySelector('iframe').contentWindow.focus()")
        page.key('Tab')
        check(find(page, '#go-turn') == 'Turn 4 notes into issues' and focus(page) == 'go-turn', 'the first button is the main one')
        page.js("world.type('1:4', 'Gift cards')")
        page.key('Enter', wait=0.5)
        names = page.js(f"[...{F}.querySelectorAll('.names li')].map((li) => li.textContent)")
        check(names == ['Shoppers forget their address', 'Pay later', 'Gift cards', 'Show the basket'], ('in the order of the board, with the words of now', names))
        choose(page, 'Project', 'Juniper Shop (SHOP)')
        time.sleep(0.3)
        shot(page, 'figjam-create')
        page.click('Create 4 issues', wait=0.2)
        appears(page, 'YouTrack had a problem', '[role=alert]')
        shows(page, 'Created so far: 1.')
        check(focus(page) == 'Create 3 issues', 'the focus stays, to try again')
        [first] = page.js('world.cards()')
        made, stamp = node(page, first), node(page, '4:1')
        check(made['place'] == {'x': -590, 'y': -280} and made['box']['width'] == 240 and page.js("world.children('0:1')")[0] == first, ('the card is where the note was', made))
        check(node(page, '1:1') is None and says(page, '1:2') == ['Pay later'] and says(page, '2:2') == BASKET.split('\n'), 'the other notes are as they were')
        check(node(page, '3:1')['connectorStart'] == {'endpointNodeId': first, 'magnet': 'RIGHT'}, 'the arrow starts at the card')
        check(node(page, '3:2')['connectorEnd'] == {'endpointNodeId': first, 'magnet': 'CENTER'}, 'the straight arrow ends at the card')
        check(stamp['on'] == first and stamp['box']['y'] + 20 == made['box']['y'] + made['box']['height'], ('the stamp is on the card', stamp['box'], made['box']))
        shot(page, 'figjam-create-failed')

        # somebody gives the file a name while the plugin is open
        page.js(NORMAL + "world.rest.wait = 150; world.name = 'Ideas'")
        page.js(f"[1, 2].forEach(() => {F}.querySelector('.stick button').click())")
        choose(page, 'Project', 'Grand Antalya (HOTEL)')
        appears(page, '4 issues created.', '[role=status]')
        shows(page, '1 note selected', 'Write something on a note')
        issues = page.js("world.rest.issues.slice(5).map((i) => [i.idReadable, i.summary, i.description, i.designs])")
        check([i[0] for i in issues] == ['SHOP-11', 'SHOP-12', 'SHOP-13', 'SHOP-14'], ('all of them in the project that was chosen at the start', issues))
        check([i[1] for i in issues] == names and [i[2] for i in issues] == ['Shoppers forget their address\nKeep it for the next time', '', '', BASKET], issues)
        check([i[3] for i in issues] == [[id] for id in sorted(page.js('world.cards()'))], ('each issue is linked to its card', issues))
        link = page.js("world.rest.log.find((one) => one[1].endsWith('designs/link'))[3]")
        url = f"https://www.figma.com/board/{KEY}/Sprint-planning?node-id={first.replace(':', '-')}"
        check(link == {'source': 'figma', 'designs': [{'url': url, 'names': {'title': 'Sprint planning', 'file': 'Sprint planning'}}]}, link)
        last = page.js("world.rest.log.filter((one) => one[1].endsWith('designs/link')).slice(-1)[0][3].designs[0]")
        check('/Ideas?node-id=' in last['url'] and last['names']['title'] == 'Ideas', ('the name that the file has now', last))
        [inside] = page.js("world.children('2:1')")
        check(node(page, inside)['data']['id'] == issues[3][0] and node(page, inside)['place'] == {'x': 30, 'y': 35}, 'the card is in the section')
        check(says(page, '1:3') == [' ', ' '] and page.js('world.undo') == 4, 'the empty note stays, and each new issue is one step to undo')
        check(sorted(page.js('world.selected()')) == sorted(['1:3', '2:1', *(id for id in page.js('world.cards()') if id != inside)]), 'the cards are selected in the place of their notes')
        shot(page, 'figjam-turned')
    return 'FigJam: notes become issues'


def figjam_notes_design():
    """Texts of a design file. Back while the issues are made stops after the one that is on its way."""
    board = [text('1:1', 'Pay with points', -400, -200), text('1:2', 'Pay later', -400, 0),
             {'type': 'FRAME', 'id': '1:3', 'x': -400, 'y': 100, 'width': 200, 'height': 80, 'layers': [text('1:4', 'Sign in', 8, 8)]}]
    with figjam('#go-turn', board, select='1:1,1:2,1:4', editor='figma', file='Ödeme / akışı? #2') as page:
        # a text in a frame belongs to a design
        shows(page, '2 notes selected')
        page.js('world.rest.detached = true')
        page.click('Turn 2 notes', wait=0.5)
        page.js('world.rest.wait = 500')
        page.click('Create 2 issues', wait=0.1)
        page.click('‹ Back', wait=0.1)
        appears(page, '1 issue created.', '[role=status]')
        time.sleep(1.2)
        check(page.js('world.rest.issues.slice(5).map((i) => i.summary)') == ['Pay with points'], 'the other one is not made')
        [id] = page.js('world.cards()')
        made = node(page, id)
        check(made['type'] == 'FRAME' and made['place'] == {'x': -400, 'y': -200} and says(page, '1:2') == ['Pay later'], 'one card, and one note as it was')
        link = page.js("world.rest.log.find((one) => one[1].endsWith('designs/link'))[3].designs[0].url")
        check(link == f"https://www.figma.com/design/{KEY}/{quote('Ödeme-/-akışı?-#2', safe='')}?node-id={id.replace(':', '-')}", link)
        check(focus(page) == 'go-turn' and find(page, '#go-turn') == 'Turn 1 note into an issue', 'the other note is still selected')

        page.js('world.rest.wait = 20; world.rest.detached = false;' + instead("path.endsWith('designs/link')", 500))
        page.click('Turn 1 note', wait=0.5)
        check(page.js(f"{F}.activeElement.value") == 'Pay later', 'a single one can be changed before')
        page.text(' with a bill')
        page.js("world.select(['1:3'])")
        time.sleep(0.3)
        check(page.js(f"{F}.activeElement.value") == 'Pay later with a bill', 'the form stays open whatever is selected')
        page.key('Enter')
        appears(page, 'Created, but YouTrack did not link HOTEL-12 to this file.', '[role=alert]')
        check(page.js('world.rest.issues.slice(-1)[0].summary') == 'Pay later with a bill' and page.js('world.cards().length') == 2, 'the issue and its card')
        check(page.js('world.selected()') == ['1:3'], 'the selection of the person stays')
    return 'Figma design: texts become issues'


def figjam_project():
    lines = 'world.node(world.cards()[0]).lines.map((line) => line.text)'
    with figjam('#go-pick') as page:
        # YouTrack needs a moment to count, and the person goes back
        page.click('Project card', wait=0.4)
        page.js('world.rest.wait = 300')
        page.click('Add 1 card', wait=0.1)
        page.click('‹ Back', wait=0.1)
        time.sleep(1.4)
        check(page.js('world.cards()') == [] and focus(page) == 'go-pick', 'then no card is made')
        page.js('world.rest.wait = 20')
        page.click('Project card', wait=0.3)
        names = page.js(f"[...{F}.querySelectorAll('#project option')].map((o) => o.textContent)")
        check(focus(page) == 'project' and names == ['Grand Antalya (HOTEL)', 'Juniper Shop (SHOP)'], ('projects that are not archived', names))
        choose(page, 'Project', 'Juniper Shop (SHOP)')
        shot(page, 'figjam-pick')
        page.click('Add 1 card', wait=0.2)
        appears(page, '3 unresolved issues', '.number')
        check(page.js(lines) == ['SHOP · Project', 'Juniper Shop', '3 unresolved issues'], page.js(lines))
        check(page.js('world.shown') == [], 'the view stays, because the card is in it')
        made = node(page, page.js('world.cards()')[0])
        check(made['lines'][0]['first']['link']['value'] == YT + '/projects/SHOP' and made['relaunch'] == {'sync': ''} and made['data']['kind'] == 'project', made)
        page.js("world.rest.add('SHOP-30', 'One more'); world.rest.log = []")
        page.js(f"[1, 2].forEach(() => {F}.querySelector('.actions button').click())")
        appears(page, '4 unresolved issues', '.number')
        check(len([one for one in page.js('world.rest.log') if one[1] == 'admin/projects']) == 1, 'two clicks ask once')
        check(page.js(lines)[2] == '4 unresolved issues' and find(page, '.say') == '', 'the card has the new number')
        shot(page, 'figjam-project')
        page.click('Open in YouTrack', wait=0.3)
        check(page.js('world.opened') == [YT + '/projects/SHOP'], page.js('world.opened'))

        page.js('world.touched = {};' + instead("path === 'issuesGetter/count'", 200, '{ count: -1 }'))
        page.click('Sync card', wait=0.2)
        appears(page, 'YouTrack is still counting', '.number')
        page.js('world.rest.projects[0].archived = true;' + NORMAL)
        page.click('Sync card', wait=0.2)
        appears(page, 'This project does not exist', '[role=alert]')
        check(page.js('world.touched') == {}, 'the card keeps what it said')
    return 'FigJam: project card'


def figjam_foreign():
    """Everybody who can edit the file can write anything into it."""
    mine = {'base': YT, 'id': 'SHOP-1', 'kind': 'issue'}
    bases = [5, 'javascript:alert(1)', YT + '/', 'https://maya@youtrack.example.com', OTHER + 'x' * 2000]
    # half an emoji cannot be a part of an address, and YouTrack refuses very long ones
    ids = ['../../users/me', 'SHOP-1?x=1', '', None, '\ud800-1', 'S' * 300 + '-1', 'SHOP-' + '9' * 300]
    # the window shows IDs, so there must be no sentence in them, and nothing that turns the text around
    ids += ['Sign\u2800in\u2800again\u2800at\u2800evil.example-1', 'SHOP\u202e-1']
    broken = ['not json', 'null', '[]', {**mine, 'kind': 'other'}, *({**mine, 'id': one, 'kind': 'project'} for one in ('../users', '\ud800', None))]
    broken += [{**mine, 'base': one} for one in bases] + [{**mine, 'id': one} for one in ids]
    board = [{'type': 'CARD', 'id': f'5:{i}', 'x': -560, 'y': 40 * i - 300, 'card': one} for i, one in enumerate(broken)]
    board += [card('1:1', 'SHOP-1', -200, -250), card('1:2', 'constructor', -200, -100, kind='project'),
              card('1:3', 'SHOP-1', -200, 50, base=YT + '.evil.example'), card('1:4', 'SHOP-2', -200, 200, base='http://youtrack.example.com'), card('1:5', 'odd%-1', 200, -250)]
    with figjam('#go-sync', board) as page:
        shows(page, '5 cards on this page', '2 cards belong to another YouTrack', 'youtrack.example.com.evil.example, http://youtrack.example.com')
        # one ID that YouTrack refuses must not stop the others
        page.js(instead("path.length > 200 || path.includes('%25')", 'path.length > 200 ? 414 : 400'))
        page.click('Sync cards', wait=0.2)
        appears(page, '1 card changed.', '#result')
        shows(page, 'Show constructor', 'Show odd%-1')
        check(says(page, '1:1')[0] == 'SHOP-1 · In Progress', 'the good card is drawn')
        check(all(says(page, one['id']) == [''] for one in board if one['id'] != '1:1'), 'nothing else is drawn')
        for id in ['1:3', *(one['id'] for one in board[3:12:4])]:
            page.js(f"world.select(['{id}'])")
            time.sleep(0.3)
            check(find(page, '#go-find'), 'no issue is shown for ' + id)
        asked = {one[1] for one in page.js('world.rest.log')}
        check(asked == {'issues/SHOP-1', 'issues/odd%25-1', 'admin/projects'}, asked)
        # a page in another frame of this window
        page.js(f"""(() => {{
          const other = {F}.body.appendChild({F}.createElement('iframe'));
          other.contentWindow.eval("parent.postMessage({{ pluginMessage: {{ type: 'board', name: 'x', page: '0:1', cards: [], selected: [], notes: [] }} }}, '*')");
        }})()""")
        time.sleep(0.3)
        shows(page, '5 cards on this page')
    # not connected: only an address that Figma can use is offered
    odd = json.dumps({'account': {**ACCOUNT, 'base': 'http://youtrack.example.com/#'}})
    with figjam('[type=password]', [card('1:4', 'SHOP-2', base='http://youtrack.example.com'), *board[:14]], connected=False, own=odd) as page:
        check(find(page, 'input', 'value') == '' and page.js(f"{F}.activeElement.type") == 'text', 'offers nothing')
        check('comes from the cards' not in find(page, '#app'), 'and says nothing about it')
    return 'FigJam: what others have written into the file'


def figjam_meanwhile():
    """What happens to a note while its issue is made, and a card that Figma refuses in the middle."""
    with figjam('#go-turn', [sticky('1:1', 'Pay later', -400, -200), sticky('1:2', 'Pay less', -100, -200)], select='1:1') as page:
        page.js("world.refuse = 'strokes'")
        page.click('Project card', wait=0.4)
        page.click('Add 1 card', wait=0.2)
        appears(page, 'Figma did not allow this change', '.say [role=alert]')
        check(page.js("world.children('0:1')") == ['1:1', '1:2'], 'nothing half done is on the page')
        page.js("world.refuse = ''")
        page.click('‹ Back', wait=0.2)
        page.click('Turn 1 note', wait=0.4)
        # somebody else takes the note away
        page.js("world.remove('1:1')")
        page.click('Create issue', wait=0.2)
        appears(page, '1 issue created.', '[role=status]')
        [id] = page.js('world.cards()')
        check(says(page, id)[1] == 'Pay later', 'the new issue has a card all the same')
        page.js("world.select(['1:2'])")
        page.click('Turn 1 note', wait=0.4)
        # or writes something else on it
        page.js("world.type('1:2', 'Pay less in winter')")
        page.click('Create issue', wait=0.2)
        appears(page, '1 issue created.', '[role=status]')
        check(len(page.js('world.cards()')) == 2 and node(page, '1:2') and says(page, '1:2') == ['Pay less in winter'], 'new words on a note are not lost')
    return 'FigJam: notes that somebody else changes'


def figjam_refused():
    """Figma refuses: a file that the person cannot change, and a storage that does not work."""
    with figjam('#go-turn', [sticky('1:1', 'Pay later', -400, -200), sticky('1:2', 'Pay with points', -100, -200)], select='1:1,1:2', readonly='1') as page:
        page.click('Turn 2 notes', wait=0.4)
        page.click('Create 2 issues', wait=0.2)
        appears(page, 'HOTEL-11 was created, but Figma did not allow a card', '.say [role=alert]')
        time.sleep(0.3)
        check(page.js('world.rest.issues.length') == 6 and says(page, '1:1') == ['Pay later'], 'then no more issues are made, and the notes are still there')
        page.click('Project card', wait=0.4)
        page.click('Add 1 card', wait=0.2)
        appears(page, 'Figma did not allow this change', '.say [role=alert]')
        check(focus(page) == 'Add 1 card' and page.js("world.children('0:1')") == ['1:1', '1:2'], 'nothing is on the page')
        page.click('‹ Back', wait=0.2)
        page.click('Turn 2 notes', wait=0.4)
        page.js('world.rest.wait = 400')
        page.click('Create 2 issues', wait=0.1)
        page.click('Disconnect', wait=0.1)
        page.text('good')
        time.sleep(0.6)
        check(page.js(f"{F}.activeElement.value") == 'good', 'what comes later does not disturb')
    with figjam('[type=password]', connected=False, nostorage='1') as page:
        page.text(YT)
        page.key('Tab')
        page.text('good-token')
        page.key('Enter')
        appears(page, 'Maya Patel', 'footer')
        page.click('Disconnect', wait=0.2)
        appears(page, 'could not delete your token', '.say [role=alert]')
        check(find(page, '#go-find'), 'the plugin does not say that the token is gone')
    return 'FigJam: Figma refuses'


# what sticks out of a window of 240 pixels
WIDE = f"""[...{F}.querySelectorAll('body *')].filter((el) => el.getClientRects().length).map((el) => [el, el.getBoundingClientRect()])
  .filter(([el, box]) => box.right > 240.5 || box.left < -0.5).map(([el]) => el.outerHTML.slice(0, 80))"""


def figjam_narrow():
    """Turkish, dark, a window of 240 pixels, and a public plugin, which does not know the key of the file."""
    long = 'https://youtrack.a-company-with-a-long-name.example.com/youtrack'
    board = [card('1:1', 'SHOP-1', -700, -400), card('1:2', 'SHOP-99', -700, -250), card('1:3', 'X-1', -700, -100, base=long), card('1:4', 'SHOP', -700, 50, kind='project'),
             text('2:1', 'Müşteriler adreslerini unutuyor', -300, -400), text('2:2', 'Sonra öde', -300, -200), text('2:3', ' ', -300, 0)]

    with figjam('[type=password]', board, connected=False, size=(1000, 900), editor='figma', lang='tr-TR', dark='1', width='240', key='') as page:
        def fits(screen, picture=True):
            time.sleep(0.2)
            check(page.js(WIDE) == [] and find(page, 'html', 'scrollWidth') <= 240, (screen, page.js(WIDE)))
            if picture:
                # the whole screen, not only what fits into the window
                page.js("document.querySelector('iframe').style.height = '820px'")
                shot(page, 'figjam-narrow-' + screen)
                page.js("document.querySelector('iframe').style.height = '560px'")

        shows(page, 'Yalnız sizin')
        check(find(page, 'html', 'lang') == 'tr', 'the language of the page')
        page.click('Bağlan', wait=0.2)
        fits('connect')
        page.text('good-token')
        page.key('Enter', wait=0.4)
        page.js("world.select(['2:1', '2:2', '2:3'])")
        appears(page, '3 not seçili')
        page.click('Kartları eşitle', wait=0.2)
        appears(page, 'SHOP-99 kartını göster', '#result')
        shows(page, '1 boş not atlanır.', '2 kart değişti.')
        check(says(page, '1:4')[0] == 'SHOP · Proje', says(page, '1:4'))
        fits('main')
        page.click('2 notu kayda dönüştür', wait=0.4)
        check(find(page, 'select', 'selectedOptions[0].textContent') == 'Juniper Shop (SHOP)', 'the project of the cards')
        fits('create')
        page.click('2 kayıt oluştur', wait=0.2)
        appears(page, '2 kayıt oluşturuldu.', '[role=status]')
        check(not page.js("world.rest.log.some((one) => one[1].endsWith('designs/link'))"), 'without the key of the file there is no link')
        page.click('Kayıt ekle', wait=0.2)
        page.click('Tümünü seç', wait=0.2)
        fits('find')
        page.click('‹ Geri', wait=0.2)
        page.click('Proje kartı', wait=0.2)
        fits('pick', False)
        page.click('‹ Geri', wait=0.2)
        page.js("world.select(['1:1'])")
        page.until(f"{F}.getElementById('comment')")
        fits('issue')
        page.js("world.select(['1:4'])")
        appears(page, 'çözülmemiş', '.number')
        fits('project', False)
    return 'FigJam: Turkish, dark, 240 pixels'

def figjam_restricted():
    """Everybody who can edit the file can put the ID of any issue on a card. The window reads it with the token of the person."""
    limited = {'visibility': {'$type': 'LimitedVisibility'}}
    board = [card('1:1', 'SHOP-1', -500, -200), card('1:2', 'SHOP-2', -500, 0), card('1:9', 'SHOP-7', -500, 200)]
    with figjam('#go-sync', board) as page:
        page.js(f"world.rest.add('SHOP-7', 'Merger with ACME', {json.dumps(limited)})")
        page.click('Sync cards', wait=0.2)
        appears(page, '3 cards changed.', '#result')
        check(says(page, '1:9') == ['SHOP-7'], ('a restricted issue is only its ID', says(page, '1:9')))
        check(says(page, '1:2')[1] == 'Show the order summary before paying', 'the others are complete')
        page.js(edit('SHOP-2', {**limited, 'summary': 'Refund the customers of ACME'}))
        page.click('Sync cards', wait=0.4)
        check(says(page, '1:2') == ['SHOP-2'], ('also when it was restricted later', says(page, '1:2')))
    with figjam('#go-sync', board) as page:
        page.js(f"world.rest.add('SHOP-7', 'Merger with ACME', {json.dumps(limited)}); world.select(['1:9'])")
        appears(page, 'Merger with ACME', 'h1')
        page.until("world.node('1:9').data.drawn !== ''")
        check(says(page, '1:9') == ['SHOP-7'] and 'ACME' not in page.js('world.file()'), ('only the person sees it, in the window', says(page, '1:9')))
    return 'FigJam: restricted issues'


PARTS = (figjam_restricted, figjam_connect, figjam_add, figjam_many, figjam_look, figjam_look_design, figjam_change, figjam_comment, figjam_keys, figjam_new, figjam_sync,
         figjam_trouble, figjam_relaunch, figjam_notes, figjam_notes_design, figjam_project, figjam_foreign, figjam_meanwhile, figjam_refused, figjam_narrow)
