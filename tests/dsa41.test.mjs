import assert from "node:assert/strict";
import test from "node:test";

import {COINS, capacityOf, countsUnits, hasQuantity, isRandomId, loadOf, planPay, planReceive, priceOf, resetItemState, talentCheck, weaponsOf,
  weightOf} from "../scripts/adapters/dsa41-logic.mjs";
import {payout, toBase} from "../scripts/coins.mjs";

const DENOMS = COINS.map(c => ({key: c.key, value: c.value, abbr: c.abbr}));

test("coins: 1 ducat is 10 silver thalers, 100 halers, 1000 kreuzers", () => {
  assert.equal(toBase({ducats: 1}, DENOMS), 1000);
  assert.equal(toBase({silverthalers: 10}, DENOMS), 1000);
  assert.equal(toBase({halers: 100}, DENOMS), 1000);
  assert.equal(toBase({kreuzers: 1000}, DENOMS), 1000);
  assert.deepEqual(payout(1234, DENOMS), {ducats: 1, silverthalers: 2, halers: 3, kreuzers: 4});
});

test("prices are silver thalers, the base unit is the kreuzer", () => {
  assert.equal(priceOf(20, 1), 2000);
  assert.equal(priceOf(0.5, 3), 150);
  assert.equal(priceOf(0.125, 1), 13);
  assert.equal(priceOf(undefined, 2), 0);
  assert.equal(priceOf(-4, 2), 0);
});

test("only generic items, ammunition and plants have a quantity", () => {
  for ( const type of ["genericItem", "ammunition", "plant"] ) assert.equal(hasQuantity(type), true);
  for ( const type of ["meleeWeapon", "armor", "shield", "clothes", "container", "quiver"] ) assert.equal(hasQuantity(type), false);
});

test("throwing weapons count units, whatever shoots something else is one piece", () => {
  const ranged = (talent, system={}, name="Wurfstern") => ({type: "rangedWeapon", name, system: {talent, quantity: 5, weight: 10, ammunitioncategory: "acNone", ...system}});
  assert.equal(countsUnits(ranged("talent-wurfmesser")), true);
  assert.equal(countsUnits(ranged("talent-wurfspeere", {ammunitioncategory: ""})), true);
  assert.equal(countsUnits(ranged("talent-bogen", {ammunitioncategory: "arrow"})), false);
  assert.equal(countsUnits(ranged("talent-wurfspeere", {}, "Stabschleuder")), false);
  // versions of the system without a number for weapons
  assert.equal(countsUnits(ranged("talent-wurfmesser", {quantity: undefined})), false);
  assert.equal(countsUnits({type: "meleeWeapon", system: {quantity: 5}}), false);
  assert.equal(weightOf(ranged("talent-wurfmesser"), 5), 50);
  assert.equal(weightOf(ranged("talent-schleuder"), 5), 10);
});

test("an identifier made up for one item says nothing about its kind", () => {
  assert.equal(isRandomId("random-aB12"), true);
  assert.equal(isRandomId("item-seil"), false);
  assert.equal(isRandomId(undefined), false);
});

test("weights: quantity only where counted, worn armor and clothes count half", () => {
  assert.equal(weightOf({type: "genericItem", system: {weight: 2}}, 5), 10);
  assert.equal(weightOf({type: "meleeWeapon", system: {weight: 40}}, 5), 40);
  assert.equal(weightOf({type: "armor", system: {weight: 60, equipped: true}}, 1), 30);
  assert.equal(weightOf({type: "armor", system: {weight: 60, equipped: false}}, 1), 60);
  assert.equal(weightOf({type: "clothes", system: {weight: 15, equipped: true}}, 1), 7.5);
  assert.equal(weightOf({type: "genericItem", system: {}}, 3), 0);
});

test("load: carried items and the purse, capacity from strength", () => {
  const items = [
    {type: "genericItem", system: {weight: 2, quantity: 5, isCarried: true}},
    {type: "meleeWeapon", system: {weight: 20, isCarried: true}},
    {type: "genericItem", system: {weight: 100, quantity: 1, isCarried: false}},
    {type: "talent", system: {weight: 99}}
  ];
  assert.equal(loadOf(items, {}), 30);
  assert.equal(loadOf(items, {ducats: 3, silverthalers: 5, halers: 10, kreuzers: 20}), 30 + 3 + 1 + 1 + 1);
  assert.equal(capacityOf(20), 800);
  assert.equal(capacityOf(20, true), 720);
  assert.equal(capacityOf(1, true), 0);
});

test("paying: exact coins first, otherwise one coin breaks into change", () => {
  assert.deepEqual(planPay({ducats: 1, silverthalers: 2, halers: 3, kreuzers: 4}, 234), {silverthalers: -2, halers: -3, kreuzers: -4});
  // 5 S from a purse of only ducats: the ducat breaks, 5 S come back
  assert.deepEqual(planPay({ducats: 2}, 500), {ducats: -1, silverthalers: 5});
  assert.deepEqual(planPay({silverthalers: 1}, 101), null);
  assert.deepEqual(planPay({ducats: 1}, 1), {ducats: -1, silverthalers: 9, halers: 9, kreuzers: 9});
  assert.deepEqual(planPay({}, 0), {});
});

test("receiving: the larger coins first", () => {
  assert.deepEqual(planReceive(1234), {ducats: 1, silverthalers: 2, halers: 3, kreuzers: 4});
  assert.deepEqual(planReceive(0), {});
});

test("an item that changes hands is not worn, carried and out of its container", () => {
  assert.deepEqual(resetItemState({equipped: true, containerId: "x", isCarried: false}, "armor"),
    {equipped: false, containerId: null, isCarried: true});
  assert.deepEqual(resetItemState({equipped: true, containerId: "x", isCarried: false}, "clothes", true),
    {equipped: false, containerId: "x", isCarried: false});
  assert.deepEqual(resetItemState({containerId: "x"}, "meleeWeapon"), {containerId: null, isCarried: true});
});

test("talent check: three dice against three attributes", () => {
  // all dice under the attributes: the talent value is left
  assert.deepEqual(talentCheck([5, 10, 3], [12, 12, 12], 7), {points: 7, success: true, botch: false, lucky: false});
  // 4 over on one die takes 4 points
  assert.equal(talentCheck([16, 10, 3], [12, 12, 12], 7).points, 3);
  // not enough points left
  const failed = talentCheck([19, 18, 3], [12, 12, 12], 7);
  assert.equal(failed.success, false);
  assert.equal(failed.points, -6);
  // just 0 left counts as 1
  assert.equal(talentCheck([14, 10, 3], [12, 12, 12], 2).points, 1);
  assert.equal(talentCheck([20, 20, 3], [12, 12, 12], 7).botch, true);
  assert.equal(talentCheck([1, 1, 18], [12, 12, 12], 7).points, 7);
  assert.equal(talentCheck([1, 1, 18], [12, 12, 12], 7).lucky, true);
});

test("the weapon of a creature: the item of the same name, without kicks and without what it carries", () => {
  const weapon = (uuid, name, weight, price) => ({uuid, name, img: `${uuid}.webp`, system: {weight, price}});
  const weapons = [weapon("m1", "Keule", 100, 15), weapon("m2", "Tritt", 0, 0), weapon("m3", "Speer", 80, 30),
    weapon("r3", "Speer", 80, 30)];
  assert.deepEqual(weaponsOf(["Keule", "Tritt", "Biss", " speer ", "Speer"], weapons),
    [{uuid: "m1", name: "Keule", img: "m1.webp"}, {uuid: "m3", name: "Speer", img: "m3.webp"}]);
  assert.deepEqual(weaponsOf(["Waffe (Beispiel: Keule)", "Keule"], weapons).map(w => w.uuid), ["m1"]);
  assert.deepEqual(weaponsOf(["Keule"], weapons, ["keule"]), []);
  assert.deepEqual(weaponsOf([], weapons), []);
});
