/**
 * The adapter interface and its defaults. An adapter knows how one game system stores coins and items: what can be
 * handed over, how much it is worth, what has to be reset when it changes hands and who belongs to the party. The core
 * of the module only talks to the adapter. Systems without an own adapter use the generic one (generic.mjs), other
 * modules can register more adapters through the module API.
 */

import {canPay, changePurse, formatCoins, payout, sortDenominations, toBase} from "../coins.mjs";
import {MODULE_ID} from "../config.mjs";
import {COVER_FLAG, stackIdentity} from "../cover-logic.mjs";

/**
 * @typedef {import("../coins.mjs").Denomination} Denomination
 */

export class BaseAdapter {

  /** The system id the adapter is for. */
  id = "generic";

  /** Actor types of player characters. Subclasses override it with a field or a getter. */
  get characterTypes() {
    return ["character"];
  }

  /** Do actors of this system keep each coin type separately (true) or one amount (false)? */
  separateCoins = false;

  /** Where the quantity of an item is stored. */
  get quantityPath() {
    return "system.quantity";
  }

  /* -------------------------------------------- */
  /*  Actors                                      */
  /* -------------------------------------------- */

  /**
   * The actor type of the ledger actor which holds the loot and the stash.
   * @returns {string}
   */
  stashType() {
    const types = (game.documentTypes?.Actor ?? Object.keys(CONFIG.Actor.dataModels ?? {})).filter(t => t !== "base");
    return types.includes("group") ? "group" : (types[0] ?? "base");
  }

  /**
   * Is an actor a player character?
   * @param {Actor} actor
   * @returns {boolean}
   */
  isCharacter(actor) {
    return !!actor && this.characterTypes.includes(actor.type) && !isItemPile(actor);
  }

  /**
   * The system's party, if the system has one.
   * @returns {Actor[]}
   */
  systemParty() {
    return [];
  }

  /**
   * The characters who share the loot: the system's party, or every player character with an owner.
   * @param {"party"|"players"} [mode="party"]
   * @returns {Actor[]}
   */
  partyMembers(mode="party") {
    const party = (mode === "party") ? this.systemParty().filter(a => this.isCharacter(a)) : [];
    const list = party.length ? party : game.actors.filter(a => this.isCharacter(a) && a.hasPlayerOwner);
    return [...new Set(list)].sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
  }

  /**
   * Is an actor one of the heroes at the table? Heroes keep their things when they go down. A character of the game
   * master that nobody plays (a bandit built with the rules for heroes) is a foe like any other.
   * @param {Actor} actor
   * @returns {boolean}
   */
  isHero(actor) {
    return this.isCharacter(actor) && (actor.hasPlayerOwner || this.systemParty().some(a => a.id === actor.id));
  }

  /**
   * Things a defeated actor surely had, though the sheet does not list them as items: offered when collecting, not
   * ticked. Copies of documents in a compendium.
   * @param {Actor} actor
   * @returns {Promise<{uuid: string, name: string, img: string}[]>}
   */
  async leftBehind(actor) {
    return [];
  }

  /**
   * Is a combatant defeated, so its belongings may become loot?
   * @param {Combatant} combatant
   * @returns {boolean}
   */
  isDefeated(combatant) {
    return !!combatant?.isDefeated;
  }

  /* -------------------------------------------- */
  /*  Items                                       */
  /* -------------------------------------------- */

  /**
   * Can an item change hands?
   * @param {Item} item
   * @returns {boolean}
   */
  isTransferable(item) {
    return !!item && foundry.utils.hasProperty(item, this.quantityPath);
  }

  /**
   * Why a player may not hand over an item right now (the GM may), as a localization key.
   * @param {Item} item
   * @returns {string|null}
   */
  blockReason(item) {
    return null;
  }

  /**
   * The quantity of an item or of item data.
   * @param {Item|object} doc
   * @returns {number}
   */
  quantity(doc) {
    return Math.max(Math.floor(Number(foundry.utils.getProperty(doc, this.quantityPath)) || 0), 0);
  }

  /**
   * Set the quantity of item data.
   * @param {object} data
   * @param {number} quantity
   */
  setQuantity(data, quantity) {
    foundry.utils.setProperty(data, this.quantityPath, quantity);
  }

  /**
   * The worth of one unit of an item in base units.
   * @param {Item} item
   * @returns {number}
   */
  unitValue(item) {
    return 0;
  }

  /**
   * The items directly inside a container of the same actor. They travel with the container.
   * @param {Item} item
   * @returns {Item[]}
   */
  contents(item) {
    if ( !item?.id || !item.parent?.items ) return [];
    return item.parent.items.filter(i => this.containerOf(i) === item.id);
  }

  /**
   * The id of the container an item sits in, or null.
   * @param {Item|object} item
   * @returns {string|null}
   */
  containerOf(item) {
    return item?.system?.container || null;
  }

  /**
   * The worth of a number of units of an item in base units, a container with its contents.
   * @param {Item} item
   * @param {number} quantity
   * @param {number} [depth]
   * @returns {number}
   */
  value(item, quantity, depth=0) {
    const own = this.unitValue(item) * quantity;
    if ( depth > 10 ) return own;
    return this.contents(item).reduce((sum, i) => sum + this.value(i, this.quantity(i) || 1, depth + 1), own);
  }

  /**
   * The weight of a number of units of an item.
   * @param {Item} item
   * @param {number} quantity
   * @returns {number}
   */
  weight(item, quantity) {
    return 0;
  }

  /**
   * How much an actor carries and may carry.
   * @param {Actor} actor
   * @returns {{value: number, max: number}|null}
   */
  capacity(actor) {
    return null;
  }

  /**
   * The capacity line of a character ("carries 12 of 40") in the unit and number format of the system, or null for the
   * default text of the module.
   * @param {{value: number, max: number}} capacity
   * @returns {string|null}
   */
  capacityText(capacity) {
    return null;
  }

  /**
   * The localization key of the hint above the haggle button.
   * @type {string}
   */
  get haggleHintKey() {
    return "SLL.Merchant.haggleHint";
  }

  /**
   * The name of an item as players may see it.
   * @param {Item} item
   * @returns {string}
   */
  displayName(item) {
    return item.name;
  }

  /* -------------------------------------------- */
  /*  Unidentified items                          */
  /* -------------------------------------------- */

  /**
   * Does the system have its own identification the module can switch (D&D 5e: system.identified)?
   * @type {boolean}
   */
  get nativeIdentification() {
    return false;
  }

  /**
   * How a cover goes on an item: "system" uses the system's own identification, "swap" puts the cover on the item and
   * keeps the real values GM-only. Systems without identification always swap. The setting "coverSafe" makes systems
   * with identification swap too, so the real name never reaches a player's client.
   * @returns {"system"|"swap"}
   */
  coverMode() {
    let safe = false;
    try {
      safe = !!game.settings.get(MODULE_ID, "coverSafe");
    } catch {
      safe = false;
    }
    return (this.nativeIdentification && !safe) ? "system" : "swap";
  }

  /**
   * The cover of an item, or null for an item that is identified.
   * @param {Item|object} item
   * @returns {object|null}
   */
  coverOf(item) {
    return foundry.utils.getProperty(item, `flags.${MODULE_ID}.${COVER_FLAG}`) ?? null;
  }

  /**
   * Is an item covered?
   * @param {Item|object} item
   * @returns {boolean}
   */
  isCovered(item) {
    return !!this.coverOf(item);
  }

  /**
   * The part of the worth nobody but the GM may know: covered items, also inside a container.
   * @param {Item} item
   * @param {number} quantity
   * @param {number} [depth]
   * @returns {number}
   */
  hiddenValue(item, quantity, depth=0) {
    if ( this.isCovered(item) ) return this.value(item, quantity);
    if ( depth > 10 ) return 0;
    return this.contents(item).reduce((sum, i) => sum + this.hiddenValue(i, this.quantity(i) || 1, depth + 1), 0);
  }

  /**
   * The worth of a number of units of an item as players may see it. A price would tell what an unidentified item is.
   * @param {Item} item
   * @param {number} quantity
   * @returns {number}
   */
  openValue(item, quantity) {
    return Math.max(0, this.value(item, quantity) - this.hiddenValue(item, quantity));
  }

  /**
   * The picture of an item as players may see it.
   * @param {Item} item
   * @returns {string}
   */
  displayImg(item) {
    return this.coverOf(item)?.img || item.img;
  }

  /**
   * Where an item keeps its description, as an update path, or null when the item has none the module can swap.
   * @param {Item|object} item
   * @returns {string|null}
   */
  descriptionPath(item) {
    for ( const path of ["system.description.value", "system.description.public", "system.description",
      "system.details.description"] ) {
      if ( typeof foundry.utils.getProperty(item, path) === "string" ) return path;
    }
    return null;
  }

  /**
   * The bonus a character adds to the check which identifies an item.
   * @param {Actor} actor
   * @returns {number}
   */
  identifyBonus(actor) {
    return 0;
  }

  /**
   * The fields which cover an item with the system's own identification (system mode), or null for the default of
   * D&D 5e (cover-logic.mjs).
   * @param {{name: string, img: string, description: string}} cover
   * @returns {object|null}
   */
  nativeCoverUpdate(cover) {
    return null;
  }

  /**
   * The fields which reveal an item with the system's own identification, or null for the default of D&D 5e.
   * @returns {object|null}
   */
  nativeRevealUpdate() {
    return null;
  }

  /**
   * Can a character haggle with a merchant (does the system have a skill check the module can roll)?
   * @type {boolean}
   */
  get canHaggle() {
    return false;
  }

  /**
   * Roll the skill check which haggles with a merchant, without a chat message and without a dialog.
   * @param {Actor} actor
   * @returns {Promise<{total: number, skill: string, baseline: number}|null>}   The result, the name of the skill and
   *   the result of an average haggle, or null where the system has no such check
   */
  async haggleRoll(actor) {
    return null;
  }

  /**
   * Reset what must not travel with an item to another owner (equipped, attuned and similar).
   * @param {object} data   Item data, changed in place
   * @returns {object}
   */
  cleanData(data) {
    return data;
  }

  /**
   * The create data for handing over a number of units of an item. Containers bring their contents.
   * @param {Item} item
   * @param {number} quantity
   * @returns {Promise<object[]>}
   */
  async transferData(item, quantity) {
    const data = item.toObject();
    delete data._id;
    this.setQuantity(data, quantity);
    this.cleanData(data);
    return [data];
  }

  /**
   * The ids to delete when an item leaves its actor: the item and everything inside it. Deleting the contents in the
   * same operation keeps them out of the log as changes made past the module.
   * @param {Item} item
   * @param {number} [depth]
   * @returns {string[]}
   */
  deleteIds(item, depth=0) {
    const ids = [item.id];
    if ( depth > 10 ) return ids;
    for ( const i of this.contents(item) ) ids.push(...this.deleteIds(i, depth + 1));
    return ids;
  }

  /**
   * An item of the target the data can be stacked onto.
   * @param {Actor} target
   * @param {object} data
   * @param {(item: Item) => boolean} [filter]   Only items which pass (for example one area of the ledger actor)
   * @returns {Item|null}
   */
  findStack(target, data, filter=() => true) {
    return target.items.find(i => filter(i) && (i.type === data.type) && (i.name === data.name)
      && sameData(stackCompare(i.toObject(), this), stackCompare(data, this))) ?? null;
  }

  /* -------------------------------------------- */
  /*  Coins                                       */
  /* -------------------------------------------- */

  /**
   * The coins of the system.
   * @returns {Denomination[]}
   */
  denominations() {
    return [{key: "gp", value: 1, abbr: "gp"}];
  }

  /**
   * The coins payouts are made in.
   * @returns {Denomination[]}
   */
  payoutDenominations() {
    return this.denominations();
  }

  /**
   * The coin a plain number counts in.
   * @returns {string}
   */
  mainCoin() {
    return sortDenominations(this.denominations()).at(-1)?.key ?? "gp";
  }

  /**
   * A coin as a GM would write it into a table: the gold piece where there is one.
   * @returns {string}
   */
  coinExample() {
    const all = sortDenominations(this.denominations());
    return (all.find(d => d.key === "gp") ?? all[1] ?? all[0])?.abbr ?? "gp";
  }

  /**
   * The coins an actor has, by coin.
   * @param {Actor} actor
   * @returns {Record<string, number>}
   */
  purse(actor) {
    return payout(this.coinsBase(actor), this.denominations());
  }

  /**
   * The worth of an actor's coins in base units.
   * @param {Actor} actor
   * @returns {number}
   */
  coinsBase(actor) {
    return 0;
  }

  /**
   * Can an actor pay these coins?
   * @param {Actor} actor
   * @param {Record<string, number>|number} coins   Coins by coin, or base units
   * @returns {boolean}
   */
  canPay(actor, coins) {
    if ( typeof coins === "number" ) return this.coinsBase(actor) >= coins;
    if ( this.separateCoins ) return canPay(this.purse(actor), coins);
    return this.coinsBase(actor) >= toBase(coins, this.denominations());
  }

  /**
   * The actor update which takes coins from an actor.
   * @param {Actor} actor
   * @param {Record<string, number>|number} coins
   * @returns {object}
   */
  payUpdate(actor, coins) {
    throw new Error("This system has no coins the module can change");
  }

  /**
   * The actor update which gives an actor coins worth a number of base units.
   * @param {Actor} actor
   * @param {number} base
   * @returns {object}
   */
  receiveUpdate(actor, base) {
    throw new Error("This system has no coins the module can change");
  }

  /**
   * The document operations which take coins from an actor. Systems with coins as numbers on the actor use the
   * default (an actor update); systems whose coins are items return item operations.
   * @param {Actor} actor
   * @param {Record<string, number>|number} coins
   * @returns {Promise<import("../ops.mjs").Operation[]>}
   */
  async payOps(actor, coins) {
    return [{action: "update", documentName: "Actor", updates: [{_id: actor.id, ...this.payUpdate(actor, coins)}]}];
  }

  /**
   * The document operations which give an actor coins worth a number of base units.
   * @param {Actor} actor
   * @param {number} base
   * @returns {Promise<import("../ops.mjs").Operation[]>}
   */
  async receiveOps(actor, base) {
    return [{action: "update", documentName: "Actor", updates: [{_id: actor.id, ...this.receiveUpdate(actor, base)}]}];
  }

  /**
   * An amount as text.
   * @param {number} base
   * @returns {string}
   */
  formatCoins(base) {
    return formatCoins(base, this.payoutDenominations());
  }

  /**
   * Base units of a set of coins.
   * @param {Record<string, number>|number} coins
   * @returns {number}
   */
  toBase(coins) {
    return (typeof coins === "number") ? coins : toBase(coins, this.denominations());
  }

  /**
   * Add coins to a purse map (separate coins only).
   * @param {Record<string, number>} purse
   * @param {Record<string, number>} coins
   * @param {number} sign
   * @returns {Record<string, number>}
   */
  changePurse(purse, coins, sign) {
    return changePurse(purse, coins, sign);
  }

  /**
   * Problems with the system integration, as localization keys or texts.
   * @returns {string[]}
   */
  selfTest() {
    return [];
  }
}

/**
 * Is an actor an Item Pile? Item Piles makes its piles out of the character type in some systems (D&D 5e), and a pile
 * must never count as a party member.
 * @param {Actor} actor
 * @returns {boolean}
 */
function isItemPile(actor) {
  if ( !game.modules?.get("item-piles")?.active ) return false;
  try {
    return !!game.itempiles?.API?.isValidItemPile(actor);
  } catch {
    return false;
  }
}

/**
 * Deep equality of two plain objects (Foundry 13 calls it objectsEqual, Foundry 14 equals).
 * @param {object} a
 * @param {object} b
 * @returns {boolean}
 */
export function sameData(a, b) {
  const equals = foundry.utils.equals ?? foundry.utils.objectsEqual;
  return equals(a, b);
}

/**
 * The parts of item data which must match for two items to be stacked.
 * @param {object} data
 * @param {BaseAdapter} adapter
 * @returns {object}
 */
export function stackCompare(data, adapter) {
  const copy = foundry.utils.deepClone(data);
  delete copy._id;
  delete copy._stats;
  delete copy.sort;
  delete copy.ownership;
  delete copy.folder;
  foundry.utils.setProperty(copy, adapter.quantityPath, 0);
  if ( copy.flags ) {
    // Two covered items only stack when they hide the same thing
    const identity = stackIdentity(copy.flags[MODULE_ID]?.[COVER_FLAG]);
    delete copy.flags[MODULE_ID];
    if ( identity ) copy.flags[MODULE_ID] = {[COVER_FLAG]: identity};
  }
  return copy;
}
