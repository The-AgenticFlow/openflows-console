// publicOrigin: redirects must name the host the browser used, never the bind address.
import assert from "node:assert/strict";
import test from "node:test";

import { publicOrigin } from "./public-origin.ts";

const BIND = "http://0.0.0.0:3000/api/v1/github/setup";

test("uses the forwarded host and scheme behind the ingress", () => {
  const headers = new Headers({ "x-forwarded-host": "console.example.dev", "x-forwarded-proto": "https", host: "0.0.0.0:3000" });
  assert.equal(publicOrigin(headers, BIND), "https://console.example.dev");
});

test("falls back to Host when nothing is forwarded", () => {
  assert.equal(publicOrigin(new Headers({ host: "console.example.dev" }), BIND), "http://console.example.dev");
});

test("takes the first entry of a proxy chain", () => {
  const headers = new Headers({ "x-forwarded-host": "console.example.dev, internal.local", "x-forwarded-proto": "https, http" });
  assert.equal(publicOrigin(headers, BIND), "https://console.example.dev");
});

test("keeps an explicit port", () => {
  assert.equal(publicOrigin(new Headers({ host: "localhost:3000" }), "http://0.0.0.0:3000/x"), "http://localhost:3000");
});

test("without headers it keeps the request origin", () => {
  assert.equal(publicOrigin(new Headers(), BIND), "http://0.0.0.0:3000");
});

test("a malformed host or scheme is ignored", () => {
  assert.equal(publicOrigin(new Headers({ "x-forwarded-host": "evil.com/path?x=1" }), BIND), "http://0.0.0.0:3000");
  assert.equal(publicOrigin(new Headers({ host: "a b" }), BIND), "http://0.0.0.0:3000");
  assert.equal(publicOrigin(new Headers({ host: "console.example.dev", "x-forwarded-proto": "javascript" }), BIND), "http://console.example.dev");
});
