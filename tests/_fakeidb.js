/*
 * An IndexedDB for src/core/store.js, in bare Node, whose transactions can be
 * held, hung or made to fail one at a time.
 *
 * Ported from the Memorizer repository's tests/_fakeidb.js (which began from
 * this repository's tests/_fakeweb.js) and changed for store.js: keys are
 * out of line (put(value, key)), and the database can start with contents.
 *
 * WHY, BESIDE _fakeweb.js. _fakeweb.js can refuse every write (putFails) or
 * every open, and nothing finer. It cannot fail one chosen transaction, fail a
 * read, hold a write while the test does something else, or leave a write that
 * never finishes; and a put there lands in the data at once, before its
 * transaction completes, so an aborted transaction can still have written.
 * Those are the paths where store.js keeps or loses a fellow's work, and they
 * were reachable only in a browser, there only by patching the browser's own
 * IDBObjectStore. The browser suites still run against the real thing.
 *
 * NOT A SPEC. It does what store.js uses: open with an upgrade, one object
 * store, put/get/delete/count, oncomplete/onerror/onabort, abort(). Values are
 * copied with structuredClone on the way in and out, as IndexedDB copies them,
 * so a value the app changes after writing it does not change what was stored.
 * A transaction's writes land only when it completes; one that is aborted
 * lands nothing. Events fire from a later task, never inside the call that
 * asked, because the defects this exists for live in the gap between a write
 * being asked for and its landing. It does not order transactions against one
 * another, as a browser does for overlapping writes to one store: no check here
 * may depend on that order.
 *
 * makeIDB({ seed, onTransaction, onRequest })
 *   seed: { key: value } for the 'kv' store, as the database starts.
 *   onTransaction({ stores, mode, n }) may return
 *     'hang'    it never finishes by itself; abort() ends it and onabort fires;
 *     'wedge'   it never finishes, and abort() is never answered either: no
 *               event fires at all, as from a backend that has stopped;
 *     'throw'   it never finishes, and abort() throws, as for a backend that
 *               has gone away;
 *     a Promise: the transaction runs once that settles (a slow write, held by
 *               the test);
 *     { late: Promise }: as a Promise, but abort() is not answered, so the
 *               requests are answered after the caller has given up on them.
 *   onRequest({ store, kind, key, value, mode, n }) may return an Error: that
 *     request fails, and its transaction aborts with that error; or 'hang': that
 *     request is never answered and its transaction never finishes by itself,
 *     though abort() still ends it.
 * Returns { indexedDB, data, transactions }: `data` is what has landed in the
 * 'kv' store (a Map, key -> value) and `transactions` every one made
 * ({ n, stores, mode, state, aborted, abortCalls }), so a check can read below
 * the store's own account of what happened.
 */
'use strict';

const { later } = require('./_fakeweb.js');      // counted there, so that settle() waits for this one's steps too

const KV = 'kv';

function makeIDB(opts) {
  const o = opts || {};
  const stores = new Map();
  if (o.seed) stores.set(KV, new Map(Object.entries(o.seed).map(([k, v]) => [k, structuredClone(v)])));
  const transactions = [];
  const copy = v => (v === undefined ? undefined : structuredClone(v));
  const domError = (name, message) => { const e = new Error(message || name); e.name = name; return e; };
  class FakeRequest { constructor() { this.result = undefined; this.error = null; this.onsuccess = null; this.onerror = null; } }
  const storeOf = name => { if (!stores.has(name)) throw domError('NotFoundError', 'no object store ' + name); return stores.get(name); };

  function transaction(names, mode) {
    names = [].concat(names); names.forEach(storeOf);
    const t = { n: transactions.length, stores: names.slice(), mode: mode || 'readonly', state: 'active', aborted: false, abortCalls: 0,
      error: null, oncomplete: null, onerror: null, onabort: null };
    transactions.push(t);
    const plan = o.onTransaction ? o.onTransaction({ stores: names.slice(), mode: t.mode, n: t.n }) : undefined;
    const work = new Map(), pending = [];
    const view = name => { if (!work.has(name)) work.set(name, new Map(storeOf(name))); return work.get(name); };
    const finish = (how, err) => {
      if (t.state === 'finished') return;
      t.state = 'finished';
      if (how === 'complete') { work.forEach((m, name) => stores.set(name, m)); if (t.oncomplete) t.oncomplete(); return; }
      t.aborted = true; t.error = err || null;
      if (err && t.onerror) t.onerror();
      if (t.onabort) t.onabort();
    };
    const run = () => {
      if (t.state !== 'active') return;
      while (pending.length) {
        const r = pending.shift();
        const err = o.onRequest ? o.onRequest({ store: r.store, kind: r.kind, key: r.key, value: r.value, mode: t.mode, n: t.n }) : null;
        if (err === 'hang') return;        // never answered: neither the request nor its transaction finishes by itself
        if (err) { r.req.error = err; if (r.req.onerror) r.req.onerror(); t.state = 'aborting'; if (t.onerror) t.onerror({ target: r.req });
          later(() => finish('abort', err)); return; }   // the request's error reaches the transaction before it has one of its own
        const m = view(r.store);
        if (r.kind === 'put') { m.set(r.key, r.value); r.req.result = r.key; }
        else if (r.kind === 'get') r.req.result = copy(m.get(r.key));
        else if (r.kind === 'delete') m.delete(r.key);
        else if (r.kind === 'count') r.req.result = m.size;
        if (r.req.onsuccess) r.req.onsuccess();
        if (t.state !== 'active') return;
      }
      finish('complete');
    };
    t.objectStore = name => {
      if (names.indexOf(name) < 0) throw domError('NotFoundError', 'store not in this transaction: ' + name);
      const ask = (kind, extra, writes) => {
        if (t.state !== 'active') throw domError('TransactionInactiveError');
        if (writes && t.mode !== 'readwrite') throw domError('ReadOnlyError');
        const req = new FakeRequest();
        pending.push(Object.assign({ store: name, kind, req }, extra));
        return req;
      };
      return {
        name,
        put: (v, key) => ask('put', { value: copy(v), key }, true),
        get: key => ask('get', { key }),
        delete: key => ask('delete', { key }, true),
        count: () => ask('count', {}),
      };
    };
    t.abort = () => {
      t.abortCalls++;
      if (t.state !== 'active' || plan === 'throw') throw domError('InvalidStateError');
      if (plan && plan.late) return;     // unanswered, and the requests are still answered later
      t.state = 'aborting'; t.aborted = true;
      if (plan === 'wedge') return;
      later(() => finish('abort', null));
    };
    if (plan === 'hang' || plan === 'wedge' || plan === 'throw') return t;
    if (plan && plan.late) plan.late.then(() => later(run), () => later(run));
    else if (plan && typeof plan.then === 'function') plan.then(() => later(run), () => later(run));
    else later(run);
    return t;
  }

  let version = stores.size ? 1 : 0;
  const indexedDB = {
    open(name, v) {
      const req = new FakeRequest();
      later(() => {
        const db = {
          objectStoreNames: { contains: s => stores.has(s) },
          createObjectStore: s => { if (!stores.has(s)) stores.set(s, new Map()); return {}; },
          transaction, close() {}, onversionchange: null,
        };
        req.result = db;
        if ((v || 1) > version) { version = v || 1; if (req.onupgradeneeded) req.onupgradeneeded(); }
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    },
  };
  return {
    indexedDB, transactions,
    get data() { return stores.get(KV) || new Map(); },
  };
}

module.exports = { makeIDB };
