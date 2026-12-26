import assert from "node:assert/strict";
import test from "node:test";
import {entriesData, noteParts, sayIt} from "../scripts/card-data.mjs";

const pool = {kind: "pool"};
const mira = {kind: "actor", id: "a1", name: "Mira"};
const award = {id: "e1", seq: 4, time: 1, userName: "GM", hash: "x", kind: "award", from: pool, to: mira,
  item: {name: "Ring", quantity: 1, value: 50, img: "ring.webp", uuid: "Item.secret"}, ref: {itemId: "i1", merchant: "Old Tom"}};
const undo = {id: "e2", kind: "undo", from: mira, to: pool, undoes: "e1", item: award.item};

test("a card keeps what it shows and nothing else of the log", () => {
  const {entries, undone} = entriesData([award], new Map([["e1", award]]));
  assert.deepEqual(entries, [{kind: "award", from: {kind: "pool"}, to: {kind: "actor", name: "Mira"},
    item: {name: "Ring", quantity: 1, value: 50, img: "ring.webp"}, ref: {merchant: "Old Tom"}}]);
  assert.deepEqual(undone, {});
});

test("a card about an undo brings the entry it takes back", () => {
  const {entries, undone} = entriesData([undo], new Map([["e1", award], ["e2", undo]]));
  assert.equal(entries[0].undoes, "e1");
  assert.equal(undone.e1.kind, "award");
  assert.deepEqual(entriesData([undo], new Map()).undone, {});
});

test("a stored sentence is said in the reader's language, an older one as it was written", () => {
  const de = (key, data) => `${data.actor} möchte ${data.what} (${key})`;
  const coins = base => `${base} Kupfer`;
  assert.equal(sayIt({key: "K", data: {actor: "Mira", what: "2× Pfeil"}}, de, coins), "Mira möchte 2× Pfeil (K)");
  assert.equal(sayIt({key: "K", data: {actor: "Mira"}, coins: 30}, de, coins), "Mira möchte 30 Kupfer (K)");
  assert.equal(sayIt(null, de, coins, "Mira would like an arrow"), "Mira would like an arrow");
  assert.equal(sayIt(undefined, de, coins), "");
});

test("a note keeps apart what somebody typed and the reasons of the module", () => {
  const approved = {key: "SLL.Reason.approved", data: {name: "GM"}};
  assert.deepEqual(noteParts(["for the inn", approved]), [{text: "for the inn"}, approved]);
  assert.deepEqual(noteParts(approved), [approved]);
  assert.deepEqual(noteParts("typed"), [{text: "typed"}]);
  assert.deepEqual(noteParts(["", null]), []);
  const {entries} = entriesData([{...award, note: "x", ref: {why: [approved], hash: 1}}], new Map());
  assert.deepEqual(entries[0].ref, {why: [approved]});
});
