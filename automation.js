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
 * The automation of a project: rules such as "When a design is ready for development, set State to Open". Project admins make them in
 * the All designs tab.
 *
 * What happens to a design is noted in its issue, together with the rules that wait for it (record). The scheduled rule in
 * automation-rule.js does the work within a minute, as YouTrack's workflow account. So nothing depends on the permissions of the
 * person who linked a design or opened an issue, and a rule that fails spoils nobody's work. The custom field with the status is
 * written in the same way, by rules of the app itself (STATUS) that are not on the list of the admins.
 *
 * Kept in the project: fdRules, { v, rules: [Rule] }, and fdRuleLog, what each rule did last: { id: { at, issue, problem, failed } }.
 * failed: { at, issue, problem }, the last time before that it could not do what it should.
 *   Rule   { id, on, lang, when, only, do, … }
 *   when   linked, ready, completed, changed, changedReady (it was ready for development and still is) or pull, a pull request
 *   only   null, or { field, value }: the issue must have this value
 *   do     tag { tag, tagId }, field { field, value }, comment { text }, email { to, text }, slack { channel, text } or teams { text }
 *   tag    its name. tagId: the one that the rule was saved with, see bestTag
 *   to     name of a field with people, or '' for the reporter
 *   text   own words instead of the usual ones
 *   lang   language of the usual words: the one of the person who made the rule
 * Kept in the issue: events, pulls, go, tries and what, see figma-core.js. late: { ID of a rule: { n, at } }, a message without an answer: how
 * often it was sent, not counting that the service wanted no more messages, and when it is sent again. The automation writes only what
 * it has done (saveDone), so that it never undoes what people and checks do while a message is on its way.
 *
 * Messages to channels go out in one chain for each project, after the changes in all issues, see turns.js. On YouTrack Server 2025.3 the
 * script waits for the answers, so there each issue sends its own, in the run after its changes.
 */
const entities = require('@jetbrains/youtrack-scripting-api/entities');
const search = require('@jetbrains/youtrack-scripting-api/search');
const core = require('./figma-core');
const messages = require('./messages');
const field = require('./status-field');
const turns = require('./turns');
const web = require('./web');
const { findIssue, isBefore, isDown, issueOf, load, log, mark, save, saveDone, setDown, unique } = require('./common');

const WHEN = ['linked', 'ready', 'completed', 'changed', 'changedReady', 'pull'];
const MAX_RULES = 30;
const MAX_TEXT = 500;
const MAX_NAME = 200;
const MAX_TAG = 100;
const EVERYBODY = 'All Users';
const MAX_FIELDS = 60;
const MAX_VALUES = 300;
const MAX_PEOPLE = 20;
const MAX_PULLS = 20;
const MINUTE_MS = 60 * 1000;
// Figma may not have told yet what a new design is called. And people save a design many times while they work on it, so a change
// counts when they have stopped, or after two hours
const WAIT_MS = { linked: 2 * MINUTE_MS, changed: 15 * MINUTE_MS, changedReady: 15 * MINUTE_MS };
const LONGEST_MS = 120 * MINUTE_MS;
// the scheduled rule runs every minute. On a busy server it may come late, so an announced attempt counts a little longer, and the last one
// before the rule gives up even longer
const ATTEMPT_MS = 75 * 1000;
const ANNOUNCED_MS = 110 * 1000;
const LAST_MS = 170 * 1000;
const MAX_TRIES = 3;
// a message without an answer is sent again after these times, and then given up
const AGAIN_MS = [2 * MINUTE_MS, 10 * MINUTE_MS, 60 * MINUTE_MS, 240 * MINUTE_MS];
const MAX_SENT = AGAIN_MS.length + 1;
// Slack takes about one message a second for a channel. So this many issues send theirs in the same run, and a message that Slack does
// not want now goes out with a later one. Teams takes fewer, see turns.takeCard, and one project must not use up all of them
const MAX_TALKS = { slack: 10, teams: 4 };
const MAX_ISSUES = 50;
// in the Marketplace package the chain of a project begins in one of its issues and sends the messages of all of them. Another one is there in
// case that the first one is gone in the meantime
const MAX_HOMES = 2;
const LONGEST_REST_MS = 10 * MINUTE_MS;
// so long messages wait for a channel that takes no more of them now, or for a service that does not answer
const LONGEST_WAIT_MS = 24 * 60 * MINUTE_MS;
// the status for the custom field has changed: by people who link or remove a design, or in Figma. See core.addEvent for the two lists
const STATUS = ['field', 'status'].map((when) => ({ id: 'status', when: when, do: 'status', only: null }));
// YouTrack allows ten async steps in a row, and the first one of a chain sends nothing
const MAX_STEPS = 9;
const BEGIN = { name: 'beginTalks', run: (ctx) => beginTalks(ctx) };
const ON_ANSWER = { name: 'onMessageAnswer', run: (ctx) => onAnswer(ctx) };

const has = (list, value) => (list || []).indexOf(value) >= 0;

// ------------------------------------------------------------------ stored rules

function readRules(project) {
  const rules = core.parse(project.extensionProperties.fdRules).rules;
  return (Array.isArray(rules) ? rules : []).filter((rule) => rule && typeof rule.id === 'string' && isAction(rule.do) && has(WHEN, rule.when));
}

const readLog = (project) => core.parse(project.extensionProperties.fdRuleLog);

function writeRules(project, rules) {
  const seen = readLog(project);
  const kept = {};
  rules.forEach((rule) => { if (seen[rule.id]) kept[rule.id] = seen[rule.id]; });
  project.extensionProperties.fdRules = rules.length ? JSON.stringify({ v: 1, rules: rules }) : null;
  // not null: on YouTrack Server 2025.3 a run that waits for Slack at this moment could not save what it has sent
  if (project.extensionProperties.fdRuleLog) project.extensionProperties.fdRuleLog = JSON.stringify(kept);
}

/** A message should go out later, but nobody sends it: its issue is deleted, or in another project now. */
function isAway(project, { issue, problem }) {
  if (problem !== 'again') return false;
  const found = entities.Issue.findById(issue);
  return !found || found.project.key !== project.key;
}

/** What the rule did. A message that never arrived must not be forgotten because the next one did. */
function note(issue, rule, problem) {
  if (isOfApp(rule)) return;
  const seen = readLog(issue.project);
  const last = seen[rule.id] || {};
  const was = isAway(issue.project, last) ? 'away' : last.problem;
  const failed = /^(?:noAnswer|refused|away|slack|teams)/.test(was || '') ? { at: last.at, issue: last.issue, problem: was } : last.failed;
  seen[rule.id] = Object.assign({ at: Date.now(), issue: issue.id, problem: problem }, failed ? { failed: failed } : null);
  issue.project.extensionProperties.fdRuleLog = JSON.stringify(seen);
}

const activeRules = (project, type) => readRules(project).filter((rule) => rule.on && (!type || rule.when === type));

const isOfApp = (rule) => STATUS.indexOf(rule) >= 0;

// ------------------------------------------------------------------ what happens

/**
 * Something happened to a design. more: { by }, who linked it, { name, url } of a pull request, or { often } when the same happens all
 * day, so that the rules wait until the design rests. Without a rule for it nobody needs to know. Returns whether there is one.
 */
function record(issue, store, type, id, more) {
  // one change may concern hundreds of resolved issues. Only a rule that asks for a value of a field means them, too
  const isQuiet = issue.isResolved && /^changed/.test(type);
  const rules = activeRules(issue.project, type).filter((rule) => !isQuiet || rule.only).map((rule) => rule.id);
  if (rules.length) core.addEvent(store, type, id, Date.now(), Object.assign({ rules: rules }, more));
  return rules.length > 0;
}

/** The custom field has to show another status. isOfPeople: somebody has linked or removed a design. */
function recordStatus(store, isOfPeople) {
  const [rule] = STATUS.filter((one) => (one.when === 'field') === !!isOfPeople);
  if (!store.events.some((event) => event.type === rule.when)) core.addEvent(store, rule.when, '', Date.now(), { rules: [rule.id] });
}

/** The pull requests that an issue has got. YouTrack adds one more entry for each new state of a pull request. */
function recordPulls(issue, pulls) {
  if (!activeRules(issue.project, 'pull').length) return;
  const store = load(issue);
  const fresh = pulls.filter((pull) => /^https?:\/\//i.test(String(pull.url || '')) && !pull.previousState &&
    (!pull.state || pull.state.name === 'OPEN') && !has(store.pulls, String(pull.url)));
  if (!fresh.length || !store.items.length) return;
  fresh.forEach((pull) => {
    const url = String(pull.url);
    record(issue, store, 'pull', url, { url: url, name: core.clean(String(pull.title || pull.idReadable || ''), MAX_NAME) });
    store.pulls = store.pulls.concat(url).slice(-MAX_PULLS);
  });
  save(issue, store);
}

const restOf = (event) => (event.often ? WAIT_MS.changed : WAIT_MS[event.type] || 0);

/** Is it time to act? Nothing happens in the future: the clock of the server was wrong. */
function isDue(event, item, now) {
  if (!item || now - event.at >= restOf(event) || event.at > now) return true;
  return event.type === 'linked' ? item.checked > 0 : now - event.first >= LONGEST_MS;
}

/** Has it become due since the last run of the scheduled rule, more or less? */
const isNew = (event, now) => [0, restOf(event)].some((wait) => now - event.at >= wait && now - event.at < wait + ATTEMPT_MS);

/** How often the message of the rule was sent without an answer, and when it is time to send it again: { n, at }. */
const lateOf = (event, id) => (event.late || {})[id] || { n: 0, at: 0 };

/** Does the message of the rule have to wait now? */
const isLate = (event, id) => isBefore(lateOf(event, id).at, AGAIN_MS[lateOf(event, id).n - 1] || 0);

/** How long the rule has had something to do. A message that was sent in vain goes behind the others: one channel may take no more messages for hours. */
const since = (event, id) => Math.max(event.at, lateOf(event, id).at);

/** A design may have changed back, or be gone, before the rules act. */
function isStill(event, item) {
  if (event.type === 'pull' || STATUS.some((rule) => rule.when === event.type)) return true;
  if (!item) return false;
  if (event.type === 'linked') return true;
  return !item.err && (event.type === 'changed' || item.status === (event.type === 'completed' ? 'completed' : 'ready'));
}

/** What the rules have to do in an issue now: [{ rule, events }]. What waits longest comes first, so that it is also given up first. */
function plan(issue, store, now) {
  const events = store.events.filter((event) => {
    const item = core.find(store, event.id);
    return isDue(event, item, now) && isStill(event, item);
  });
  const first = ({ rule, events }) => events.reduce((least, event) => Math.min(least, since(event, rule.id)), now);
  // an admin may have changed what the rule waits for
  const mine = (rule) => events.filter((event) => event.type === rule.when && has(event.rules, rule.id) && !isLate(event, rule.id));
  return STATUS.concat(activeRules(issue.project)).map((rule) => ({ rule: rule, events: mine(rule) }))
    .filter((task) => task.events.length).sort((a, b) => first(a) - first(b));
}

const keysOf = (task) => task.events.map(core.eventKey);

/** The rule is done with these events. */
function settle(store, rule, keys) {
  store.events.forEach((event) => { if (has(keys, core.eventKey(event))) event.rules = event.rules.filter((id) => id !== rule.id); });
}

/** Forgets events for which nothing is left to do, and rules that somebody has switched off or deleted. */
function tidy(issue, store, now) {
  const active = STATUS.concat(activeRules(issue.project)).map((rule) => rule.when + ' ' + rule.id);
  store.events = store.events.filter((event) => {
    const item = core.find(store, event.id);
    event.rules = event.rules.filter((id) => has(active, event.type + ' ' + id));
    return event.rules.length > 0 && (isStill(event, item) || !isDue(event, item, now));
  });
}

/** The log must not promise a message that nobody needs anymore: the design is gone, or has another status. */
function tidyLog(issue, store) {
  const seen = readLog(issue.project);
  const isOver = ({ id }) => !!seen[id] && seen[id].problem === 'again' && seen[id].issue === issue.id && !store.events.some((event) => has(event.rules, id));
  readRules(issue.project).filter(isOver).forEach((rule) => {
    log('gave up a message about ' + issue.id, 'nobody needs the one to ' + rule.do + ' anymore');
    note(issue, rule, 'noAnswer');
  });
}

/** The project no longer has the field or the value that the rule asks for. */
function isLost(issue, { only }) {
  if (!only) return false;
  const field = issue.project.findFieldByName(only.field);
  return !field || typeof field.findValueByName !== 'function' || !field.findValueByName(only.value);
}

/** Does the issue have the value that the rule asks for? */
function isMet(issue, { only }) {
  const now = only && issue.fields[only.field];
  return !only || (!!now && now.name === only.value);
}

/** Leaves a task the events for which it does. sure: the issue had it when the message was due, or before another rule changed the field. */
function hold(issue, store, task) {
  const { rule, events } = task;
  if (isLost(issue, rule) || isMet(issue, rule)) return;
  task.events = events.filter((event) => has(event.sure, rule.id));
  settle(store, rule, events.filter((event) => !has(task.events, event)).map(core.eventKey));
}

/** These tasks have to be done, whatever happens to the field from now on. */
function makeSure(tasks) {
  tasks.filter(({ rule }) => rule.only).forEach(({ rule, events }) => events.forEach((event) => { event.sure = unique((event.sure || []).concat(rule.id)); }));
}

// ------------------------------------------------------------------ what rules can do

/** What a rule can use: fields with a list of values, and fields with people. */
function choices(project) {
  const fields = [];
  const people = [];
  project.fields.forEach((field) => {
    const type = String(field.typeName || '');
    if (/^user\[/.test(type)) people.push(field.name);
    if (!/^(?:state|enum|ownedField)\[1\]$/.test(type) || fields.length >= MAX_FIELDS) return;
    const values = [];
    field.values.forEach((value) => { if (value.isArchived !== true && values.length < MAX_VALUES) values.push(value.name); });
    fields.push({ name: field.name, state: /^state/.test(type), values: values });
  });
  return { fields: fields, people: people };
}

/** { field, value } if the project has them. */
function valueOf(project, given) {
  const field = given && typeof given === 'object' ? choices(project).fields.filter((one) => one.name === given.field)[0] : null;
  return field && has(field.values, given.value) ? { field: field.name, value: given.value } : null;
}

/** all: also the ones that the person of now does not see. */
function tagsNamed(name, all) {
  const tags = [];
  entities.Tag.findByName(name, all).forEach((tag) => tags.push(tag));
  return tags;
}

/**
 * Tags belong to people, and names are not unique. The one that the rule was saved with comes first, then the one that the automation has
 * made, so that nobody can put another in its place. Then a shared one: best of somebody who may change the project, or at least issues in
 * it, and best one that everybody sees. One that only its owner sees would help nobody else; the scripting API takes it nevertheless, also
 * when it should make a new one. me: the login of the automation, which only the rule itself knows.
 */
function bestTag(rule, tags, project, me) {
  const isOwn = (tag) => !!me && !!tag.owner && tag.owner.login === me;
  const may = (tag, permission) => !!tag.owner && tag.owner.hasPermission(permission, project);
  const rank = (tag) => {
    if (tag.id === rule.tagId) return 0;
    if (isOwn(tag)) return 1;
    return (may(tag, 'UPDATE_PROJECT') ? 2 : may(tag, 'UPDATE_ISSUE') ? 4 : 6) + (tag.shareGroup.name === EVERYBODY ? 0 : 1);
  };
  return tags.filter((tag) => tag.shareGroup || isOwn(tag)).sort((a, b) => rank(a) - rank(b))[0] || null;
}

/**
 * The tag for a rule that somebody saves, { tagId }, or what is in the way:
 *   newTag   the page has to make it first, and then sends the rule again with tagged: true
 *   ownTag   YouTrack did not let the page make it, so the rule will make one of its own
 *   wrong    there is one with this name that not everybody sees. YouTrack lets nobody make a second tag beside one that they see
 * old: the rule as it was. When it keeps the name it keeps the tag, too: who changes the rest of a rule may not see its tag.
 */
function tagFor(project, rule, old, isTagged) {
  const all = tagsNamed(rule.tag, true);
  const seen = tagsNamed(rule.tag, false);
  // only its own: the tag of somebody else would be a surprise for a person who does not see it
  const kept = old && old.tag === rule.tag ? all.filter((one) => one.id === old.tagId && one.shareGroup)[0] : null;
  const tag = kept || bestTag(rule, seen, project);
  if (tag) return { tagId: tag.id };
  if (!seen.length && !isTagged) return { newTag: rule.tag };
  return all.length ? { wrong: 'hiddenTag' } : { ownTag: true };
}

/** Those who get an e-mail: the people in the field, or the reporter. Only who can see the issue. */
function readers(issue, rule) {
  const value = rule.to ? issue.fields[rule.to] : issue.reporter;
  const people = [];
  if (value && typeof value.forEach === 'function') value.forEach((person) => people.push(person));
  else if (value) people.push(value);
  return people.filter((person) => !person.isBanned && issue.isVisibleTo(person)).slice(0, MAX_PEOPLE);
}

const ownWords = (given) => core.clean(given.text, MAX_TEXT);

/**
 * read: the parts of a rule from what the page sends, or the name of the part that is not right.
 * run: does it. Returns '' or the code of a problem. Without run it is a message to a channel.
 */
const ACTIONS = {
  tag: {
    read: (project, given) => {
      const tag = core.clean(given.tag, MAX_TAG);
      return tag ? { tag: tag } : 'tag';
    },
    run: (ctx, issue, store, { rule }) => {
      const all = tagsNamed(rule.tag, true);
      const tag = bestTag(rule, all, issue.project, ctx.currentUser.login);
      if (!tag && all.length) return 'hiddenTag';
      issue.tags.add(tag || new entities.Tag(rule.tag, ctx.currentUser));
      return '';
    }
  },
  field: {
    read: (project, given) => valueOf(project, given) || 'field',
    run: (ctx, issue, store, { rule }) => {
      if (issue.isResolved) return 'resolved';
      const field = issue.project.findFieldByName(rule.field);
      const value = field && typeof field.findValueByName === 'function' && field.findValueByName(rule.value);
      if (!value) return 'noField';
      const now = issue.fields[rule.field];
      if (!now || now.name !== rule.value) issue.fields[rule.field] = value;
      return '';
    }
  },
  comment: {
    read: (project, given) => ({ text: ownWords(given) }),
    run: (ctx, issue, store, { rule, events }) => {
      issue.addComment(messages.comment(messages.content(store, rule, events)));
      return '';
    }
  },
  email: {
    read: (project, given) => {
      const to = String(given.to || '');
      return to && !has(choices(project).people, to) ? 'to' : { to: to, text: ownWords(given) };
    },
    run: (ctx, issue, store, { rule, events }) => {
      if (rule.to && !issue.project.findFieldByName(rule.to)) return 'noField';
      const people = readers(issue, rule);
      if (!people.length) return 'nobody';
      const { subject, body } = messages.mail(issue, messages.content(store, rule, events));
      // who has linked the design knows it already
      // true: also when YouTrack takes it for a change of their own. Whoever has switched off e-mails gets none all the same
      people.filter((person) => !events.every((event) => event.by === person.login)).forEach((person) => person.notify(subject, body, true, issue.project));
      return '';
    }
  },
  slack: {
    read: (project, given) => {
      const channel = String(given.channel || '').trim();
      // a name or an ID. IDs that begin with U, W or D are people
      if (!/^#?[^\s#@<>&"'`,.:;!?()[\]{}|\\/*~+=%^$]{1,80}$/.test(channel) || /^#?[UWD][A-Z0-9]{7,}$/.test(channel)) return 'channel';
      return { channel: channel, text: ownWords(given) };
    }
  },
  teams: { read: (project, given) => ({ text: ownWords(given) }) }
};

function isAction(name) {
  return Object.prototype.hasOwnProperty.call(ACTIONS, name);
}

/** Is it the comment of a rule with own words? A Figma link in these words is not a design of the issue. */
const hasWritten = (project, words) => readRules(project).some((rule) => rule.do === 'comment' && !!rule.text && core.findLinks(rule.text).length > 0 &&
  String(words || '').indexOf(rule.text + ':') === 0);

const isMessage = (rule) => !isOfApp(rule) && !ACTIONS[rule.do].run;

function act(ctx, issue, store, task) {
  if (isOfApp(task.rule)) {
    field.write(ctx, issue, store);
    return '';
  }
  if (isLost(issue, task.rule)) return 'noField';
  try {
    return ACTIONS[task.rule.do].run(ctx, issue, store, task);
  } catch (e) {
    log('a rule of the automation failed for ' + issue.id, e);
    return 'refused';
  }
}

// ------------------------------------------------------------------ the scheduled rule

const isAnnounced = (store, now) => store.tries > 0 && now - store.go < (store.tries < MAX_TRIES ? ANNOUNCED_MS : LAST_MS);

const eventful = (project) => search.search(project, { query: '', extensionPropertiesQuery: { fdEvents: 'yes' } });

/** IDs of the issues in which rules have something to do now, those that have waited longest first. Then those that wait for nothing anymore. */
function waiting(ctx) {
  const { project } = ctx;
  const now = Date.now();
  const rules = {};
  activeRules(project).filter(isMessage).forEach((rule) => { rules[rule.id] = rule; });
  // '' when there is more to do than to send a message: nobody has decided yet whether the issue has the value that the rule asks for
  const serviceOf = (event, id) => {
    const rule = rules[id];
    return rule && (!rule.only || has(event.sure, id)) && !isHopeless(ctx, rule, event, now) ? rule.do : '';
  };
  const found = [];
  eventful(project).forEach((issue) => {
    const store = load(issue);
    const due = store.events.filter((event) => isDue(event, core.find(store, event.id), now) && event.rules.some((id) => !isLate(event, id)));
    if (!due.length && store.events.length) return;
    const oldest = due.reduce((first, event) => event.rules.reduce((least, id) => Math.min(least, since(event, id)), first), now);
    const wanted = due.reduce((all, event) => all.concat(event.rules.filter((id) => !isLate(event, id)).map((id) => serviceOf(event, id))), []);
    // an announced attempt needs this run. What has failed before goes behind the others
    found.push({ id: issue.id, turn: isAnnounced(store, now) ? 0 : store.tries ? 2 : 1, since: Math.max(oldest, store.go), wanted: unique(wanted) });
  });
  const count = {};
  const most = web.WAITS ? turns.mostChains(ctx, turns.TALK) : MAX_HOMES;
  // one message finds out whether a service takes them again
  const roomOf = (service) => (turns.isSilent(ctx, service) ? 0 : turns.silentSince(ctx, service) ? 1 : Math.min(MAX_TALKS[service], most));
  const room = { slack: roomOf('slack'), teams: roomOf('teams') };
  // an issue in which only messages are left waits until there is room for one of them
  const hasRoom = ({ wanted }) => {
    const free = wanted.filter((service) => !service || (count[service] || 0) < room[service]);
    if (!has(wanted, '')) wanted.forEach((service) => { count[service] = (count[service] || 0) + 1; });
    return !wanted.length || free.length > 0;
  };
  return found.sort((a, b) => a.turn - b.turn || a.since - b.since).filter(hasRoom).slice(0, MAX_ISSUES).map((one) => one.id);
}

/**
 * One run for an issue. When YouTrack or another workflow refuses a change, all that the run did is undone, and so are its notes.
 * So every further attempt is announced one run before (go, tries). After a failure the rules act one by one, so that one which is
 * refused does not stop the others, and in the end it gives up. Messages wait until the changes are done: nobody can take them back.
 */
function run(ctx) {
  const issue = ctx.issue;
  if (web.WAITS) turns.sign(ctx, turns.TALK);
  const store = load(issue);
  const now = Date.now();
  if (!store.events.length) {
    tidyLog(issue, store);
    mark(issue, 'fdEvents', false);
    return;
  }
  tidy(issue, store, now);
  tidyLog(issue, store);
  // what holds is decided before the rules change the issue
  const all = plan(issue, store, now);
  all.forEach((task) => hold(issue, store, task));
  const tasks = all.filter((task) => task.events.length);
  const changes = tasks.filter((task) => !isMessage(task.rule));
  const talks = tasks.filter((task) => isMessage(task.rule) && !giveUp(ctx, issue, store, task, now));
  makeSure(talks);
  if (changes.length) makeChanges(ctx, issue, store, changes, now);
  tidy(issue, store, now);
  saveDone(issue, store);
  if (!talks.length) return;
  const todo = talks.map((task) => [issue.id, task.rule.id]);
  if (!web.WAITS) turns.start(ctx, turns.TALK, BEGIN);
  else if (!changes.length) turns.start(ctx, turns.TALK, { run: (ctx_) => sendNext(ctx_, { began: Date.now(), steps: 0, todo: todo }) });
}

/** The service has not answered for a whole day, and so long the message has been waiting for it. */
function isHopeless(ctx, rule, event, now) {
  const since = turns.silentSince(ctx, rule.do);
  return since > 0 && now - Math.max(since, event.at) > LONGEST_WAIT_MS;
}

function giveUp(ctx, issue, store, { rule, events }, now) {
  if (!events.every((event) => isHopeless(ctx, rule, event, now))) return false;
  log('gave up a message about ' + issue.id, rule.do + ' has not answered for a day');
  note(issue, rule, 'noAnswer');
  settle(store, rule, events.map(core.eventKey));
  return true;
}

/** Lets the rules change the issue, or announces that they will. */
function makeChanges(ctx, issue, store, tasks, now) {
  const isFirst = !store.tries && tasks.every((task) => task.events.every((event) => isNew(event, now)));
  if (isFirst || isAnnounced(store, now)) {
    const count = store.tries > 1 ? 1 : tasks.length;
    tasks.slice(0, count).forEach((task) => {
      note(issue, task.rule, act(ctx, issue, store, task));
      settle(store, task.rule, keysOf(task));
    });
    // the others have their turn later. What this rule has changed does not count then, but what people change does
    makeSure(tasks.slice(count).filter((task) => !isMet(issue, task.rule)));
    Object.assign(store, { go: 0, tries: 0 });
    return;
  }
  // attempts with something else, or before the issue was opened again, say nothing about what there is to do now
  const what = [tasks[0].rule.id, tasks[0].events.reduce((first, event) => Math.min(first, event.first), now), !!issue.isResolved].join(' ');
  Object.assign(store, { go: now, tries: store.what === what ? store.tries + 1 : 1, what: what });
  if (store.tries <= MAX_TRIES) return;
  if (isOfApp(tasks[0].rule)) field.skip(ctx, issue, store);
  else note(issue, tasks[0].rule, 'refused');
  settle(store, tasks[0].rule, keysOf(tasks[0]));
  Object.assign(store, { go: 0, tries: 0 });
}

// ------------------------------------------------------------------ messages

/** The messages that an issue has to send now. Whether it had the value that a rule asks for was decided when they were due, see run. */
function messagesOf(issue, store) {
  const tasks = plan(issue, store, Date.now());
  // not before the rules have changed what they have to
  if (!tasks.every((task) => isMessage(task.rule))) return [];
  const isSure = (rule, event) => !rule.only || has(event.sure, rule.id) || isLost(issue, rule);
  return tasks.map(({ rule, events }) => ({ rule: rule, events: events.filter((event) => isSure(rule, event)) })).filter((task) => task.events.length);
}

/** The first step of the chain of a project. */
function beginTalks(ctx) {
  const todo = [];
  eventful(issueOf(ctx).project).forEach((issue) => messagesOf(issue, load(issue)).forEach(({ rule, events }) => {
    todo.push({ since: events.reduce((least, event) => Math.min(least, since(event, rule.id)), Infinity), ids: [issue.id, rule.id] });
  }));
  sendNext(ctx, { began: Date.now(), steps: 0, todo: todo.sort((a, b) => a.since - b.since).slice(0, MAX_ISSUES).map((one) => one.ids) });
}

/** How often the message about these events was sent. */
const timesSent = (events, rule) => events.reduce((most, event) => Math.max(most, lateOf(event, rule.id).n), 0);

function setLate(events, rule, n, ms) {
  events.forEach((event) => { event.late = Object.assign({}, event.late, { [rule.id]: { n: n, at: Date.now() + ms } }); });
}

/**
 * May the message of a rule go out now? While a service does not answer, its silence must be over before the rule runs again: YouTrack would
 * drop the answer.
 */
const mayGo = (ctx, project, { id, do: service }) => !turns.isSilent(ctx, service) && !isDown(project, id) &&
  (!turns.silentSince(ctx, service) || turns.hasTime(turns.TALK, web.TIMEOUT_MS));

/**
 * job: { began, steps, todo: [[ID of an issue, ID of a rule]], to, sent, times, cards, back }
 *   todo    the first one is the message that is on its way, and to the service to which it goes
 *   sent    the keys of its events. times: how often it was sent before. Without them the app has only asked whether the service answers again
 *   cards   how many messages of the chain went to Teams
 *   back    the service that has answered such a question. The next message finds out whether it takes messages, too
 */
function sendNext(ctx, job) {
  const { project } = issueOf(ctx);
  const cards = job.cards || 0;
  while (job.todo.length && job.steps < MAX_STEPS && turns.goOn(ctx, turns.TALK, project, job)) {
    const issue = findIssue(ctx, job.todo[0][0]);
    const store = issue ? load(issue) : null;
    const task = issue ? messagesOf(issue, store).filter((one) => one.rule.id === job.todo[0][1])[0] : null;
    const service = task ? task.rule.do : '';
    const isProbe = !!task && turns.silentSince(ctx, service) > 0 && job.back !== service;
    if (task && mayGo(ctx, issue.project, task.rule) && (isProbe || service !== 'teams' || (cards < MAX_TALKS.teams && turns.takeCard(ctx)))) {
      const n = timesSent(task.events, task.rule);
      // what is new gets all attempts, so it does not share the message of what was sent in vain before
      task.events = task.events.filter((event) => timesSent([event], task.rule) === n);
      const problem = (isLost(issue, task.rule) ? 'noField' : messages.missing(ctx, service)) || (n >= MAX_SENT ? 'noAnswer' : '');
      const next = { began: job.began, steps: job.steps + 1, todo: job.todo, to: service, cards: cards };
      if (!problem) turns.ask(ctx, service);
      if (!problem && isProbe) {
        web.send(ctx, messages.probe(ctx, service), ON_ANSWER, { issue: issueOf(ctx), job: JSON.stringify(next) });
        return;
      }
      if (!problem) {
        // noted before the message goes out: if YouTrack drops the answer, the message is sent once more, and not every minute
        setLate(task.events, task.rule, Math.max(n + 1, MAX_SENT - 1), AGAIN_MS[1]);
        saveDone(issue, store);
        const about = messages.forChannel(issue, messages.content(store, task.rule, task.events));
        Object.assign(next, { sent: keysOf(task), times: n, cards: cards + (service === 'teams' ? 1 : 0) });
        web.send(ctx, messages.request(ctx, task.rule, about), ON_ANSWER, { issue: issueOf(ctx), job: JSON.stringify(next) });
        return;
      }
      if (problem === 'noAnswer') log('gave up a message about ' + issue.id, 'YouTrack has dropped the answers of ' + service);
      finish(issue, task.rule, keysOf(task), problem);
    }
    job.todo.shift();
  }
  turns.end(ctx, turns.TALK, project, job, job.todo.length > 0);
}

/** The message has arrived, or it never will. */
function finish(issue, rule, keys, problem) {
  const store = load(issue);
  note(issue, rule, problem);
  settle(store, rule, keys);
  tidy(issue, store, Date.now());
  saveDone(issue, store);
}

/**
 * Without an answer a later run sends the message again. If the service may have got it (unsure), only once, so that nobody reads it many
 * times. If it wants no more messages now (busy), that is not a failure, and the message goes out as soon as there is room for it. Slack means
 * only the channel then, so the messages of other rules do not wait.
 */
function sendLater(ctx, issue, rule, { sent, times }, problem) {
  const store = load(issue);
  const events = store.events.filter((event) => has(sent, core.eventKey(event)) && has(event.rules, rule.id));
  const isBusy = problem === 'busy' && events.some((event) => Date.now() - event.at < LONGEST_WAIT_MS);
  if (problem === 'busy') setDown(issue.project, rule.id, web.restMs(ctx.response, LONGEST_REST_MS));
  if (!events.length) return;
  if (times + 1 >= MAX_SENT && !isBusy) {
    log('gave up a message about ' + issue.id, rule.do + (problem === 'busy' ? ' has refused it, there were too many' : ' has not confirmed it'));
    finish(issue, rule, sent, 'noAnswer');
    return;
  }
  if (isBusy) setLate(events, rule, times, 0);
  else if (problem !== 'unsure') setLate(events, rule, times + 1, AGAIN_MS[times]);
  note(issue, rule, 'again');
  saveDone(issue, store);
}

/** The async function of the scheduled rule: Slack or Teams has answered. */
function onAnswer(ctx) {
  const job = JSON.parse(ctx.load('job'));
  if (!job.sent) {
    // whatever it says, there is somebody. But something in between may answer that the service is not there
    const isThere = !!(ctx.response && ctx.response.code && ctx.response.code < 500);
    turns.hear(ctx, job.to, isThere, true);
    sendNext(ctx, Object.assign(job, { back: isThere ? job.to : '' }));
    return;
  }
  const problem = messages.read(job.to, ctx.response);
  turns.hear(ctx, job.to, !has(['noAnswer', 'unsure'], problem));
  const [id, ruleId] = job.todo.shift();
  // somebody may have deleted the issue in the meantime, or changed or deleted the rule
  const issue = findIssue(ctx, id);
  const rule = issue ? readRules(issue.project).filter((one) => one.id === ruleId)[0] : null;
  if (rule) {
    // a rule that writes to the other service now does not say what the first one did not like
    const isOther = !!problem && rule.do !== job.to;
    if (isMessage(rule) && (isOther || has(['noAnswer', 'unsure', 'busy'], problem))) sendLater(ctx, issue, rule, job, problem);
    else finish(issue, rule, job.sent, isOther ? '' : problem);
  }
  sendNext(ctx, job);
}

// ------------------------------------------------------------------ what project admins see and change

function overview(ctx) {
  const rules = readRules(ctx.project);
  const seen = readLog(ctx.project);
  Object.keys(seen).filter((id) => isAway(ctx.project, seen[id])).forEach((id) => { seen[id].problem = 'away'; });
  return Object.assign(choices(ctx.project), {
    rules: rules, log: seen, full: rules.length >= MAX_RULES, slack: messages.missing(ctx, 'slack'), teams: messages.missing(ctx, 'teams'),
    silent: { slack: turns.isQuiet(ctx, 'slack'), teams: turns.isQuiet(ctx, 'teams') }
  });
}

/** Checks a rule from the page. Returns { rule }, or { wrong }: the part that is not right. */
function check(project, given) {
  if (!has(WHEN, given.when)) return { wrong: 'when' };
  const only = given.only ? valueOf(project, given.only) : null;
  if (given.only && !only) return { wrong: 'only' };
  const parts = isAction(given.do) ? ACTIONS[given.do].read(project, given) : 'do';
  if (typeof parts === 'string') return { wrong: parts };
  return { rule: Object.assign({ id: '', on: given.on !== false, lang: given.lang === 'tr' ? 'tr' : 'en', when: given.when, only: only, do: given.do }, parts) };
}

/** Stores a new rule, or changes the one with this ID. Returns { wrong } with the part that is not right, or { newTag } or { ownTag }, see tagFor. */
function change(project, given) {
  const rules = readRules(project);
  const old = rules.filter((rule) => rule.id === given.id)[0];
  if (!old && given.id) return { wrong: 'gone' };
  if (!old && rules.length >= MAX_RULES) return { wrong: 'full' };
  const { rule, wrong } = check(project, given);
  if (wrong) return { wrong: wrong };
  const tag = rule.do === 'tag' ? tagFor(project, rule, old, given.tagged === true) : {};
  if (tag.wrong || tag.newTag) return tag;
  if (tag.tagId) rule.tagId = tag.tagId;
  // nothing else ever has the same ID: something may still wait for a rule that is deleted, or for one of another project
  rule.id = old ? old.id : 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  writeRules(project, old ? rules.map((one) => (one === old ? rule : one)) : rules.concat(rule));
  return tag;
}

/** On or off. A rule whose field is gone can be switched off, too. */
function turn(project, id, on) {
  writeRules(project, readRules(project).map((rule) => (rule.id === id ? Object.assign({}, rule, { on: on }) : rule)));
}

function remove(project, id) {
  writeRules(project, readRules(project).filter((rule) => rule.id !== id));
}

/** Sends a message to a channel and waits for the answer. given: a rule as the page shows it. Returns '' or the code of a problem. */
function test(ctx, given) {
  const parts = isAction(given.do) && isMessage(given) ? ACTIONS[given.do].read(ctx.project, given) : 'do';
  if (typeof parts === 'string') return parts;
  const problem = messages.missing(ctx, given.do);
  if (problem) return problem;
  const rule = Object.assign({ do: given.do }, parts);
  let response;
  try {
    response = web.wait(messages.request(ctx, rule, messages.trial(ctx.project, given.lang === 'tr' ? 'tr' : 'en')));
  } catch (e) {
    response = { exception: e };
  }
  const answer = messages.read(given.do, response);
  return answer === 'unsure' ? 'noAnswer' : answer;
}

const asyncFunctions = { [BEGIN.name]: BEGIN.run, [ON_ANSWER.name]: ON_ANSWER.run };

module.exports = {
  asyncFunctions: asyncFunctions, record: record, recordStatus: recordStatus, recordPulls: recordPulls, hasWritten: hasWritten, waiting: waiting, run: run,
  overview: overview, change: change, turn: turn, remove: remove, test: test
};
