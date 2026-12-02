/**
 * JavaScript evaluated inside the QuickJS sandbox before user scripts. It defines the
 * scripting API (`pw`, Postman-compatible `pm`, and the top-level `test`, `expect`,
 * `response`, `request`, `console`) purely on top of the JSON input — there are no host
 * callbacks, so scripts cannot reach the filesystem, network, timers or process state.
 */
export const PRELUDE = String.raw`
(function () {
  var input = JSON.parse(globalThis.__INPUT__);
  delete globalThis.__INPUT__;
  var out = { variableChanges: [], tests: [], logs: [], errors: [], request: null };
  globalThis.__OUT__ = out;

  function fmt(v) {
    if (typeof v === "string") return v;
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  }
  function log(level) {
    return function () {
      if (out.logs.length >= 500) return;
      var parts = [];
      for (var i = 0; i < arguments.length; i++) parts.push(fmt(arguments[i]));
      out.logs.push({ level: level, message: parts.join(" ").slice(0, 10000) });
    };
  }
  globalThis.console = { log: log("log"), info: log("info"), warn: log("warn"), error: log("error"), debug: log("log") };

  var vars = input.variables;
  function scope(name) {
    return {
      get: function (k) { return Object.prototype.hasOwnProperty.call(vars[name], k) ? vars[name][k] : undefined; },
      has: function (k) { return Object.prototype.hasOwnProperty.call(vars[name], k); },
      set: function (k, v) {
        k = String(k);
        v = v === undefined || v === null ? "" : typeof v === "string" ? v : fmt(v);
        vars[name][k] = v;
        out.variableChanges.push({ scope: name, key: k, value: v });
      },
      unset: function (k) {
        k = String(k);
        delete vars[name][k];
        out.variableChanges.push({ scope: name, key: k, value: null });
      },
      toObject: function () { return JSON.parse(JSON.stringify(vars[name])); }
    };
  }
  var order = ["local", "environment", "collection", "global"];
  var variables = scope("local");
  variables.get = function (k) {
    for (var i = 0; i < order.length; i++) {
      if (Object.prototype.hasOwnProperty.call(vars[order[i]], k)) return vars[order[i]][k];
    }
    return undefined;
  };
  variables.replaceIn = function (s) {
    return String(s).replace(/\{\{\s*([^{}\s]+?)\s*\}\}/g, function (m, k) {
      var v = variables.get(k);
      return v === undefined ? m : v;
    });
  };

  // ── Request ────────────────────────────────────────────
  var req = JSON.parse(JSON.stringify(input.request));
  function headerApi(list, mutable) {
    function find(name) {
      var n = String(name).toLowerCase();
      for (var i = 0; i < list.length; i++) if (list[i][0].toLowerCase() === n) return i;
      return -1;
    }
    var api = {
      get: function (name) { var i = find(name); return i < 0 ? undefined : list[i][1]; },
      has: function (name) { return find(name) >= 0; },
      toObject: function () { var o = {}; for (var i = 0; i < list.length; i++) o[list[i][0].toLowerCase()] = list[i][1]; return o; },
      all: function () { return list.map(function (h) { return { key: h[0], value: h[1] }; }); }
    };
    if (mutable) {
      api.set = function (name, value) { var i = find(name); if (i < 0) list.push([String(name), String(value)]); else list[i][1] = String(value); };
      api.add = function (h) { list.push([String(h.key), String(h.value)]); };
      api.upsert = function (h) { api.set(h.key, h.value); };
      api.remove = function (name) { var i = find(name); while (i >= 0) { list.splice(i, 1); i = find(name); } };
    }
    return api;
  }
  var request = {
    get method() { return req.method; },
    set method(m) { req.method = String(m).toUpperCase(); },
    get url() { return req.url; },
    set url(u) { req.url = String(u); },
    headers: headerApi(req.headers, input.phase === "pre"),
    get body() { return req.body; },
    set body(b) { req.body = b === null || b === undefined ? null : typeof b === "string" ? b : fmt(b); }
  };
  if (input.phase !== "pre") Object.freeze(request);

  // ── Response ───────────────────────────────────────────
  var response = null;
  if (input.response) {
    var r = input.response;
    response = {
      status: r.status, code: r.status, statusText: r.statusText, responseTime: r.responseTimeMs, size: r.size,
      headers: headerApi(r.headers, false),
      text: function () { return r.bodyText; },
      json: function () { return JSON.parse(r.bodyText); }
    };
    Object.freeze(response);
  }

  // ── Assertions ─────────────────────────────────────────
  function deepEqual(a, b) {
    if (a === b) return true;
    if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return a !== a && b !== b;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    var ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (var i = 0; i < ka.length; i++) if (!deepEqual(a[ka[i]], b[ka[i]])) return false;
    return true;
  }
  function AssertionError(msg) { this.name = "AssertionError"; this.message = msg; }
  AssertionError.prototype = Object.create(Error.prototype);
  function show(v) { return typeof v === "string" ? JSON.stringify(v) : fmt(v); }
  function makeExpect(actual, negate) {
    function check(pass, msg) { if (negate ? pass : !pass) throw new AssertionError((negate ? "Expected not: " : "Expected: ") + msg); }
    var m = {
      toBe: function (e) { check(actual === e, show(actual) + " to be " + show(e)); },
      toEqual: function (e) { check(deepEqual(actual, e), show(actual) + " to equal " + show(e)); },
      toBeDefined: function () { check(actual !== undefined, show(actual) + " to be defined"); },
      toBeUndefined: function () { check(actual === undefined, show(actual) + " to be undefined"); },
      toBeNull: function () { check(actual === null, show(actual) + " to be null"); },
      toBeTruthy: function () { check(!!actual, show(actual) + " to be truthy"); },
      toBeFalsy: function () { check(!actual, show(actual) + " to be falsy"); },
      toBeGreaterThan: function (n) { check(actual > n, show(actual) + " to be greater than " + show(n)); },
      toBeGreaterThanOrEqual: function (n) { check(actual >= n, show(actual) + " to be >= " + show(n)); },
      toBeLessThan: function (n) { check(actual < n, show(actual) + " to be less than " + show(n)); },
      toBeLessThanOrEqual: function (n) { check(actual <= n, show(actual) + " to be <= " + show(n)); },
      toContain: function (x) { check(actual != null && actual.indexOf(x) >= 0, show(actual) + " to contain " + show(x)); },
      toMatch: function (re) { check(typeof actual === "string" && (re instanceof RegExp ? re.test(actual) : actual.indexOf(re) >= 0), show(actual) + " to match " + String(re)); },
      toHaveLength: function (n) { check(actual != null && actual.length === n, "length " + (actual == null ? "n/a" : actual.length) + " to be " + n); },
      toHaveProperty: function (p, v) {
        var cur = actual, parts = String(p).split("."), ok = true;
        for (var i = 0; i < parts.length; i++) { if (cur == null || !(parts[i] in Object(cur))) { ok = false; break; } cur = cur[parts[i]]; }
        if (arguments.length > 1) ok = ok && deepEqual(cur, v);
        check(ok, show(actual) + " to have property " + p + (arguments.length > 1 ? " = " + show(v) : ""));
      },
      toBeOneOf: function (list) { check(list.indexOf(actual) >= 0, show(actual) + " to be one of " + show(list)); },
      toBeInstanceOf: function (C) { check(actual instanceof C, show(actual) + " to be instance of " + (C && C.name)); }
    };
    if (!negate) m.not = makeExpect(actual, true);
    return m;
  }
  function expect(actual) { return makeExpect(actual, false); }
  function test(name, fn) {
    name = String(name);
    try {
      var ret = fn();
      if (ret && typeof ret.then === "function") {
        out.tests.push({ name: name, passed: false, error: "Async tests are not supported" });
        return;
      }
      out.tests.push({ name: name, passed: true });
    } catch (e) {
      out.tests.push({ name: name, passed: false, error: e && e.message ? String(e.message) : String(e) });
    }
  }

  var pw = {
    variables: variables,
    environment: scope("environment"),
    collectionVariables: scope("collection"),
    globals: scope("global"),
    request: request,
    response: response,
    test: test,
    expect: expect,
    info: { phase: input.phase === "pre" ? "prerequest" : "test" }
  };
  pw.expect.fail = function (msg) { throw new AssertionError(msg || "Failed"); };
  globalThis.pw = pw;
  globalThis.pm = pw;
  globalThis.test = test;
  globalThis.expect = expect;
  globalThis.request = request;
  globalThis.response = response;
  globalThis.__finish__ = function () {
    if (input.phase === "pre") out.request = req;
    return JSON.stringify(out);
  };
})();
`;
