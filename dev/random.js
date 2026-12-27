/*
 * Copyright 2026 Codeo
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
/**
 * Random days in a project. For eight hours people link, remove and open designs, they rename, move, restrict, resolve and delete issues,
 * files change in Figma or go away for a while, and Figma has trouble of every kind. Every request takes its time, so scripts overlap.
 * A quiet day later everything has to be right. The same number gives the same day, so that a mistake can be found again:
 * test.html?day=7&days=1&trace writes down what happened, in window.history_.
 *
 * On YouTrack Server 2025.3 the last one of two scripts wins that work in the same issue at the same moment, and so the ID of a new entry in
 * Figma can get lost. The next check finds the entry, but not when the issue has moved before that. Then the old entry stays, as on day 231.
 */
import { MINUTE } from './world.js';

const SHOP = 'ShopAppKey0000000000001';
const SITE = 'WebsiteKey00000000000002';
const HOUR = 60 * MINUTE;
const LIMITED = /^\/v1\/(images\/|files\/\w+$|files\/\w+\/nodes$)/;
const fieldOf = (issue) => (issue.fields['Design status'] || { name: '' }).name;

/** YouTrack at work: the scheduled rules, their async functions, and what happens at a time of its own. */
function clockwork(w, start, random, isOld) {
  const wait = () => 200 + random() * 600;
  const { work, runNow, rules } = w.engine;
  w.turns = true;
  w.pace = { run: 150, answer: wait };
  // the tests wait for answers, here they come at their times
  w.flush = () => {};
  const at = (time, act) => { w.steps = w.steps.concat(Object.assign(() => act(), { at: time, rule: null, call: 'event', key: '' })); };
  const until = (end) => {
    work(end);
    w.ahead += Math.max(end - w.now(), 0);
  };
  if (isOld) {
    // the package for 2025.3 waits for the answers, and others go on in the meantime
    const { request } = w.figma;
    w.figma.request = (...all) => {
      const end = w.now() + wait();
      w.interrupt(() => until(end));
      return request(...all);
    };
  }
  until(start);
  rules.forEach((rule) => {
    let isAtWork = false;
    const run = (minute) => at(start + minute * MINUTE + Number(rule.cron.split(' ')[0]) * 1000 + random() * 1500, () => {
      run(minute + 1);
      // YouTrack never runs a rule twice at the same time
      if (isAtWork) return;
      isAtWork = true;
      try { runNow(rule); } finally { isAtWork = false; }
    });
    run(1);
  });
  /** Now and then, on average after so many minutes. */
  const often = (mean, act) => {
    const again = () => at(w.now() - Math.log(1 - random()) * mean * MINUTE, () => { again(); act(); });
    again();
  };
  return { at, often, minutes: (n) => until(w.now() + n * MINUTE), minute: () => Math.round((w.now() - start) / MINUTE) };
}

/** Figma allows 15 of some requests in a minute, and it has trouble until trouble.until. */
function withTrouble(w, trouble, random, isOld) {
  const { request } = w.figma;
  let taken = [];
  const tooMany = { code: 429, body: { err: 'Rate limit exceeded' }, headers: [{ name: 'Retry-After', value: '60' }] };
  w.figma.request = (method, path, ...more) => {
    const is = (kind) => trouble.kind === kind && w.now() < trouble.until;
    if (is('offline')) throw new Error('Connect to api.figma.com:443 failed: Connection refused');
    if (is('late')) {
      if (isOld) w.ahead += 15000;
      throw new Error('Read timed out');
    }
    if (is('broken') && random() < 0.5) return { code: 503, body: { status: 503, err: 'x' } };
    if (LIMITED.test(path)) {
      taken = taken.filter((time) => w.now() - time < MINUTE);
      if (is('limit') || taken.length >= 15) return tooMany;
      taken.push(w.now());
    }
    const answer = request(method, path, ...more);
    // Figma has done it, but its answer never arrives
    if ((is('lost') && method !== 'GET' && random() < 0.7) || (is('some') && random() < 0.3)) throw new Error('Read timed out');
    return answer;
  };
}

const findNode = (node, id) => (node.id === id ? node : (node.children || []).reduce((found, child) => found || findNode(child, id), null));

/** What Figma says about a frame: its own status, or the one of the section around it. undefined: there is no such frame. */
function statusIn(node, id, outer) {
  const own = (node.devStatus && node.devStatus.type) || outer;
  if (node.id === id) return { READY_FOR_DEV: 'ready', COMPLETED: 'completed' }[own] || '';
  return (node.children || []).reduce((found, child) => (found === undefined ? statusIn(child, id, own) : found), undefined);
}

/** What is not right in the end. */
function mistakes(w, issues) {
  const wrong = [];
  const wanted = [];
  issues.forEach((issue) => {
    const store = w.designs(issue);
    const say = (text) => wrong.push(issue.id + ' ' + text);
    store.items.forEach((item) => {
      const name = item.key + ' ' + item.node;
      const real = item.node ? w.figma.files[item.key].pages.reduce((found, page) => (found === undefined ? statusIn(page, item.node, '') : found), undefined) : '';
      if (item.err || item.status !== real) say(name + ': status ' + (item.err || item.status || 'none') + ' instead of ' + (real || 'none'));
      if (!item.checked) say(name + ': never checked');
      if (!item.thumb) say(name + ': no preview');
      const entry = [item.main, item.node || '0:0', issue.url, '[' + issue.id + ']' + (issue.permittedGroup ? '' : ' ' + issue.summary)].join(' | ');
      if (!wanted.includes(entry)) wanted.push(entry);
    });
    const field = { ready: 'Ready for dev', completed: 'Completed', linked: 'Linked', '': '' }[w.core.overall(store)];
    if (fieldOf(issue) !== field) say('field "' + fieldOf(issue) + '" instead of "' + field + '"');
    if (store.busy) say('still being checked');
    if (store.left.length) say('entries that have to go: ' + JSON.stringify(store.left));
    if (store.events.length) say('news for the automation: ' + store.events.map((event) => event.type));
    if ((issue.extensionProperties.fdLinked === 'yes') !== store.items.length > 0) say('fdLinked is ' + issue.extensionProperties.fdLinked);
  });
  const there = w.figma.dev.map((d) => [d.file_key, d.node_id, d.url, d.name].join(' | '));
  there.filter((entry) => !wanted.includes(entry)).forEach((entry) => wrong.push('too much in Figma: ' + entry));
  wanted.filter((entry) => !there.includes(entry)).forEach((entry) => wrong.push('missing in Figma: ' + entry));
  return wrong;
}

/** seed: the number of the day. say: gets what happens, with the minute. Returns what is wrong in the end. */
export function randomDay(w, seed, isOld, say) {
  let state = (seed * 48271) % 2147483647;
  const random = () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
  const pick = (list) => list[Math.floor(random() * list.length)];
  // how long the computer needs must not change the day, and the time of the day decides which files have their turn
  const start = Date.UTC(2027, 0, 1 + (seed % 28), seed % 24);
  Object.assign(w, { clock: start - MINUTE, ahead: 0 });
  const trouble = { kind: '', until: 0 };
  withTrouble(w, trouble, random, isOld);
  const life = clockwork(w, start, random, isOld);
  const tell = (...what) => say(life.minute() + ' ' + what.join(' '));

  const frames = { [SHOP]: ['5:3', '5:4', '7:1', '7:2', '7:3', '9:1', ''], [SITE]: ['1:2', '1:3'] };
  for (let n = 0; n < 4; n++) {
    const key = 'OtherFileKey0000000000' + n;
    frames[key] = ['1:1'];
    w.figma.files[key] = { name: 'File ' + n, version: '1', touched: new Date(w.now() - 24 * HOUR).toISOString(), by: 'Maya', hue: 40 * n,
      pages: [{ id: '0:1', name: 'Page', type: 'CANVAS', children: [{ id: '1:1', name: 'Frame', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 390, height: 844 } }] }] };
  }
  const keys = Object.keys(frames);
  const away = {};
  const design = () => {
    const key = pick(keys);
    const node = pick(frames[key]);
    return { key, node, url: 'https://www.figma.com/design/' + key + '/x' + (node && '?node-id=' + node.replace(':', '-')) };
  };

  const issues = [];
  let serial = 0;
  const create = () => {
    serial += 1;
    issues.push(w.addIssue('A-' + serial, 'Summary ' + serial));
  };
  for (let n = 3 + Math.floor(random() * 6); n > 0; n--) create();
  const ask = (issue, path, body) => {
    if (!issues.includes(issue)) return;
    try {
      const answer = w.request(issue, 'backend/designs/' + path, { method: 'POST', body });
      // the panel asks for the check with a request of its own in the package for 2025.3
      if (answer.since === 1) life.at(w.now() + 500, () => ask(issue, 'refresh', { since: 1 }));
    } catch (e) {
      if (!e.data) throw e;
    }
  };
  const removed = [];
  const act = {
    link: () => {
      const [issue, { url }] = [pick(issues), design()];
      tell('link', issue.id, url);
      ask(issue, 'link', { url, source: random() < 0.3 ? 'figma' : undefined });
    },
    write: () => {
      const [issue, one, two] = [pick(issues), design(), design()];
      tell('comment in', issue.id, one.url, two.url);
      w.changed(issue, { comments: w.comment(one.url + ' ' + two.url) });
    },
    unlink: () => {
      const issue = pick(issues);
      const item = pick(w.designs(issue).items);
      if (!item) return;
      tell('unlink', issue.id, item.url, item.dev);
      removed.push([issue, item.url]);
      ask(issue, 'unlink', { id: item.id });
    },
    relink: () => {
      const [issue, url] = removed.pop() || [];
      if (!issue) return;
      tell('link again', issue.id, url);
      ask(issue, 'link', { url });
    },
    swap: () => {
      act.unlink();
      life.at(w.now() + 1000 + random() * MINUTE, act.relink);
    },
    open: () => ask(pick(issues), 'refresh', {}),
    sync: () => ask(pick(issues), 'refresh', { force: true }),
    rename: () => {
      serial += 1;
      const issue = pick(issues);
      issue.summary = 'Summary ' + serial;
      tell('rename', issue.id, issue.summary);
    },
    restrict: () => {
      const issue = pick(issues);
      issue.permittedGroup = issue.permittedGroup ? null : { name: 'Board' };
      tell(issue.permittedGroup ? 'restrict' : 'show to all', issue.id);
    },
    resolve: () => {
      const issue = pick(issues);
      issue.isResolved = !issue.isResolved;
      tell(issue.isResolved ? 'resolve' : 'open again', issue.id);
    },
    move: () => {
      serial += 1;
      const issue = pick(issues);
      const id = 'M-' + serial;
      tell('move', issue.id, id);
      Object.assign(issue, { url: issue.url.replace(issue.id, id), id });
    },
    remove: () => {
      const issue = pick(issues);
      tell('delete', issue.id);
      issues.splice(issues.indexOf(issue), 1);
      w.remove(issue);
      create();
    },
    mark: () => {
      const { key, node } = design();
      const found = node && w.figma.files[key] && w.figma.files[key].pages.reduce((one, page) => one || findNode(page, node), null);
      if (found) found.devStatus = pick([undefined, { type: 'READY_FOR_DEV' }, { type: 'COMPLETED' }]);
    },
    edit: () => {
      const file = w.figma.files[pick(keys)];
      if (!file) return;
      Object.assign(file, { version: String(Number(file.version) + 1), touched: new Date(w.now()).toISOString() });
      file.pages[0].children[0].lastModified = file.touched;
    },
    hide: () => {
      const key = pick(keys);
      if (!w.figma.files[key]) return;
      tell('nobody can open', key);
      away[key] = w.figma.files[key];
      delete w.figma.files[key];
      life.at(w.now() + random() * 90 * MINUTE, () => {
        tell('there is again', key);
        w.figma.files[key] = away[key];
      });
    },
    trouble: () => {
      Object.assign(trouble, { kind: pick(['offline', 'late', 'limit', 'broken', 'lost', 'lost', 'some']), until: w.now() + random() * 40 * MINUTE });
      tell('trouble', trouble.kind, 'for', Math.round((trouble.until - w.now()) / MINUTE));
    },
    setting: () => {
      // see above: nor when the setting is switched off just then
      if (isOld) return;
      tell('no entries in Figma');
      w.settings.backlinks = false;
      life.at(w.now() + random() * HOUR, () => {
        tell('entries in Figma');
        w.settings.backlinks = true;
      });
    }
  };
  const often = { link: 16, write: 8, unlink: 10, relink: 4, swap: 6, open: 10, sync: 6, rename: 4, restrict: 4, resolve: 4, move: 2, remove: 4, mark: 12, edit: 10, hide: 2, trouble: 6, setting: 1 };
  const bag = Object.keys(often).reduce((all, name) => all.concat(Array(often[name]).fill(name)), []);
  let isNight = false;
  life.often(3, () => { if (!isNight) act[pick(bag)](); });
  life.minutes(8 * 60);
  isNight = true;
  trouble.until = 0;
  // files come back, and the setting is on again. After that a whole day, because files of resolved issues are checked once a day
  life.minutes(35 * 60);
  return mistakes(w, issues);
}
