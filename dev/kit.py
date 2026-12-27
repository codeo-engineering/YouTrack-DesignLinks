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

"""What all tests share: the development server, pages in a headless browser, pictures."""
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(1, os.path.dirname(HERE))
sys.dont_write_bytecode = True
from browser import Page  # noqa: E402
from server import make  # noqa: E402

OUT = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
server = make()
BASE = f'http://127.0.0.1:{server.server_port}/dev/'
F = "document.querySelector('iframe').contentDocument"


# another script of the app stores something for the first time at the same moment, so YouTrack refuses the next requests for this path, in
# the language of the person
CLASH = """(() => { const normal = world.request; window.clashes = %d; world.request = (...a) => { if (!a[1].endsWith('%s') || !window.clashes) return normal(...a);
    window.clashes -= 1; const why = 'PluggedStringAttribute ist nicht einmalig. Eine Entit\u00e4t mit den gleichen Eigenschaften ist schon vorhanden.';
    throw Object.assign(new Error('409 Conflict'), { status: 409, data: { error: 'invalid_properties', error_description: why } }); }; })()"""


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
