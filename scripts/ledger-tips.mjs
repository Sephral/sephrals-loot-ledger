/**
 * The "Did you know?" tips of the Loot Ledger window (library tips.mjs). Each tip points at a control of the window:
 * "Show me" opens the tab that has it and lets it pulse.
 */
import {MODULE_ID} from "./config.mjs";

/** The id of the Loot Ledger window. */
const WINDOW_ID = "sll-ledger";

/**
 * Point at a control: look for it in the given tabs, one after the other, and let it pulse.
 * @param {string} selector
 * @param {string[]} tabs
 * @returns {() => Promise<void>}
 */
function reveal(selector, tabs) {
  return async () => {
    const app = foundry.applications.instances.get(WINDOW_ID);
    if ( !app ) return;
    for ( const tab of tabs ) {
      if ( app.tab !== tab ) {
        app.tab = tab;
        await app.render();
      }
      const target = app.element.querySelector(selector);
      if ( !target ) continue;
      target.scrollIntoView?.({block: "nearest", behavior: "smooth"});
      target.classList.remove("sephral-tip-pulse");
      void target.offsetWidth;
      target.classList.add("sephral-tip-pulse");
      setTimeout(() => target.classList.remove("sephral-tip-pulse"), 2600);
      if ( target.matches("input") ) target.focus();
      return;
    }
  };
}

/**
 * The tips, in the order they come.
 * @param {{wishesOn: () => boolean, pilesApi: () => object|null}} env   What decides whether a tip applies
 * @returns {object[]}
 */
export function ledgerTips({wishesOn, pilesApi}) {
  return [
    {key: "wishAdded", text: "SLL.Tips.wish", gm: false, available: () => wishesOn(),
      show: reveal("input[name=wish]", ["wishes"])},
    {key: "tableLoot", text: "SLL.Tips.rollTable", player: false, show: reveal("[data-action=rollTable]", ["pool", "stash"])},
    {key: "itemCover", text: "SLL.Tips.cover", player: false, show: reveal("[data-action=cover]", ["pool", "stash"])},
    {key: "itemIdentify", text: "SLL.Tips.identify", gm: false},
    {key: "merchantSale", text: "SLL.Tips.merchant", player: false, show: reveal("[data-action=merchant]", ["stash"])},
    {key: "pileTake", text: "SLL.Tips.piles", player: false, available: () => !!pilesApi(),
      show: reveal("[data-action=takePiles]", ["pool", "stash"])}
  ];
}

