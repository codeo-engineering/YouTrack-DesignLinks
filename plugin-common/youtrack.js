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
 * YouTrack for the plugins: its REST API with a permanent token of the person. This is the only file that sends requests, and
 * they go only to the address that the person has connected, never to one that comes from a Figma file.
 *
 * Every failure is an error with `code`: network (no answer: wrong address, no https, or YouTrack does not allow requests from
 * other sites), token, rights, notFound, refused (`text` is what YouTrack said) or server.
 */
(function () {
  const core = window.FigmaCore;
  const TIMEOUT_MS = 20000;
  const MAX_FOUND = 50;
  const MAX_COMMENTS = 30;
  const AT_ONCE = 6;
  const TRIES = 3;
  const PAUSE_MS = 400;
  const APP = 'extensionEndpoints/' + core.APP + '/';
  const COLOR = 'color(background,foreground)';
  const VALUE = 'value(id,name,localizedName,login,fullName,text,presentation,isResolved,' + COLOR + ')';
  const FIELDS = 'customFields(id,name,$type,' + VALUE + ',projectCustomField(canBeEmpty,emptyFieldText,field(localizedName,fieldType(id))),possibleEvents(id,presentation))';
  const PROJECT = 'project(id,shortName,name)';
  const ROW = 'id,idReadable,summary,resolved,visibility($type),' + PROJECT + ',customFields(id,name,$type,' + VALUE + ')';
  const ISSUE = 'id,idReadable,summary,description,created,updated,resolved,visibility($type),commentsCount,reporter(fullName,login),' + PROJECT + ',tags(name,' + COLOR + '),' + FIELDS;
  const COMMENT = 'id,text,created,deleted,author(fullName,login)';
  // what people can change here. Everything else is only shown
  const KINDS = {
    StateIssueCustomField: 'state', StateMachineIssueCustomField: 'machine', SingleEnumIssueCustomField: 'value', SingleOwnedIssueCustomField: 'value',
    SingleVersionIssueCustomField: 'value', SingleBuildIssueCustomField: 'value', SingleUserIssueCustomField: 'user'
  };

  const failure = (code, text, status) => Object.assign(new Error('YouTrack: ' + code), { code, text: text || '', status: status || 0 });
  const list = (value) => (Array.isArray(value) ? value : value === null || value === undefined ? [] : [value]);
  const plain = (text, max) => core.clean(String(text || ''), max || 300);

  // ------------------------------------------------------------------ what YouTrack answers, in the form that the plugins use

  /** Colors go into styles, so nothing but a color gets through. White is what YouTrack says when a value has none. */
  function color(raw) {
    const good = (c) => (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c || '') ? c : '');
    const back = raw && good(raw.background);
    return back && !/^#f+$/i.test(back) ? { back, fore: good(raw.foreground) || '#444' } : null;
  }

  function valueName(value) {
    if (typeof value !== 'object') return plain(value);
    return plain(value.fullName || value.localizedName || value.name || value.presentation || value.text || value.login);
  }

  /** { id, name, label, type, kind, value, valueId, color, resolved, date, canBeEmpty, empty, events }. kind: state | machine | value | user | date | text */
  function field(raw) {
    const about = raw.projectCustomField || {};
    const type = String((about.field && about.field.fieldType && about.field.fieldType.id) || '');
    const values = list(raw.value);
    const first = values[0] && typeof values[0] === 'object' ? values[0] : null;
    const date = /^date/.test(type) && typeof values[0] === 'number' ? values[0] : 0;
    return {
      id: String(raw.id || ''), name: plain(raw.name), label: plain((about.field && about.field.localizedName) || raw.name), type: raw.$type,
      kind: KINDS[raw.$type] || (/^date/.test(type) ? 'date' : 'text'), value: date ? '' : values.map(valueName).filter(Boolean).join(', '),
      valueId: first ? String(first.id || first.login || '') : '', color: first ? color(first.color) : null, resolved: !!(first && first.isResolved), date,
      time: type === 'date and time', canBeEmpty: about.canBeEmpty !== false, empty: plain(about.emptyFieldText),
      events: list(raw.possibleEvents).map((e) => ({ id: String(e.id), name: plain(e.presentation || e.id) }))
    };
  }

  const isState = (f) => f.kind === 'state' || f.kind === 'machine';

  function issue(raw, base) {
    const fields = list(raw.customFields).map(field);
    const named = (name) => fields.find((f) => f.name.toLowerCase() === name) || null;
    const id = core.issueId(raw.idReadable);
    return {
      id, key: String(raw.id || ''), url: base + '/issue/' + encodeURIComponent(id), summary: plain(raw.summary, 1000), resolved: !!raw.resolved,
      restricted: !!raw.visibility && raw.visibility.$type !== 'UnlimitedVisibility',
      description: String(raw.description || ''), created: Number(raw.created) || 0, updated: Number(raw.updated) || 0,
      reporter: raw.reporter ? plain(raw.reporter.fullName || raw.reporter.login) : '', commentsCount: Number(raw.commentsCount) || 0,
      project: { id: String((raw.project && raw.project.id) || ''), key: plain(raw.project && raw.project.shortName), name: plain(raw.project && raw.project.name) },
      tags: list(raw.tags).map((tag) => ({ name: plain(tag.name), color: color(tag.color) })), fields,
      state: fields.find(isState) || null, assignee: named('assignee') || fields.find((f) => f.kind === 'user') || null, priority: named('priority'), type: named('type')
    };
  }

  const comment = (raw) => ({ id: String(raw.id || ''), text: String(raw.text || ''), created: Number(raw.created) || 0,
    author: plain((raw.author && (raw.author.fullName || raw.author.login)) || '') });

  /** Runs over a list, a few at a time, so that a board with a hundred cards does not send a hundred requests at once. */
  async function each(items, run) {
    const results = [];
    let next = 0;
    const worker = async () => {
      while (next < items.length) {
        const mine = next++;
        results[mine] = await run(items[mine], mine);
      }
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, items.length) }, worker));
    return results;
  }

  // ------------------------------------------------------------------ requests

  /** base: as readBase in parts.js returns it. token: a permanent token of the person. */
  function connect({ base, token }) {
    async function ask(method, path, { query, body } = {}, tries = TRIES) {
      // the browser refuses to send other letters, and that would look like a problem of the network
      if (/[^\x21-\x7e]/.test(token)) throw failure('token');
      const search = Object.entries(query || {}).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
      let status = 0;
      let text = '';
      try {
        // the token must not follow a redirect to another address
        const response = await fetch(base + '/api/' + path + (search ? '?' + search : ''), {
          method, headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
          body: body ? JSON.stringify(body) : undefined, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer', signal: stop.signal });
        status = response.status;
        text = await response.text();
      } catch (e) {
        throw failure('network');
      } finally {
        clearTimeout(timer);
      }
      let data = null;
      try {
        data = text ? JSON.parse(text) : {};
      } catch (e) {
        // a page instead of JSON: a proxy, a sign-in page, or not a YouTrack at all
        throw failure(status === 404 ? 'notFound' : 'server', '', status);
      }
      if (status >= 200 && status < 300) return data;
      // two scripts of the app have stored something for the first time at the same moment, and YouTrack undid all that this request did.
      // The rules of the app also run for a comment and for a change of an issue. The words around the name are in the language of the person
      const isClash = !!data && data.error === 'invalid_properties' && /PluggedStringAttribute/.test(text);
      if (isClash && tries > 1) {
        await new Promise((resolve) => { setTimeout(resolve, PAUSE_MS); });
        return ask(method, path, { query, body }, tries - 1);
      }
      // people see this text, and a proxy may repeat the whole request in it
      const said = plain(String((data && (data.error_description || data.error)) || '').split(token).join('…'), 400);
      if (status === 401) throw failure('token', said, status);
      if (status === 403) throw failure('rights', said, status);
      if (status === 404) throw failure('notFound', said, status);
      // a rule with a mistake answers with 500, and people have to know which one it is
      throw failure(!isClash && (status < 500 || (data && data.error_rule_name)) ? 'refused' : 'server', said, status);
    }

    const get = (path, query) => ask('GET', path, { query });
    const at = (id) => 'issues/' + encodeURIComponent(id);
    const row = (raw) => issue(raw, base);

    const youtrack = {
      base,

      /** { login, name } of the person. Guests cannot use the endpoints of an app. */
      async me() {
        const me = await get('users/me', { fields: 'login,fullName,guest' });
        if (!me.login || me.guest) throw failure('token');
        return { login: String(me.login), name: plain(me.fullName || me.login) };
      },

      async projects() {
        const all = await get('admin/projects', { fields: 'id,shortName,name,archived', $top: 1000 });
        return list(all).filter((p) => p && !p.archived).map((p) => ({ id: String(p.id), key: plain(p.shortName), name: plain(p.name) }))
          .sort((a, b) => a.name.localeCompare(b.name));
      },

      /** Issues for an ID, an address, words or a search query. Without a text: the unresolved ones that changed last. */
      async search(text, max) {
        const found = async (query) => list(await get('issues', { query, fields: ROW, $top: max || MAX_FOUND })).map(row);
        const id = core.issueId(text);
        if (id) {
          const exact = await get(at(id), { fields: ROW }).catch((e) => { if (e.code === 'notFound') return null; throw e; });
          if (exact) return [row(exact)];
        }
        const words = String(text || '').trim();
        if (!words) return found('#Unresolved sort by: updated desc');
        try {
          return await found(words);
        } catch (e) {
          // YouTrack refuses texts that look like a wrong search query, such as "Login: error". In quotes everything is allowed
          const quoted = words.replace(/["\\{}]/g, ' ').trim();
          if (e.code !== 'refused') throw e;
          return quoted ? found('"' + quoted + '"') : [];
        }
      },

      issue: async (id) => row(await get(at(id), { fields: ISSUE })),

      /** Issues by ID; null for those that are gone or that the person cannot see. One request each: a single ID that does not exist makes YouTrack refuse a search for many. */
      issues: (ids) => each(ids, async (id) => {
        try {
          return row(await get(at(id), { fields: ROW }));
        } catch (e) {
          // 400: YouTrack cannot read this ID, and the others must not suffer from it
          if (e.code === 'notFound' || e.code === 'rights' || e.status === 400) return null;
          throw e;
        }
      }),

      /** The latest comments, the oldest of them first. count: commentsCount of the issue. */
      async comments(id, count) {
        const skip = Math.max(0, (count || 0) - MAX_COMMENTS);
        return list(await get(at(id) + '/comments', { fields: COMMENT, $skip: skip, $top: MAX_COMMENTS + 20 })).filter((c) => c && !c.deleted).map(comment);
      },

      addComment: async (id, text) => comment(await ask('POST', at(id) + '/comments', { query: { fields: COMMENT }, body: { text } })),

      /** [{ id, name, color }]: what a field can be set to. */
      async options(id, f) {
        if (f.kind === 'machine') return f.events;
        const bundle = f.kind === 'user' ? 'aggregatedUsers(id,fullName,login,banned)' : 'values(id,name,localizedName,archived,' + COLOR + ')';
        const raw = await get(at(id) + '/customFields/' + encodeURIComponent(f.id), { fields: 'projectCustomField(bundle(' + bundle + '))' });
        const all = (raw.projectCustomField && raw.projectCustomField.bundle) || {};
        const options = list(all.aggregatedUsers || all.values).filter((v) => v && !v.archived && !v.banned)
          .map((v) => ({ id: String(v.id || ''), name: valueName(v), color: color(v.color) }));
        return f.kind === 'user' ? options.sort((a, b) => a.name.localeCompare(b.name)) : options;
      },

      /** option: one of options(), or null to empty the field. Returns the issue as it is after that. */
      async set(id, f, option) {
        const change = f.kind === 'machine' ? { event: { id: option.id, $type: 'Event' } } : { value: option ? { id: option.id } : null };
        return row(await ask('POST', at(id), { query: { fields: ISSUE }, body: { customFields: [{ id: f.id, $type: f.type, ...change }] } }));
      },

      /** Fields that people can choose for a new issue, taken from the issue of the project that changed last: YouTrack shows the fields of a project only to its admins. */
      async fieldsOf(project) {
        const last = list(await get('issues', { query: 'project: {' + project.key + '} sort by: updated desc', fields: ISSUE, $top: 1 }))[0];
        if (!last) return { sample: '', fields: [] };
        const sample = row(last);
        return { sample: sample.id, fields: sample.fields.filter((f) => f.kind === 'value' || f.kind === 'user') };
      },

      /** values: [{ field, option }]. */
      async create({ project, summary, description, values }) {
        const customFields = list(values).filter((v) => v.option).map((v) => ({ name: v.field.name, $type: v.field.type, value: { id: v.option.id } }));
        return row(await ask('POST', 'issues', { query: { fields: ISSUE }, body: { project: { id: project.id }, summary, description: description || '', customFields } }));
      },

      /** How many unresolved issues a project has; -1 when YouTrack is still counting. */
      async unresolved(project) {
        const count = async () => Number((await ask('POST', 'issuesGetter/count', { query: { fields: 'count' }, body: { query: 'project: {' + project.key + '} #Unresolved' } })).count);
        for (let i = 0; i < 5; i++) {
          const n = await count();
          if (n >= 0) return n;
          await new Promise((resolve) => { setTimeout(resolve, 400); });
        }
        return -1;
      },

      /** Links designs with the app Design Links for Figma. designs: [{ url, title }]. Returns { already, full, … }, see link in backend.js. */
      async link(id, designs, file) {
        const app = at(id) + '/' + APP + 'backend/designs/';
        const body = { source: 'figma', designs: designs.map((d) => ({ url: d.url, names: { title: d.title, file } })) };
        const answer = await ask('POST', app + 'link', { body }).catch((e) => {
          // a workflow may not let the person change the custom field with the status. The app does that part later by itself
          if (e.code !== 'refused' || e.status === 409) throw e;
          return ask('POST', app + 'link', { body: { ...body, later: true } });
        });
        // YouTrack Server 2025.3 asks Figma for the names in a request of its own, and nobody has to wait for it
        if (answer.since) ask('POST', app + 'refresh', { body: { since: answer.since } }).catch(() => {});
        return answer;
      },

      /** { issues: [{ id, summary, resolved, nodes }], more }: the issues that link to a file. nodes: ids of the linked layers, '' for the whole file. more: there are others. */
      async linked(key) {
        const answer = await get(APP + 'editor/file', { key });
        return { more: answer.more === true, issues: list(answer.issues).map((i) => ({ id: core.issueId(i.id), summary: plain(i.summary, 1000), resolved: !!i.resolved,
          nodes: list(i.nodes).map((n) => (n ? core.nodeId(n) : '')) })).filter((i) => i.id) };
      }
    };
    return youtrack;
  }

  window.YouTrack = { connect, each, MAX_FOUND };
})();
