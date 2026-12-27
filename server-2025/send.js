/**
 * Only in the package for YouTrack Server 2025.3, which has no async functions. build.py puts this in the place of the functions with the
 * same names in web.js: they wait, and call the async function inside the same transaction.
 */
const inside = (ctx, kept, more) => Object.assign({ settings: ctx.settings, currentUser: ctx.currentUser, globalStorage: ctx.globalStorage, load: (key) => kept[key] }, more);

function send(ctx, request, answer, kept) {
  let response;
  try {
    response = wait(request);
  } catch (e) {
    response = { code: 0, headers: [], response: '', exception: e };
  }
  answer.run(inside(ctx, kept, { response: response }));
}

function later(ctx, step, ms, kept) {
  step.run(inside(ctx, kept));
}
