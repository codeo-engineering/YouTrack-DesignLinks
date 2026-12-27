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
 * The Automation section of the project tab: rules such as "When a design is linked, add the tag Design". Only project admins get
 * it. The server checks every rule (automation.js); this page shows its answer.
 */
import { addTexts, ago, errorText, language, problemOf, t, when } from '../common/i18n.js';
import { button, h, link, notice } from '../common/ui.js';
import { TEXTS } from './automation-texts.js';

addTexts(TEXTS);

const WHEN = ['linked', 'ready', 'completed', 'changed', 'changedReady', 'pull'];
const DO = ['tag', 'field', 'comment', 'email', 'slack', 'teams'];
const CHANNELS = ['slack', 'teams'];
const NAMES = { slack: 'Slack', teams: 'Microsoft Teams' };
// the group of all users
const EVERYBODY = 'All Users';
// a message that was lost stays on the page for a week, also when the next ones arrive
const LOST_MS = 7 * 24 * 3600 * 1000;
// the rules that teams need most, ready to add. busy: only while the issue is in progress
const TEMPLATES = [
  { when: 'linked', do: 'tag', tag: 'Design' },
  { when: 'linked', do: 'teams' },
  { when: 'linked', do: 'email' },
  { when: 'ready', do: 'field' },
  { when: 'ready', do: 'tag', tag: 'Ready for dev' },
  { when: 'changed', do: 'email', busy: true },
  { when: 'pull', do: 'slack' }
];

/** The text as nodes, with what comes from the rule in bold. */
function rich(key, values = {}) {
  return t(key).split(/(\{\w+\})/).map((part) => {
    const value = values[part.slice(1, -1)];
    return part[0] === '{' && value !== undefined ? h('b', {}, value) : part;
  });
}

/** "When a design is linked and State is Open, add the tag Design." A template says less, because nobody has chosen anything yet. */
function sentence(rule, isTemplate) {
  const open = isTemplate && ['field', 'slack', 'email'].includes(rule.do);
  const action = open ? 'any_' + rule.do : rule.do === 'email' && !rule.to ? 'do_reporter' : 'do_' + rule.do;
  return [...rich('when_' + rule.when), ...(rule.busy ? [t('onlyBusy')] : rule.only ? rich('only', rule.only) : []), ', ', ...rich(action, rule), '.'];
}

/**
 * call(path, body): asks the app. youtrack(path, init): asks YouTrack. overview: what backend/project/rules answers.
 * issueUrl(id): '' for an issue that the page does not know. Returns { root, look }; look asks again what the rules have done.
 */
export function createAutomation({ call, youtrack, overview, issueUrl }) {
  const root = h('div', { class: 'fd-auto' });
  const state = { ...overview, draft: null, choosing: false, asking: '', busy: '', wrong: '', info: '', test: '' };
  let toFocus = '';

  const fieldOf = (name) => state.fields.find((field) => field.name === name);

  // ---------------------------------------------------------------- actions

  const partText = (part) => t((TEXTS.en['part_' + part] ? 'part_' : 'pb_') + part);

  /** Runs ask, which returns what the app knows about all rules. */
  async function run(name, ask) {
    if (state.busy) return false;
    Object.assign(state, { busy: name, wrong: '', info: '', test: '', asking: '' });
    render();
    let done = false;
    try {
      Object.assign(state, await ask());
      done = true;
    } catch (e) {
      const { part, status } = problemOf(e);
      state.wrong = part ? partText(part) : errorText(status === 403 ? 'noRights' : status >= 400 && status < 500 ? 'rule' : 'unknown');
    }
    state.busy = '';
    render();
    return done;
  }

  /** The form with a template, a rule of the list, or almost nothing in it. */
  function open(given) {
    const busy = state.fields.find((field) => field.state);
    const value = busy && busy.values.find((name) => /progress|devam|develop|geliştir/i.test(name));
    const assignee = state.people.find((name) => /assignee|atanan/i.test(name)) || state.people[0] || '';
    state.draft = { id: '', on: true, lang: language(), when: 'linked', only: given.busy && value ? { field: busy.name, value } : null, do: 'tag', tag: '', field: '', value: '', to: assignee, channel: '', text: '', ...given };
    Object.assign(state, { choosing: false, asking: '', wrong: '', info: '', test: '' });
    toFocus = 'when';
    render();
  }

  function close(focus) {
    Object.assign(state, { draft: null, choosing: false, wrong: '', test: '' });
    toFocus = focus;
    render();
  }

  /** The app stores no rule whose tag does not exist yet, so that the tag is there before the rule acts. */
  async function save() {
    const draft = { ...state.draft };
    const ask = async () => {
      const answer = await call('project/rules', draft);
      if (!answer.newTag) return answer;
      // when that fails, the app finds no tag that the rule can use, and answers what happens then
      await createTag(answer.newTag).catch(() => null);
      return call('project/rules', { ...draft, tagged: true });
    };
    if (!await run('save', ask)) return;
    state.info = t(state.ownTag ? 'savedNoTag' : draft.on ? 'saved' : 'savedOff');
    close(draft.id ? 'edit:' + draft.id : 'add');
  }

  /**
   * Only its owner and those with whom it is shared can take a tag off an issue, and YouTrack lets no script share one. So a new tag is made
   * here, in the name of who saves the rule. When YouTrack does not allow that, the rule makes a tag of its own the first time it acts.
   */
  async function createTag(name) {
    const groups = await youtrack('groups', { query: { query: EVERYBODY, fields: 'id,name', $top: 1000 } });
    const { id } = groups.find((group) => group.name === EVERYBODY);
    await youtrack('tags', { method: 'POST', query: { fields: 'id' }, body: { name, readSharingSettings: { permittedGroups: [{ id }] }, tagSharingSettings: { permissionBasedTagAccess: true } } });
  }

  async function test() {
    if (state.busy) return;
    const given = { do: state.draft.do, channel: state.draft.channel, lang: state.draft.lang };
    Object.assign(state, { busy: 'test', wrong: '', test: '' });
    render();
    try {
      await call('project/rules/test', given);
      state.test = t(given.do === 'teams' ? 'testedTeams' : 'tested');
    } catch (e) {
      const { part, status } = problemOf(e);
      state.wrong = part ? partText(part) : errorText(status === 403 ? 'noRights' : 'unknown');
    }
    state.busy = '';
    render();
  }

  async function look() {
    const news = await call('project/rules').catch(() => null);
    if (!news || state.busy || state.draft || state.asking) return;
    Object.assign(state, news);
    render();
  }

  // ---------------------------------------------------------------- the form

  /** A list to choose from. options: [[value, label]]. */
  function choice(name, value, options, onchange) {
    const select = h('select', { class: 'fd-input', id: 'fd-' + name, 'data-focus': name, onchange: () => onchange(select.value) },
      options.map(([key, label]) => h('option', { value: key }, label)));
    select.value = value;
    // a value that the project no longer has
    if (select.value !== value) select.value = '';
    return select;
  }

  function line(name, label, value, placeholder, max) {
    const input = h('input', { class: 'fd-input', id: 'fd-' + name, 'data-focus': name, type: 'text', maxlength: max, placeholder, autocomplete: 'off',
      oninput: () => { state.draft[name] = input.value; },
      onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) save(); } });
    input.value = value;
    return row(label, name, input);
  }

  const row = (label, name, ...controls) => h('div', { class: 'fd-auto-row' }, h('label', { for: 'fd-' + name }, label), h('div', { class: 'fd-auto-controls' }, controls));
  const hint = (key) => h('p', { class: 'fd-muted fd-auto-hint' }, t(key));
  const set = (values) => { Object.assign(state.draft, values); render(); };
  const valuesOf = (name) => [['', t('choose')], ...((fieldOf(name) || {}).values || []).map((value) => [value, value])];

  /** What the chosen action needs to know. */
  function details(draft) {
    if (draft.do === 'tag') return [line('tag', t('labelTag'), draft.tag, '', 100), hint('hint_tag')];
    if (draft.do === 'field') {
      return [row(t('labelField'), 'field', choice('field', draft.field, [['', t('choose')], ...state.fields.map((field) => [field.name, field.name])], (field) => set({ field, value: '' })),
        draft.field ? h('span', { class: 'fd-auto-pair' }, h('label', { for: 'fd-value' }, t('labelIs')), choice('value', draft.value, valuesOf(draft.field), (value) => set({ value }))) : null), hint('hint_field')];
    }
    const words = [line('text', t('labelText'), draft.text, '', 500),
      row(t('labelLang'), 'lang', choice('lang', draft.lang, [['en', t('english')], ['tr', t('turkish')]], (lang) => set({ lang })))];
    if (draft.do === 'email') {
      return [row(t('labelTo'), 'to', choice('to', draft.to, [...state.people.map((name) => [name, t('personIn', { name })]), ['', t('reporter')]], (to) => set({ to }))), hint('hint_email'), ...words];
    }
    if (draft.do === 'slack') return [line('channel', t('labelChannel'), draft.channel, t('channelHint'), 81), hint('hint_slack'), ...words, hint('hint_restricted')];
    if (draft.do === 'teams') return [hint('hint_teams'), ...words, hint('hint_restricted')];
    return words;
  }

  function form() {
    const draft = state.draft;
    const only = draft.only || { field: '', value: '' };
    const isMessage = CHANNELS.includes(draft.do);
    const missing = isMessage ? state[draft.do] : '';
    return h('div', { class: 'fd-auto-form', role: 'group', 'aria-label': t('form') },
      row(t('labelWhen'), 'when', choice('when', draft.when, WHEN.map((name) => [name, t('say_' + name)]), (value) => set({ when: value }))),
      TEXTS.en['hint_' + draft.when] ? hint('hint_' + draft.when) : draft.when === 'changedReady' ? hint('hint_changed') : null,
      row(t('labelOnly'), 'only', choice('only', only.field, [['', t('always')], ...state.fields.map((field) => [field.name, field.name])], (field) => set({ only: field ? { field, value: '' } : null })),
        only.field ? h('span', { class: 'fd-auto-pair' }, h('label', { for: 'fd-onlyValue' }, t('labelIs')), choice('onlyValue', only.value, valuesOf(only.field), (value) => set({ only: { field: only.field, value } }))) : null),
      row(t('labelDo'), 'do', choice('do', draft.do, DO.map((name) => [name, t('act_' + name)]), (value) => set({ do: value }))),
      ...details(draft),
      missing ? notice('info', t('pb_' + missing)) : null,
      state.wrong ? notice('error', state.wrong) : state.test ? notice('info', state.test) : null,
      h('div', { class: 'fd-row fd-auto-end' },
        button(t('save'), { class: 'fd-button-main', disabled: !!state.busy, 'data-focus': 'save', onclick: save }),
        isMessage ? button(t(state.busy === 'test' ? 'testing' : 'test'), { disabled: !!state.busy || !!missing, 'data-focus': 'test', onclick: test }) : null,
        button(t('cancel'), { 'data-focus': 'cancel', onclick: () => close(draft.id ? 'edit:' + draft.id : 'add') })));
  }

  // ---------------------------------------------------------------- the list

  /** What the rule did in an issue. */
  function did({ at, issue, problem }) {
    const url = issueUrl(issue);
    const values = { id: url ? link(issue, url) : issue, time: h('span', { title: when(at) }, ago(at)), problem: problem ? t('pb_' + problem) : '' };
    const parts = t(problem ? 'failed' : 'lastRun').split(/(\{\w+\})/).map((part) => (part[0] === '{' ? values[part.slice(1, -1)] : part));
    return h('div', { class: problem ? 'fd-auto-problem' : 'fd-muted' }, parts);
  }

  function lastRuns(rule) {
    const last = state.log[rule.id];
    if (!last) return [h('div', { class: 'fd-muted' }, t('notRun'))];
    return [last, last.failed].filter((one) => one && (one === last || Date.now() - one.at < LOST_MS)).map(did);
  }

  function ruleRow(rule) {
    if (state.draft && state.draft.id === rule.id) return h('li', { class: 'fd-auto-rule fd-auto-edit' }, form());
    const words = sentence(rule);
    const missing = CHANNELS.includes(rule.do) && state[rule.do];
    const problem = missing ? t('pb_' + missing) : rule.on && state.silent[rule.do] ? t('silent', { service: NAMES[rule.do], time: ago(state.silent[rule.do]) }) : '';
    return h('li', { class: 'fd-auto-rule' + (rule.on ? '' : ' fd-auto-off') },
      h('button', { type: 'button', class: 'fd-switch', role: 'switch', 'aria-checked': String(rule.on), 'aria-label': words.map((part) => part.textContent || part).join(''), title: t(rule.on ? 'ruleOn' : 'ruleOff'),
        disabled: !!state.busy, 'data-focus': 'turn:' + rule.id, onclick: () => run('turn', () => call('project/rules/turn', { id: rule.id, on: !rule.on })) }),
      h('div', { class: 'fd-auto-text' }, h('div', {}, words), ...lastRuns(rule), problem ? h('div', { class: 'fd-auto-problem' }, problem) : null),
      state.asking === rule.id
        ? h('div', { class: 'fd-row fd-auto-ask' }, h('span', {}, t('deleteAsk')),
          button(t('deleteIt'), { class: 'fd-button-main', 'data-focus': 'delete', onclick: () => { toFocus = 'add'; run('remove', () => call('project/rules/remove', { id: rule.id })); } }),
          button(t('cancel'), { onclick: () => { state.asking = ''; toFocus = 'ask:' + rule.id; render(); } }))
        : h('div', { class: 'fd-row' },
          button(t('edit'), { disabled: !!state.busy, 'data-focus': 'edit:' + rule.id, onclick: () => open(rule) }),
          button(t('deleteIt'), { disabled: !!state.busy, 'data-focus': 'ask:' + rule.id, onclick: () => { Object.assign(state, { asking: rule.id, info: '', wrong: '' }); toFocus = 'delete'; render(); } })));
  }

  const templateRow = (words, label, given) => h('li', { class: 'fd-auto-rule' }, h('div', { class: 'fd-auto-text' }, words),
    button(label, { 'data-focus': 'template', onclick: () => open(given) }));

  function templates() {
    return h('div', { class: 'fd-auto-templates' }, h('p', {}, t('chooseTemplate')),
      h('ul', { class: 'fd-auto-rules' }, TEMPLATES.map((one) => templateRow(sentence(one, true), t('use'), one)), templateRow(t('custom'), t('customUse'), {})),
      state.rules.length ? button(t('cancel'), { onclick: () => close('add') }) : null);
  }

  function render() {
    const active = document.activeElement && root.contains(document.activeElement) ? document.activeElement.dataset.focus : '';
    const choosing = !state.draft && (state.choosing || !state.rules.length);
    root.replaceChildren(...[
      h('div', { class: 'fd-auto-head' }, h('p', {}, t('autoIntro')),
        state.rules.length && !state.draft && !choosing ? button(t('addRule'), { class: 'fd-button-main', disabled: !!state.busy || state.full, title: state.full ? t('part_full') : null, 'data-focus': 'add',
          onclick: () => { Object.assign(state, { choosing: true, info: '', wrong: '', asking: '' }); toFocus = 'template'; render(); } }, 'plus') : null),
      !state.draft && state.wrong ? notice('error', state.wrong) : null,
      !state.draft && state.info ? notice('info', state.info) : null,
      choosing ? templates() : null,
      state.draft && !state.draft.id ? form() : null,
      state.rules.length ? h('ul', { class: 'fd-auto-rules' }, state.rules.map(ruleRow)) : null
    ].filter(Boolean));
    const target = toFocus || active;
    const el = target && root.querySelector('[data-focus="' + CSS.escape(target) + '"]');
    if (el && !el.disabled) el.focus();
    toFocus = '';
  }

  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || state.busy) return;
    if (state.draft) close(state.draft.id ? 'edit:' + state.draft.id : 'add');
    else if (state.asking) { toFocus = 'ask:' + state.asking; state.asking = ''; render(); }
  });
  render();
  return { root, look };
}
