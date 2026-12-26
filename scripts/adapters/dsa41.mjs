/**
 * The game system with the id "dsa-41" (the public release 13.x for Foundry 13 and the port for Foundry 14). Coins are
 * four numbers on the character (system.money: ducats, silverthalers, halers, kreuzers, the kreuzer is the base unit).
 * Physical items are weapons, armor, shields, clothes, containers, quivers, ammunition, plants and generic items with
 * their price in silver thalers (system.price) and their weight in ounces (system.weight). Only generic items,
 * ammunition, plants and throwing weapons count units (system.quantity), every other item is one piece. Things to reset when an item
 * changes hands: worn armor and clothes, the place in a container and the flag "carried"; containers and quivers bring
 * their contents.
 *
 * The party inventory is an actor of the type character (the system has no other type in Foundry 13), marked by the
 * module's flag. The party of the loot split is every character with a player owner.
 *
 * Reachable at runtime: documents and data, and in newer versions game.dsa41 with rolls of the system. The haggle uses
 * game.dsa41.rollSkill where it exists; the original system exposes no checks, so haggling rolls three twenty-sided dice
 * against the attributes of the talent Überreden itself.
 */

import {MODULE_ID} from "../config.mjs";
import {sameData, stackCompare, BaseAdapter} from "./base.mjs";
import {COINS, CONTAINER_TYPES, OUNCES_PER_STONE, PHYSICAL_TYPES, capacityOf, countsUnits, isRandomId, loadOf, planPay, planReceive, priceOf,
  resetItemState, talentCheck, weaponsOf, weightOf} from "./dsa41-logic.mjs";
import {remapContainers} from "./pf2e-logic.mjs";

/** The talent a character haggles with. */
const HAGGLE_TALENT = "talent-ueberreden";

/** The system's compendiums with weapons, the first one with the name counts. */
const WEAPON_PACKS = ["meleeweapon", "rangedweapon"];

/** What an average haggle reaches (points left over from the talent value). */
const HAGGLE_BASELINE = 3;

export class Dsa41Adapter extends BaseAdapter {

  id = "dsa-41";

  characterTypes = ["character"];

  separateCoins = true;

  /** @override */
  stashType() {
    return "character";
  }

  /** The party inventory is a character of the system but never a hero of the table. */
  isCharacter(actor) {
    if ( !super.isCharacter(actor) ) return false;
    return !foundry.utils.getProperty(actor, `flags.${MODULE_ID}.ledger`);
  }

  /** @override */
  isDefeated(combatant) {
    const hp = combatant?.actor?.system?.base?.resources?.vitality?.value;
    return !!combatant?.isDefeated || (Number.isFinite(hp) && (hp <= 0));
  }

  /* -------------------------------------------- */
  /*  Haggling                                    */
  /* -------------------------------------------- */

  /** Carrying load in Stein (40 ounces), numbers in the format of the language. */
  capacityText(capacity) {
    const format = new Intl.NumberFormat(game.i18n.lang, {maximumFractionDigits: 1});
    return game.i18n.format("SLL.Stash.capacityStone", {value: format.format(capacity.value / OUNCES_PER_STONE),
      max: format.format(capacity.max / OUNCES_PER_STONE)});
  }

  /** Haggling is a talent check. */
  get haggleHintKey() {
    return "SLL.Merchant.haggleHintTalent";
  }

  /** @override */
  get canHaggle() {
    return true;
  }

  /** @override */
  async haggleRoll(actor) {
    const talent = actor?.items?.find(i => (i.type === "talent") && (i.system?.sid === HAGGLE_TALENT));
    if ( !talent ) return null;
    const skill = talent.name;
    // Newer versions of the system roll the talent themselves (a real system roll with its chat card): its total is
    // the TaP* left, negative for a failure
    if (typeof game.dsa41?.rollSkill === "function") {
      try {
        const result = await game.dsa41.rollSkill(actor, HAGGLE_TALENT, {dialog: false});
        const total = Number(result?.roll?.total);
        if (Number.isFinite(total)) {
          return {total, skill, baseline: HAGGLE_BASELINE, system: true, botch: result.critical === true && result.success === false,
            lucky: result.critical === true && result.success === true};
        }
      } catch(err) {
        console.warn(`${MODULE_ID} | The system's talent roll failed, rolling the three dice by hand`, err);
      }
    }
    const test = talent.system.test ?? {};
    const basic = actor.system?.base?.basicAttributes ?? {};
    const attributes = [test.firstAttribute, test.secondAttribute, test.thirdAttribute].map(a => Number(basic[a]?.value) || 0);
    const roll = await new Roll("3d20").evaluate();
    const dice = roll.dice[0].results.map(r => r.result);
    const check = talentCheck(dice, attributes, talent.system.value);
    return {total: check.points, skill, baseline: HAGGLE_BASELINE, dice, attributes, botch: check.botch, lucky: check.lucky};
  }

  /* -------------------------------------------- */
  /*  Items                                       */
  /* -------------------------------------------- */

  /** @override */
  isTransferable(item) {
    return !!item && PHYSICAL_TYPES.includes(item.type);
  }

  /**
   * The weapon of a creature is only an attack in this system ("Keule"), it lies nowhere. The weapon of the same name from
   * the system's compendiums stands in for it. Attacks with the body (a kick, a head butt) are in there as well, but have
   * neither weight nor price.
   * @override
   */
  async leftBehind(actor) {
    const attacks = (actor?.items ?? []).filter(i => i.type === "creatureAttack").map(i => i.name);
    if ( !attacks.length ) return [];
    const weapons = [];
    for ( const name of WEAPON_PACKS ) {
      const pack = game.packs.get(`${game.system.id}.${name}`);
      if ( pack ) weapons.push(...await pack.getIndex({fields: ["system.weight", "system.price"]}));
    }
    return weaponsOf(attacks, weapons, actor.items.filter(i => this.isTransferable(i)).map(i => i.name));
  }

  /** Items without a quantity count as one piece. */
  quantity(doc) {
    if ( !countsUnits(doc) ) return PHYSICAL_TYPES.includes(doc?.type) ? 1 : 0;
    return super.quantity(doc);
  }

  /** @override */
  setQuantity(data, quantity) {
    if ( countsUnits(data) ) super.setQuantity(data, quantity);
  }

  /** @override */
  containerOf(item) {
    return item?.system?.containerId || null;
  }

  /** @override */
  unitValue(item) {
    return priceOf(item?.system?.price, 1);
  }

  /** @override */
  value(item, quantity, depth=0) {
    const own = priceOf(item?.system?.price, countsUnits(item) ? quantity : 1);
    if ( depth > 10 ) return own;
    return this.contents(item).reduce((sum, i) => sum + this.value(i, this.quantity(i) || 1, depth + 1), own);
  }

  /** @override */
  weight(item, quantity, depth=0) {
    const own = weightOf(item, quantity);
    if ( depth > 10 ) return own;
    return this.contents(item).reduce((sum, i) => sum + this.weight(i, this.quantity(i) || 1, depth + 1), own);
  }

  /** The load a character carries in ounces and what the character carries without a burden. */
  capacity(actor) {
    const strength = actor?.system?.base?.basicAttributes?.strength?.value;
    if ( !Number.isFinite(strength) ) return null;
    const spoiled = actor.items.some(i => (i.type === "disadvantage") && (i.system?.sid === "disadvantage-verwoehnt"));
    const max = capacityOf(strength, spoiled);
    if ( !(max > 0) ) return null;
    return {value: loadOf(actor.items.contents, actor.system?.money), max};
  }

  /** The skill with which an item is identified: the system has no identification, nothing to add. */
  identifyBonus(actor) {
    return 0;
  }

  /** @override */
  descriptionPath() {
    return "system.description";
  }

  /** @override */
  cleanData(data) {
    data.system ??= {};
    resetItemState(data.system, data.type, false);
    return data;
  }

  /** @override */
  async transferData(item, quantity) {
    if ( !CONTAINER_TYPES.includes(item.type) ) {
      const [data] = await super.transferData(item, quantity);
      return [data];
    }
    // A container or quiver takes everything inside along, down to the last pouch
    const sources = [];
    const collect = (doc, depth=0) => {
      sources.push(doc.toObject());
      if ( depth > 10 ) return;
      for ( const inner of this.contents(doc) ) collect(inner, depth + 1);
    };
    collect(item);
    const created = remapContainers(sources, () => foundry.utils.randomID());
    created.forEach((data, index) => {
      data.system ??= {};
      resetItemState(data.system, data.type, index > 0);
    });
    return created;
  }

  /** @override */
  findStack(target, data, filter=() => true) {
    if ( !countsUnits(data) ) return null;
    const ignore = system => {
      delete system.containerId;
      delete system.isCarried;
      if ( isRandomId(system.sid) ) delete system.sid;
    };
    const wanted = stackCompare(data, this);
    ignore(wanted.system);
    for ( const item of target.items ) {
      if ( !filter(item) || (item.type !== data.type) || this.containerOf(item) ) continue;
      const other = stackCompare(item.toObject(), this);
      ignore(other.system);
      if ( sameData(other, wanted) ) return item;
    }
    return null;
  }

  /* -------------------------------------------- */
  /*  Coins                                       */
  /* -------------------------------------------- */

  /** @override */
  denominations() {
    return COINS.map(c => ({key: c.key, value: c.value, abbr: localizedAbbr(c), names: c.names}));
  }

  /** @override */
  mainCoin() {
    return "silverthalers";
  }

  /** @override */
  coinExample() {
    return (game.i18n.lang === "de") ? "Silbertaler" : "thalers";
  }

  /** @override */
  purse(actor) {
    const money = actor?.system?.money ?? {};
    return Object.fromEntries(COINS.map(c => [c.key, Math.max(Math.floor(Number(money[c.key]) || 0), 0)]));
  }

  /** @override */
  coinsBase(actor) {
    return this.toBase(this.purse(actor));
  }

  /** @override */
  payUpdate(actor, coins) {
    const purse = this.purse(actor);
    const delta = (typeof coins === "number") ? planPay(purse, coins) : negate(coins);
    if ( !delta || !this.canPay(actor, coins) ) throw new Error("SLL.Error.notEnoughCoins");
    return {"system.money": this.changePurse(purse, delta, 1)};
  }

  /** @override */
  receiveUpdate(actor, base) {
    return {"system.money": this.changePurse(this.purse(actor), planReceive(base), 1)};
  }

  /* -------------------------------------------- */

  /** @override */
  selfTest() {
    const problems = [];
    const sample = game.actors.find(a => a.type === "character" && !foundry.utils.getProperty(a, `flags.${MODULE_ID}.ledger`));
    if ( sample && COINS.some(c => !Number.isFinite(sample.system?.money?.[c.key])) ) problems.push("SLL.SELFTEST.Coins");
    if ( !(game.documentTypes?.Actor ?? []).includes("character") ) problems.push("SLL.SELFTEST.StashType");
    const item = sample?.items.find(i => PHYSICAL_TYPES.includes(i.type));
    if ( item && !Number.isFinite(item.system?.price) ) problems.push("SLL.SELFTEST.Price");
    return problems;
  }
}

/**
 * The abbreviation of a coin as the system writes it (D, S, H, K).
 * @param {{key: string, abbr: string}} coin
 * @returns {string}
 */
function localizedAbbr(coin) {
  const key = `DSA.${coin.key}_abbr`;
  return game.i18n.has?.(key) ? game.i18n.localize(key) : coin.abbr;
}

/**
 * The negative of a set of coins.
 * @param {Record<string, number>} coins
 * @returns {Record<string, number>}
 */
function negate(coins) {
  return Object.fromEntries(Object.entries(coins ?? {}).filter(([, n]) => Number(n) > 0).map(([key, n]) => [key, -Math.floor(Number(n))]));
}
