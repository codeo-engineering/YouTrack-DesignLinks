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
 * When the scheduled rules send their requests.
 *
 * YouTrack has only one place for all that a scheduled rule does, whatever the project: its searches, its actions, and its async
 * functions. When an answer arrives while something else is in this place, YouTrack drops it, and the chain of requests ends there.
 * HTTP handlers and rules for changes have a place for each run. And YouTrack sends two async requests at a time, for all apps together.
 *
 * So the actions of the scheduled rules send nothing themselves. They start one chain for each project, and the chains of all projects
 * take turns, one after the other, while the rule has nothing to do. If YouTrack drops one all the same, a later run of the rule
 * starts another one. A project with many files gets several chains in one run, as long as there is time. Each of them starts in another
 * issue, because YouTrack allows only one async call for each run of a script.
 *
 * In the package for YouTrack Server 2025.3 nothing can wait for a later turn: the chains of all projects run inside one run of the rule, one
 * after the other, and always in the same order. After three minutes YouTrack would stop the rule, undo the chain that is on its way, and
 * leave out all others. So a run comes to its end before the next one is due, and a project that finds no time left tells when it had its
 * last turn. In the next run those that have waited longest come first: the others leave them enough time and requests, see hasRoom.
 *
 * Kept by the app, for each rule: { until, each, run, count, last, minute, sent, asked, slow, careful, rest, needs, cards }
 *   until   when the next turn is free. each: how long the first turn of a project is on average
 *   count   how many projects have started a chain in this run of the rule, run: the minute. last: how many in the run before
 *   sent    how many requests the rule has sent in this minute. asked: how many of them were of the kind that Figma limits most
 *   slow    until then the rule sends fewer requests of the other kinds, because Figma has refused one of them. careful: how long this lasts.
 *           rest: none until then
 *   tight   when Figma has refused one of the most limited kind. held: until then Figma wanted none of them when people left them to the rule, see hold
 *   needs   projects that have gone without one of the most limited requests: [since when, minute in which they have a turn again]. In the
 *           package for 2025.3 it is the number of the run. See partOf
 *   cards   the minutes in which the last messages went to Teams
 * Only in the package for 2025.3: { first, until, runs, seen, over, acts, plan, late, waits, old, leave, took, asks }
 *   first   when this run of the rule has begun. until: when its time is over. runs: its number
 *   seen    the last sign of the run. over: when the last chain has come to its end
 *   acts    how long the actions of this run have taken without the chains. plan: those of the last run, as long as this one takes, too
 *   late    when a run has last taken the place of the next one
 *   waits   the places of the projects without a turn in this run. old: those of the last run that are still to come. leave: how many of them
 *           the chain has to leave enough for
 *   took    how long a chain takes on average. asks: ten times the number of its requests
 * Kept in the project, for each rule: { began, at, until, extra, spare, lost, more, took, pace, steps, needs, vain, dry, place }
 *   began   when the rule has started the last chain. at: when its first step is due, or its last sign of life. until: the end of its turn
 *   extra   how many more chains the same run of the rule may start. spare: 1 when the chain had time that no other project needed
 *   lost    how many chains in a row did not come to an end, the last one included
 *   more    1 when the last chain has left something for the next run
 *   took    how long its first step lasted. pace: how long one request. steps: how many it has sent
 *   needs   since when it has gone without one of the most limited requests, although it needs one. vain: 1 when it could do nothing without it
 *   dry     since when Figma has refused all of them
 *   place   its place in the queue, only in the package for 2025.3: the time of its last turn, more or less. See placeOf
 * Kept by the app, for Figma (only the check rule asks here), for Slack and for each workflow of Teams: { since, until, asked, back, slow, last },
 * see isSilent
 *   since   when it was asked for the first time and did not answer. It has done nothing for the app since then. until: so long it is left alone
 *   asked   when the first of the requests went out that still wait for an answer. back: when it answered again
 *   slow    1 when somebody has waited for its answer in vain for some seconds. 2 when one of its neighbors has answered again since then
 *   last    when somebody has waited in vain for the last time
 */
const { ROUND_MS, RULE_FIRST_MS, sumOf } = require('./figma-api');
const core = require('./figma-core');
const web = require('./web');

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
// second: when the rule runs. wait: it works on the issues of all projects first, and the automation has more to do there. chains: how many
// a project gets at most in one run. least: with fewer requests a chain does not get on: one for a file, one for its frames, and one for their
// picture or for the second account. In the package for 2025.3 each issue sends its own messages, so there is a chain for each of them, and
// all projects together get so many in a run (most) before the others have to wait
const CHECK = { second: 0, wait: 5 * SECOND_MS, chains: 5, least: 3, most: 8, turns: 'fdTurnsCheck', chain: 'fdChainCheck' };
const TALK = { second: 30, wait: 10 * SECOND_MS, chains: web.WAITS ? 50 : 1, least: 1, most: 24, turns: 'fdTurnsTalk', chain: 'fdChainTalk' };
// nine requests need about this long. A chain that needs longer goes on as long as nobody else waits, and nobody waits for the first requests
const TURN_MS = 5 * SECOND_MS;
// and this long when the answers are slow
const LONG_TURN_MS = 11 * SECOND_MS;
const MIN_STEPS = 3;
const MAX_TOOK_MS = 20 * SECOND_MS;
const MAX_PACE_MS = 15 * SECOND_MS;
// all projects together get so many turns in a run before a project gets another one, and that has to be over so long after the first start. One with
// very many files gets up to MAX_CHAINS in any case
const MAX_TURNS = 10;
const MAX_CHAINS = 4;
// when Figma wants fewer requests, a minute has enough for four chains with nine requests each
const SLOW_TURNS = 4;
const EXTRA_MS = 50 * SECOND_MS;
// a project that has had its turn in these five minutes gets another one only in the first part of a minute, see spareUntil. A turn is hardly shorter
const SPARE_MS = 50 * SECOND_MS;
const LEAST_TURN_MS = 1500;
// and then the next run of the rule comes
const BEFORE_MS = 4 * SECOND_MS;
// one request may take 15 seconds
const SIGN_MS = 10 * SECOND_MS;
const SILENT_MS = 40 * SECOND_MS;
// a run of the rule starts one chain for each project, although it has several issues of it, and all of them in its first seconds. When it is
// still at work shortly before the chain is due, the chain has to wait longer
const ONCE_MS = 50 * SECOND_MS;
const SOON_MS = 3 * SECOND_MS;
const MAX_LOST = 5;
const MAX_WAITS = 4;
// scripts of YouTrack Server 2025.3 wait for the answers, and have to come to an end: a chain, and all of them together
const MAX_RUN_MS = 45 * SECOND_MS;
const LONGEST_RUN_MS = 150 * SECOND_MS;
// the actions of a run follow each other closely, and between two runs there are the searches of all projects
const GAP_MS = SECOND_MS;
const FULL_STEPS = 9;
// a run that begins so late takes the place of the next one
const LEAST_RUN_MS = 30 * SECOND_MS;
const MAX_WAITING = 60;
// nobody waits longer for a turn
const LONGEST_MS = HOUR_MS;
// Figma allows 10 to 20 of its most limited requests a minute, and people who open issues need some of them. So the rule sends five in a
// minute, for all projects together. A project that comes later gets one all the same, up to the second number
const FILE_REQUESTS = 5;
const MOST_REQUESTS = 9;
// and one of them is left for projects that have not had their turn yet
const SPARE_REQUESTS = 4;
// and 50 to 150 of the others, depending on the plan. Nobody tells the app which, so it finds out
const ALL_REQUESTS = 40;
// Only in the package for 2025.3, where nothing else ends a run that sends many: so many before that. Mostly 100 are allowed, and people need some
const MANY_REQUESTS = 80;
// all projects together can check about so many files in a minute, see isItsRound in paces.js
const FILES_EACH_MINUTE = web.WAITS ? MANY_REQUESTS : 40;
// after a refused one it sends fewer for so long, and twice as long each time when Figma soon refuses another one
const SLOW_MS = 15 * MINUTE_MS;
const LONGEST_SLOW_MS = 24 * HOUR_MS;
// a project has got none of the most limited requests for so long, because people use them up, maybe in another project
const DRY_MS = 5 * MINUTE_MS;
// Teams takes 25 messages of a workflow in five minutes. The workflow takes more, and some of them never arrive
const MAX_CARDS = 24;
const SERVICES = 'fdServices';
const FIGMA = 'figma';
// a service that needs longer for its answer may not answer at all
const ANSWER_MS = 3 * SECOND_MS;
// while Figma does not answer, so many projects try it in a minute
const MAX_TRIES = 3;
// so long a silent service is left alone: a quarter of the time for which it has been silent, within these limits
const LEAST_REST_MS = 50 * SECOND_MS;
const MOST_REST_MS = 5 * MINUTE_MS;

const read = (entity, name) => core.parse(entity.extensionProperties[name]);
const number = (value) => Number(value) || 0;

function write(entity, name, values) {
  entity.extensionProperties[name] = JSON.stringify(values);
}

function chainOf(project, rule) {
  const kept = read(project, rule.chain);
  const names = ['began', 'at', 'until', 'extra', 'spare', 'lost', 'more', 'took', 'pace', 'steps', 'needs', 'vain', 'dry', 'place'];
  const chain = names.reduce((all, name) => Object.assign(all, { [name]: number(kept[name]) }), {});
  // nobody has waited since a time of the future: the clock of the server was wrong
  ['needs', 'dry', 'place'].forEach((name) => { if (chain[name] > Date.now() + MINUTE_MS) chain[name] = 0; });
  return chain;
}

/** 'busy' while a chain is on its way or waits for its turn, 'again' when the last one has left something or was dropped, or ''. */
function stateOf(project, rule) {
  const chain = chainOf(project, rule);
  const now = Date.now();
  const silent = now - chain.at;
  // none begins in the future: the clock of the server was wrong
  if (chain.lost && chain.began <= now && silent < SILENT_MS && silent > -LONGEST_MS) return 'busy';
  // after five minutes the project has its normal turn, whether there was something left or not
  return silent < ROUND_MS && (chain.more || (chain.lost && chain.lost <= MAX_LOST)) ? 'again' : '';
}

/** Has the last chain begun in the hour before this one? */
const isNewHour = (project, rule, now) => Math.floor(now / HOUR_MS) - Math.floor(chainOf(project, rule).began / HOUR_MS) === 1;

/** Has the project started a chain since then? */
const hasBegun = (project, rule, since) => chainOf(project, rule).began >= since;

/** How long does it take to find out what there is to do? */
const tookOf = (project, rule) => chainOf(project, rule).took;

/** Has YouTrack dropped so many chains in a row that another one is hardly worth a try? */
const isStuck = (project, rule) => chainOf(project, rule).lost > MAX_LOST;

const untilRun = (rule, at) => MINUTE_MS - (at - rule.second * SECOND_MS) % MINUTE_MS;
const minuteOf = (now) => Math.floor(now / MINUTE_MS);
/** What is left of this time is not longer than all of it, or the clock of the server was ahead when Figma refused the request. */
const isSlow = (given, now) => number(given.slow) > now && number(given.slow) <= now + Math.min(number(given.careful), LONGEST_SLOW_MS) + MINUTE_MS;
/** So many requests may the rule still send in this minute. */
const leftOf = (given, now) => (isSlow(given, now) ? ALL_REQUESTS : web.WAITS ? MANY_REQUESTS : Infinity) - sentIn(given, now).sent;
/** Has it just refused one of the most limited? */
const isTight = (given, now) => number(given.tight) <= now && now - number(given.tight) < 2 * ROUND_MS;
/** Figma wants fewer requests, and there are so few projects that each has time for its part of them, also when the answers are slow. */
const isLong = (given, now) => isSlow(given, now) && Math.max(number(given.count), number(given.last)) <= SLOW_TURNS;
const turnMs = (given, now) => (isLong(given, now) ? LONG_TURN_MS : TURN_MS);

/**
 * Only in the package for 2025.3: has a run of the rule taken the place of another one in the last five minutes? Then each run is for all
 * projects. Otherwise the rule would miss the minute of some of them, and it could be the same ones every time.
 */
const isLate = (ctx, rule) => web.WAITS && Math.abs(Date.now() - number(read(ctx.globalStorage, rule.turns).late)) < ROUND_MS;

/** Is there so much time left until the rule runs again? In the package for 2025.3 nothing comes in between. */
const hasTime = (rule, ms) => web.WAITS || untilRun(rule, Date.now()) > ms + BEFORE_MS;

/** The minute of now, or in the package for 2025.3 the number of the run. */
const turnOf = (given, now) => (web.WAITS ? number(given.runs) : minuteOf(now));

/** The project needs one of the most limited requests, since then, and has its turn at that time, see turnOf. Or it has come, and there is no other. */
function expect(given, since, turn) {
  const others = (given.needs || []).filter(([one, at]) => one !== since && at >= turnOf(given, Date.now()));
  given.needs = (turn ? others.concat([[since, turn]]) : others).sort((a, b) => a[0] - b[0]).slice(0, MAX_WAITING);
}

/**
 * How long is the next turn of a project? When its last chain has left nothing, or only what needs one of the most limited requests, the next
 * one is not much longer, so that many small projects fit into a minute.
 */
function lengthOf(rule, given, last, now) {
  // one message is worth a turn, too, and a service that does not answer must not keep all others waiting. But a message whose answer is lost goes
  // out twice, so the next one leaves more time to it
  const longest = Math.max(turnMs(given, now), rule === TALK ? 0 : MIN_STEPS * last.pace);
  const needed = (rule === TALK ? Math.max(last.steps, 2) + 1 : Math.max(last.steps, 1)) * last.pace + SECOND_MS;
  const isLonger = (last.more && !last.needs) || last.lost > 0 || !last.pace;
  return Math.round((isLonger ? longest : Math.min(longest, needed)) + last.took);
}

/**
 * A project that has had its turn already gets another one only if it is over so long after the run has begun. others: so many projects have theirs
 * in a minute, and some of them may come later. In the package for 2025.3 it is the time when the chain has to begin, and nobody can stop it.
 */
function spareUntil(given, others) {
  const length = number(web.WAITS ? given.took : given.each) || TURN_MS;
  return Math.min(MINUTE_MS - BEFORE_MS - Math.ceil(others) * length - (web.WAITS ? 2 * TURN_MS : 0), SPARE_MS);
}

/** How many turns have room there? */
function roomOf(ctx, others) {
  const given = read(ctx.globalStorage, CHECK.turns);
  const length = number(web.WAITS ? given.took : given.each) || TURN_MS;
  return Math.max(spareUntil(given, others) - (web.WAITS ? number(given.plan) : CHECK.wait), 0) / Math.max(length, LEAST_TURN_MS);
}

/** Gives away the next turn: { at, until }, or null. isExtra: only if there is still time in this run. spare: see start. */
function nextTurn(ctx, rule, last, now, isExtra, spare) {
  const given = read(ctx.globalStorage, rule.turns);
  // the rule cannot have run in the future: the clock of the server was wrong
  const free = number(given.run) > minuteOf(now) ? 0 : number(given.until);
  const length = lengthOf(rule, given, last, now);
  // the chain before was dropped, so the rule may need longer
  const wait = rule.wait * Math.min(1 + last.lost, MAX_WAITS);
  let at = Math.max(now + wait, free);
  // too many projects wait already, so this one asks again when it has its next minute
  if (at > now + LONGEST_MS) return null;
  if (isExtra && at + length > last.began + (isLong(given, now) ? MINUTE_MS : EXTRA_MS)) return null;
  if (spare !== null && at + length > now + untilRun(rule, now) - MINUTE_MS + spareUntil(given, spare)) return null;
  const rest = untilRun(rule, at);
  // the searches and the actions of the next run take as long as those before this one
  if (rest < length + BEFORE_MS) at += rest + MINUTE_MS - untilRun(rule, now) + wait;
  if (last.needs) expect(given, last.needs, minuteOf(at));
  // the turns of a large project are longer, and all but the first one of them come last
  if (!isExtra) given.each = given.each ? Math.round((7 * given.each + length) / 8) : length;
  write(ctx.globalStorage, rule.turns, Object.assign(given, { until: at + length }));
  return { at: at, until: at + length };
}

/**
 * So many chains may a project start in a run in which so many projects have their turn. share: its part of all files, from 0 to 1. A large one has
 * the same part of all turns. And the turns of small projects are short, so what they leave is for the large ones.
 */
function chainsFor(given, count, share, now) {
  const each = Math.max(number(web.WAITS ? given.took : given.each) || TURN_MS, LEAST_TURN_MS);
  const all = isSlow(given, now) ? SLOW_TURNS : Math.max(MAX_TURNS, Math.floor(EXTRA_MS / each));
  return Math.max(Math.floor(all / count), Math.min(Math.max(1 + Math.floor(Math.max(all - count, 0) * share), Math.floor(all * share)), MAX_CHAINS));
}

/** How many more chains may a project start in this run? given: this one is counted already. share: see chainsFor */
function moreChains(rule, given, last, now, share) {
  if (rule !== CHECK) return rule.chains - 1;
  return last.more ? Math.max(Math.min(rule.chains, chainsFor(given, Math.max(given.count, given.last), share, now)) - 1, 0) : 0;
}

/** A project starts its first chain in this run. How many more may it start? */
function extraOf(ctx, rule, last, now, share) {
  const given = read(ctx.globalStorage, rule.turns);
  const run = minuteOf(now);
  if (given.run !== run) Object.assign(given, { run: run, count: 0, last: given.run === run - 1 ? number(given.count) : 0 });
  given.count += 1;
  write(ctx.globalStorage, rule.turns, given);
  return moreChains(rule, given, last, now, share);
}

/**
 * Only in the package for 2025.3: what the app keeps about this run of the rule. YouTrack begins a run with a minute, when the last one has come
 * to its end. That one may go on after its time, because a chain or the other actions have taken so long. Then it has the time of the
 * next one, which YouTrack leaves out, too, but not more than YouTrack allows. It has this time from the beginning when the searches and the
 * actions alone leave too little for the chains.
 */
function runOf(ctx, rule, now) {
  const given = read(ctx.globalStorage, rule.turns);
  const next = number(given.until) + BEFORE_MS;
  const first = number(given.first);
  const seen = Math.max(number(given.seen), number(given.over));
  const rest = untilRun(rule, now);
  given.seen = now;
  if (first <= now && (first > now + rest - MINUTE_MS || (seen <= now && now - seen < GAP_MS))) {
    given.acts = number(given.acts) + Math.max(now - seen, 0);
    return now < next ? given : Object.assign(given, { until: Math.min(now + rest - BEFORE_MS, first + LONGEST_RUN_MS), late: now });
  }
  const plan = now - first < ROUND_MS ? Math.min(number(given.acts), LONGEST_RUN_MS) : 0;
  const least = Math.min(BEFORE_MS + plan + LEAST_RUN_MS, LONGEST_RUN_MS);
  const isShort = rest < least;
  const more = Math.ceil(Math.max(least - rest, 0) / MINUTE_MS) * MINUTE_MS;
  const old = given.waits || [];
  // somebody has waited, so there was something to do in each minute
  const isMissing = old.length > 0 && now - next > MINUTE_MS;
  const last = now - first < ROUND_MS ? number(given.count) : 0;
  const until = now + Math.min(rest - BEFORE_MS + more, LONGEST_RUN_MS);
  Object.assign(given, { first: now, until: until, runs: number(given.runs) + 1, acts: 0, plan: plan, count: 0, last: last, old: old, waits: [] });
  return isShort || isMissing ? Object.assign(given, { late: now }) : given;
}

/** Only in the package for 2025.3: a sign of the run, for an action that starts nothing. */
function sign(ctx, rule) {
  const now = Date.now();
  const { seen } = read(ctx.globalStorage, rule.turns);
  if (!(seen <= now && now - seen < GAP_MS / 4)) write(ctx.globalStorage, rule.turns, runOf(ctx, rule, now));
}

/**
 * Only in the package for 2025.3: how many chains may a project start in a run? Every action takes some time from the others, also one that has
 * nothing to do. share: see chainsFor
 */
function mostChains(ctx, rule, share = 0) {
  const given = read(ctx.globalStorage, rule.turns);
  const count = Math.max(number(given.count) + (given.waits || []).length, 1);
  return Math.max(Math.floor(rule.most / count), share ? Math.min(chainsFor(given, count, share, Date.now()), rule.chains) : 1);
}

/** Only in the package for 2025.3: the chains have to come to their end so early that there is time for the actions that are still to come. */
const lastMoment = (given) => number(given.until) - Math.max(number(given.plan) - number(given.acts), 0);

/**
 * Only in the package for 2025.3: is there enough time left in this run for a chain, and for all others that have waited longer and are still
 * to come? And enough requests?
 */
function hasRoom(rule, given, others, isExtra, now) {
  const took = number(given.took);
  const steps = Math.max(number(given.asks) / 10, 1);
  // whoever has waited longest begins in any case
  if (!others && !given.count) return true;
  if (isExtra && now + took > given.first + EXTRA_MS) return false;
  const left = leftOf(given, now);
  return now + others * took + Math.min(took, rule.least * took / steps) <= lastMoment(given) && left - others * steps >= Math.min(rule.least, steps);
}

function without(list, value) {
  const place = list.indexOf(value);
  return list.filter((one, n) => n !== place);
}

/** A moment in this minute, by chance. Two projects must not get the same one: in waits and old they would count as one. */
const someTime = (now) => Math.floor((minuteOf(now) + Math.random()) * MINUTE_MS);

/** Only in the package for 2025.3, where a chain runs at once: starts it, or leaves the time to others. See start. */
function startNow(ctx, rule, begin, spare, share) {
  const { project } = ctx.issue;
  const now = Date.now();
  const given = runOf(ctx, rule, now);
  const last = chainOf(project, rule);
  const isAnother = last.began >= given.first && last.began <= now;
  if (isAnother && !last.extra) return;
  const isSpare = !isAnother && spare !== null;
  if (isSpare && (given.old.length || given.waits.length || isSlow(given, now) || now > given.first + spareUntil(given, spare))) {
    write(ctx.globalStorage, rule.turns, given);
    return;
  }
  // it has none so far: before those that had a turn in the last minutes
  if (!last.place) last.place = someTime(now - ROUND_MS);
  // whoever goes without one of the most limited requests waits for a turn since then
  const place = last.needs ? Math.min(last.place, last.needs) : last.place;
  Object.assign(given, { old: without(given.old, place), waits: without(given.waits, place) });
  // another turn of the project is after all who still wait, and after those that had a turn in the last run and have not come yet
  const others = isAnother ? given.old.length + given.waits.length + Math.max(given.last - given.count, 0) : given.old.filter((one) => one < place).length;
  const isVain = last.vain > 0 && !partOf(given, last, now);
  const isTurn = !isVain && hasRoom(rule, given, others, isAnother, now);
  if (isTurn) given.leave = others;
  if (isTurn && !isAnother) given.count += 1;
  // nobody has to leave time for a project that waits only for one of the most limited requests, as long as many others are before it
  const isFar = isVain && before(given, last, now) >= 2 * MOST_REQUESTS;
  if (!isTurn && !isAnother && !isFar) given.waits = given.waits.concat(place).sort((a, b) => a - b).slice(0, MAX_WAITING);
  if (!isTurn && last.needs) expect(given, last.needs, turnOf(given, now) + 1);
  write(ctx.globalStorage, rule.turns, given);
  if (!isTurn) {
    if (!isAnother) write(project, rule.chain, Object.assign(last, { at: now, more: 1 }));
    return;
  }
  const turn = { at: now, until: now };
  const first = isAnother ? { extra: last.extra - 1 } : { began: now, extra: isSpare ? 0 : moreChains(rule, given, last, now, share), spare: isSpare ? 1 : 0, more: 0 };
  write(project, rule.chain, Object.assign(last, turn, first));
  web.later(ctx, begin, 0, { issue: ctx.issue, turn: JSON.stringify(turn) }, '');
}

/**
 * Starts the chain of a project, if this run of the rule has not done it yet, or another one when the last chain of the project has left
 * something. begin: the async function that sends the first request, see web.js. spare: only in time that no other project needs, and so many
 * others have their turn in a minute. Or null. share: see chainsFor
 */
function start(ctx, rule, begin, spare = null, share = 0) {
  if (rule === CHECK && !mayTry(ctx)) return;
  if (web.WAITS) {
    startNow(ctx, rule, begin, spare, share);
    return;
  }
  const { project } = ctx.issue;
  const now = Date.now();
  const last = chainOf(project, rule);
  const isAnother = Math.abs(now - last.began) < ONCE_MS;
  const isSoon = last.lost > 0 && last.at > now && last.at - now < SOON_MS;
  const extra = isAnother && !isSoon ? last.extra : 0;
  if (isAnother ? !isSoon && !extra : stateOf(project, rule) === 'busy') return;
  const isSpare = !isAnother && spare !== null;
  const turn = nextTurn(ctx, rule, last, now, extra > 0, isSpare ? spare : null);
  if (!turn) return;
  if (extra) write(project, rule.chain, Object.assign(last, { extra: extra - 1 }));
  else {
    const more = isAnother ? 0 : extraOf(ctx, rule, last, now, share);
    const first = isAnother ? null : { began: now, lost: last.lost + 1, extra: isSpare ? 0 : more, spare: isSpare ? 1 : 0 };
    write(project, rule.chain, Object.assign(last, turn, { more: 0 }, first));
  }
  web.later(ctx, begin, turn.at - now, { issue: ctx.issue, turn: JSON.stringify(turn) }, extra ? String(extra) : '');
}

/** One of the chains of the project begins, so its turn is the one that counts now. */
function begin(ctx, rule, project) {
  write(project, rule.chain, Object.assign(chainOf(project, rule), core.parse(ctx.load('turn'))));
}

/** What the rule has sent in this minute, see above. */
function sentIn(given, now) {
  const isNow = given.minute === minuteOf(now);
  return { sent: isNow ? number(given.sent) : 0, asked: isNow ? number(given.asked) : 0 };
}

/** How many others have their turn after this one in the same minute, more or less. */
const turnsAfter = (given, chain, now) =>
  Math.ceil(Math.max(Math.min(number(given.until), now + untilRun(CHECK, now)) - chain.until, 0) / (number(given.each) || turnMs(given, now)));

/** How long does one request take? waited: so long the chain has waited for answers that never came. */
const paceOf = (now, { began, steps, waited }) => (steps && began <= now ? Math.min(Math.max(now - began - number(waited), 0) / steps, MAX_PACE_MS) : 0);

/** May the chain send another request? job: { began, steps, waited }: when it began, and how many it has sent. */
function goOn(ctx, rule, project, job) {
  const { steps } = job;
  const now = Date.now();
  const chain = chainOf(project, rule);
  const given = read(ctx.globalStorage, rule.turns);
  const pace = paceOf(now, job);
  const left = isSlow(given, now) && number(given.rest) > now ? 0 : leftOf(given, now);
  if (left <= 0) return false;
  if (web.WAITS) {
    if (!steps) write(project, rule.chain, Object.assign(chain, { took: Math.min(Math.max(now - chain.at, 0), MAX_TOOK_MS) }));
    const leave = steps < rule.least ? 0 : number(given.leave);
    return now - chain.at < MAX_RUN_MS && now + pace + leave * number(given.took) < lastMoment(given) && left > leave * number(given.asks) / 10;
  }
  // the chains that come later in this minute get as many
  if (steps >= Math.max(Math.ceil((left + steps) / (1 + turnsAfter(given, chain, now))), rule.least)) return false;
  if (!steps) write(project, rule.chain, Object.assign(chain, { at: now, took: Math.min(Math.max(now - chain.at, 0), MAX_TOOK_MS) }));
  else if (steps === MIN_STEPS || now - chain.at > SIGN_MS) write(project, rule.chain, Object.assign(chain, { at: now, pace: Math.round(pace) }));
  const isWanted = number(given.until) > chain.until;
  // the next answer needs about as long as the others did, and another chain must not begin at that moment
  const isOver = steps >= MIN_STEPS && now + pace > chain.until;
  return !(isWanted && isOver) && untilRun(rule, now) > BEFORE_MS;
}

/**
 * The place of a project after its turn. All that had one in the same minute get theirs by chance, because their order is always the same. A
 * chain that had to stop early counts only in part, but the one that has waited longest comes first all the same.
 */
function placeOf(given, last, now, steps, more) {
  const place = someTime(now);
  if (!more || steps >= FULL_STEPS) return place;
  const since = Math.max(last, given.old.concat(given.waits).reduce((least, one) => Math.min(least, one), place));
  return Math.floor(since + (place - since) * Math.max(steps, 1) / FULL_STEPS);
}

/**
 * The chain has come to an end. more: it has left something for the next run. job: { began, steps, waited, taken, lacks }: how many requests it
 * has sent since then, how many of those that Figma limits most, and whether it had none left for something that needs one.
 */
function end(ctx, rule, project, job, more) {
  const { began, steps, taken, lacks } = job;
  const now = Date.now();
  const chain = chainOf(project, rule);
  chain.steps = steps;
  if (steps && began <= now) chain.pace = Math.round(paceOf(now, job));
  if (lacks && (taken || !chain.needs)) chain.needs = someTime(now);
  if (!lacks && (taken || !more)) chain.needs = 0;
  chain.vain = lacks && !steps ? 1 : 0;
  if (web.WAITS) {
    const given = read(ctx.globalStorage, rule.turns);
    // the last chains count most
    const mean = (name, value) => Math.round(number(given[name]) ? (3 * given[name] + value) / 4 : value);
    if (steps) Object.assign(given, { took: mean('took', Math.max(now - chain.at - number(job.waited), 0)), asks: mean('asks', 10 * steps) });
    chain.place = placeOf(given, chain.place, now, steps, more);
    if (chain.needs && more) expect(given, chain.needs, turnOf(given, now) + 1);
    write(ctx.globalStorage, rule.turns, Object.assign(given, { over: now }, now >= number(given.until) + BEFORE_MS ? { late: now } : null));
  }
  write(project, rule.chain, Object.assign(chain, { at: now, lost: 0, more: more ? 1 : 0 }));
}

/** No chain in this run, but in the next one. */
function postpone(project, rule) {
  write(project, rule.chain, Object.assign(chainOf(project, rule), { at: Date.now(), more: 1 }));
}

/** How many projects have gone without one of the most limited requests for longer, and have a turn in this minute or run, too? */
const before = (given, chain, now) => (given.needs || []).filter(([since, turn]) => turn === turnOf(given, now) && (!chain.needs || since < chain.needs)).length;

/**
 * How many of Figma's most limited requests may the chain send? Its part of those that are left, if other chains come after it in this
 * minute. In the package for 2025.3 the last run tells how many there are. The projects have their turns always in the same order, and the
 * last ones may find nothing left. They come first in their next turn: the others leave a request for each that has gone without for longer.
 */
function partOf(given, chain, now) {
  const gone = sentIn(given, now).asked + before(given, chain, now);
  const others = web.WAITS ? Math.max(number(given.last) - number(given.count), 0) : turnsAfter(given, chain, now);
  if (chain.spare) return Math.max(Math.ceil((SPARE_REQUESTS - gone) / (1 + others)), 0);
  return Math.max(Math.ceil((FILE_REQUESTS - gone) / (1 + others)), gone < MOST_REQUESTS ? 1 : 0);
}

/** A chain begins, and takes its part. */
function share(ctx, project) {
  const given = read(ctx.globalStorage, CHECK.turns);
  const chain = chainOf(project, CHECK);
  expect(given, chain.needs, 0);
  write(ctx.globalStorage, CHECK.turns, given);
  return partOf(given, chain, Date.now());
}

function count(ctx, name) {
  const now = Date.now();
  const given = read(ctx.globalStorage, CHECK.turns);
  const counts = sentIn(given, now);
  counts[name] += 1;
  write(ctx.globalStorage, CHECK.turns, Object.assign(given, { minute: minuteOf(now) }, counts));
}

/** Another request goes out. */
function send(ctx) {
  count(ctx, 'sent');
  if (silentSince(ctx, FIGMA)) ask(ctx, FIGMA);
}

/** It is one of those that Figma limits most. */
const take = (ctx) => count(ctx, 'asked');

/**
 * Figma has refused another one: there were too many. All projects have the same account, so none of them asks until then. Mostly somebody else
 * has used it a lot at this moment. But when Figma refuses requests again and again, the app has to do with fewer.
 */
function slowDown(ctx, until) {
  const now = Date.now();
  const given = read(ctx.globalStorage, CHECK.turns);
  const last = Math.min(number(given.careful), LONGEST_SLOW_MS);
  const isOver = !last || Math.abs(now - number(given.slow)) > last;
  // chains that were on their way at the same time have the same answer
  const isSame = !isOver && Math.abs(now - (number(given.slow) - last)) < ROUND_MS;
  const careful = isOver ? SLOW_MS : isSame ? last : Math.min(2 * last, LONGEST_SLOW_MS);
  write(ctx.globalStorage, CHECK.turns, Object.assign(given, { slow: now + careful, careful: careful, rest: until }));
}

/** Figma has refused one of the most limited. */
function tighten(ctx) {
  write(ctx.globalStorage, CHECK.turns, Object.assign(read(ctx.globalStorage, CHECK.turns), { tight: Date.now() }));
}

/**
 * And it was for the frames or the pictures of a file. All projects share this limit. When the project has got none of these requests for some
 * minutes, people in all projects leave them to the rule for a while. But only once in five minutes: maybe another program uses them up.
 */
function hold(ctx, project, until) {
  const now = Date.now();
  const chain = chainOf(project, CHECK);
  const given = read(ctx.globalStorage, CHECK.turns);
  if (!chain.dry) write(project, CHECK.chain, Object.assign(chain, { dry: now }));
  if (now - chain.dry < DRY_MS || Math.abs(now - number(given.held)) < ROUND_MS) return;
  write(ctx.globalStorage, CHECK.turns, Object.assign(given, { held: until }));
}

/** Figma has answered one of them. */
function loosen(project) {
  const chain = chainOf(project, CHECK);
  if (chain.dry) write(project, CHECK.chain, Object.assign(chain, { dry: 0 }));
}

/** Until when do people leave them to the rule? Or 0. Nobody waits longer: the clock of the server was wrong. */
function heldUntil(ctx) {
  const until = number(read(ctx.globalStorage, CHECK.turns).held) + RULE_FIRST_MS;
  return until > Date.now() && until < Date.now() + 4 * ROUND_MS ? until : 0;
}

// ------------------------------------------------------------------ services that do not answer

/**
 * A project can have a workflow of its own for Teams, and when that one does not answer, or fails every time, the messages of the others arrive
 * all the same. Its host and its address are kept as numbers, because what is kept for all projects tells nothing about one of them.
 */
function keyOf(ctx, name) {
  const [address] = String((ctx.settings && ctx.settings.teamsAddress) || '').trim().split('?');
  return name === 'teams' ? [name, sumOf(address.split('/')[2]), sumOf(address)].join('-') : name;
}

/**
 * What the app knows about a service. Nothing is known from the future: the clock of the server was wrong. When YouTrack has dropped the only answer
 * after so long, there was maybe none, so a question goes out before the next message.
 */
function known({ since, until, asked, back, slow, last }) {
  const now = Date.now();
  const past = (at) => (number(at) <= now ? number(at) : 0);
  const isWaiting = now - past(asked) < web.TIMEOUT_MS;
  const lost = isWaiting ? 0 : past(asked);
  return {
    back: past(back), since: past(since) || lost, asked: isWaiting ? past(asked) : 0, until: number(until) <= now + MOST_REST_MS ? number(until) : 0,
    slow: number(slow), last: lost || past(last)
  };
}

const serviceOf = (ctx, name) => known(read(ctx.globalStorage, SERVICES)[keyOf(ctx, name)] || {});

/** The other workflows at the host of this one that have kept somebody waiting: { their keys: what is known }. Maybe nobody answers there. */
function silentNear(ctx, name) {
  const mine = keyOf(ctx, name);
  const all = read(ctx.globalStorage, SERVICES);
  return Object.keys(all).filter((key) => key !== mine && key.indexOf(mine.replace(/\d+$/, '')) === 0).reduce((found, key) => {
    const one = known(all[key]);
    return one.since && one.slow ? Object.assign(found, { [key]: one }) : found;
  }, {});
}

/** others: what changes for others, by key. */
function writeService(ctx, name, values, others) {
  const all = read(ctx.globalStorage, SERVICES);
  // maybe no project has that workflow anymore
  const isOld = ({ since, until, asked, back }) => [since, until, asked, back].every((at) => number(at) < Date.now() - 48 * HOUR_MS);
  Object.keys(all).filter((key) => isOld(all[key] || {})).forEach((key) => { delete all[key]; });
  write(ctx.globalStorage, SERVICES, Object.assign(all, { [keyOf(ctx, name)]: values }, others));
}

/**
 * A request without an answer takes 15 seconds. YouTrack sends two at a time, for all apps together, and in the package for 2025.3 the rule
 * waits for each of them. So when a service does not answer, or somebody has been waiting for its answer for some seconds, nobody else asks
 * it for some time, in none of the projects. And of the workflows at one host that do not answer, only one is asked in a minute.
 */
function isSilent(ctx, name) {
  const now = Date.now();
  const isWaiting = ({ asked }) => asked > 0 && now - asked > ANSWER_MS;
  const mine = serviceOf(ctx, name);
  if (mine.until > now || isWaiting(mine)) return true;
  if (!mine.since || !mine.slow) return false;
  const near = silentNear(ctx, name);
  const key = keyOf(ctx, name);
  return Object.keys(near).some((other) => isWaiting(near[other])) || (mine.slow === 1 && !isNext(key, Object.assign(near, { [key]: mine }), now));
}

/**
 * May this one be asked now? They have a fixed order, and after each of them it is the turn of the next one. Nobody knows whether that one has a message
 * to send, so with every minute one more may take its turn. That way nobody waits for long when somebody has repaired one of them. Whoever was not
 * asked for an hour has nothing to send, or no project has that workflow anymore.
 */
function isNext(mine, all, now) {
  const keys = Object.keys(all).filter((key) => key === mine || now - all[key].last < HOUR_MS).sort();
  if (keys.length === 1) return true;
  // the minutes of the rule begin when it runs
  const minute = (at) => minuteOf(at - TALK.second * SECOND_MS);
  const latest = keys.reduce((found, key) => (all[key].last > all[found].last ? key : found), keys[0]);
  const place = (keys.indexOf(mine) - keys.indexOf(latest) + keys.length) % keys.length || keys.length;
  return minute(now) - minute(all[latest].last) >= place;
}

/** Since when has the service not taken a message, although somebody asked it? 0 when it takes them. */
const silentSince = (ctx, name) => serviceOf(ctx, name).since;

/** Does it not answer at the moment, as far as anybody knows? Since then, or 0. */
const isQuiet = (ctx, name) => (serviceOf(ctx, name).until > Date.now() - 2 * MOST_REST_MS ? silentSince(ctx, name) : 0);

/** A request to the service goes out. */
function ask(ctx, name) {
  const service = serviceOf(ctx, name);
  if (!service.asked) writeService(ctx, name, Object.assign(service, { asked: Date.now() }));
}

/**
 * The service has answered (isThere) or not. isProbe: that was no message, so it can still be that it takes none.
 *
 * When a workflow of Teams takes messages again, maybe its whole host is back. So the others there need not wait for their turn, until one of them
 * keeps somebody waiting again. An error that comes at once takes no time from anybody.
 */
function hear(ctx, name, isThere, isProbe) {
  const now = Date.now();
  const { since, asked } = serviceOf(ctx, name);
  const first = since || asked || now;
  const isQuick = asked > 0 && now - asked <= ANSWER_MS;
  const near = (isThere ? since > 0 && !isProbe : !isQuick) ? silentNear(ctx, name) : {};
  Object.keys(near).forEach((key) => { Object.assign(near[key], isThere ? { slow: 2, until: Math.min(near[key].until, now) } : { slow: 1 }); });
  const rest = Math.min(Math.max(Math.round((now - first) / 4), LEAST_REST_MS), MOST_REST_MS);
  const silent = Object.assign({ since: first, until: now + rest }, isQuick ? {} : { slow: 1, last: asked || now });
  writeService(ctx, name, !isThere ? silent : isProbe ? { since: first } : since ? { back: now } : {}, near);
}

/** May another project check its designs in this minute? While Figma does not answer, only a few of them try, and not before its rest is over. */
function mayTry(ctx) {
  const { since, until } = serviceOf(ctx, FIGMA);
  const given = read(ctx.globalStorage, CHECK.turns);
  return !since || (until <= Date.now() && (web.WAITS || given.run !== minuteOf(Date.now()) || number(given.count) < MAX_TRIES));
}

/** Figma has answered again, and the project has not checked its designs since then. */
function isBack(ctx, project) {
  const { back } = serviceOf(ctx, FIGMA);
  const { began } = chainOf(project, CHECK);
  return back > 0 && Date.now() - back < 2 * ROUND_MS && began > 0 && began < back;
}

/** One more message goes to Teams, if there is room for it now. */
function takeCard(ctx) {
  const minute = minuteOf(Date.now());
  const given = read(ctx.globalStorage, TALK.turns);
  const cards = (given.cards || []).filter((at) => at <= minute && at >= minute - ROUND_MS / MINUTE_MS);
  if (cards.length >= MAX_CARDS) return false;
  write(ctx.globalStorage, TALK.turns, Object.assign(given, { cards: cards.concat(minute) }));
  return true;
}

module.exports = {
  CHECK: CHECK, TALK: TALK, FILES_EACH_MINUTE: FILES_EACH_MINUTE,
  stateOf: stateOf, isNewHour: isNewHour, isLate: isLate, hasBegun: hasBegun, tookOf: tookOf, isStuck: isStuck, hasTime: hasTime,
  isSlow: (ctx) => isSlow(read(ctx.globalStorage, CHECK.turns), Date.now()), isTight: (ctx) => isTight(read(ctx.globalStorage, CHECK.turns), Date.now()),
  roomOf: roomOf, mostChains: mostChains, sign: sign,
  start: start, begin: begin, goOn: goOn, end: end, postpone: postpone, share: share, send: send, take: take, takeCard: takeCard, slowDown: slowDown,
  tighten: tighten, hold: hold, loosen: loosen, heldUntil: heldUntil,
  FIGMA: FIGMA, isSilent: isSilent, silentSince: silentSince, isQuiet: isQuiet, isBack: isBack, ask: ask, hear: hear
};
