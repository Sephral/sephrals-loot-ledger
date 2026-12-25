import assert from "node:assert/strict";
import test from "node:test";

// collect.mjs and the modules it imports touch these Foundry APIs at import time
globalThis.foundry = {
  utils: {debounce: fn => fn, deepClone: value => structuredClone(value),
    getProperty: (object, path) => path.split(".").reduce((o, key) => o?.[key], object)},
  applications: {api: {ApplicationV2: class {}, HandlebarsApplicationMixin: Base => class extends Base {}, DialogV2: class {}}},
  data: {fields: {NumberField: class {}}}
};
globalThis.game = {system: {id: "dsa-41"}, settings: {get: () => ""}, actors: [], 
  i18n: {lang: "en", localize: key => key, format: key => key}};

const {collectSection, defeatedOf} = await import("../scripts/collect.mjs");

/** A combatant whose actor has no hit points left. */
function fallen(uuid, type, options = {}) {
  const {value = 0, ...actor} = options;
  return {actor: {id: uuid, uuid, type, hasPlayerOwner: false, flags: {}, system: {base: {resources: {vitality: {value}}}}, ...actor}};
}
const combat = combatants => ({combatants: {contents: combatants}});

test("the defeated: creatures and persons of the GM, never a hero with a player", () => {
  assert.deepEqual(defeatedOf(combat([
    fallen("goblin", "creature"),
    fallen("bandit", "character"),
    fallen("hero", "character", {hasPlayerOwner: true}),
    fallen("wolf", "creature", {value: 5}),
    {actor: null}
  ])), ["goblin", "bandit"]);
  assert.deepEqual(defeatedOf(null), []);
});

test("two entries in the tracker are one body", () => {
  assert.deepEqual(defeatedOf(combat([fallen("bandit", "character"), fallen("bandit", "character")])), ["bandit"]);
});

test("a section lists things from the compendium without a tick", () => {
  assert.equal(collectSection("Goblin", 0, [], 0), "");
  const html = collectSection("Goblin", 0, [], 0, [{uuid: "x", name: "Club", img: "club.webp"}]);
  assert.match(html, /name="extra\.a0\.n0"/);
  assert.doesNotMatch(html, /checked/);
});
