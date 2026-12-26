/**
 * Small input dialogs: a quantity, a recipient, coins, the characters of a split. Built on DialogV2, which Foundry 13 and
 * 14 both offer.
 */

import {MODULE_ID, esc, parts, setting, t} from "./config.mjs";
import {adapter} from "./adapters/index.mjs";
import {coinValueChanges, parseCoins, sortDenominations} from "./coins.mjs";
import {sharing} from "./rules.mjs";

const {DialogV2} = foundry.applications.api;

/**
 * The form data of a dialog button's form.
 * @param {HTMLButtonElement} button
 * @returns {object}
 */
function formData(button) {
  const FDE = foundry.applications.ux?.FormDataExtended ?? globalThis.FormDataExtended;
  return foundry.utils.expandObject(new FDE(button.form).object);
}

/**
 * The form of the quantity question.
 * @param {number} max
 * @param {number} [value]   What stands in the field, by default everything
 * @returns {string}
 */
export function quantityContent(max, value=max) {
  return `<div class="form-group"><label>${esc(t("SLL.Dialog.quantity"))}</label>`
    + `<input type="number" name="quantity" value="${value}" min="1" max="${max}" step="1" autofocus></div>`;
}

/**
 * Ask how many units.
 * @param {string} title
 * @param {number} max
 * @param {number} [value]   The suggestion, by default everything
 * @returns {Promise<number|null>}
 */
export async function askQuantity(title, max, value=max) {
  if ( max <= 1 ) return 1;
  const content = quantityContent(max, value);
  const result = await DialogV2.prompt({
    window: {title}, content, rejectClose: false,
    ok: {label: t("SLL.Dialog.ok"), callback: (event, button) => Number(formData(button).quantity)}
  });
  if ( !Number.isFinite(result) || (result < 1) ) return null;
  return Math.min(Math.floor(result), max);
}

/**
 * The form of the recipient question.
 * @param {{id: string, name: string}[]} actors
 * @param {number} max
 * @returns {string}
 */
export function recipientContent(actors, max) {
  const options = actors.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
  let content = `<div class="form-group"><label>${esc(t("SLL.Dialog.recipient"))}</label>`
    + `<select name="actorId">${options}</select></div>`;
  if ( max > 1 ) content += `<div class="form-group"><label>${esc(t("SLL.Dialog.quantity"))}</label>`
    + `<input type="number" name="quantity" value="${max}" min="1" max="${max}" step="1"></div>`;
  return content;
}

/**
 * Ask who gets an item, and how many units.
 * @param {string} title
 * @param {Actor[]} actors
 * @param {number} max
 * @returns {Promise<{actorId: string, quantity: number}|null>}
 */
export async function askRecipient(title, actors, max) {
  if ( !actors.length ) {
    ui.notifications.warn(t("SLL.Error.noCharacter"));
    return null;
  }
  const content = recipientContent(actors, max);
  const result = await DialogV2.prompt({
    window: {title}, content, rejectClose: false,
    ok: {label: t("SLL.Dialog.ok"), callback: (event, button) => formData(button)}
  });
  if ( !result?.actorId ) return null;
  return {actorId: result.actorId, quantity: Math.min(Math.max(Math.floor(Number(result.quantity) || 1), 1), max)};
}

/**
 * Ask for an amount of coins.
 * @param {string} title
 * @param {object} [options]
 * @param {boolean} [options.byCoin]   One field per coin (systems which keep coins separately)
 * @param {boolean} [options.note]     Ask for a note too
 * @returns {Promise<{coins: Record<string, number>|number, note: string}|null>}
 */
export async function askCoins(title, {byCoin=false, note=false}={}) {
  const a = adapter();
  const denoms = [...a.denominations()].sort((x, y) => y.value - x.value);
  const content = coinsContent({byCoin, note});
  const result = await DialogV2.prompt({
    window: {title}, content, rejectClose: false,
    ok: {label: t("SLL.Dialog.ok"), callback: (event, button) => formData(button)}
  });
  if ( !result ) return null;
  if ( byCoin ) {
    const coins = {};
    for ( const d of denoms ) {
      const count = Math.max(Math.floor(Number(foundry.utils.getProperty(result, `coin.${d.key}`)) || 0), 0);
      if ( count ) coins[d.key] = count;
    }
    if ( !Object.keys(coins).length ) return null;
    return {coins, note: result.note ?? ""};
  }
  const base = parseCoins(result.amount, denoms, a.mainCoin());
  if ( !base ) {
    ui.notifications.warn(t("SLL.Error.noAmount"));
    return null;
  }
  return {coins: base, note: result.note ?? ""};
}

/**
 * The form of the coins question.
 * @param {object} [options]
 * @param {boolean} [options.byCoin]
 * @param {boolean} [options.note]
 * @returns {string}
 */
export function coinsContent({byCoin=false, note=false}={}) {
  const a = adapter();
  const denoms = [...a.denominations()].sort((x, y) => y.value - x.value);
  let content;
  if ( byCoin ) {
    content = `<div class="sll-coin-fields">${denoms.map(d => `<label><span>${esc(d.abbr)}</span>`
      + `<input type="number" name="coin.${esc(d.key)}" value="0" min="0" step="1"></label>`).join("")}</div>`;
  }
  else {
    // The example uses the coins people really pay with (no electrum)
    const main = denoms.find(d => d.key === a.mainCoin());
    const coin = main?.abbr ?? "";
    const common = a.payoutDenominations();
    const small = denoms.find(d => (d.value < main?.value) && common.some(c => c.key === d.key))?.abbr;
    const hint = small ? t("SLL.Dialog.amountHint", {coin, small}) : t("SLL.Dialog.amountHintOne", {coin});
    content = `<div class="form-group"><label>${esc(t("SLL.Dialog.amount"))}</label>`
      + `<input type="text" name="amount" autofocus><p class="hint">${esc(hint)}</p></div>`;
  }
  if ( note ) content += `<div class="form-group"><label>${esc(t("SLL.Dialog.note"))}</label>`
    + `<input type="text" name="note" maxlength="120"></div>`;
  return content;
}

/**
 * The form of the coin values question.
 * @param {{key: string, abbr: string, value: number}[]} system   The coins, sorted from the largest
 * @param {Map<string, number>} current
 * @returns {string}
 */
export function coinValuesContent(system, current) {
  const smallest = system.at(-1);
  const rows = system.map(d => `<div class="form-group"><label>1 ${esc(d.abbr)} =</label><div class="form-fields">`
    + `<input type="number" name="coin.${esc(d.key)}" value="${current.get(d.key) ?? d.value}" min="1" step="1"`
    + `${d.key === smallest.key ? " disabled" : ""}><span>${esc(smallest.abbr)}</span></div></div>`).join("");
  return `<p>${esc(t("SLL.CoinValues.intro", {coin: smallest.abbr}))}</p>${rows}`;
}

/**
 * GM: set the worth of each coin, for tables with their own exchange rates. Only the values that differ from the system
 * are stored, so the other coins keep following the system.
 * @returns {Promise<Record<string, number>|null>}   The stored values, or null when nothing changed
 */
export async function editCoinValues() {
  const a = adapter();
  const system = sortDenominations(a.systemDenominations());
  const current = new Map(a.denominations().map(d => [d.key, d.value]));
  const smallest = system.at(-1);
  if ( !smallest ) return null;
  const result = await DialogV2.wait({
    window: {title: t("SLL.SETTINGS.coinValues.name")},
    content: coinValuesContent(system, current),
    rejectClose: false,
    buttons: [
      {action: "save", label: t("SLL.Dialog.ok"), default: true, callback: (event, button) => formData(button).coin ?? {}},
      {action: "system", label: t("SLL.CoinValues.system"), callback: () => "system"}
    ]
  });
  if ( !result ) return null;
  const values = (result === "system") ? {} : coinValueChanges(result, system);
  if ( !values ) {
    ui.notifications.warn(t("SLL.CoinValues.invalid"));
    return null;
  }
  await game.settings.set(MODULE_ID, "coinValues", values);
  return values;
}

/**
 * The form of the split question.
 * @param {{id: string, name: string, img: string}[]} actors
 * @param {boolean} toFund   The rest goes to the party fund
 * @param {string[]} [ticked]   Who is ticked, everybody by default
 * @returns {string}
 */
export function splitContent(actors, toFund, ticked=actors.map(a => a.id)) {
  const rows = actors.map(a => `<label class="sll-check"><input type="checkbox" name="ids.${esc(a.id)}"`
    + `${ticked.includes(a.id) ? " checked" : ""}>`
    + `<img src="${esc(a.img)}" alt=""> ${esc(a.name)}</label>`).join("");
  return `<p>${esc(t(toFund ? "SLL.Dialog.splitHint" : "SLL.Dialog.splitHintPool"))}</p><div class="sll-check-list">${rows}</div>`;
}

/**
 * Who is ticked first when coins are split.
 * @param {Actor[]} actors
 * @returns {string[]}
 */
export function sharersOf(actors) {
  return sharing(actors.map(a => a.id), {party: adapter().systemParty().map(a => a.id),
    played: game.users.filter(u => !u.isGM && u.character).map(u => u.character.id)});
}

/**
 * Ask which characters share the coins of the loot.
 * @param {Actor[]} actors
 * @returns {Promise<string[]|null>}
 */
export async function askSplit(actors) {
  const result = await DialogV2.prompt({
    window: {title: t("SLL.Dialog.splitTitle")},
    content: splitContent(actors, (setting("remainder") === "fund") && parts().fund, sharersOf(actors)),
    rejectClose: false,
    ok: {label: t("SLL.Dialog.split"), callback: (event, button) => formData(button)}
  });
  if ( !result ) return null;
  return Object.entries(result.ids ?? {}).filter(([, on]) => on).map(([id]) => id);
}

/**
 * Ask for confirmation.
 * @param {string} title
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function confirm(title, text) {
  return !!(await DialogV2.confirm({window: {title}, content: `<p>${esc(text)}</p>`, rejectClose: false}));
}
