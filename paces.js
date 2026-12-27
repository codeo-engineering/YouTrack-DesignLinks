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
 * How often the scheduled rule checks files in Figma.
 *
 * Every file is checked once in five minutes, see roundOf in figma-api.js, and more often if there is room for it: first the files that somebody
 * works on at the moment, then those that were changed in the last two hours, and then the others. Figma counts the requests of the account, and
 * all projects share it, as they share the minute in which the rule may send something. So how often depends on what all projects together link to.
 *
 * A check is one small request. A look at the frames is one of those that Figma limits most. When a file has a new version, its frames have
 * their turn soon. But their status can change without one, so the frames of all files have it from time to time.
 *
 * When somebody opens an issue, the panel asks Figma at once, see refresh in backend.js. All of these questions together have a limit, too.
 *
 * Kept by the app:
 *   fdFiles    { hour, part }, both { at, sums, before }: what the projects have told in this period, and in the last one, see PERIODS
 *   fdOpened   { minute, files, looks }: how often Figma was asked in this minute because somebody has opened an issue, see leftFor
 * Kept in the project:
 *   fdFiles    { hour, part, counts }: what it has told last, and in which periods
 *   fdWish     when something has happened that has to go to Figma soon
 * People write fdOpened, fdWish, and sometimes fdFiles, too. Two scripts that make a property at the same moment are in each other's way, so the
 * rule makes them.
 */
const core = require('./figma-core');
const api = require('./figma-api');
const turns = require('./turns');

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const ROUND = api.ROUND_MS / MINUTE_MS;
// each number counts until the end of the next period, because when there are very many projects, not all of them have a turn every few minutes
//   files, looks, projects            open files, how many requests it takes to look at all of their frames, and how many projects have some
//   hot, hotLooks, hotProjects        the same for files that were changed in the last two hours
//   near, nearProjects                and for those that somebody works on at the moment
//   busy                              files that were changed a moment ago
const PERIODS = [
  { name: 'hour', ms: HOUR_MS, counts: ['files', 'looks', 'projects'] },
  { name: 'part', ms: 2 * api.ROUND_MS, counts: ['hot', 'hotLooks', 'hotProjects', 'near', 'nearProjects', 'busy'] }
];
const HOT_MS = 2 * HOUR_MS;
const NEAR_MS = 15 * MINUTE_MS;
const BUSY_MS = 10 * MINUTE_MS;
// a wish counts for so long. If the project has not begun a chain until then, there was nothing to do
const WISH_MS = 3 * MINUTE_MS;
const WISH_AGAIN_MS = 1000;
// while nobody has changed anything for two hours
const QUIET = 2;
// checks in a minute, for all projects together. Figma allows 50 to 150, depending on the plan. slow: when it has just refused one
const CHECKS_EACH_MINUTE = { files: 40, hot: 20 };
const CHECKS_SLOW = { files: 20, hot: 10 };
// a turn of a small project takes almost as much time from the others as one of a large project. So with more files than all projects together can
// check in five minutes, small projects have fewer turns. But at least one in half an hour, and all of them when there are not many projects
const FEW_FILES = 10;
const FEW_PROJECTS = 20;
const MOST_ROUNDS = 6;
// then in all other projects each file that nobody works on leaves out some rounds. Otherwise projects with a dozen files take all requests, and most
// files of a large one have none for hours. most: so many can all projects together check in a minute at best
const REST = { most: Math.max(turns.FILES_EACH_MINUTE, 60), slow: 40, rounds: 24 };
// a project that needs so long to find out what there is to do has fewer
const TOOK_MS = 1000;
// looks in a minute, for all projects together: at new versions, at files with the same version that were changed in the last two hours, and at the
// others. Figma's limit leaves about five, and pictures need some of them. So the more news there is, the fewer looks at files without
const NEWS_EACH_MINUTE = 3;
const HOT_LOOKS_EACH_MINUTE = 1.5;
const LOOKS_EACH_MINUTE = 3.5;
const LEAST_LOOKS_EACH_MINUTE = 1.5;
// and the same for all people together who open issues: so many files in a minute, and so many of the most limited requests. first: somebody has
// just opened one. more: the next rounds of an issue with many files. same: looks at files that have no new version. idle: the issue is only still
// open, or Figma has just refused something. What is left is for those who open an issue now, and for what has changed
const OPENED = { first: { files: 15, looks: 6 }, more: { files: 10, looks: 5 }, same: { files: 10, looks: 4 }, idle: { files: 5, looks: 2 } };

const number = (value) => Number(value) || 0;
const within = (value, least, most) => Math.min(Math.max(Math.ceil(value), least), most);
const isRecent = (time, ms) => Date.now() - number(time) < ms;

// ------------------------------------------------------------------ what people do

/** Has something happened since the project had its last turn that has to go to Figma? */
function isWished(project) {
  const at = number(project.extensionProperties.fdWish);
  return at <= Date.now() && isRecent(at, WISH_MS) && !turns.hasBegun(project, turns.CHECK, at + 1);
}

/**
 * Something has to go to Figma with the next run of the rule. In the package for 2025.3 nobody can see that a chain has begun before it has come
 * to its end. So an older note says nothing, and there is a new one, but not for each of the hundreds of issues that somebody changes at once.
 * later: Figma has refused it, so this is the time for the next try
 */
function wish(project, later) {
  const at = number(project.extensionProperties.fdWish);
  if (at && (later ? !isWished(project) : Math.abs(Date.now() - at) >= WISH_AGAIN_MS)) project.extensionProperties.fdWish = String(later || Date.now());
}

/** The rule makes what others write, too. When two scripts make the same property at the same moment, YouTrack refuses one of them as a whole. */
function prepare(ctx, project) {
  const kept = project.extensionProperties;
  if (!kept.fdWish) kept.fdWish = '1';
  if (!kept.fdPause) kept.fdPause = '0';
  if (!kept.fdDown) kept.fdDown = '{}';
  if (!ctx.globalStorage.extensionProperties.fdOpened) ctx.globalStorage.extensionProperties.fdOpened = '{}';
}

/** What Figma was asked in this minute because people have opened issues: { minute, files, looks }. */
function openedNow(ctx) {
  const kept = core.parse(ctx.globalStorage.extensionProperties.fdOpened);
  const minute = Math.floor(Date.now() / MINUTE_MS);
  return kept.minute === minute ? { minute: minute, files: number(kept.files), looks: number(kept.looks) } : { minute: minute, files: 0, looks: 0 };
}

/** Somebody has opened an issue. For how many files may the app ask Figma now, and how many of the most limited requests may it send? how: see OPENED. */
function leftFor(ctx, how) {
  const used = openedNow(ctx);
  const left = (name, isFew) => Math.max(OPENED[isFew ? 'idle' : how][name] - used[name], 0);
  return { files: left('files', turns.isSlow(ctx)), looks: left('looks', turns.isTight(ctx)) };
}

/** name: files or looks */
function spend(ctx, name, count) {
  const kept = ctx.globalStorage.extensionProperties;
  const used = openedNow(ctx);
  used[name] += count;
  if (kept.fdOpened) kept.fdOpened = JSON.stringify(used);
}

/** changed: when the file was changed last. */
const isNear = (changed) => isRecent(changed, NEAR_MS);
const isHot = (changed) => isRecent(changed, HOT_MS);
const isBusy = (changed) => isRecent(changed, BUSY_MS);

// ------------------------------------------------------------------ how often

/** The project tells how many files it has, see PERIODS. */
function tell(ctx, project, counts) {
  const told = core.parse(project.extensionProperties.fdFiles);
  const all = core.parse(ctx.globalStorage.extensionProperties.fdFiles);
  const news = PERIODS.filter((period) => {
    const { name } = period;
    const at = Math.floor(Date.now() / period.ms);
    const was = (told[name] === at && told.counts) || {};
    if (told[name] === at && period.counts.every((one) => number(was[one]) === number(counts[one]))) return false;
    const kept = all[name] || {};
    const sums = (kept.at === at && kept.sums) || {};
    period.counts.forEach((one) => { sums[one] = Math.max(number(sums[one]) - number(was[one]), 0) + number(counts[one]); });
    all[name] = { at: at, sums: sums, before: (kept.at === at ? kept.before : kept.at === at - 1 && kept.sums) || {} };
    told[name] = at;
    return true;
  });
  if (!news.length) return;
  ctx.globalStorage.extensionProperties.fdFiles = JSON.stringify(all);
  project.extensionProperties.fdFiles = JSON.stringify(Object.assign(told, { counts: counts }));
}

/** What all projects have told: (name) => number. */
function sumsOf(ctx) {
  const all = core.parse(ctx.globalStorage.extensionProperties.fdFiles);
  const parts = PERIODS.reduce((list, { name }) => list.concat((all[name] || {}).sums || {}, (all[name] || {}).before || {}), []);
  return (name) => parts.reduce((most, part) => Math.max(most, number(part[name])), 0);
}

/** The part of all files that the project has, from 0 to 1. */
function shareOf(ctx, project) {
  const own = number((core.parse(project.extensionProperties.fdFiles).counts || {}).files);
  return own / Math.max(sumsOf(ctx)('files'), own, 1);
}

/** One in so many rounds is enough for a small project in which nobody has changed anything for two hours. */
const roundsFor = (ctx, sum) =>
  within(Math.min(sum('files') / (turns.isSlow(ctx) ? CHECKS_SLOW.files : turns.FILES_EACH_MINUTE) / ROUND, sum('projects') / FEW_PROJECTS), 1, MOST_ROUNDS);

/** Nobody has changed anything in the project for two hours, as far as the rule knows. */
function isQuiet(project) {
  const { counts } = core.parse(project.extensionProperties.fdFiles);
  return !!counts && !counts.hot;
}

/**
 * A small quiet project may leave out some of its rounds. So the files that people work on do not wait behind hundreds of others. When it has had no
 * turn in its own round, for example because YouTrack was started again, it has one in the next round.
 */
function isItsRound(ctx, project) {
  const { counts } = core.parse(project.extensionProperties.fdFiles);
  if (!isQuiet(project) || number(counts.files) > FEW_FILES || api.wasPaused(project)) return true;
  // somebody has changed an issue in the last hour. When Figma has not taken its entry, the rule tries it again soon
  if (isRecent(project.extensionProperties.fdWish, HOUR_MS)) return true;
  const round = api.roundOf(project);
  const since = (Math.floor(round / api.ROUND_MS) + api.sumOf(project.key)) % roundsFor(ctx, sumsOf(ctx));
  return !since || !turns.hasBegun(project, turns.CHECK, round - since * api.ROUND_MS);
}

/** A file of a quiet project was changed not long ago: from now on the rule checks the project more often. changed: when it was. */
function wake(ctx, project, changed) {
  if (!isQuiet(project) || !isHot(changed)) return;
  const near = isNear(changed) ? 1 : 0;
  const news = { hot: 1, hotLooks: 1, hotProjects: 1, near: near, nearProjects: near, busy: isBusy(changed) ? 1 : 0 };
  tell(ctx, project, Object.assign({}, core.parse(project.extensionProperties.fdFiles).counts, news));
}

/** So many projects have their turn in a minute anyway. */
const turnsEachMinute = (ctx, sum) => (sum('hotProjects') + Math.max(sum('projects') - sum('hotProjects'), 0) / roundsFor(ctx, sum)) / ROUND;

/**
 * In how many minutes: { all, hot, near, looks, hotLooks, news }
 *   all, hot, near    files are checked, see PERIODS
 *   looks, hotLooks   their frames are looked at, although they have the same version
 *   news              the frames of a file are looked at again because of another new version
 */
function every(ctx) {
  const sum = sumsOf(ctx);
  let room = turns.roomOf(ctx, turnsEachMinute(ctx, sum));
  // projects: they need turns of their own for these files, and those before them have taken theirs
  const often = (files, most, projects, least) => {
    const minutes = within(Math.max(files / most, projects > 0 ? projects / Math.max(room, 0.1) : 0), least, ROUND);
    room -= minutes < ROUND ? Math.max(projects, 0) / minutes : 0;
    return minutes;
  };
  const most = turns.isSlow(ctx) ? CHECKS_SLOW : CHECKS_EACH_MINUTE;
  const near = often(sum('near'), most.hot, sum('nearProjects'), 1);
  const hot = often(sum('hot'), most.hot, sum('hotProjects') - sum('nearProjects'), near);
  const all = often(sum('files'), most.files, sum('projects') - sum('hotProjects'), sum('hot') ? hot : Math.max(hot, QUIET));
  const looksAt = sum('looks') / Math.max(LOOKS_EACH_MINUTE - sum('busy') / 2, LEAST_LOOKS_EACH_MINUTE);
  const looks = looksAt > ROUND ? Math.ceil(looksAt / ROUND) * ROUND : within(looksAt, all, ROUND);
  const least = turns.isTight(ctx) ? ROUND : near;
  const hotLooks = within(sum('hotLooks') / HOT_LOOKS_EACH_MINUTE, least, looks);
  return { all: all, hot: hot, near: near, looks: looks, hotLooks: hotLooks, news: within(sum('busy') / NEWS_EACH_MINUTE, least, ROUND) };
}

/** In a project with so many files: the last check of one that nobody works on is enough when it was so long before this round, see REST. */
function restOf(ctx, count) {
  const rounds = within(sumsOf(ctx)('files') / (turns.isSlow(ctx) ? REST.slow : REST.most) / ROUND, 1, REST.rounds);
  return count > FEW_FILES ? (rounds - 1) * api.ROUND_MS : 0;
}

/** A file is checked again in so many minutes. Was its last check before this time? Then it is due. */
const dueSince = (project, minutes, now) => (minutes < ROUND ? now - now % MINUTE_MS - (minutes - 1) * MINUTE_MS : api.roundOf(project));

/** Frames of the file that were not looked at since then have their turn. minutes: how often. */
function lookBefore(project, key, minutes, now) {
  const isShort = minutes % ROUND > 0;
  const begin = isShort ? now - now % MINUTE_MS : api.roundOf(project);
  const ms = isShort ? MINUTE_MS : api.ROUND_MS;
  const times = isShort ? minutes : minutes / ROUND;
  const isItsTurn = (Math.floor(begin / ms) + api.sumOf(key)) % times === 0;
  return begin - (isItsTurn ? 0 : times) * ms;
}

/** Has the project another turn in this minute, besides the one that it has in five minutes? */
function isExtra(ctx, project) {
  const { counts } = core.parse(project.extensionProperties.fdFiles);
  if (!counts || !counts.files || api.wasPaused(project) || turns.isStuck(project, turns.CHECK)) return false;
  const minutes = every(ctx);
  const least = Math.ceil(turns.tookOf(project, turns.CHECK) / TOOK_MS);
  const mine = Math.max(counts.near > 0 ? minutes.near : counts.hot > 0 ? minutes.hot : minutes.all, least);
  return mine < ROUND && (Math.floor(Date.now() / MINUTE_MS) + api.sumOf(project.key)) % mine === 0;
}

/** Is something waiting for the next run? */
const isAwaited = (ctx, project) => turns.isBack(ctx, project) || isWished(project);

/**
 * The project has had its turn in these five minutes, and nothing waits. Another one must not take the time of other projects: so many of them
 * have theirs in a minute. Otherwise null.
 */
function spareOf(ctx, project) {
  const isWanted = turns.stateOf(project, turns.CHECK) === 'again' || api.isTurn(project) || isAwaited(ctx, project);
  return !isWanted && turns.hasBegun(project, turns.CHECK, api.roundOf(project)) ? turnsEachMinute(ctx, sumsOf(ctx)) : null;
}

module.exports = {
  wish: wish, wake: wake, prepare: prepare, leftFor: leftFor, spend: spend, isNear: isNear, isHot: isHot, isBusy: isBusy, tell: tell, every: every,
  shareOf: shareOf, dueSince: dueSince, restOf: restOf, lookBefore: lookBefore, isExtra: isExtra, isAwaited: isAwaited, spareOf: spareOf, isItsRound: isItsRound
};
