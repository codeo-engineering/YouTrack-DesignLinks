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
 * Development only: a small YouTrack for the tests of the Figma plugins, with the parts of its REST API that they use and the
 * answers of YouTrack 2025.3 (checked against the real one on 2026-12-25). The hosts put `rest.fetch` in the place of fetch().
 *
 * It is stricter than a browser where it matters for the token: a request to any other address, with cookies, or that would
 * follow a redirect fails the test (rest.wrong).
 */
const style = (background, foreground) => ({ background, foreground, $type: 'FieldStyle' });
const WHITE = style('#fff', '#444');

export function createRest({ base = 'https://youtrack.example.com', token = 'good-token' } = {}) {
  // sent: how many requests have begun. log: those that have arrived, after `wait` ms
  const rest = { base, token, sent: 0, log: [], wrong: [], blocked: false, page: false, detached: false, wait: 20 };
  const minutes = (n) => Date.now() - n * 60000;
  const users = (rest.users = ['Maya Patel', 'Jonas Weber', 'Nora Ellis', 'Ayşe Demir'].map((fullName, i) => ({ id: '2-' + (i + 2), login: fullName.split(' ')[0].toLowerCase().replace('ş', 's'), fullName, banned: false, $type: 'User' })));
  rest.me = users[0];
  const values = (prefix, names) => names.map((name, i) => ({ id: prefix + '-' + i, name, localizedName: null, archived: false, color: WHITE, isResolved: false }));
  const states = values('155', ['Submitted', 'Open', 'In Progress', 'To be discussed', 'Fixed', 'Won\'t fix']);
  states[2].color = style('#7dbd36', '#fff');
  states.slice(4).forEach((s) => { s.isResolved = true; });
  const old = { id: '155-99', name: 'Old state', archived: true, color: WHITE, isResolved: false };
  const versions = values('160', ['2027.1', '2027.2']);
  const FIELDS = [
    ['177-44', 'Priority', 'SingleEnumIssueCustomField', 'enum[1]', values('153', ['Critical', 'Major', 'Normal', 'Minor']), false, 'No Priority'],
    ['177-45', 'Type', 'SingleEnumIssueCustomField', 'enum[1]', values('154', ['Bug', 'Feature', 'Task']), false, 'No Type'],
    ['177-46', 'State', 'StateIssueCustomField', 'state[1]', [...states, old], false, 'No State'],
    ['177-47', 'Assignee', 'SingleUserIssueCustomField', 'user[1]', users, true, 'Unassigned'],
    ['177-48', 'Subsystem', 'SingleOwnedIssueCustomField', 'ownedField[1]', values('158', ['Checkout', 'Account']), true, 'No Subsystem'],
    ['177-49', 'Fix versions', 'MultiVersionIssueCustomField', 'version[*]', versions, true, 'Unscheduled'],
    ['177-50', 'Due Date', 'DateIssueCustomField', 'date', null, true, 'No due date'],
    ['177-51', 'Estimation', 'PeriodIssueCustomField', 'period', null, true, 'No estimation']
  ];
  const projects = (rest.projects = [{ id: '0-6', shortName: 'SHOP', name: 'Juniper Shop', archived: false }, { id: '0-7', shortName: 'HOTEL', name: 'Grand Antalya', archived: false },
    { id: '0-8', shortName: 'OLD', name: 'Old shop', archived: true }]);
  const pick = (field, name) => FIELDS.find((f) => f[1] === field)[4].find((v) => (v.fullName || v.name) === name) || null;
  let next = 10;
  const issues = (rest.issues = []);
  rest.add = (idReadable, summary, more = {}) => {
    const issue = { id: '3-' + (issues.length + 100), idReadable, summary, description: '', created: minutes(5000), updated: minutes(60), resolved: null, reporter: users[2], project: projects.find((p) => idReadable.startsWith(p.shortName)),
      tags: [], hidden: false, readonly: false, comments: [], machine: false, designs: [],
      values: { Priority: pick('Priority', 'Normal'), Type: pick('Type', 'Task'), State: pick('State', 'Submitted'), Assignee: null, 'Fix versions': [] }, ...more };
    issue.values = { Priority: pick('Priority', 'Normal'), Type: pick('Type', 'Task'), State: pick('State', 'Submitted'), Assignee: null, 'Fix versions': [], ...(more.values || {}) };
    issues.push(issue);
    return issue;
  };
  rest.pick = pick;
  rest.add('SHOP-1', 'Let shoppers pay with a saved card', { description: 'As a shopper I want to pay with a card that I used before.\n\n**Design:** [Payment](https://www.figma.com/design/ShopAppKey0000000000001/Shop-app?node-id=5-3)',
    values: { State: pick('State', 'In Progress'), Assignee: users[0], Type: pick('Type', 'Feature'), Priority: pick('Priority', 'Major'), 'Fix versions': [versions[0]], 'Due Date': Date.UTC(2027, 0, 15), Estimation: { presentation: '3d', $type: 'PeriodValue' } },
    tags: [{ name: 'Design', color: style('#e6f6cf', '#4da400') }], designs: ['5:3'],
    comments: [{ id: '7-1', text: 'The button needs more contrast. <b>Really</b>', created: minutes(300), deleted: false, author: users[1] }] });
  rest.add('SHOP-2', 'Show the order summary before paying', { values: { Assignee: users[1] }, designs: ['5:4'] });
  rest.add('SHOP-3', 'Choose a delivery time slot', { designs: ['7:1', ''] });
  rest.add('SHOP-4', 'Sign in with a link instead of a password', { resolved: minutes(100), values: { State: pick('State', 'Fixed') } });
  rest.add('HOTEL-1', 'Room list: show the view of each room', { values: { Type: pick('Type', 'Feature') } });

  const customField = (issue) => ([id, name, $type, type, bundle, canBeEmpty, emptyFieldText]) => {
    const machine = issue.machine && name === 'State';
    return { id, name, $type: machine ? 'StateMachineIssueCustomField' : $type, value: issue.values[name] === undefined ? null : issue.values[name],
      projectCustomField: { canBeEmpty, emptyFieldText, field: { localizedName: null, fieldType: { id: type } }, bundle: !bundle ? undefined : type.startsWith('user') ? { aggregatedUsers: bundle } : { values: bundle } },
      ...(machine ? { possibleEvents: [{ id: 'start', presentation: 'start work' }, { id: 'fix', presentation: 'fix' }] } : {}) };
  };
  const view = (issue) => ({ ...issue, comments: undefined, values: undefined, commentsCount: issue.comments.length, customFields: FIELDS.map(customField(issue)) });
  const error = (status, error_description) => ({ status, body: { error: status === 404 ? 'Not Found' : 'Bad Request', error_description } });
  const ok = (body) => ({ status: 200, body });

  function change(issue, list) {
    for (const c of list) {
      const field = FIELDS.find((f) => f[0] === c.id || f[1] === c.name);
      if (!field) return 'No such field';
      if (issue.machine && field[1] === 'State') {
        if (!c.event) return 'The state of this issue can be changed only with an event';
        issue.values.State = pick('State', c.event.id === 'fix' ? 'Fixed' : 'In Progress');
      } else if (c.value === null) {
        if (!field[5]) return field[1] + ' is required';
        issue.values[field[1]] = null;
      } else {
        const value = (field[4] || []).find((v) => v.id === (c.value && c.value.id));
        if (!value) return 'Value is not allowed';
        issue.values[field[1]] = value;
      }
      if (field[1] === 'State') issue.resolved = issue.values.State.isResolved ? Date.now() : null;
    }
    return '';
  }

  rest.answer = (method, path, query, body) => {
    const visible = issues.filter((i) => !i.hidden);
    if (path === 'users/me') return ok({ ...rest.me, guest: false });
    if (path === 'admin/projects') return ok(projects);
    if (path === 'issuesGetter/count') {
      rest.counted = !rest.counted;
      return ok({ count: rest.counted ? -1 : visible.filter((i) => body.query.includes('{' + i.project.shortName + '}') && !i.resolved).length });
    }
    if (path === 'issues' && method === 'GET') {
      let text = String(query.query || '');
      const project = /project: \{?([\w-]+)\}?/.exec(text);
      const state = /State: \{?([\w ]+?)\}?(?:$| #| sort)/.exec(text);
      const unresolved = text.includes('#Unresolved');
      text = text.replace(/project: \{?[\w-]+\}?|State: \{?[\w ]+\}?|#Unresolved|sort by: updated desc/g, '');
      if (/:/.test(text.replace(/"[^"]*"/g, ''))) return error(400, "Can't parse search query, please check and update query syntax");
      const words = text.replace(/"/g, '').toLowerCase().split(/\s+/).filter(Boolean);
      return ok(visible.filter((i) => (!project || i.project.shortName === project[1]) && (!state || i.values.State.name === state[1]) && !(unresolved && i.resolved) &&
        words.every((w) => (i.idReadable + ' ' + i.summary + ' ' + i.description).toLowerCase().includes(w))).slice(0, Number(query.$top) || 42).map(view));
    }
    if (path === 'issues' && method === 'POST') {
      const project = projects.find((p) => p.id === (body.project && body.project.id));
      if (!project || !String(body.summary || '').trim()) return error(400, 'Summary is required');
      const issue = rest.add(project.shortName + '-' + (next += 1), body.summary, { description: body.description || '', created: Date.now(), reporter: rest.me });
      const wrong = change(issue, body.customFields || []);
      return wrong ? error(400, wrong) : ok(view(issue));
    }
    if (path === 'extensionEndpoints/design-links/editor/file') {
      if (rest.detached) return error(404, 'HTTP handler not found by path design-links/editor/file');
      return ok({ issues: visible.filter((i) => i.designs.length && query.key === 'ShopAppKey0000000000001').map((i) => ({ id: i.idReadable, summary: i.summary, resolved: !!i.resolved, nodes: i.designs })), more: rest.more === true });
    }
    const m = /^issues\/([^/]+)(?:\/(.+))?$/.exec(path);
    const issue = m && visible.find((i) => i.idReadable.toLowerCase() === decodeURIComponent(m[1]).toLowerCase());
    if (!issue) return error(404, 'Entity with id ' + (m ? m[1] : path) + ' not found');
    if (method === 'POST' && issue.readonly) return { status: 403, body: { error: 'Forbidden', error_description: "You don't have permission to update this issue" } };
    // something else has stored a property of this issue for the first time at the same moment. The sentence is in the language of the person
    if (rest.clashes && method === 'POST') {
      rest.clashes -= 1;
      return { status: 409, body: { error: 'invalid_properties', error_description: 'PluggedStringAttributeは一意ではありません。' } };
    }
    if (!m[2]) {
      const wrong = method === 'POST' ? change(issue, body.customFields || []) : '';
      return wrong ? error(400, wrong) : ok(view(issue));
    }
    if (m[2] === 'comments' && method === 'POST') {
      if (!String(body.text || '').trim()) return error(400, 'The comment is empty');
      const comment = { id: '7-' + (next += 1), text: body.text, created: Date.now(), deleted: false, author: rest.me };
      issue.comments.push(comment);
      return ok(comment);
    }
    if (m[2] === 'comments') return ok(issue.comments.slice(Number(query.$skip) || 0, (Number(query.$skip) || 0) + Number(query.$top)));
    const field = /^customFields\/(.+)$/.exec(m[2]);
    if (field) return ok(view(issue).customFields.find((f) => f.id === field[1]) || {});
    if (m[2] === 'extensionEndpoints/design-links/backend/designs/link') {
      if (rest.detached) return error(404, 'HTTP handler not found by path design-links/backend/designs/link');
      // a workflow that protects the custom field with the status
      if (rest.protects && body.later !== true) return { status: /threw an exception/.test(rest.protects) ? 500 : 400, body: { error: 'Assertion failed', error_description: rest.protects, error_rule_name: 'other/rule' } };
      const links = (body.designs || []).map((d) => (/node-id=([\d-]+)/.exec(d.url) || ['', ''])[1].replace('-', ':'));
      const already = links.filter((n) => issue.designs.includes(n));
      links.forEach((n) => { if (!issue.designs.includes(n)) issue.designs.push(n); });
      return ok({ items: issue.designs.map((n) => ({ id: 'ShopAppKey0000000000001' + (n && '/' + n) })), already, full: 0, since: rest.old ? 1 : 0 });
    }
    // only YouTrack Server 2025.3 (rest.old) wants this
    if (m[2] === 'extensionEndpoints/design-links/backend/designs/refresh') return ok({ items: [], since: 0 });
    return error(404, 'No subresource for path ' + m[2]);
  };

  /** What fetch() does in the page of a plugin: { status, text }, or a TypeError when there is no answer. */
  rest.fetch = async (address, init = {}) => {
    rest.sent += 1;
    await new Promise((resolve) => { setTimeout(resolve, rest.wait); });
    const headers = init.headers || {};
    if (!address.startsWith(rest.base + '/api/')) rest.wrong.push('asked ' + address);
    if (init.credentials !== 'omit' || init.redirect !== 'error') rest.wrong.push('cookies or redirects for ' + address);
    if (rest.blocked || !address.startsWith(rest.base + '/api/')) throw new TypeError('Failed to fetch');
    const [path, search] = address.slice((rest.base + '/api/').length).split('?');
    const query = Object.fromEntries(new URLSearchParams(search || ''));
    const body = init.body ? JSON.parse(init.body) : undefined;
    rest.log.push([init.method || 'GET', path, query, body]);
    if (rest.page) return { status: 502, text: '<html>Bad gateway</html>' };
    if (headers.Authorization !== 'Bearer ' + rest.token) return { status: 401, text: '{"error":"Unauthorized","error_description":"Invalid token"}' };
    const answer = rest.answer(init.method || 'GET', path, query, body);
    return { status: answer.status, text: JSON.stringify(answer.body) };
  };
  return rest;
}
