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
 * What the automation writes: comments, e-mails, and messages to channels in Slack and Microsoft Teams.
 *
 * Names of designs, summaries and names of people come from others, so each form escapes them in its own way.
 *
 * Slack and Teams want a secret, and YouTrack keeps secrets only in the settings of an app. So the app uses the token of a Slack
 * app, which can write to the channels that somebody has invited it to, and for Teams a workflow in Power Automate. The signature
 * at the end of its address is the secret and has a field of its own. The server sends messages to these two services only.
 *
 * After a service has not answered, the app asks it for something first that does nothing: a message without the secret and without any
 * words. Whatever it says then, it is there again.
 */
const core = require('./figma-core');
const web = require('./web');
const { isRestricted, log, text } = require('./common');

const MAX_LINES = 10;
// of names in channels, and of the names of files in addresses there
const MAX_NAME = 120;
const MAX_SLUG = 20;
// Slack makes several messages of a text with more than 4,000 characters
const MAX_SLACK = 3900;
const TEAMS = /^(https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:logic\.azure\.com|api\.powerplatform\.com)(?::443)?\/[\w.~%/-]+)\?([\w.~%&=/+-]+)$/i;

const TEXTS = {
  en: {
    linked: ['A Figma design was linked', '{n} Figma designs were linked'],
    ready: ['A Figma design is ready for development', '{n} Figma designs are ready for development'],
    completed: ['A Figma design is completed', '{n} Figma designs are completed'],
    changed: ['A Figma design has changed', '{n} Figma designs have changed'],
    changedReady: ['A Figma design that is ready for development has changed', '{n} Figma designs that are ready for development have changed'],
    pull: ['There is a pull request for an issue with a Figma design', 'There is a pull request for an issue with {n} Figma designs'],
    by: 'last change by {name}', more: 'and {n} more', open: 'Open the issue', why: 'Sent by an automation of the project {project}.',
    test: 'This is a test from the project {project} in YouTrack. Messages about Figma designs will arrive here.'
  },
  tr: {
    linked: ['Bir Figma tasarımı bağlandı', '{n} Figma tasarımı bağlandı'],
    ready: ['Bir Figma tasarımı geliştirmeye hazır', '{n} Figma tasarımı geliştirmeye hazır'],
    completed: ['Bir Figma tasarımı tamamlandı', '{n} Figma tasarımı tamamlandı'],
    changed: ['Bir Figma tasarımı değişti', '{n} Figma tasarımı değişti'],
    changedReady: ['Geliştirmeye hazır bir Figma tasarımı değişti', 'Geliştirmeye hazır {n} Figma tasarımı değişti'],
    pull: ['Figma tasarımı olan bir kayıt için pull request var', '{n} Figma tasarımı olan bir kayıt için pull request var'],
    by: 'son değiştiren: {name}', more: 've {n} tane daha', open: 'Kaydı aç', why: 'Bunu {project} projesindeki bir otomasyon gönderdi.',
    test: 'Bu, YouTrack\'teki {project} projesinden gelen bir denemedir. Figma tasarımlarıyla ilgili mesajlar buraya gelecek.'
  }
};

const fill = (words, values) => words.replace(/\{(\w+)\}/g, (all, name) => (values[name] === undefined ? all : String(values[name])));

/** An address that cannot end the link around it. */
const address = (url) => String(url).replace(/[\s<>()[\]{}|\\^`"']/g, (c) => ({ '(': '%28', ')': '%29', '\'': '%27' })[c] || encodeURIComponent(c));

// ------------------------------------------------------------------ what there is to say

/** In help desk projects people from outside read the comments and get the e-mails to the reporter. They need no names of people in Figma. */
const isOutside = (rule) => rule.do === 'comment' || (rule.do === 'email' && !rule.to);

/** The file of a design, and who changed it last. */
function details(words, item, rule) {
  const file = item.file && item.file !== core.title(item) ? item.file : '';
  const by = item.err || isOutside(rule) ? '' : item.by;
  // e-mail programs and channels make links of addresses in names, also without https
  return [file, by ? fill(words.by, { name: by }) : ''].filter(Boolean).join(', ').replace(/:\/\//g, ':\u200b//').replace(/\.(?=[a-z]{2})/gi, '.\u200b');
}

/** { words, head, lines: [{ name, url, more }], left }. events: what happened, all of the type that the rule waits for. */
function content(store, rule, events) {
  const words = TEXTS[rule.lang];
  const pulls = rule.when === 'pull' ? events.map((event) => ({ name: event.name || event.url, url: event.url, more: '' })) : [];
  const designs = rule.when === 'pull' ? store.items : events.map((event) => core.find(store, event.id)).filter(Boolean);
  const lines = pulls.concat(designs.map((item) => ({ name: core.title(item), url: item.url, more: details(words, item, rule) })));
  return {
    words: words, head: rule.text || fill(words[rule.when][designs.length > 1 ? 1 : 0], { n: designs.length }),
    lines: lines.slice(0, MAX_LINES), left: Math.max(lines.length - MAX_LINES, 0)
  };
}

const rest = (about) => (about.left ? [fill(about.words.more, { n: about.left })] : []);

/** The Markdown of a comment. */
function comment(about) {
  const lines = about.lines.map((line) => '[' + core.plain(line.name) + '](' + address(line.url) + ')' + (line.more ? ', ' + core.plain(line.more) : '')).concat(rest(about));
  return about.head + (lines.length === 1 ? ': ' + lines[0] : ':\n\n' + lines.map((line) => '- ' + line).join('\n'));
}

/** { subject, body } of an e-mail; the body is HTML. */
function mail(issue, about) {
  const html = (words) => String(words || '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const link = (name, url) => '<a href="' + html(address(url)) + '">' + html(name) + '</a>';
  const lines = about.lines.map((line) => link(line.name, line.url) + (line.more ? ', ' + html(line.more) : '')).concat(rest(about));
  return {
    subject: '[' + issue.id + '] ' + about.head,
    body: '<p>' + html(about.head) + '</p><p>' + link(issue.id + ' ' + String(issue.summary || ''), issue.url) + '</p><ul>' +
      lines.map((line) => '<li>' + line + '</li>').join('') + '</ul><p>' + html(fill(about.words.why, { project: issue.project.name })) + '</p>'
  };
}

/**
 * What a channel may read: about an issue that not everybody can see, only that something happened. Names are shorter there, also in addresses:
 * a letter of Chinese or Russian needs up to nine characters in an address.
 */
function forChannel(issue, about) {
  const hidden = isRestricted(issue);
  const lines = [{ name: issue.id + (hidden ? '' : ' ' + String(issue.summary || '')), url: issue.url, more: '' }].concat(hidden ? [] : about.lines);
  const short = (words) => (words.length > MAX_NAME ? core.cut(words, MAX_NAME).trim() + '…' : words);
  return Object.assign({}, about, {
    lines: lines.map((line) => ({ name: short(line.name), url: core.shortUrl(line.url, MAX_SLUG), more: short(line.more) })), left: hidden ? 0 : about.left, url: issue.url
  });
}

/** The message that shows whether a channel can be reached. */
const trial = (project, lang) => ({ words: TEXTS[lang], head: fill(TEXTS[lang].test, { project: project.name }), lines: [], left: 0, url: '' });

// ------------------------------------------------------------------ the two services

function teams(ctx) {
  const given = text(ctx, 'teamsAddress');
  if (/[?&]sig=[^&]/i.test(given)) return { problem: 'teamsSplit' };
  if (!given || !ctx.settings.teamsSignature) return { problem: 'teamsNone' };
  const parts = TEAMS.exec(given.replace(/&sig=?$/i, ''));
  return parts ? { base: parts[1], query: core.readQuery(parts[2]) } : { problem: 'teamsAddress' };
}

const SLACK = 'https://slack.com';
const POST_MESSAGE = '/api/chat.postMessage';

const SERVICES = {
  slack: {
    probe: () => ({ base: SLACK, path: POST_MESSAGE }),
    missing: (ctx) => (ctx.settings && ctx.settings.slackToken ? '' : 'slackNone'),
    request: (ctx, rule, about) => {
      const safe = (words) => String(words || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      // Slack writes bold only what follows the asterisk at once
      const lines = ['*' + safe(about.head.replace(/\*/g, ' ').trim()) + '*'].concat(about.lines.map((line) =>
        '<' + safe(address(line.url)) + '|' + safe(line.name) + '>' + (line.more ? ', ' + safe(line.more) : '')));
      const textOf = (count) => lines.slice(0, count).concat(rest({ words: about.words, left: about.left + lines.length - count })).join('\n');
      let count = lines.length;
      while (count > 2 && textOf(count).length > MAX_SLACK) count -= 1;
      return {
        base: SLACK, path: POST_MESSAGE, method: 'POST', bearer: ctx.settings.slackToken,
        body: { channel: rule.channel, parse: 'none', unfurl_links: false, unfurl_media: false, text: textOf(count) }
      };
    },
    // Slack answers 200 to everything and tells in the answer what is wrong
    read: (code, body) => {
      let answer = null;
      try {
        answer = JSON.parse(body);
      } catch (e) {
        // a page of a proxy
      }
      const is = (words) => words.test(answer.error);
      if (!answer || is(/timeout|_error$|unavailable|^team_added_to_org$|^org_login_required$/)) {
        log('slack has a problem', answer ? answer.error : 'no JSON in the answer');
        // Slack says of its errors that the message may be in the channel all the same
        return answer && is(/_error$/) ? 'unsure' : 'noAnswer';
      }
      if (is(/rate_?limited|^message_limit_exceeded$/)) return 'busy';
      if (answer.ok) return '';
      log('Slack refused a message', answer.error);
      if (is(/channel|archived|^restricted_action|^team_(?:not_found|access_not_granted)$/)) return 'slackChannel';
      return is(/auth|token|scope|account|permission/) ? 'slackToken' : 'slackRefused';
    }
  },
  teams: {
    probe: (ctx) => teams(ctx),
    missing: (ctx) => teams(ctx).problem || '',
    request: (ctx, rule, about) => {
      // the text of a card has formats, too, and there is no way to switch them off
      const safe = (words) => String(words || '').replace(/[\\`*_~[\](){}#<>|]/g, ' ').replace(/\s+/g, ' ').trim();
      const block = (words, more) => Object.assign({ type: 'TextBlock', text: words, wrap: true }, more);
      const lines = about.lines.map((line) => '[' + (safe(line.name) || 'Figma') + '](' + address(line.url) + ')' + (line.more ? ', ' + safe(line.more) : '')).concat(rest(about));
      const { base, query } = teams(ctx);
      return {
        base: base, query: Object.assign(query, { sig: ctx.settings.teamsSignature }), method: 'POST',
        body: { type: 'message', attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', contentUrl: null, content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', type: 'AdaptiveCard', version: '1.4',
          body: [block(safe(about.head), { weight: 'Bolder' })].concat(lines.map((line) => block(line, { spacing: 'Small' }))),
          actions: about.url ? [{ type: 'Action.OpenUrl', title: about.words.open, url: about.url }] : []
        } }] }
      };
    },
    read: (code, body) => {
      // Power Automate answers with nothing or with JSON. A page comes from a proxy or from the sign-in of a network
      if (/^\s*</.test(body)) {
        log('teams has a problem', 'a page instead of an answer');
        return 'noAnswer';
      }
      if (code >= 200 && code < 300) return '';
      const [, why] = /"code"\s*:\s*"(\w+)"/.exec(body) || [];
      log('Teams refused a message', 'answer ' + code + (why ? ', ' + why : ''));
      return 'teamsRefused';
    }
  }
};

/** '' when the settings have what the service needs, or the code of a problem. */
const missing = (ctx, service) => SERVICES[service].missing(ctx);

/** The request for a message, see web.js. rule: { do, channel }. */
const request = (ctx, rule, about) => SERVICES[rule.do].request(ctx, rule, about);

/** The request that finds out whether a service answers again. */
const probe = (ctx, service) => Object.assign(SERVICES[service].probe(ctx), { method: 'POST', body: {} });

/**
 * '' when the service has taken the message, or the code of a problem. The workflow for Teams posts it only after its answer. After noAnswer it
 * is worth trying again. unsure: the service got the message and did not say what it did with it. busy: it wants no more messages now.
 */
function read(service, response) {
  const code = (response && response.code) || 0;
  if (!code) {
    const cause = web.cause(response);
    log('no connection to ' + service, cause || 'no answer');
    return web.isLate(response) ? 'unsure' : 'noAnswer';
  }
  if (code === 429) return 'busy';
  if (code < 500) return SERVICES[service].read(code, String(response.response || response.body || ''));
  log(service + ' has a problem', 'answer ' + code);
  return 'noAnswer';
}

module.exports = { TEXTS: TEXTS, content: content, comment: comment, mail: mail, forChannel: forChannel, trial: trial, missing: missing, request: request, probe: probe, read: read };
