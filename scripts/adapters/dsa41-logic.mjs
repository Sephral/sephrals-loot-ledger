/**
 * The pure part of the adapter for the game system with the id "dsa-41": coins in four denominations, prices in silver
 * thalers, weights in ounces, which item types count units and the haggle check. Nothing in here touches Foundry, so
 * node tests run it directly (see dsa41.mjs for the Foundry side).
 *
 * The coins are numbers on the actor (system.money), and the smallest coin, the kreuzer, is the base unit: one
 * ducat is 10 silver thalers, 100 halers or 1000 kreuzers.
 */

/** The coins in the order of their worth, with the worth in kreuzers and the abbreviation the system uses. */
export const COINS = Object.freeze([
  {key: "ducats", value: 1000, abbr: "D", names: ["Dukaten", "Dukat", "ducat"]},
  {key: "silverthalers", value: 100, abbr: "S", names: ["Silbertaler", "Taler", "silverthaler", "thaler", "thalers"]},
  {key: "halers", value: 10, abbr: "H", names: ["Heller", "haler"]},
  {key: "kreuzers", value: 1, abbr: "K", names: ["Kreuzer"]}
]);

/** The worth of a silver thaler in kreuzers: item prices are stored in silver thalers. */
export const SILVER = 100;

/** Item types that can be carried, bought and handed over. */
export const PHYSICAL_TYPES = Object.freeze(["meleeWeapon", "rangedWeapon", "armor", "shield", "genericItem", "clothes",
  "container", "quiver", "ammunition", "plant"]);

/** Item types which hold other items. */
export const CONTAINER_TYPES = Object.freeze(["container", "quiver"]);

/** Item types with a quantity; every other item counts as one. */
export const QUANTITY_TYPES = Object.freeze(["genericItem", "ammunition", "plant"]);

/** Item types which are worn: the weight of worn armor and clothes counts half. */
export const WORN_TYPES = Object.freeze(["armor", "clothes"]);

/** One Stein is 40 ounces. */
export const OUNCES_PER_STONE = 40;

/** The load in ounces a point of strength carries. */
export const CAPACITY_PER_STRENGTH = 40;

/** The weight of one coin in ounces (a ducat weighs one ounce). */
export const COIN_WEIGHT = Object.freeze({ducats: 1, silverthalers: 0.2, halers: 0.1, kreuzers: 0.05});

/**
 * Does an item type count units?
 * @param {string} type
 * @returns {boolean}
 */
export function hasQuantity(type) {
  return QUANTITY_TYPES.includes(type);
}

/** Throwing weapons are counted like arrows, see countsUnits. */
const THROWING_TALENTS = Object.freeze(["talent-wurfmesser", "talent-wurfbeile", "talent-wurfspeere", "talent-diskus"]);

/** Staff slings use the talent of the spears but hurl stones: the weapon itself stays in the hand. */
const STAFF_SLING = /fustibalus|schleuderstab|stabschleuder/i;

/**
 * Does this item count units? Besides the types above these are throwing weapons, in versions of the system that keep a
 * number for them ("5 × Wurfstern"). Whatever shoots something else (a sling, a spear thrower) is one piece.
 * @param {{type: string, name?: string, system?: object}} item
 * @returns {boolean}
 */
export function countsUnits(item) {
  if ( hasQuantity(item?.type) ) return true;
  const system = item?.system ?? {};
  return (item?.type === "rangedWeapon") && Number.isFinite(system.quantity) && ["", "acNone"].includes(system.ammunitioncategory ?? "")
    && THROWING_TALENTS.includes(system.talent) && !STAFF_SLING.test(item.name ?? "");
}

/** An item without an entry in the compendium gets an identifier of its own: it says nothing about what the item is. */
export const isRandomId = sid => String(sid ?? "").startsWith("random-");

/**
 * The worth of a number of units of an item in kreuzers.
 * @param {number} price      The price of one unit in silver thalers
 * @param {number} quantity
 * @returns {number}
 */
export function priceOf(price, quantity=1) {
  const value = Number(price);
  if ( !Number.isFinite(value) || (value <= 0) ) return 0;
  return Math.max(Math.round(value * SILVER * Math.max(Number(quantity) || 0, 0)), 0);
}

/**
 * The weight of a number of units of an item in ounces, as the system counts it for the load of its owner.
 * @param {{type: string, system?: object}} item
 * @param {number} quantity
 * @returns {number}
 */
export function weightOf(item, quantity=1) {
  const weight = Number(item?.system?.weight);
  if ( !Number.isFinite(weight) || (weight < 0) ) return 0;
  const units = countsUnits(item) ? Math.max(Number(quantity) || 0, 0) : 1;
  const worn = WORN_TYPES.includes(item?.type) && !!item?.system?.equipped;
  return weight * units * (worn ? 0.5 : 1);
}

/**
 * The weight of a purse in ounces.
 * @param {Record<string, number>} money
 * @returns {number}
 */
export function purseWeight(money) {
  return Object.entries(COIN_WEIGHT).reduce((sum, [key, w]) => sum + ((Number(money?.[key]) || 0) * w), 0);
}

/**
 * The load a character carries in ounces: every item that is carried, and the coins.
 * @param {{type: string, system?: object}[]} items
 * @param {Record<string, number>} money
 * @returns {number}
 */
export function loadOf(items, money) {
  let total = purseWeight(money);
  for ( const item of items ) {
    if ( !PHYSICAL_TYPES.includes(item?.type) || (item.system?.isCarried === false) ) continue;
    total += weightOf(item, item.system?.quantity ?? 1);
  }
  return total;
}

/**
 * The load in ounces a character carries without a burden.
 * @param {number} strength
 * @param {boolean} [spoiled]   Has the disadvantage Verwöhnt (two points less)
 * @returns {number}
 */
export function capacityOf(strength, spoiled=false) {
  const effective = Math.max((Number(strength) || 0) - (spoiled ? 2 : 0), 0);
  return effective * CAPACITY_PER_STRENGTH;
}

/**
 * The state of an item that changes hands: nothing is worn, everything is carried, nothing sits in a container.
 * @param {object} system   system of the item data, changed in place
 * @param {string} type
 * @param {boolean} [stowed]   The item stays inside a container that goes along
 * @returns {object}
 */
export function resetItemState(system, type, stowed=false) {
  if ( WORN_TYPES.includes(type) ) system.equipped = false;
  if ( !stowed ) {
    system.containerId = null;
    system.isCarried = true;
  }
  return system;
}

/**
 * The result of a talent check with three twenty-sided dice, as the haggle needs it: what is left of the talent value
 * after every die over its attribute took points off (TaP*), at least 1 on a success. Two dice with a 20 are a
 * botch (the whole talent value gone and then some), two dice with a 1 a lucky strike (the whole talent value).
 * @param {number[]} dice            Three results
 * @param {number[]} attributes      The three attribute values
 * @param {number} value             The talent value (TaW)
 * @returns {{points: number, success: boolean, botch: boolean, lucky: boolean}}
 */
export function talentCheck(dice, attributes, value) {
  const taw = Math.max(Math.floor(Number(value) || 0), 0);
  const twenties = dice.filter(d => d === 20).length;
  const ones = dice.filter(d => d === 1).length;
  if ( twenties >= 2 ) return {points: -Math.max(taw, 1), success: false, botch: true, lucky: false};
  if ( ones >= 2 ) return {points: Math.max(taw, 1), success: true, botch: false, lucky: true};
  let rest = taw;
  dice.forEach((die, i) => {
    const excess = die - (Number(attributes[i]) || 0);
    if ( excess > 0 ) rest -= excess;
  });
  if ( rest < 0 ) return {points: rest, success: false, botch: false, lucky: false};
  return {points: Math.max(rest, 1), success: true, botch: false, lucky: false};
}

/**
 * The coins which pay out an amount, from the ducat down.
 * @param {number} base   Kreuzers
 * @returns {Record<string, number>}
 */
export function planReceive(base) {
  let rest = Math.max(Math.floor(Number(base) || 0), 0);
  const coins = {};
  for ( const c of COINS ) {
    const count = Math.floor(rest / c.value);
    if ( count ) coins[c.key] = count;
    rest -= count * c.value;
  }
  return coins;
}

/**
 * The coins to take for an amount, without making change where the purse can pay exactly: coins of the right worth
 * first, from the ducat down; what is left over is paid with the smallest coin that is worth more and the change comes
 * back in coins. Returns the change of the purse per coin (negative = taken), or null if the purse is too poor.
 * @param {Record<string, number>} purse
 * @param {number} base   Kreuzers
 * @returns {Record<string, number>|null}
 */
export function planPay(purse, base) {
  base = Math.max(Math.floor(Number(base) || 0), 0);
  const have = Object.fromEntries(COINS.map(c => [c.key, Math.max(Math.floor(Number(purse?.[c.key]) || 0), 0)]));
  const total = COINS.reduce((sum, c) => sum + (have[c.key] * c.value), 0);
  if ( total < base ) return null;
  const delta = Object.fromEntries(COINS.map(c => [c.key, 0]));
  let rest = base;
  for ( const c of COINS ) {
    const count = Math.min(Math.floor(rest / c.value), have[c.key]);
    delta[c.key] -= count;
    have[c.key] -= count;
    rest -= count * c.value;
  }
  if ( rest > 0 ) {
    // Every coin left is worth more than the rest: break the smallest one
    const coin = [...COINS].reverse().find(c => have[c.key] > 0);
    if ( !coin ) return null;
    delta[coin.key] -= 1;
    for ( const [key, count] of Object.entries(planReceive(coin.value - rest)) ) delta[key] += count;
  }
  return Object.fromEntries(Object.entries(delta).filter(([, n]) => n !== 0));
}

/**
 * The weapons which stand in for the attacks of a creature: same name, something one can pick up, and not carried as an
 * item already. The bestiary also writes "Waffe (Beispiel: Keule)", the example counts there.
 * @param {string[]} attacks                Names of the attacks
 * @param {Iterable<{uuid: string, name: string, img: string, system: {weight: number, price: number}}>} weapons
 * @param {string[]} carried                Names of the items the creature carries
 * @returns {{uuid: string, name: string, img: string}[]}
 */
export function weaponsOf(attacks, weapons, carried=[]) {
  const key = name => String(name ?? "").trim().toLowerCase();
  const own = new Set(carried.map(key));
  const byName = new Map();
  for ( const weapon of weapons ) {
    const solid = (Number(weapon.system?.weight) > 0) || (Number(weapon.system?.price) > 0);
    if ( solid && !byName.has(key(weapon.name)) ) byName.set(key(weapon.name), weapon);
  }
  const weaponOf = attack => key(/\(Beispiel:([^)]+)\)/i.exec(attack)?.[1] ?? attack);
  return [...new Set(attacks.map(weaponOf))].filter(name => !own.has(name) && byName.has(name)).map(name => {
    const {uuid, name: label, img} = byName.get(name);
    return {uuid, name: label, img};
  });
}
