import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

// The language file answers like Foundry's i18n, so the sentences are tested as they are read
const nested = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const read = (object, path) => path.split(".").reduce((o, key) => o?.[key], object);
globalThis.foundry = {
  utils: {debounce: fn => fn, deepClone: value => structuredClone(value), getProperty: read},
  applications: {api: {ApplicationV2: class {}, HandlebarsApplicationMixin: Base => class extends Base {}, DialogV2: class {}}},
  data: {fields: {NumberField: class {}}}
};
globalThis.game = {system: {id: "dsa-41"}, settings: {get: () => ""}, actors: [],
  i18n: {lang: "en", translations: nested, has: key => read(nested, key) !== undefined, localize: key => read(nested, key) ?? key,
    format: (key, data) => String(read(nested, key) ?? key).replace(/\{(\w+)\}/g, (all, name) => data[name] ?? all)}};

const {describe} = await import("../scripts/ledger.mjs");
const {reasonOf} = await import("../scripts/service.mjs");

const stash = {kind: "stash"};
const change = {kind: "edit", item: {name: "Ration", quantity: 23}, from: stash, to: stash, ref: {before: 32}};

test("a change by hand is named as one", () => {
  assert.equal(describe(change), "Quantity of Ration changed outside the module: 32 → 23");
});

test("a change with a reason names the reason, once", () => {
  const known = {...change, note: "Day of travel", ref: {before: 32, known: true}};
  assert.equal(describe(known), "Day of travel: quantity of Ration 32 → 23");
  assert.equal(describe({...known, from: {kind: "outside"}}), "Day of travel: 23× Ration put into the party inventory");
  assert.equal(describe({...known, to: {kind: "outside"}}), "Day of travel: 23× Ration taken from the party inventory");
});

test("the reason comes from the options of the update and is a short text", () => {
  assert.equal(reasonOf({"sephrals-loot-ledger": {reason: " Day of travel "}}), "Day of travel");
  assert.equal(reasonOf({"sephrals-loot-ledger": {reason: "x".repeat(200)}}).length, 80);
  for ( const options of [undefined, {}, {"sephrals-loot-ledger": {}}, {"sephrals-loot-ledger": {reason: {a: 1}}}] ) assert.equal(reasonOf(options), "");
});

test("the module's own changes carry its mark into every window", async () => {
  const {isOwn, markOwn} = await import("../scripts/ops.mjs");
  assert.equal(isOwn(markOwn()), true);
  assert.deepEqual(markOwn({keepId: true, "sephrals-loot-ledger": {reason: "Day of travel"}}),
    {keepId: true, "sephrals-loot-ledger": {reason: "Day of travel", own: true}});
  for ( const options of [undefined, {}, {"sephrals-loot-ledger": {reason: "Day of travel"}}] ) assert.equal(isOwn(options), false);
});
