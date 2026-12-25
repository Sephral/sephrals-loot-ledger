/**
 * Collecting loot from a fight: the GM picks what the defeated combatants leave behind, and it moves into the loot.
 * When a combat ends, the GM's client offers this right away (world setting). Without the loot table nothing is offered
 * after a fight; the GM collects by hand, straight into the party inventory.
 */

import {esc, parts, setting, t} from "./config.mjs";
import {adapter} from "./adapters/index.mjs";
import {report, request} from "./transport.mjs";
import {isLedgerActor} from "./storage.mjs";

/** The defeated combatants of the last ended combat, as actor UUIDs. */
let lastDefeated = [];

/**
 * The defeated combatants of a combat without the heroes. Who fights with two entries in the tracker counts once.
 * @param {Combat} combat
 * @returns {string[]}   Actor UUIDs
 */
export function defeatedOf(combat) {
  const a = adapter();
  const down = (combat?.combatants.contents ?? []).filter(c => c.actor && !a.isHero(c.actor) && !isLedgerActor(c.actor)
    && a.isDefeated(c));
  return [...new Set(down.map(c => c.actor.uuid))];
}

/**
 * What an actor can leave behind.
 * @param {Actor} actor
 * @returns {{items: Item[], coins: number}}
 */
function belongings(actor) {
  const a = adapter();
  const items = actor.items.filter(i => a.isTransferable(i) && !a.containerOf(i));
  return {items, coins: a.coinsBase(actor)};
}

/**
 * Hook "deleteCombat": remember the defeated and offer to collect their belongings (active GM).
 * @param {Combat} combat
 */
export async function onDeleteCombat(combat) {
  if ( !game.user.isActiveGM ) return;
  const uuids = defeatedOf(combat);
  if ( uuids.length ) lastDefeated = uuids;
  if ( !uuids.length || !parts().loot || !setting("collectPrompt") ) return;
  for ( const uuid of uuids ) {
    const actor = fromUuidSync(uuid);
    if ( !actor ) continue;
    const {items, coins} = belongings(actor);
    if ( items.length || coins || (await adapter().leftBehind(actor)).length ) return openCollect(uuids);
  }
}

/**
 * One defeated combatant's section of the collect dialog.
 * @param {string} name
 * @param {number} index
 * @param {{id: string, name: string, img: string, quantity: number, covered: boolean}[]} items
 * @param {number} coins   Base units
 * @param {{name: string, img: string}[]} [extras]   Things the sheet does not list as items, not ticked
 * @returns {string}   Empty when there is nothing to take
 */
export function collectSection(name, index, items, coins, extras=[]) {
  if ( !items.length && !coins && !extras.length ) return "";
  const a = adapter();
  const rows = items.map(item => {
    // Covered before it is logged: the mask hides the item from the log and the chat card
    const mask = item.covered ? "" : `<label class="sll-cover-toggle" data-tooltip="${esc(t("SLL.Cover.collectToggle"))}">`
      + `<input type="checkbox" name="cover.a${index}.${esc(item.id)}"><i class="fa-solid fa-mask" inert></i></label>`;
    return `<div class="sll-check-row"><label class="sll-check"><input type="checkbox" name="pick.a${index}.${esc(item.id)}" checked>`
      + `<img src="${esc(item.img)}" alt=""> ${esc(item.name)}${item.quantity > 1 ? ` <small>× ${item.quantity}</small>` : ""}</label>${mask}</div>`;
  }).join("");
  const extraRows = extras.map((item, n) => `<div class="sll-check-row"><label class="sll-check">`
    + `<input type="checkbox" name="extra.a${index}.n${n}"><img src="${esc(item.img)}" alt=""> ${esc(item.name)}`
    + ` <small>${esc(t("SLL.Collect.extra"))}</small></label></div>`).join("");
  const coinRow = coins ? `<label class="sll-check"><input type="checkbox" name="coins.a${index}" checked>`
    + `<i class="fa-solid fa-coins" inert></i> ${esc(a.formatCoins(coins))}</label>` : "";
  // Somebody with a full backpack: one tick for everything the person has
  const all = (items.length + (coins ? 1 : 0)) > 1;
  const legend = all ? `<label class="sll-check" data-tooltip="${esc(t("SLL.Collect.all"))}">`
    + `<input type="checkbox" class="sll-all" checked> ${esc(name)}</label>` : esc(name);
  return `<fieldset class="sll-collect"><legend>${legend}</legend>${rows}${extraRows}${coinRow}</fieldset>`;
}

/**
 * Wire the collect dialog: the tick next to a name takes or leaves everything of that person, without the things which
 * only stand in from a compendium.
 * @param {DialogV2} dialog
 */
export function wireCollect(dialog) {
  for ( const section of dialog.element.querySelectorAll(".sll-collect") ) {
    const all = section.querySelector("legend .sll-all");
    if ( !all ) continue;
    const boxes = [...section.querySelectorAll("input[name^='pick.'], input[name^='coins.']")];
    all.addEventListener("change", () => {
      for ( const box of boxes ) box.checked = all.checked;
    });
    section.addEventListener("change", () => {
      const on = boxes.filter(box => box.checked).length;
      all.checked = on === boxes.length;
      all.indeterminate = (on > 0) && (on < boxes.length);
    });
  }
}

/**
 * The text of the collect dialog around its sections.
 * @param {string[]} sections
 * @param {boolean} loot   The loot table is on
 * @returns {string}
 */
export function collectContent(sections, loot) {
  return `<p>${esc(t(loot ? "SLL.Collect.hint" : "SLL.Collect.hintStash"))}</p><div class="sll-collect-list">${sections.join("")}</div>`;
}

/**
 * Open the collect dialog for a list of actors, by default the defeated of the running or the last combat.
 * @param {string[]} [uuids]
 * @returns {Promise<void>}
 */
export async function openCollect(uuids) {
  if ( !game.user.isGM ) return;
  uuids ??= defeatedOf(game.combat);
  if ( !uuids.length ) uuids = lastDefeated;
  const a = adapter();
  const {loot, fund} = parts();
  const withCoins = loot || fund;
  const actors = uuids.map(uuid => fromUuidSync(uuid)).filter(actor => actor instanceof Actor);
  const extras = await Promise.all(actors.map(actor => a.leftBehind(actor)));
  const sections = actors.map((actor, index) => {
    const {items, coins: purse} = belongings(actor);
    return collectSection(actor.name, index, items.map(item => ({id: item.id, name: a.displayName(item),
      img: a.displayImg(item), quantity: a.quantity(item), covered: a.isCovered(item)})), withCoins ? purse : 0,
    extras[index]);
  }).filter(Boolean);
  if ( !sections.length ) {
    ui.notifications.info(t("SLL.Notice.nothingToCollect"));
    return;
  }
  const result = await foundry.applications.api.DialogV2.prompt({
    window: {title: t("SLL.Collect.title"), icon: "fa-solid fa-sack"},
    position: {width: 480},
    content: collectContent(sections, loot),
    render: (event, dialog) => wireCollect(dialog),
    rejectClose: false,
    ok: {label: t(loot ? "SLL.Collect.take" : "SLL.Collect.takeStash"), callback: (event, button) => {
      const FDE = foundry.applications.ux?.FormDataExtended ?? globalThis.FormDataExtended;
      return foundry.utils.expandObject(new FDE(button.form).object);
    }}
  });
  if ( !result ) return;
  const sources = actors.map((actor, index) => ({
    actorUuid: actor.uuid,
    items: Object.entries(result.pick?.[`a${index}`] ?? {}).filter(([, on]) => on)
      .map(([id]) => ({id, cover: !!result.cover?.[`a${index}`]?.[id]})),
    coins: !!result.coins?.[`a${index}`],
    extras: extras[index].filter((_item, n) => result.extra?.[`a${index}`]?.[`n${n}`]).map(item => item.uuid)
  })).filter(s => s.items.length || s.coins || s.extras.length);
  if ( !sources.length ) return;
  report(await request("collect", {sources}));
}
