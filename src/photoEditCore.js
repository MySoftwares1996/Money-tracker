/**
 * One edit at a time. The editor screen can show one photo at once, so requests are answered in turn: a second request
 * made while the first is still open waits for it, instead of replacing it (which left the first one waiting for ever
 * and a spinner stuck on screen). `getHost()` returns the function that shows the editor, or null when none is mounted.
 */
export function makeEditQueue(getHost) {
  let chain = Promise.resolve();
  return (uri) => {
    const run = chain.then(() => new Promise((resolve) => {
      const host = getHost();
      if (!host) { resolve(null); return; }
      try { host(uri, resolve); } catch { resolve(null); }
    }));
    chain = run.then(() => {}, () => {});
    return run;
  };
}
