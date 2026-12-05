import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {ledgerTips} from "../scripts/ledger-tips.mjs";

const read = async file => JSON.parse(await readFile(new URL(`../lang/${file}.json`, import.meta.url), "utf8"));
const source = await readFile(new URL("../scripts/sll.mjs", import.meta.url), "utf8");
const tips = ledgerTips({wishesOn: () => true, pilesApi: () => ({})});
const lookup = (lang, key) => key.split(".").reduce((node, part) => node?.[part], lang);

test("every tip has an English and a German text of at most 140 characters", async () => {
  assert.ok(tips.length >= 3);
  for ( const lang of [await read("en"), await read("de")] ) {
    for ( const tip of tips ) {
      const text = lookup(lang, tip.text);
      assert.equal(typeof text, "string", tip.text);
      assert.ok(text.length <= 140, `${tip.text} has ${text.length} characters`);
      assert.ok(!/;| - | – | — /.test(text), tip.text);
    }
    assert.equal(typeof lookup(lang, "SLL.Sample.entry.tips"), "string");
  }
});

test("every tip key is a counted feature of the usage registration", () => {
  const features = source.match(/features: \[([^\]]*)\]/)[1];
  for ( const tip of tips ) assert.ok(features.includes(`"${tip.key}"`), tip.key);
  assert.equal(new Set(tips.map(tip => tip.key)).size, tips.length);
});

test("tips that need a feature stay away without it", () => {
  const without = ledgerTips({wishesOn: () => false, pilesApi: () => null});
  assert.equal(without.find(tip => tip.key === "wishAdded").available(), false);
  assert.equal(without.find(tip => tip.key === "pileTake").available(), false);
});
