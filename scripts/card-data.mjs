/**
 * What a chat card is about, stored with the message. A card is written by the GM's client in the GM's language, and
 * every reader draws it again from this data in the own language. The written text stays as it is for the chat log
 * and for worlds without the module.
 */

/**
 * A sentence as the key of its text and the values in it.
 * @typedef {{key: string, data?: object, coins?: number}} Said   coins: an amount in base units, shown as {what}
 */

/**
 * A part of a note: what somebody typed, or a reason of the module.
 * @typedef {{text: string}|{key: string, data?: object}} NotePart
 */

/**
 * A note as its parts, without the empty ones.
 * @param {string|Said|(string|Said)[]|null|undefined} note
 * @returns {NotePart[]}
 */
export function noteParts(note) {
  return [note].flat().filter(Boolean).map(part => ((typeof part === "string") ? {text: part} : part));
}

/**
 * The parts of a log entry a card shows, and nothing else.
 * @param {object} entry
 * @returns {object}
 */
function cardEntry(entry) {
  const place = p => (p ? {kind: p.kind, ...(p.name ? {name: p.name} : {})} : null);
  const {kind, item, coins, note, undoes, ref} = entry;
  const result = {kind, from: place(entry.from), to: place(entry.to)};
  if ( item ) result.item = {name: item.name, quantity: item.quantity ?? 1, value: item.value ?? 0, img: item.img ?? ""};
  if ( coins ) result.coins = coins;
  if ( note ) result.note = note;
  if ( undoes ) result.undoes = undoes;
  const kept = Object.fromEntries(["known", "before", "merchant", "why"].filter(k => ref?.[k] !== undefined).map(k => [k, ref[k]]));
  if ( Object.keys(kept).length ) result.ref = kept;
  return result;
}

/**
 * The data of a card for log entries: the entries, and the ones they take back.
 * @param {object[]} list
 * @param {Map<string, object>} byId
 * @returns {{entries: object[], undone: Record<string, object>}}
 */
export function entriesData(list, byId) {
  const undone = {};
  for ( const {kind, undoes} of list ) {
    const original = (kind === "undo") ? byId.get(undoes) : null;
    if ( original ) undone[undoes] = cardEntry(original);
  }
  return {entries: list.map(cardEntry), undone};
}

/**
 * A stored sentence in the language of this client.
 * @param {Said|null|undefined} said
 * @param {(key: string, data?: object) => string} translate
 * @param {(base: number) => string} formatCoins
 * @param {string} [written]   The text as it was written, for messages without the data
 * @returns {string}
 */
export function sayIt(said, translate, formatCoins, written="") {
  if ( !said?.key ) return written;
  const data = {...said.data};
  if ( said.coins ) data.what = formatCoins(said.coins);
  return translate(said.key, data);
}
