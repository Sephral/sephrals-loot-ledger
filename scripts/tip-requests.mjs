/**
 * Which requests to the GM stand for a feature with a "Did you know?" tip. Kept apart from the tips themselves so the
 * transport does not need the windows.
 */
import {MODULE_ID} from "./config.mjs";
import {tipUsed} from "./tips.mjs";

/** Requests to the GM that stand for a feature with a tip. The client that asked marks it, not the GM's client. */
const REQUEST_TIPS = {
  addRolled: "tableLoot",
  takePile: "pileTake",
  dropPile: "pileDrop",
  identify: "itemIdentify",
  cover: "itemCover",
  merchantSale: "merchantSale"
};

/**
 * A request to the GM went through: its tip is not needed any more.
 * @param {string} action
 */
export function tipUsedByRequest(action) {
  const key = REQUEST_TIPS[action];
  if ( key ) tipUsed(MODULE_ID, key);
}
