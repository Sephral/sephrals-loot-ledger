/**
 * Everything that changes the loot, the stash, the party fund or a character runs here, on the client of the active
 * GM, one request at a time. Each action checks who asked: players may only act for characters they own, and only the
 * GM manages the loot. Every change ends up in the log. Parts the world switched off take nothing new in, but what they
 * still hold can be moved out.
 */

import {MODULE_ID, flag, parts, setting, t} from "./config.mjs";
import {adapter} from "./adapters/index.mjs";
import {splitCoins} from "./coins.mjs";
import {NOT_UNDOABLE, append, entries} from "./ledger.mjs";
import {applyOperations, applyToActor, isBusy, isOwn, mergeActorUpdates} from "./ops.mjs";
import {balance, pickWinner} from "./rules.mjs";
import {areaOf, isContained, isLedgerActor, ledgerActor, pendingRequests, storedCoins} from "./storage.mjs";
import {debugTrace} from "./trace.mjs";
import {postApproval, postEntries, postOffer, postRolls, requestText, resolveCard} from "./chat.mjs";
import {clampRequests} from "./pile-map.mjs";
import {HAGGLE_LIMIT, clampShare, haggleAdjust, offerOf, splitProceeds} from "./merchant-logic.mjs";
import {isLootablePile, pileContents, pilesApi} from "./piles.mjs";
import {countFeature} from "./usage.mjs";
import {carriedFlags, checkFormula, checkPasses, hasTried} from "./cover-logic.mjs";
import {coverItem, markTried, readSecret, revealItem} from "./cover.mjs";

/** Requests run one after another. */
let queue = Promise.resolve();

/** An item that goes on to somebody else is deleted at its old place: a trash bin has nothing to keep. */
const MOVED = {sephralsMoved: true};

/**
 * Usage counters by action, counted once per successful request. Answers to open requests and the module's own log
 * entries count nothing.
 */
const FEATURES = {
  claim: "lootClaim",
  distribute: "lootDistribute",
  split: "coinSplit",
  deposit: "stashTransfer",
  withdraw: "stashTransfer",
  give: "itemGive",
  spend: "fundCoins",
  depositCoins: "fundCoins",
  withdrawCoins: "fundCoins",
  collect: "combatCollect",
  undo: "logUndo",
  takePile: "pileTake",
  dropPile: "pileDrop",
  addRolled: "tableLoot",
  cover: "itemCover",
  reveal: "itemReveal",
  identify: "itemIdentify",
  merchantSale: "merchantSale",
  merchantHaggle: "haggleRolled"
};

/**
 * The usage counter of a request, if it has one.
 * @param {string} action
 * @param {object} payload
 * @returns {string|null}
 */
function featureOf(action, payload) {
  if ( action === "addCoins" ) return (payload.area === "fund") ? "fundCoins" : null;
  return FEATURES[action] ?? null;
}

/**
 * Handle a request (active GM only).
 * @param {string} action
 * @param {object} payload
 * @param {User} user
 * @returns {Promise<object>}
 */
export function handleRequest(action, payload, user) {
  const run = queue.then(async () => {
    const fn = ACTIONS[action];
    if ( !fn ) return fail("SLL.Error.unknownAction");
    if ( !ledgerActor() ) return fail("SLL.Error.noStorage");
    try {
      const result = await fn(payload ?? {}, user);
      const feature = result?.ok ? featureOf(action, payload ?? {}) : null;
      if ( feature ) countFeature(MODULE_ID, feature);
      return result;
    } catch(err) {
      // Expected refusals (the item is gone, not enough coins) carry a message key and need no stack trace
      const key = String(err?.message ?? "");
      if ( key.startsWith("SLL.") ) return fail(key);
      console.error(`${MODULE_ID} | ${action} failed`, err);
      debugTrace.add("action failed", {action, user: user?.id ?? null, exception: String(err?.stack ?? err)});
      return fail("SLL.Error.requestFailed");
    }
  });
  queue = run.catch(() => {});
  return run;
}

/**
 * Run a function once the requests which are running now are done, before the ones which come later.
 * @param {Function} fn
 * @returns {Promise<*>}
 */
export function afterRequests(fn) {
  const run = queue.then(fn);
  queue = run.catch(err => console.warn(`${MODULE_ID} | A follow-up task failed`, err));
  return run;
}

/* -------------------------------------------- */
/*  Helpers                                     */
/* -------------------------------------------- */

const ok = (extra={}) => ({ok: true, ...extra});
const fail = (error, data) => ({ok: false, error, data});

/**
 * A world actor by id.
 * @param {string} id
 * @returns {Actor|null}
 */
function actorById(id) {
  return game.actors.get(id) ?? null;
}

/**
 * Does a user own an actor?
 * @param {User} user
 * @param {Actor} actor
 * @returns {boolean}
 */
function owns(user, actor) {
  return !!actor && (user.isGM || actor.testUserPermission(user, "OWNER"));
}

/**
 * Is an actor one of the player characters the module serves?
 * @param {Actor} actor
 * @returns {boolean}
 */
function isCharacter(actor) {
  return !!actor && !isLedgerActor(actor) && adapter().isCharacter(actor);
}

/**
 * A place for the log.
 * @param {Actor|string} where   An actor or "pool", "stash", "fund", "outside"
 * @returns {object}
 */
function place(where) {
  if ( typeof where === "string" ) return {kind: where};
  return {kind: "actor", id: where.id, name: where.name};
}

/**
 * Item details for the log.
 * @param {Item} item
 * @param {number} quantity
 * @returns {object}
 */
function itemInfo(item, quantity) {
  const a = adapter();
  return {name: a.displayName(item), img: a.displayImg(item), quantity, value: a.openValue(item, quantity)};
}

/**
 * The log entry base for a user.
 * @param {User} user
 * @returns {{user: string, userName: string}}
 */
function by(user) {
  return {user: user.id, userName: user.name};
}

/**
 * Write log entries and post them to the chat.
 * @param {object[]} list
 * @returns {Promise<object[]>}
 */
async function record(list) {
  const sealed = await append(list);
  await postEntries(sealed);
  return sealed;
}

/**
 * The quantity to move: what was asked, at least 1, at most what there is.
 * @param {Item} item
 * @param {number} [quantity]
 * @returns {number}
 */
function amountOf(item, quantity) {
  const total = Math.max(adapter().quantity(item), 1);
  const asked = Math.floor(Number(quantity) || total);
  return Math.min(Math.max(asked, 1), total);
}

/**
 * Coins of the loot and the party fund as an actor update of the ledger actor.
 * @param {{pool?: number, fund?: number}} coins
 * @returns {object}
 */
function coinsUpdate(coins) {
  const current = storedCoins();
  const next = {pool: coins.pool ?? current.pool, fund: coins.fund ?? current.fund};
  if ( (next.pool < 0) || (next.fund < 0) ) throw new Error("SLL.Error.notEnoughCoins");
  return {_id: ledgerActor().id, [`flags.${MODULE_ID}.coins`]: next};
}

/* -------------------------------------------- */
/*  Moving items                                */
/* -------------------------------------------- */

/**
 * Move a number of units of an item to another actor, merging it into a matching stack.
 * @param {Item} item
 * @param {number} quantity
 * @param {Actor} target
 * @param {"pool"|"stash"} [area]   The area on the ledger actor
 * @returns {Promise<{itemId: string}>}   The item on the target which holds the units now
 */
async function moveItem(item, quantity, target, area) {
  const a = adapter();
  const source = item.parent;
  const total = a.quantity(item);
  const toLedger = isLedgerActor(target);
  const created = await a.transferData(item, quantity);
  for ( const data of created ) {
    data._id ??= foundry.utils.randomID();
    data.flags ??= {};
    // The cover travels with the item, claims and the area do not
    const carried = carriedFlags(data.flags[MODULE_ID], toLedger ? area : null);
    if ( Object.keys(carried).length ) data.flags[MODULE_ID] = carried;
    else delete data.flags[MODULE_ID];
  }
  const [top] = created;
  const filter = toLedger ? (i => areaOf(i) === area) : (() => true);
  const stack = (created.length === 1) ? a.findStack(target, top, filter) : null;
  const qpath = a.quantityPath;

  // Inside the ledger actor a whole item without a stack to join only changes its area. It keeps its id, so older log
  // entries still find it.
  if ( (source === target) && !stack && (quantity >= total) ) {
    await applyOperations([{action: "update", documentName: "Item", parent: target, updates: a.deleteIds(item)
      .map(_id => ({_id, [`flags.${MODULE_ID}.area`]: area, [`flags.${MODULE_ID}.claims`]: null}))}]);
    return {itemId: item.id};
  }

  const operations = [];
  if ( stack ) {
    operations.push({action: "update", documentName: "Item", parent: target,
      updates: [{_id: stack.id, [qpath]: a.quantity(stack) + quantity}]});
  }
  else operations.push({action: "create", documentName: "Item", parent: target, data: created, options: {keepId: true}});
  if ( source ) {
    if ( quantity >= total ) {
      operations.push({action: "delete", documentName: "Item", parent: source, ids: a.deleteIds(item), options: MOVED});
    }
    else operations.push({action: "update", documentName: "Item", parent: source,
      updates: [{_id: item.id, [qpath]: total - quantity}]});
  }
  await applyOperations(operations);
  return {itemId: stack?.id ?? top._id};
}

/**
 * Find an item of the loot or the stash.
 * @param {string} itemId
 * @param {"pool"|"stash"} area
 * @returns {Item}
 */
function ledgerItem(itemId, area) {
  const item = ledgerActor().items.get(itemId);
  if ( !item || (areaOf(item) !== area) ) throw new Error("SLL.Error.itemGone");
  return item;
}

/**
 * Find an item a character carries and may hand over.
 * @param {Actor} actor
 * @param {string} itemId
 * @param {User} user
 * @returns {Item}
 */
function carriedItem(actor, itemId, user) {
  const item = actor?.items.get(itemId);
  if ( !item ) throw new Error("SLL.Error.itemGone");
  const a = adapter();
  if ( !a.isTransferable(item) ) throw new Error("SLL.Error.notTransferable");
  const reason = a.blockReason(item);
  if ( reason && !user.isGM ) throw new Error(reason);
  return item;
}

/* -------------------------------------------- */
/*  Pending requests                            */
/* -------------------------------------------- */

/**
 * Store an open request.
 * @param {object} request
 * @returns {Promise<object>}
 */
async function addPending(request) {
  const entry = {id: foundry.utils.randomID(), created: Date.now(), ...request};
  await game.settings.set(MODULE_ID, "pending", [...pendingRequests(), entry]);
  return entry;
}

/**
 * What a request asks for: the text as the GM reads it, and its parts, so every reader gets it in the own language.
 * @param {string} key
 * @param {object} data
 * @param {number} [coins]   An amount in base units, shown as {what}
 * @returns {{label: string, said: import("./card-data.mjs").Said}}
 */
function asked(key, data, coins) {
  const said = coins ? {key, data, coins} : {key, data};
  return {label: requestText({said}), said};
}

/**
 * Remove an open request.
 * @param {string} id
 * @returns {Promise<object|null>}   The removed request
 */
async function takePending(id) {
  const list = pendingRequests();
  const request = list.find(r => r.id === id) ?? null;
  if ( request ) await game.settings.set(MODULE_ID, "pending", list.filter(r => r.id !== id));
  return request;
}

/* -------------------------------------------- */
/*  Actions                                     */
/* -------------------------------------------- */

const ACTIONS = {

  /** A character claims an item of the loot: need, want, pass or nothing. */
  async claim({itemId, actorId, claim}, user) {
    if ( !parts().loot ) return fail("SLL.Error.lootOff");
    const item = ledgerItem(itemId, "pool");
    const actor = actorById(actorId);
    if ( !isCharacter(actor) || !owns(user, actor) ) return fail("SLL.Error.notYours");
    const value = ["need", "want", "pass"].includes(claim) ? claim : null;
    await item.update({[`flags.${MODULE_ID}.claims.${actor.id}`]: value});
    return ok();
  },

  /** GM: give an item of the loot to a character. */
  async award({itemId, actorId, quantity}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const item = ledgerItem(itemId, "pool");
    const actor = actorById(actorId);
    if ( !isCharacter(actor) ) return fail("SLL.Error.noCharacter");
    const amount = amountOf(item, quantity);
    const info = itemInfo(item, amount);
    const {itemId: placed} = await moveItem(item, amount, actor);
    await record([{...by(user), kind: "award", from: place("pool"), to: place(actor), item: info,
      ref: {itemId: placed}}]);
    return ok();
  },

  /** GM: hand out every claimed item of the loot by the distribution rule. */
  async distribute({rule}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    if ( !parts().loot ) return fail("SLL.Error.lootOff");
    rule ??= setting("distribution");
    const received = balance(entries());
    const lines = [];
    const log = [];
    for ( const item of ledgerActor().items.filter(i => (areaOf(i) === "pool") && !isContained(i)) ) {
      const claims = flag(item, "claims") ?? {};
      const rolls = {};
      let result = pickWinner(claims, {rule, received, rolls});
      let guard = 0;
      while ( !result.winner && result.needsRolls.length && (guard++ < 10) ) {
        for ( const id of result.needsRolls ) {
          const roll = await new Roll("1d100").evaluate();
          rolls[id] = roll.total;
        }
        result = pickWinner(claims, {rule, received, rolls});
        if ( result.reason === "tie" ) for ( const id of result.needsRolls ) delete rolls[id];
      }
      if ( !result.winner ) continue;
      const actor = actorById(result.winner);
      if ( !isCharacter(actor) ) continue;
      const amount = adapter().quantity(item) || 1;
      const info = itemInfo(item, amount);
      const {itemId: placed} = await moveItem(item, amount, actor);
      received[actor.id] = (received[actor.id] ?? 0) + info.value;
      log.push({...by(user), kind: "award", from: place("pool"), to: place(actor), item: info, ref: {itemId: placed},
        note: {key: `SLL.Reason.${result.reason}`}});
      lines.push({item: info.name, winner: actor.name, reason: result.reason,
        rolls: Object.entries(rolls).map(([id, value]) => ({name: actorById(id)?.name ?? "?", value}))});
    }
    // Loot nobody wants goes into the party inventory
    const rest = await moveUnclaimed(user);
    if ( !log.length && !rest.length ) return fail("SLL.Error.nothingToDistribute");
    await postRolls(lines);
    await record([...log, ...rest]);
    return ok({notice: "SLL.Notice.distributed", data: {count: log.length, rest: rest.length}});
  },

  /** GM: move the loot nobody claimed into the party inventory. Without the loot table: all of it, coins into the fund. */
  async unclaimedToStash(payload, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const {loot, fund} = parts();
    const rest = await moveUnclaimed(user, {all: !loot});
    const coins = storedCoins();
    if ( !loot && fund && coins.pool ) {
      await applyOperations([{action: "update", documentName: "Actor",
        updates: [coinsUpdate({pool: 0, fund: coins.fund + coins.pool})]}]);
      rest.push({...by(user), kind: "move", from: place("pool"), to: place("fund"), coins: coins.pool});
    }
    if ( !rest.length ) return fail("SLL.Error.nothingUnclaimed");
    await record(rest);
    return ok();
  },

  /** GM: split the coins of the loot among characters. */
  async split({actorIds}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const actors = (actorIds ?? []).map(actorById).filter(isCharacter);
    if ( !actors.length ) return fail("SLL.Error.noCharacter");
    const coins = storedCoins();
    if ( !coins.pool ) return fail("SLL.Error.noCoinsToSplit");
    const {share, remainder} = splitCoins(coins.pool, actors.length);
    if ( !share ) return fail("SLL.Error.tooFewCoins");
    const a = adapter();
    const toFund = ((setting("remainder") === "fund") && parts().fund) ? remainder : 0;
    const operations = [];
    for ( const actor of actors ) operations.push(...await a.receiveOps(actor, share));
    operations.push({action: "update", documentName: "Actor",
      updates: [coinsUpdate({pool: coins.pool - (share * actors.length) - toFund, fund: coins.fund + toFund})]});
    await applyOperations(mergeActorUpdates(operations));
    const log = actors.map(actor => ({...by(user), kind: "split", from: place("pool"), to: place(actor), coins: share}));
    if ( toFund ) log.push({...by(user), kind: "move", from: place("pool"), to: place("fund"), coins: toFund,
      note: {key: "SLL.Reason.remainder"}});
    await record(log);
    return ok();
  },

  /** GM: add coins to the loot or the party fund. */
  async addCoins({area, amount, note}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const base = Math.max(Math.floor(Number(amount) || 0), 0);
    if ( !base ) return fail("SLL.Error.noAmount");
    const key = (area === "fund") ? "fund" : "pool";
    if ( (key === "fund") && !parts().fund ) return fail("SLL.Error.fundOff");
    if ( (key === "pool") && !parts().loot ) return fail("SLL.Error.lootOff");
    if ( (adapter().id === "generic") && !adapter().hasCoins ) return fail("SLL.Error.noCoins");
    const coins = storedCoins();
    await applyOperations([{action: "update", documentName: "Actor", updates: [coinsUpdate({[key]: coins[key] + base})]}]);
    await record([{...by(user), kind: "add", from: place("outside"), to: place(key), coins: base, note: note ?? ""}]);
    return ok();
  },

  /** GM: pay from the party fund (an inn, a ferry, a bribe). */
  async spend({amount, note}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const base = Math.max(Math.floor(Number(amount) || 0), 0);
    const coins = storedCoins();
    if ( !base ) return fail("SLL.Error.noAmount");
    if ( base > coins.fund ) return fail("SLL.Error.notEnoughCoins");
    await applyOperations([{action: "update", documentName: "Actor", updates: [coinsUpdate({fund: coins.fund - base})]}]);
    await record([{...by(user), kind: "spend", from: place("fund"), to: place("outside"), coins: base, note: note ?? ""}]);
    return ok();
  },

  /**
   * GM: add items to the loot or the stash, from a sheet (moved) or from the sidebar, a compendium or a link (copied).
   * Without the loot table everything goes into the stash.
   */
  async addItems({area, uuids, data}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const key = ((area === "stash") || !parts().loot) ? "stash" : "pool";
    const target = ledgerActor();
    const log = [];
    for ( const uuid of (uuids ?? []) ) {
      const item = await fromUuid(uuid);
      if ( !item ) continue;
      if ( item.parent instanceof Actor ) {
        if ( item.parent === target ) continue;
        if ( !adapter().isTransferable(item) ) continue;
        const amount = adapter().quantity(item) || 1;
        const info = itemInfo(item, amount);
        const from = item.parent;
        const {itemId} = await moveItem(item, amount, target, key);
        log.push({...by(user), kind: "add", from: place(from), to: place(key), item: info, ref: {itemId}});
      }
      else await addCopy(item.toObject(), key, target, log, user);
    }
    for ( const itemData of (data ?? []) ) await addCopy(itemData, key, target, log, user);
    if ( !log.length ) return fail("SLL.Error.notTransferable");
    await record(log);
    return ok();
  },

  /** GM: move an item between the loot and the stash. */
  async moveArea({itemId, to, quantity}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    if ( (to === "pool") && !parts().loot ) return fail("SLL.Error.lootOff");
    const from = (to === "pool") ? "stash" : "pool";
    const item = ledgerItem(itemId, from);
    const amount = amountOf(item, quantity);
    const info = itemInfo(item, amount);
    const {itemId: placed} = await moveItem(item, amount, ledgerActor(), to);
    await record([{...by(user), kind: "move", from: place(from), to: place(to), item: info, ref: {itemId: placed}}]);
    return ok();
  },

  /** GM: remove an item from the loot or the stash for good. */
  async removeItem({itemId, area}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const item = ledgerItem(itemId, area === "stash" ? "stash" : "pool");
    const info = itemInfo(item, adapter().quantity(item) || 1);
    await applyOperations([{action: "delete", documentName: "Item", parent: ledgerActor(), ids: adapter().deleteIds(item)}]);
    await record([{...by(user), kind: "remove", from: place(areaOf(item)), to: place("outside"), item: info}]);
    return ok();
  },

  /** A character puts an item into the stash. */
  async deposit({actorId, itemId, quantity}, user) {
    const actor = actorById(actorId);
    if ( !isCharacter(actor) || !owns(user, actor) ) return fail("SLL.Error.notYours");
    const item = carriedItem(actor, itemId, user);
    const amount = amountOf(item, quantity);
    const info = itemInfo(item, amount);
    const {itemId: placed} = await moveItem(item, amount, ledgerActor(), "stash");
    await record([{...by(user), kind: "deposit", from: place(actor), to: place("stash"), item: info,
      ref: {itemId: placed}}]);
    return ok();
  },

  /** A character takes an item from the stash, with the GM's approval if the world asks for it. */
  async withdraw({actorId, itemId, quantity}, user) {
    const actor = actorById(actorId);
    if ( !isCharacter(actor) || !owns(user, actor) ) return fail("SLL.Error.notYours");
    const item = ledgerItem(itemId, "stash");
    const amount = amountOf(item, quantity);
    if ( !user.isGM && (setting("stashWithdraw") === "approval") ) {
      const request = await addPending({type: "withdraw", user: user.id, payload: {actorId, itemId, quantity: amount},
        ...asked("SLL.Pending.withdraw", {actor: actor.name, what: `${amount}× ${adapter().displayName(item)}`})});
      await postApproval(request);
      return ok({notice: "SLL.Notice.waitingApproval"});
    }
    return executeWithdraw(actor, item, amount, user);
  },

  /** A character pays coins into the party fund. */
  async depositCoins({actorId, coins}, user) {
    if ( !parts().fund ) return fail("SLL.Error.fundOff");
    const actor = actorById(actorId);
    if ( !isCharacter(actor) || !owns(user, actor) ) return fail("SLL.Error.notYours");
    const a = adapter();
    const base = a.toBase(coins);
    if ( !base ) return fail("SLL.Error.noAmount");
    if ( !a.canPay(actor, coins) ) return fail("SLL.Error.notEnoughCoins");
    const stored = storedCoins();
    await applyOperations(mergeActorUpdates([...await a.payOps(actor, coins),
      {action: "update", documentName: "Actor", updates: [coinsUpdate({fund: stored.fund + base})]}]));
    await record([{...by(user), kind: "deposit", from: place(actor), to: place("fund"), coins: base}]);
    return ok();
  },

  /** A character takes coins from the party fund, with the GM's approval above the world's limit. */
  async withdrawCoins({actorId, amount, note}, user) {
    const actor = actorById(actorId);
    if ( !isCharacter(actor) || !owns(user, actor) ) return fail("SLL.Error.notYours");
    const base = Math.max(Math.floor(Number(amount) || 0), 0);
    if ( !base ) return fail("SLL.Error.noAmount");
    if ( base > storedCoins().fund ) return fail("SLL.Error.notEnoughCoins");
    const a = adapter();
    const main = a.denominations().find(d => d.key === a.mainCoin())?.value ?? 1;
    const limit = Math.max(Number(setting("fundLimit")) || 0, 0) * main;
    if ( !user.isGM && (base > limit) ) {
      const request = await addPending({type: "withdrawCoins", user: user.id, payload: {actorId, amount: base, note},
        ...asked("SLL.Pending.withdraw", {actor: actor.name}, base)});
      await postApproval(request);
      return ok({notice: "SLL.Notice.waitingApproval"});
    }
    return executeWithdrawCoins(actor, base, note, user);
  },

  /** A character gives an item to another character, who may have to accept it first. */
  async give({fromActorId, itemId, quantity, toActorId}, user) {
    const from = actorById(fromActorId);
    const to = actorById(toActorId);
    if ( !isCharacter(from) || !owns(user, from) ) return fail("SLL.Error.notYours");
    if ( !isCharacter(to) || (to === from) ) return fail("SLL.Error.noCharacter");
    const item = carriedItem(from, itemId, user);
    const amount = amountOf(item, quantity);
    if ( setting("giveAcceptance") && !owns(user, to) ) {
      const request = await addPending({type: "offer", user: user.id,
        payload: {fromActorId, itemId, quantity: amount, toActorId},
        ...asked("SLL.Pending.offer", {from: from.name, to: to.name, what: `${amount}× ${adapter().displayName(item)}`})});
      await postOffer(request, to);
      return ok({notice: "SLL.Notice.offerSent", data: {name: to.name}});
    }
    return executeGive(from, item, amount, to, user);
  },

  /** The owner of a character accepts or declines an offer. */
  async answerOffer({id, accept}, user) {
    const request = pendingRequests().find(r => (r.id === id) && (r.type === "offer"));
    if ( !request ) return fail("SLL.Error.requestGone");
    const {fromActorId, itemId, quantity, toActorId} = request.payload;
    const from = actorById(fromActorId);
    const to = actorById(toActorId);
    if ( !owns(user, to) ) return fail("SLL.Error.notYours");
    await takePending(id);
    if ( !accept ) {
      await resolveCard(id, "SLL.Card.declined", {name: to?.name ?? "?"});
      return ok();
    }
    const giver = game.users.get(request.user) ?? user;
    const item = carriedItem(from, itemId, giver);
    const result = await executeGive(from, item, Math.min(quantity, adapter().quantity(item) || 1), to, giver);
    await resolveCard(id, "SLL.Card.accepted", {name: to.name});
    return result;
  },

  /** The asking user or the GM withdraws an open request. */
  async cancelRequest({id}, user) {
    const request = pendingRequests().find(r => r.id === id);
    if ( !request ) return fail("SLL.Error.requestGone");
    if ( !user.isGM && (request.user !== user.id) ) return fail("SLL.Error.notYours");
    await takePending(id);
    await resolveCard(id, "SLL.Card.cancelled");
    return ok();
  },

  /** GM: approve or deny a withdrawal. */
  async answerApproval({id, approve}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const request = pendingRequests().find(r => (r.id === id) && (r.type !== "offer"));
    if ( !request ) return fail("SLL.Error.requestGone");
    await takePending(id);
    const asker = game.users.get(request.user);
    if ( !approve || !asker ) {
      await resolveCard(id, "SLL.Card.denied");
      return ok();
    }
    const {actorId, itemId, quantity, amount, note} = request.payload;
    const actor = actorById(actorId);
    if ( !isCharacter(actor) ) return fail("SLL.Error.noCharacter");
    let result;
    if ( request.type === "withdraw" ) result = await executeWithdraw(actor, ledgerItem(itemId, "stash"), quantity, asker,
      {key: "SLL.Reason.approved", data: {name: user.name}});
    else result = await executeWithdrawCoins(actor, amount, note, asker, {key: "SLL.Reason.approved", data: {name: user.name}});
    await resolveCard(id, "SLL.Card.approved");
    return result;
  },

  /**
   * GM: take the belongings of defeated combatants into the loot. Without the loot table the items go into the stash and
   * the coins into the party fund, or stay where they are if that is switched off too.
   */
  async collect({sources}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const {loot, fund} = parts();
    const area = loot ? "pool" : "stash";
    const coinArea = loot ? "pool" : (fund ? "fund" : null);
    const a = adapter();
    const target = ledgerActor();
    const log = [];
    let coinsIn = 0;
    for ( const source of (sources ?? []) ) {
      const actor = await fromUuid(source.actorUuid);
      if ( !(actor instanceof Actor) || isLedgerActor(actor) ) continue;
      for ( const {id, quantity, cover} of (source.items ?? []) ) {
        const item = actor.items.get(id);
        if ( !item || !a.isTransferable(item) ) continue;
        const amount = amountOf(item, quantity);
        let info = itemInfo(item, amount);
        const {itemId} = await moveItem(item, amount, target, area);
        // Covered before it is logged, so the log and the chat card never name it. A stack that already exists keeps its look.
        const placed = target.items.get(itemId);
        if ( cover && placed && !a.isCovered(placed) && (a.quantity(placed) === amount) ) {
          await coverItem(placed, {});
          info = itemInfo(placed, amount);
          countFeature(MODULE_ID, "itemCover");
        }
        log.push({...by(user), kind: "add", from: place(actor), to: place(area), item: info, ref: {itemId}});
      }
      // What the sheet does not list as an item, a copy from a compendium
      for ( const uuid of (source.extras ?? []) ) {
        const item = await fromUuid(uuid);
        if ( item instanceof Item ) {
          await addCopy(item.toObject(), area, target, log, user, {key: "SLL.Reason.leftBehind", data: {name: actor.name}});
        }
      }
      // Coins: all of them, coin by coin where the system keeps them separately
      const base = (source.coins && coinArea) ? a.coinsBase(actor) : 0;
      if ( base ) {
        await applyToActor(actor, await a.payOps(actor, a.separateCoins ? a.purse(actor) : base));
        coinsIn += base;
        log.push({...by(user), kind: "add", from: place(actor), to: place(coinArea), coins: base});
      }
    }
    if ( coinsIn ) {
      const coins = storedCoins();
      await applyOperations([{action: "update", documentName: "Actor",
        updates: [coinsUpdate({[coinArea]: coins[coinArea] + coinsIn})]}]);
    }
    if ( !log.length ) return fail("SLL.Error.nothingCollected");
    await record(log);
    return ok({notice: loot ? "SLL.Notice.collected" : "SLL.Notice.collectedStash", data: {count: log.length}});
  },

  /**
   * GM: take items and coins of Item Piles into the loot, like collecting after a fight. Everything leaves the pile
   * through Item Piles' API. The loot takes the items first; if the pile then refuses to hand them over, the loot is put
   * back as it was, so nothing exists twice.
   */
  async takePile({sources}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const api = pilesApi();
    if ( !api ) return fail("SLL.Error.noItemPiles");
    const {loot, fund} = parts();
    const area = loot ? "pool" : "stash";
    const coinArea = loot ? "pool" : (fund ? "fund" : null);
    const a = adapter();
    const target = ledgerActor();
    const log = [];
    let failed = 0;
    for ( const source of (sources ?? []) ) {
      const pile = await fromUuid(source.pileUuid);
      const actor = pile?.actor ?? pile;
      if ( !(actor instanceof Actor) || isLedgerActor(actor) || !isLootablePile(pile) ) continue;
      const from = {kind: "pile", uuid: pile.uuid, name: pile.name ?? actor.name};
      const {items, coins} = pileContents(pile);
      const byId = new Map(items.map(i => [i.id, i]));
      const picks = clampRequests(source.items, new Map(items.map(i => [i.id, Math.max(a.quantity(i), 1)])));
      const plan = (source.coins && coinArea) ? coins : null;
      const undo = [];
      const entries = [];
      const removal = [];
      try {
        for ( const {id, quantity} of picks ) {
          const item = byId.get(id);
          const info = itemInfo(item, quantity);
          const itemId = await placeCopy(item, quantity, target, area, undo);
          entries.push({...by(user), kind: "add", from, to: place(area), item: info, ref: {itemId}});
          if ( quantity < Math.max(a.quantity(item), 1) ) removal.push({_id: id, quantity});
          else for ( const _id of a.deleteIds(item) ) removal.push({_id, quantity: Math.max(a.quantity(actor.items.get(_id)), 1)});
        }
        if ( plan?.items.length ) removal.push(...plan.items);
        if ( removal.length ) {
          const before = new Map(removal.map(r => [r._id, a.quantity(actor.items.get(r._id))]));
          await api.removeItems(pile, removal);
          // Item Piles deletes an empty pile with its token; otherwise every item must be gone or fewer
          const removed = !fromUuidSync(pile.uuid) || removal.some(r => {
            const item = actor.items.get(r._id);
            return !item || (a.quantity(item) < before.get(r._id));
          });
          if ( !removed ) throw new Error("SLL.Error.pileFailed");
        }
      } catch(err) {
        for ( const step of undo.reverse() ) await step().catch(e => console.error(`${MODULE_ID} | Rollback failed`, e));
        console.warn(`${MODULE_ID} | Taking from the pile ${from.name} failed`, err);
        failed++;
        continue;
      }
      // Coins: the currency items left with the items above, the coins kept as attributes leave now. Item Piles changes
      // attributes only when it gets the actor (with a token it reports a change but leaves the actor as it is), and only
      // what really left the pile counts.
      let base = plan?.itemBase ?? 0;
      const paths = Object.keys(plan?.attributes ?? {});
      if ( paths.length ) {
        const before = Object.fromEntries(paths.map(p => [p, Number(foundry.utils.getProperty(actor, p)) || 0]));
        try {
          await api.removeAttributes(actor, plan.attributes);
        } catch(err) {
          console.warn(`${MODULE_ID} | The coins of the pile ${from.name} stay there`, err);
        }
        let short = false;
        for ( const path of paths ) {
          const gone = Math.min(Math.max(before[path] - (Number(foundry.utils.getProperty(actor, path)) || 0), 0),
            plan.attributes[path]);
          base += gone * plan.units[path];
          if ( gone < plan.attributes[path] ) short = true;
        }
        if ( short ) failed++;
      }
      if ( base ) {
        const stored = storedCoins();
        await applyOperations([{action: "update", documentName: "Actor",
          updates: [coinsUpdate({[coinArea]: stored[coinArea] + base})]}]);
        entries.push({...by(user), kind: "add", from, to: place(coinArea), coins: base});
      }
      log.push(...entries);
    }
    if ( !log.length ) return fail(failed ? "SLL.Error.pileFailed" : "SLL.Error.nothingCollected");
    await record(log);
    if ( failed ) return ok({notice: "SLL.Notice.pilePartly", data: {count: log.length}});
    return ok({notice: loot ? "SLL.Notice.collected" : "SLL.Notice.collectedStash", data: {count: log.length}});
  },

  /** GM: leave the loot nobody claimed as a new Item Pile on a scene. Coins stay in the loot. */
  async dropPile({sceneId, position}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const api = pilesApi();
    if ( !api ) return fail("SLL.Error.noItemPiles");
    if ( !game.scenes.get(sceneId) || !Number.isFinite(position?.x) || !Number.isFinite(position?.y) ) {
      return fail("SLL.Error.noScene");
    }
    const a = adapter();
    const items = ledgerActor().items.filter(i => (areaOf(i) === "pool") && !isContained(i)
      && !Object.values(flag(i, "claims") ?? {}).some(c => (c === "need") || (c === "want")));
    if ( !items.length ) return fail("SLL.Error.nothingUnclaimed");
    // An empty pile first, then the items through addItems: Item Piles 3.3 kept only some of the items handed to
    // createItemPile. Only what arrived in the pile leaves the loot.
    const created = await api.createItemPile({sceneId, position: {x: position.x, y: position.y}});
    const pile = created?.tokenUuid ? fromUuidSync(created.tokenUuid) : null;
    if ( !pile?.actor ) return fail("SLL.Error.pileFailed");
    const name = item => item.name ?? item._source?.name;
    const count = () => {
      const totals = new Map();
      for ( const i of pile.actor.items ) totals.set(name(i), (totals.get(name(i)) ?? 0) + (a.quantity(i) || 1));
      return totals;
    };
    const before = count();
    for ( const item of items ) {
      const data = await a.transferData(item, a.quantity(item) || 1);
      for ( const d of data ) if ( d.flags ) delete d.flags[MODULE_ID];
      try {
        await api.addItems(pile, data.map(d => ({item: d, quantity: a.quantity(d) || 1})));
      } catch(err) {
        console.warn(`${MODULE_ID} | ${item.name} did not go into the new pile`, err);
      }
    }
    const after = count();
    const moved = items.filter(item => ((after.get(name(item)) ?? 0) - (before.get(name(item)) ?? 0)) >= (a.quantity(item) || 1));
    if ( !moved.length ) {
      await pile.delete().catch(() => {});
      return fail("SLL.Error.pileFailed");
    }
    const to = {kind: "pile", uuid: pile.uuid, name: pile.name || t("SLL.Place.newPile")};
    const infos = moved.map(item => itemInfo(item, a.quantity(item) || 1));
    await applyOperations([{action: "delete", documentName: "Item", parent: ledgerActor(),
      ids: moved.flatMap(i => a.deleteIds(i)), options: MOVED}]);
    await record(infos.map(info => ({...by(user), kind: "move", from: place("pool"), to, item: info})));
    if ( moved.length < items.length ) return ok({notice: "SLL.Notice.pileDroppedPartly", data: {count: moved.length}});
    return ok({notice: "SLL.Notice.pileDropped", data: {count: moved.length}});
  },

  /**
   * GM: add loot rolled on a table: copies of the items with their quantities, and coins. Without the loot table the
   * items go into the stash and the coins into the party fund, or nowhere if that is switched off too.
   */
  async addRolled({items, coins, table}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const {loot, fund} = parts();
    const area = loot ? "pool" : "stash";
    const coinArea = loot ? "pool" : (fund ? "fund" : null);
    const a = adapter();
    const target = ledgerActor();
    const note = table ? {key: "SLL.Reason.table", data: {name: String(table)}} : "";
    const log = [];
    for ( const {uuid, quantity} of (items ?? []) ) {
      const item = await fromUuid(uuid);
      if ( !(item instanceof Item) ) continue;
      const data = item.toObject();
      a.setQuantity(data, Math.max(Math.floor(Number(quantity) || 1), 1));
      await addCopy(data, area, target, log, user, note);
    }
    const base = Math.max(Math.floor(Number(coins) || 0), 0);
    if ( base && coinArea && ((a.id !== "generic") || a.hasCoins) ) {
      const stored = storedCoins();
      await applyOperations([{action: "update", documentName: "Actor",
        updates: [coinsUpdate({[coinArea]: stored[coinArea] + base})]}]);
      log.push({...by(user), kind: "add", from: place("outside"), to: place(coinArea), coins: base, note});
    }
    if ( !log.length ) return fail("SLL.Error.nothingRolled");
    await record(log);
    return ok({notice: loot ? "SLL.Notice.rolledLoot" : "SLL.Notice.rolledStash", data: {count: log.length}});
  },

  /** GM: reverse a log entry. */
  async undo({entryId}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const all = entries();
    const entry = all.find(e => e.id === entryId);
    if ( !entry || NOT_UNDOABLE.includes(entry.kind) || (entry.to?.kind === "pile") ) {
      return fail("SLL.Error.cannotUndo");
    }
    if ( all.some(e => (e.kind === "undo") && (e.undoes === entryId)) ) return fail("SLL.Error.alreadyUndone");
    await reverse(entry);
    await record([{...by(user), kind: "undo", undoes: entry.id, from: entry.to, to: entry.from, item: entry.item,
      coins: entry.coins}]);
    return ok();
  }
};

/* -------------------------------------------- */

/**
 * Move every item of the loot that nobody claimed (no claims, or everybody passed) into the party inventory.
 * @param {User} user
 * @param {object} [options]
 * @param {boolean} [options.all]   Move the claimed items as well
 * @returns {Promise<object[]>}   Log entries
 */
async function moveUnclaimed(user, {all=false}={}) {
  const log = [];
  for ( const item of ledgerActor().items.filter(i => (areaOf(i) === "pool") && !isContained(i)) ) {
    const claims = flag(item, "claims") ?? {};
    if ( !all && Object.values(claims).some(c => (c === "need") || (c === "want")) ) continue;
    const amount = adapter().quantity(item) || 1;
    const info = itemInfo(item, amount);
    const {itemId} = await moveItem(item, amount, ledgerActor(), "stash");
    log.push({...by(user), kind: "move", from: place("pool"), to: place("stash"), item: info, ref: {itemId},
      note: all ? "" : {key: "SLL.Reason.unclaimed"}});
  }
  return log;
}

/**
 * Add a copy of item data to the loot or the stash.
 * @param {object} data
 * @param {"pool"|"stash"} area
 * @param {Actor} target
 * @param {object[]} log
 * @param {User} user
 * @param {string} [note]
 */
async function addCopy(data, area, target, log, user, note="") {
  const a = adapter();
  const temp = new CONFIG.Item.documentClass(foundry.utils.deepClone(data), {parent: target});
  if ( !a.isTransferable(temp) ) return;
  const copy = foundry.utils.deepClone(data);
  delete copy._id;
  delete copy.folder;
  a.cleanData(copy);
  copy._id = foundry.utils.randomID();
  copy.flags = {...(copy.flags ?? {}), [MODULE_ID]: carriedFlags(copy.flags?.[MODULE_ID], area)};
  const amount = Math.max(a.quantity(copy), 1);
  const stack = a.findStack(target, copy, i => areaOf(i) === area);
  if ( stack ) {
    await applyOperations([{action: "update", documentName: "Item", parent: target,
      updates: [{_id: stack.id, [a.quantityPath]: a.quantity(stack) + amount}]}]);
  }
  else await applyOperations([{action: "create", documentName: "Item", parent: target, data: [copy],
    options: {keepId: true}}]);
  log.push({...by(user), kind: "add", from: place("outside"), to: place(area), item: itemInfo(temp, amount),
    ref: {itemId: stack?.id ?? copy._id}, note});
}

/**
 * Put a copy of a number of units of an item into an area of the ledger actor, merged into a matching stack. The item
 * itself stays where it is; the caller takes it away.
 * @param {Item} item
 * @param {number} quantity
 * @param {Actor} target          The ledger actor
 * @param {"pool"|"stash"} area
 * @param {Function[]} undo       Receives a step which takes the copy out again
 * @returns {Promise<string>}     The id of the item which holds the units now
 */
async function placeCopy(item, quantity, target, area, undo) {
  const a = adapter();
  const qpath = a.quantityPath;
  const created = await a.transferData(item, quantity);
  for ( const data of created ) {
    data._id ??= foundry.utils.randomID();
    data.flags ??= {};
    data.flags[MODULE_ID] = {area};
  }
  const [top] = created;
  const stack = (created.length === 1) ? a.findStack(target, top, i => areaOf(i) === area) : null;
  if ( stack ) {
    const before = a.quantity(stack);
    await applyOperations([{action: "update", documentName: "Item", parent: target,
      updates: [{_id: stack.id, [qpath]: before + quantity}]}]);
    undo.push(() => applyOperations([{action: "update", documentName: "Item", parent: target,
      updates: [{_id: stack.id, [qpath]: before}]}]));
    return stack.id;
  }
  await applyOperations([{action: "create", documentName: "Item", parent: target, data: created, options: {keepId: true}}]);
  undo.push(() => applyOperations([{action: "delete", documentName: "Item", parent: target,
    ids: created.map(d => d._id)}]));
  return top._id;
}

/**
 * Undo taking an item from an Item Pile: it goes back into the pile through Item Piles' API, if the pile still exists.
 * Containers cannot go back, their contents would lose their place.
 * @param {object} entry   The log entry
 * @param {Item} item      The item on the ledger actor
 * @param {number} amount
 */
async function returnToPile(entry, item, amount) {
  const api = pilesApi();
  const pile = entry.from?.uuid ? await fromUuid(entry.from.uuid) : null;
  if ( !api || !pile ) throw new Error("SLL.Error.cannotUndo");
  const a = adapter();
  const data = await a.transferData(item, amount);
  if ( data.length !== 1 ) throw new Error("SLL.Error.cannotUndo");
  if ( data[0].flags ) delete data[0].flags[MODULE_ID];
  if ( (await api.addItems(pile, [{item: data[0], quantity: amount}])) === false ) throw new Error("SLL.Error.cannotUndo");
  const total = a.quantity(item) || 1;
  if ( amount >= total ) await applyOperations([{action: "delete", documentName: "Item", parent: item.parent,
    ids: a.deleteIds(item), options: MOVED}]);
  else await applyOperations([{action: "update", documentName: "Item", parent: item.parent,
    updates: [{_id: item.id, [a.quantityPath]: total - amount}]}]);
}

/**
 * Take an item from the stash.
 * @param {Actor} actor
 * @param {Item} item
 * @param {number} quantity
 * @param {User} user
 * @param {string} [note]
 * @returns {Promise<object>}
 */
async function executeWithdraw(actor, item, quantity, user, note="") {
  const amount = amountOf(item, quantity);
  const info = itemInfo(item, amount);
  const {itemId} = await moveItem(item, amount, actor);
  await record([{...by(user), kind: "withdraw", from: place("stash"), to: place(actor), item: info, ref: {itemId}, note}]);
  return ok();
}

/**
 * Take coins from the party fund.
 * @param {Actor} actor
 * @param {number} base
 * @param {string} note
 * @param {User} user
 * @param {string} [extra]
 * @returns {Promise<object>}
 */
async function executeWithdrawCoins(actor, base, note, user, extra="") {
  const coins = storedCoins();
  if ( base > coins.fund ) return fail("SLL.Error.notEnoughCoins");
  await applyOperations(mergeActorUpdates([...await adapter().receiveOps(actor, base),
    {action: "update", documentName: "Actor", updates: [coinsUpdate({fund: coins.fund - base})]}]));
  await record([{...by(user), kind: "withdraw", from: place("fund"), to: place(actor), coins: base,
    note: [note, extra]}]);
  return ok();
}

/**
 * Hand an item from one character to another.
 * @param {Actor} from
 * @param {Item} item
 * @param {number} quantity
 * @param {Actor} to
 * @param {User} user
 * @returns {Promise<object>}
 */
async function executeGive(from, item, quantity, to, user) {
  const info = itemInfo(item, quantity);
  const {itemId} = await moveItem(item, quantity, to);
  await record([{...by(user), kind: "give", from: place(from), to: place(to), item: info, ref: {itemId}}]);
  return ok();
}

/**
 * Reverse what an entry did.
 * @param {object} entry
 */
async function reverse(entry) {
  const a = adapter();
  const actorOf = p => ((p?.kind === "actor") ? actorById(p.id) : null);
  if ( entry.item ) {
    const holder = actorOf(entry.to) ?? (["pool", "stash"].includes(entry.to?.kind) ? ledgerActor() : null);
    const back = actorOf(entry.from) ?? (["pool", "stash"].includes(entry.from?.kind) ? ledgerActor() : null);
    const item = holder?.items.get(entry.ref?.itemId);
    if ( !holder || !item ) throw new Error("SLL.Error.cannotUndo");
    const amount = Math.min(entry.item.quantity, a.quantity(item) || 1);
    // Taken from an Item Pile: back into the pile
    if ( entry.from?.kind === "pile" ) await returnToPile(entry, item, amount);
    // Added from the sidebar, a compendium or a link: undoing removes it again
    else if ( entry.from?.kind === "outside" ) {
      const total = a.quantity(item) || 1;
      if ( amount >= total ) await applyOperations([{action: "delete", documentName: "Item", parent: holder,
        ids: a.deleteIds(item)}]);
      else await applyOperations([{action: "update", documentName: "Item", parent: holder,
        updates: [{_id: item.id, [a.quantityPath]: total - amount}]}]);
    }
    else {
      if ( !back ) throw new Error("SLL.Error.cannotUndo");
      const area = ["pool", "stash"].includes(entry.from?.kind) ? entry.from.kind : undefined;
      await moveItem(item, amount, back, area);
    }
  }
  if ( entry.coins ) {
    const coins = storedCoins();
    const operations = [];
    const next = {...coins};
    const take = entry.to?.kind;
    const give = entry.from?.kind;
    if ( take === "actor" ) {
      const actor = actorOf(entry.to);
      if ( !actor || !a.canPay(actor, entry.coins) ) throw new Error("SLL.Error.cannotUndo");
      operations.push(...await a.payOps(actor, entry.coins));
    }
    else if ( ["pool", "fund"].includes(take) ) {
      if ( next[take] < entry.coins ) throw new Error("SLL.Error.cannotUndo");
      next[take] -= entry.coins;
    }
    // Coins from an Item Pile go back onto the pile's actor (a token's own actor for unlinked piles)
    let pile = null;
    if ( give === "pile" ) {
      const doc = entry.from?.uuid ? await fromUuid(entry.from.uuid) : null;
      pile = doc?.actor ?? doc;
      if ( !(pile instanceof Actor) ) throw new Error("SLL.Error.cannotUndo");
    }
    const pileOps = pile ? await a.receiveOps(pile, entry.coins) : null;
    if ( give === "actor" ) {
      const actor = actorOf(entry.from);
      if ( !actor ) throw new Error("SLL.Error.cannotUndo");
      operations.push(...await a.receiveOps(actor, entry.coins));
    }
    else if ( ["pool", "fund"].includes(give) ) next[give] += entry.coins;
    operations.push({action: "update", documentName: "Actor", updates: [coinsUpdate(next)]});
    await applyOperations(mergeActorUpdates(operations));
    if ( pileOps ) await applyToActor(pile, pileOps);
  }
}

/* -------------------------------------------- */
/*  Changes made past the module                */
/* -------------------------------------------- */

/**
 * Hook on item changes: log changes to the ledger actor that did not come from the module (active GM only).
 * A system or module that says why (update option `{"sephrals-loot-ledger": {reason: "Day of travel"}}`) gets its
 * reason in the log and no chat card.
 * @param {"create"|"update"|"delete"} kind
 * @returns {Function}
 */
export function watchLedgerItems(kind) {
  return (item, changes, options) => {
    if ( !isLedgerActor(item.parent) ) return;
    // Every client keeps track, so a GM who becomes the active GM later knows the quantities too
    const a = adapter();
    const now = a.quantity(item);
    const before = knownQuantities.get(item.id);
    if ( kind === "delete" ) knownQuantities.delete(item.id);
    else knownQuantities.set(item.id, now);
    // New and deleted items come without changes: their options are the second argument
    const details = (kind === "update") ? options : changes;
    if ( !game.user.isActiveGM || isBusy() || isOwn(details) || fromOtherWindow(details) ) return;
    const area = areaOf(item);
    let entry;
    if ( kind === "update" ) {
      if ( !foundry.utils.hasProperty(changes ?? {}, a.quantityPath) || (before === now) ) return;
      const delta = Number.isFinite(before) ? Math.abs(now - before) : now;
      entry = {kind: "edit", item: {...itemInfo(item, now), value: a.openValue(item, delta)},
        ref: {before: before ?? null}, from: place(area), to: place(area)};
    }
    else entry = {kind: "edit", item: itemInfo(item, now || 1),
      from: place(kind === "create" ? "outside" : area), to: place(kind === "delete" ? "outside" : area)};
    const reason = reasonOf(details);
    if ( reason ) {
      entry.note = reason;
      entry.ref = {...entry.ref, known: true};
    }
    handleRequest("_edit", {entry: {...by(game.user), ...entry}}, game.user);
  };
}

/** This window. A GM who is logged in twice is the active GM in both, only the window of a change logs it. */
const WINDOW = Math.random().toString(36).slice(2);

/**
 * Hook before an item changes, which runs only in the window that asked for it: write that window into the options.
 * @param {"create"|"update"|"delete"} kind
 * @returns {Function}
 */
export function signLedgerItems(kind) {
  return (item, changes, options) => {
    if ( !game.user.isActiveGM || !isLedgerActor(item.parent) ) return;
    const details = (kind === "delete") ? changes : options;
    if ( details ) details[MODULE_ID] = {...details[MODULE_ID], window: WINDOW};
  };
}

/**
 * Did the same GM make this change in another window, which logs it?
 * @param {object} [options]
 * @returns {boolean}
 */
function fromOtherWindow(options) {
  const window = options?.[MODULE_ID]?.window;
  return !!window && (window !== WINDOW);
}

/**
 * Why another package changed the party inventory, from the options of its update.
 * @param {object} [options]
 * @returns {string}
 */
export function reasonOf(options) {
  const reason = options?.[MODULE_ID]?.reason;
  return (typeof reason === "string") ? reason.trim().slice(0, 80) : "";
}

/** The quantities of the ledger actor's items as the active GM saw them last, to log how a quantity changed. */
const knownQuantities = new Map();

/** Remember the current quantities of the ledger actor's items (on ready). */
export function rememberLedgerItems() {
  const a = adapter();
  for ( const item of ledgerActor()?.items ?? [] ) knownQuantities.set(item.id, a.quantity(item));
}

ACTIONS._edit = async ({entry}, user) => {
  if ( !user.isGM ) return fail("SLL.Error.gmOnly");
  // Whoever gave a reason tells the table on its own
  if ( entry.ref?.known ) await append([entry]);
  else await record([entry]);
  return ok();
};

/* -------------------------------------------- */
/*  Merchant                                    */
/* -------------------------------------------- */

/**
 * The most a haggle moves the offer, from the setting (0 switches haggling off).
 * @returns {number}
 */
function haggleLimit() {
  const value = Number(setting("merchantHaggleLimit"));
  return Number.isFinite(value) ? Math.min(Math.max(Math.floor(value), 0), 100) : HAGGLE_LIMIT;
}

Object.assign(ACTIONS, {

  /** GM: one character rolls the haggle (a skill check). Nothing is posted to the chat, the result goes back to the window. */
  async merchantHaggle({actorId}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const a = adapter();
    if ( !a.canHaggle || !haggleLimit() ) return fail("SLL.Error.noHaggle");
    const actor = actorById(actorId);
    if ( !isCharacter(actor) ) return fail("SLL.Error.noCharacter");
    const result = await a.haggleRoll(actor);
    if ( !result || !Number.isFinite(result.total) ) return fail("SLL.Error.noHaggle");
    const limit = haggleLimit();
    return ok({haggle: {actorId: actor.id, actor: actor.name, skill: result.skill, total: result.total,
      baseline: result.baseline, limit, adjust: haggleAdjust(result.total, result.baseline, limit)}});
  },

  /**
   * GM: sell items of the party inventory to a merchant. The items leave, the proceeds go into the party fund or are
   * shared among characters, and the log records it. The offer is a share of the value the system gives the items,
   * moved by the haggle if there was one.
   */
  async merchantSale({items, share, merchant, haggle, payout, actorIds}, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const a = adapter();
    const name = String(merchant ?? "").trim().slice(0, 60) || t("SLL.Merchant.defaultName");
    const lines = [];
    const seen = new Set();
    for ( const {itemId, quantity} of (items ?? []) ) {
      if ( seen.has(itemId) ) continue;
      seen.add(itemId);
      const item = ledgerItem(itemId, "stash");
      const amount = amountOf(item, quantity);
      lines.push({item, amount, info: itemInfo(item, amount)});
    }
    const base = lines.reduce((sum, l) => sum + l.info.value, 0);
    if ( !lines.length || !base ) return fail("SLL.Error.nothingToSell");

    // The haggle counts as far as the world allows it; a number the window made up cannot raise the limit
    const limit = haggleLimit();
    const check = (haggle && a.canHaggle && limit && Number.isFinite(Number(haggle.total)) && Number.isFinite(Number(haggle.baseline)))
      ? {actor: String(haggle.actor ?? ""), skill: String(haggle.skill ?? ""), adjust: haggleAdjust(haggle.total, haggle.baseline, limit)}
      : null;
    const percent = clampShare(share, clampShare(setting("merchantShare")));
    const offer = offerOf(base, percent, check?.adjust ?? 0);
    if ( !offer ) return fail("SLL.Error.nothingToSell");

    // Where the proceeds go
    const {fund} = parts();
    const operations = [];
    const coinLog = [];
    const ref = {merchant: name};
    const outside = {kind: "outside", name};
    const note = [{key: "SLL.Merchant.noteShare", data: {share: percent, value: a.formatCoins(base)}},
      check ? {key: "SLL.Merchant.noteHaggle",
        data: {skill: check.skill, adjust: `${(check.adjust > 0) ? "+" : ""}${check.adjust}`}} : ""];
    if ( payout === "split" ) {
      const actors = (actorIds ?? []).map(actorById).filter(isCharacter);
      if ( !actors.length ) return fail("SLL.Error.noCharacter");
      const {shares, toFund} = splitProceeds(offer, actors.length, fund);
      if ( !shares.some(Boolean) ) return fail("SLL.Error.tooFewCoins");
      for ( const [i, actor] of actors.entries() ) {
        if ( !shares[i] ) continue;
        operations.push(...await a.receiveOps(actor, shares[i]));
        coinLog.push({...by(user), kind: "sale", from: place("stash"), to: place(actor), coins: shares[i], ref, note});
      }
      if ( toFund ) {
        operations.push({action: "update", documentName: "Actor", updates: [coinsUpdate({fund: storedCoins().fund + toFund})]});
        coinLog.push({...by(user), kind: "sale", from: outside, to: place("fund"), coins: toFund, ref, note});
      }
    }
    else {
      if ( !fund ) return fail("SLL.Error.fundOff");
      operations.push({action: "update", documentName: "Actor", updates: [coinsUpdate({fund: storedCoins().fund + offer})]});
      coinLog.push({...by(user), kind: "sale", from: outside, to: place("fund"), coins: offer, ref, note});
    }

    // The items leave: whole stacks go, a part of a stack takes its quantity down
    const itemOps = [];
    for ( const {item, amount} of lines ) {
      if ( amount >= Math.max(a.quantity(item), 1) ) {
        itemOps.push({action: "delete", documentName: "Item", parent: ledgerActor(), ids: a.deleteIds(item)});
      }
      else itemOps.push({action: "update", documentName: "Item", parent: ledgerActor(),
        updates: [{_id: item.id, [a.quantityPath]: a.quantity(item) - amount}]});
    }
    await applyOperations([...mergeActorUpdates(operations), ...itemOps]);
    await record([...lines.map(({info, item}) => ({...by(user), kind: "sale", from: place("stash"), to: outside,
      item: info, ref: {...ref, itemId: item.id}})), ...coinLog]);
    return ok({notice: "SLL.Notice.sold", data: {count: lines.length, offer: a.formatCoins(offer)}});
  }
});

/* -------------------------------------------- */
/*  Unidentified items                          */
/* -------------------------------------------- */

/**
 * The item a cover request is about: a world or other item by UUID, an item of the loot or the party inventory, or one
 * a character carries.
 * @param {object} payload
 * @returns {Promise<Item>}
 */
async function coverTarget({uuid, itemId, area, actorId}) {
  if ( uuid ) {
    const item = await fromUuid(uuid);
    if ( !(item instanceof Item) ) throw new Error("SLL.Error.itemGone");
    return item;
  }
  if ( area === "mine" ) {
    const item = actorById(actorId)?.items.get(itemId);
    if ( !item ) throw new Error("SLL.Error.itemGone");
    return item;
  }
  return ledgerItem(itemId, (area === "stash") ? "stash" : "pool");
}

/**
 * The place of an item for the log.
 * @param {Item} item
 * @returns {object|null}
 */
function holderPlace(item) {
  if ( isLedgerActor(item.parent) ) return place(areaOf(item));
  return (item.parent instanceof Actor) ? place(item.parent) : null;
}

/**
 * Write the log entry of a revealed item. Items outside the party (world items) are not part of the log.
 * @param {User} user
 * @param {Item} item
 * @param {{coverName: string, realName: string}} names
 * @returns {Promise<void>}
 */
async function logReveal(user, item, {coverName}) {
  const where = holderPlace(item);
  if ( !where ) return;
  await record([{...by(user), kind: "reveal", from: where, to: where, item: itemInfo(item, adapter().quantity(item) || 1),
    note: coverName}]);
}

Object.assign(ACTIONS, {

  /** GM: cover an item (name, picture, description and an optional identify check). */
  async cover(payload, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const item = await coverTarget(payload);
    if ( !adapter().isTransferable(item) ) return fail("SLL.Error.notTransferable");
    const {coverName} = await coverItem(item, {name: payload.name, img: payload.img, description: payload.description,
      dc: payload.dc});
    return ok({notice: "SLL.Notice.covered", data: {name: coverName}});
  },

  /** GM: reveal an item. */
  async reveal(payload, user) {
    if ( !user.isGM ) return fail("SLL.Error.gmOnly");
    const item = await coverTarget(payload);
    if ( !adapter().isCovered(item) ) return fail("SLL.Error.notCovered");
    const names = await revealItem(item);
    await logReveal(user, item, names);
    return ok({notice: "SLL.Notice.revealed", data: {name: names.realName}});
  },

  /** A character tries to identify an item with the check the GM set. One try per character and item. */
  async identify({itemId, area, actorId}, user) {
    const actor = actorById(actorId);
    if ( !isCharacter(actor) || !owns(user, actor) ) return fail("SLL.Error.notYours");
    const a = adapter();
    const item = await coverTarget({itemId, area, actorId});
    const cover = a.coverOf(item);
    if ( !cover ) return fail("SLL.Error.notCovered");
    const secret = cover.check ? readSecret(cover.secret, cover.store) : null;
    if ( !secret?.dc ) return fail("SLL.Error.noCheck");
    if ( hasTried(cover, actor.id) ) return fail("SLL.Error.alreadyTried");
    const roll = await new Roll(checkFormula(setting("identifyFormula"), a.identifyBonus(actor))).evaluate();
    const success = checkPasses(roll.total, secret.dc);
    await markTried(item, actor.id);
    await roll.toMessage({speaker: ChatMessage.getSpeaker({actor}),
      flavor: t(success ? "SLL.Identify.success" : "SLL.Identify.failure", {actor: actor.name, item: cover.name})});
    if ( !success ) return ok({notice: "SLL.Notice.notIdentified", data: {name: cover.name}});
    const names = await revealItem(item);
    await logReveal(user, item, names);
    return ok({notice: "SLL.Notice.identified", data: {name: names.realName}});
  }
});
