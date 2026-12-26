# Sephral’s Loot Ledger: Manual

## The window

Open the Loot Ledger from the token controls on the left (scroll icon) or with the button above the actor directory. It has five tabs:

* **Party inventory:** everything the group owns together, the party fund and, below it, what your character carries. *Take* moves an item to your character and suggests one piece of a stack, *Put in* moves it into the party inventory, the hand icon gives it to another character. You can also drag items from your character sheet onto the party inventory.
* **Loot:** what waits to be handed out. Mark *Need*, *Want* or *Pass* for your character, everybody sees who marked what. The GM collects loot from a fight, adds items and coins, splits the coins and hands everything out.
* **Wish list:** what you and your friends are looking for, see [Wish list](#wish-list).
* **Log:** every change, newest first, with who asked for it. The line on top shows whether the log is unchanged.
* **Balance:** what each character took from the loot, the party inventory and the party fund, minus what they put in, today and in total.

Click the picture or the name of an item to open its sheet, for example to read what a piece of loot does before you claim it. Players see the items of the party inventory and the loot read only. In D&D 5e, unidentified items show only their unidentified name and description.

If you play more than one character, pick the one you act for at the top. The gear in the title bar opens the module's settings.

The loot table, the party fund and the balance can be switched off in the settings. With all three off the Loot Ledger is a plain party inventory with a log. A part that is switched off stays visible while it still holds something: leftover loot can be handed out or moved into the party inventory, and coins left in the party fund can still be taken out.

## For the GM

* **Collect from the fight:** when a combat ends, the module asks what the defeated leave behind (items and coins). Foes and characters nobody at the table plays count, the heroes of the players keep their things. The tick next to a name takes or leaves everything that person has. Where a game system knows the weapon of a creature only as an attack, the weapon of the same name from the compendium is offered without a tick. The button on the Loot tab does the same for the running or the last fight. With the loot table switched off nothing is offered after a fight. The button then sits on the Party inventory tab and collects straight into the party inventory, coins into the party fund.
* **Add loot:** drag items from any sheet, the sidebar, a compendium or a loot link onto the window while the Loot tab is open. Items from a sheet move, everything else is copied.
* **Hand out:** *Hand out* gives every claimed item to a character, following the rule in the settings, and moves the loot nobody wants into the party inventory. *Rest to the party inventory* does only the second part. You can also pick a character per item and give it directly.
* **Coins:** *Split* shares the coins of the loot among the characters you pick. The characters of the group are picked at the start: the party of your game system and the characters the players chose for themselves. Coins can be added to the loot or the party fund, and the party fund can pay for things (an inn, a ferry, a bribe).
* **Hand out from the party inventory:** the gift icon next to an item of the party inventory gives it to a character of your choice.
* **Approvals:** requests that need your approval appear on top of the window and as a chat message only you see.
* **Chat cards:** everyone reads them in their own Foundry language. Older cards keep the language of the GM.
* **Undo:** most log entries can be reversed with the arrow button. Items and coins go back where they came from, and the log records the undo.
* **Roll a table:** roll loot on a roll table, look at it first and add it in one step, see [Loot from roll tables](#loot-from-roll-tables).
* **Item Piles:** take what an item pile holds into the loot, or leave unwanted loot as a new pile, see [Item Piles](#item-piles).

## Wish list

Every player keeps a wish list on the *Wish list* tab. A wish is a name, or part of a name, in any case: *heal* finds *Potion of Healing*, and *greater potion* finds it too, because every word is part of the name. You can also drag an item or a compendium link onto the tab to wish for exactly that item. A list holds 30 wishes.

* **Stars:** loot which matches one of your wishes gets a star in the loot table. The GM sees the names of the players next to the loot, with what each wished for.
* **Notice:** when matching loot comes into the loot table (put in by the GM, collected after a fight, rolled from a table, moved back from the party inventory), the player gets a short notice, once per wish and loot entry. More of the same item that joins a stack, or an item that goes away and comes back, does not tell again. Loot already there when a wish is added only gets the star.
* **Visible to:** your list is kept in your user. You and the GM see it in the window, the other players do not. Foundry sends every user's data to every browser, so someone who opens the console can read the lists.
* **Unidentified items** count with their cover name, never with their real name. Cover an item before it enters the loot: a player already told about a real name cannot be called back.
* The GM can take wishes off a list. The setting *Wish list* switches the tab, the stars and the notices off.

## Merchant

The GM sells goods from the party inventory with the *Sell* button above the list. In the window pick the items and how many of each, name the merchant if you like and set the offer: a share of the value the game system gives the items, 50 % by default (setting *Merchant offer*, changeable for each sale between 1 and 200 %). Items without a value are not listed.

* **Value:** D&D 5e uses the price in its coin, Crucible the price in copper, Pathfinder 2e the price per unit (a price for ten arrows counts a tenth per arrow). A container counts with its contents and is sold with them.
* **Haggling** is optional. One character rolls one skill check, Persuasion in D&D 5e, Diplomacy in Pathfinder 2e and Crucible, and the roll goes to nobody but the GM's window, no chat message. Every point above the usual result (15 in D&D 5e and Crucible, the standard difficulty of the character's level in Pathfinder 2e) raises the offer by 2 %, every point below lowers it by 2 %, at most by the setting *Haggling limit* (20 % by default, 0 switches haggling off). The window shows the roll and what it does to the offer. Other systems cannot haggle.
* **Proceeds:** into the party fund, or split among the characters you pick. With the party fund off they can only be split. The rest of a split goes into the fund, without a fund to the first character.
* **Log:** one entry for each item sold and one for the coins, with the merchant, the share and the haggle. A sale cannot be undone. Players see it in the log like everything else.
* Only the GM can sell, and the active GM's client does it, like every change.

## Unidentified items

The GM marks an item as unidentified and gives it a cover: a name, a picture and a description. Players see only the cover in the loot, the party inventory, the log, the chat cards and on their character, until the item is revealed.

* **Cover an item:** the mask button next to an item in the loot, the party inventory or the list of the acting character. Items in the sidebar get the entry *Cover as unidentified (Loot Ledger)* in their context menu. The dialog suggests *Unidentified* with the item type, a core picture and an empty description. *Identify check* is optional: a number, the difficulty of one roll a character may make.
* **Cover before it enters the loot:** log entries and chat cards written earlier keep the name they had. So cover items at the source: in the sidebar, or with the mask toggle next to each item in the collect dialog after a fight. A covered item keeps its cover when it moves to the loot, the party inventory or a character, and two covered items stack only when they hide the same thing.
* **Reveal:** the eye button (GM). The log notes *Cover was identified: Real name*, and everyone sees the real item. Changing a cover keeps the real values.
* **The identify check:** a character who sees a covered item with a check gets a magnifier button. One roll per character and item, the formula is the setting *Identify check* (1d20 by default). In D&D 5e the better of Arcana and Investigation is added. The roll goes to the chat without the difficulty. A success reveals the item for everyone, a failure only costs the try. Everything runs on the GM's client.
* **For the GM** the list shows what is behind the cover (*Really: …*) and the difficulty.

How the cover is kept depends on the system:

* **With its own identification (D&D 5e and Pathfinder 2e):** the module switches `system.identified` off and fills the system's unidentified name and description. The sheets show the cover by themselves, and the GM can also reveal with the checkbox of the sheet. The cover picture is used in the Loot Ledger, not on the sheet.
* **All other systems (Crucible and the generic adapter):** the item itself carries the cover (name, picture and, where the item has one, the description). The real values wait in a secret store until the item is revealed. Crucible's description is the public one.
* **The setting *Keep real names out of the players' data* (D&D 5e)** uses this second way in D&D 5e and Pathfinder 2e too.
* **The setting *Where the real values are kept*** picks the secret store. *A journal only GMs can open* works for every GM. *The GM's browser only* keeps the values in the browser of the GM who covers the item, so only that browser can reveal the item or run its check, and a copy of the world does not carry them.

What can leak, honestly:

* Foundry sends every world document to every browser and hides some of them only in the interface. The secret journal has no sidebar entry and is invisible to players, but a player who opens the browser console can read it. Only *The GM's browser only* keeps the real values out of every other browser.
* With D&D 5e's own identification the real name and picture stay in the item's data, and the sheet picture is the real one. Use the setting above if that matters.
* The numbers and options of an item (type, price, bonuses, properties) are not covered in any system. A player who opens the sheet of a covered item in a system without identification sees them.
* A log entry or chat card written before the item was covered, and a reveal, show the real name.
* The self test checks that the secret journal is hidden and that every covered item still has its secret.

## Loot from roll tables

The GM rolls loot from the context menu of a roll table in the sidebar or a compendium (*Roll loot*), from the table's window (*Roll loot* in its menu) or with *Roll a table* on the Loot tab. That button lists the tables of the world and of every compendium you can see, grouped by folder. Type a few letters to narrow the list, a double click rolls. A preview window shows what was drawn:

* **Items** come with their quantity. Change a quantity in its field, 0 leaves the item out.
* **Coins:** text results that are only coins, like `3d6 gp`, `2d4 × 10 gp` or `50 gp, 3 sp`, become coins. The module knows the coins of the system by key and abbreviation, in some systems by name too. Inline rolls like `[[2d20]] gp` work as well.
* **Other tables:** a result that is another table is drawn there, as often as its quantity says.
* **Everything else** (texts, actors, journals) is shown but stays out. Inline rolls inside a text are rolled.

The arrow button of a line draws that line again from the table it came from, *Roll again* draws everything again, *Draws* sets how often the table is drawn (a number or a formula). The checkbox leaves a line out. *Into the loot* adds the rest in one step, the log notes the table. Items are copied, the table and its items stay as they are. With the loot table switched off, everything goes into the party inventory and the coins into the party fund.

**Quantities:** every table result can carry a quantity, a number or a formula like `2d4`. Set it in the table's edit mode (the field below each result) or in the result's own editor (*Quantity (Loot Ledger)*). For an item it is how many, for another table how often it is drawn, for a coin text how often the coins count. Empty means 1. A formula that cannot be rolled counts as 1 and is marked in the preview.

The preview does not mark results as drawn, so tables without replacement keep all their results.

## Item Piles

With the module [Item Piles](https://foundryvtt.com/packages/item-piles) active, the GM can move loot between piles and the Loot Ledger. Item Piles takes and gives everything itself, so its own rules keep working, for example that an empty pile disappears. In D&D 5e Item Piles needs its companion *Item Piles: D&D 5e*.

* **Take from a pile:** the token controls of a pile (right click on the token) have a scroll button. The Loot tab has *From item piles*, which lists all piles and containers on the scene you look at. Pick the items and the coins, and they move into the loot, with the loot table switched off into the party inventory and the party fund. Merchants and vaults are left alone, and so is what Item Piles hides from looting, like spells.
* **Coins:** the coins of a pile count when they match a coin of the system. Coins the module cannot count, for example a secondary currency, stay in the pile and the dialog names them.
* **Undo:** taking from a pile can be undone while the pile still exists. Items go back into the pile, coins onto its actor. Containers cannot go back.
* **Leave as item pile:** the button on the Loot tab puts the loot nobody claimed into a new pile next to the selected token, or in the middle of the view. Coins stay in the loot. This cannot be undone from the log. Take the pile back instead.

Piles never count as characters, even where Item Piles builds them from the character type.

## Settings

All options are in *Game Settings → Configure Settings → Sephral’s Loot Ledger*:

| Setting | What it does |
| --- | --- |
| Module language | Follow Foundry, German or English, for you |
| Loot table | Claims and handing out of loot. Off: no Loot tab, nothing is collected after a fight, the GM collects by hand into the party inventory |
| Party fund | Shared coins of the group. Off: coins stay with the characters |
| Balance tab | Shows the Balance tab |
| Who shares the loot | The system's party (Crucible, D&D 5e and Pathfinder 2e), otherwise all player characters, or always all player characters |
| Taking from the party inventory | Free, or with the GM's approval. Putting things in is always free |
| Party fund limit | Up to this amount players take coins without asking, more needs approval. 0 means always ask (only with the party fund) |
| Gifts must be accepted | The receiving player accepts or declines a gift first |
| How loot is handed out | Fair (strongest claim, then who received the least), roll (strongest claim, then the highest roll), or the GM decides (only with the loot table) |
| Rest of a coin split | Into the party fund, or it stays in the loot (only with the loot table and the party fund) |
| Offer to collect after a fight | Ask the GM when a combat ends (only with the loot table) |
| Chat messages | For everyone, only for the GM, or none |
| Identify check | The roll a character makes to identify a covered item, 1d20 by default |
| Keep real names out of the players' data | D&D 5e only: cover items the same way as in other systems (GM) |
| Where the real values are kept | A journal only GMs can open, or the GM's browser only (GM) |
| Show tips (Did you know?) | A short tip at the top of the Loot Ledger window about a feature you have not used yet, for example the wish list or the merchant. *Show me* opens the right tab and points at the control, the arrow shows the next tip, the cross hides a tip for good, *No tips* switches the line off. Personal setting, nothing is sent anywhere |
| Self test | Checks the party inventory, the log, the system support and the player characters, and names what to fix (GM) |
| Debug file | Saves a file for bug reports, see [Debug file](#debug-file) (GM) |
| Wish list | Players note what they look for, matching loot gets a star and a notice |
| Merchant offer | What a merchant pays, in percent of the value, 50 by default (GM) |
| Haggling limit | The most a haggle moves the offer, 20 % by default, 0 switches it off (GM) |
| Coin values | D&D 5e only: what each coin is worth in copper, for tables with their own exchange rates (GM) |

Settings that belong to a switched off part are hidden in the settings dialog.

## Usage statistics

The module can take part in a small usage report shared by all of Sephral’s modules. Nothing is counted or sent until the GM agrees: shortly after the world starts, the active GM is asked, and the question comes back at every start until there is an answer. The answer counts for all of Sephral’s modules in the world. *Share usage statistics* in the module settings turns the report on or off at any time, and *Manage statistics* below it shows what the report contains right now.

With the GM’s consent only the active GM’s browser counts, and it sends at most one report a day. The counts are kept in a hidden world setting, so all browsers and computers of the GM count together, and turning the statistics off deletes them. A copy of a world gets its own world ID. The question lists everything the report contains, from the Foundry version to a random world ID. For the Loot Ledger it holds:

* on how many of the last 30 days the module was used
* how often items are covered, revealed and identified, loot is claimed and handed out, coins are split, items move between a character and the party inventory, items are given to other characters, coins go into or out of the party fund, loot is collected after a fight, log entries are undone, loot is taken from item piles or left as an item pile, and loot rolled on a table is added, wishes are added, wishes match loot, goods are sold to a merchant, a haggle is rolled
* the settings *Loot table*, *Party fund* and *How loot is handed out* (only the chosen option)
* where errors occur in the module code: file, line, error type and whether the error arose in the module itself, in Foundry, in the game system or in another module, never the error message or the name of another module

No names, chat messages, notes, dice results or other content of the world are sent.

## Who can do what

* **Players** act for the characters they own. They put things into the party inventory, take things out, pay into the party fund, take coins up to the limit, give items to other characters and claim loot.
* **The GM** does all of that for every character and manages the loot.
* The party inventory is an actor everyone may look at but nobody but the GM may change, and the loot log is a journal everyone may read. Please keep it that way: a player who owns the party inventory actor could change it past the log. The self test warns about this.
* Every change runs on the client of the active GM. Without a GM online, the window still shows everything, but nothing can change hands.

## The log

The log lives in the journal *Loot log*, one page per day, readable even without the module. Each entry records the time, who asked for it, what moved where and its value. The Loot Ledger also notices when the party inventory is changed directly, for example by dragging an item onto its sheet, and logs that as a change outside the module. A system, module or macro that gives a reason with its change (update option `{"sephrals-loot-ledger": {reason: "Day of travel"}}`) gets that reason in the log instead, without a chat card. If anybody edits the log afterwards, the line on top of the Log tab and the self test show which entry was changed.

## Game systems

* **Crucible:** coins are the hero's coins. Equipped and invested gear is taken off when it changes hands. Equipped gear cannot be handed over during a fight (unequipping costs action points there), and cursed invested items only by the GM. Natural weapons and armor stay with their creature, and adversary gear stops scaling with the owner's level once a hero owns it.
* **D&D 5e:** coins stay separate (pp, gp, ep, sp, cp). Shares of a split are paid in gold, silver and copper. The module exchanges coins at the rates of the system. Tables with their own rates, for example 100 copper to a silver and 100 silver to a gold, set them under *Coin values*. Only the values that differ from the system are stored, and coins already in the loot or the party fund keep their worth in copper. Equipped and attuned items are taken off, also inside containers, and containers move with their contents. The window lists what a container holds, and its value includes the contents. Unidentified items use dnd5e's own identification, see [Unidentified items](#unidentified-items).
* **Pathfinder 2e:** the party inventory is a loot actor (PF2e's own party actor is not used, PF2e would take it for the active party). The loot is shared among the members of the active party. Coins are PF2e's coin items (pp, gp, sp, cp): payouts are made in gold, silver and copper, paying a sum breaks a coin when needed, and deposits into the party fund are made coin by coin. Held, worn and invested items are taken off, and a backpack moves with everything inside it. Prices count per unit ("1 sp for 10 arrows"), the bulk limit shown is where a character becomes encumbered. Temporary items and the coin stacks themselves are not handed over as items. Unidentified items use PF2e's own identification (`system.identification`), see [Unidentified items](#unidentified-items). The identify check uses the best of Arcana, Nature, Occultism, Religion, Crafting and Society. Verified with PF2e 7.12.2 (Foundry 13) and 8.6.1 (Foundry 14).
* **Other systems:** the module works with any system whose items have a quantity. In the module settings the GM names the actor type of player characters, where items keep their quantity and price and where characters keep their coins (one number). Without a coin path the coin features stay off. The self test tells whether the paths fit.

Other modules can add support for more systems through the module's API.

## API

`game.modules.get("sephrals-loot-ledger").api` offers:

| Function | What it does |
| --- | --- |
| `open({tab})` | Opens the window, optionally on `"stash"`, `"pool"`, `"wishes"`, `"log"` or `"balance"` |
| `collect()` | Opens the dialog which collects the loot of the last fight (GM) |
| `coverItem(item, {name, img, description, dc})` | Covers an item as unidentified, every field optional (GM) |
| `revealItem(item)` | Reveals a covered item (GM) |
| `isCovered(item)` | Is the item covered? |
| `rollLoot(table)` | Rolls loot on a roll table (the table or its UUID) in the preview window (GM) |
| `takeFromPiles(uuids)` | Opens the dialog which takes the contents of item piles into the loot, without UUIDs the piles of the current scene (GM, Item Piles) |
| `dropLeftovers()` | Leaves the loot nobody claimed as a new item pile on the scene (GM, Item Piles) |
| `entries()` | All log entries in order |
| `verify()` | Checks the log for later changes |
| `ledgerActor()` | The actor which holds the loot and the party inventory |
| `registerAdapter(systemId, adapter)` | Adds support for another system, see `BaseAdapter` |
| `sellToMerchant()` | Opens the merchant window (GM) |
| `runSelfTest()` | Runs the self test (GM) |
| `saveDebugFile(messageId)` | Saves a debug file about one chat message, or without an id about the latest ones (GM) |
| `samples()` | Lists sample windows, questions and chat cards filled with made-up party loot (for translators and testing). Nothing is saved |

## Module tools

When Sephral's modules bring more than two tools, one button in the token controls on the left collects them: *Sephral’s Module Tools* (grid icon). A click opens a small window that lists every tool by name, sorted into categories. With many modules it has a tab for each category, a search and the tools used last. It only shows what this user may use.

The star behind a name keeps a tool in the bar, right below the button, and another click takes it out again. Every user decides this for themselves. Until then a few tools are chosen. Switches that show a state, for example a running recording, always stay in the bar, and so do the buttons of all other modules.

Arrow keys move through the list, Enter opens a tool and Escape closes the window. With one or two tools there is no such button, and the modules keep their own buttons in the bar.

## Debug file

For bug reports the GM can save a debug file, one file for all of Sephral’s modules in the world: in the settings with *Save debug file*, or for a single Loot Ledger message with *Save Debug File (Sephral’s Modules)* in its context menu in the chat. For the Loot Ledger it holds:

* the versions of Foundry, the system and the module, and the active modules,
* the settings of the Loot Ledger, including the open approvals and offers,
* how requests reach the GM (query or chat message) and the state of the ledger: the party inventory actor and log journal, the coins, the loot with its claims, the open requests and the check of the log,
* the Loot Ledger messages among the latest 50 chat messages, or the one message, with what each one refers to and whether its request is still open,
* the recent requests to the GM this browser sent or handled: action, way, result and duration. Item data and notes are left out, only ids and sizes are kept.

It starts with a short summary and also lists where the world runs, the errors and warnings of the session from every source and the core and system settings the module depends on. The file contains chat text, whispers and error messages. Check it before you share it.

## Sephral’s Modules

The first button in the module settings, *Sephral’s Modules* (GMs only), opens one window for all of Sephral's modules in the world: the version, self test, settings, manual and demo video of each, a button that switches on an installed module that is off (Foundry then reloads the world for everyone), and the debug file. Below, *More from Sephral* lists other modules that fit the game system of the world, shown only after a click, each with its demo video and an *Install* button. Foundry installs modules only on its setup screen, so the button copies the module's link (manifest URL) and shows the steps with a short clip. When the GM launches the world again, the window opens once with the new module and its *Enable* button. The list is part of the module. Only a video you start is loaded, from the module page on GitHub. If the GM agreed to the usage statistics, the window also counts how it is used: opened, the other modules shown, a video or install link of one of them, a module installed or switched on from it. It never records which module.

## Limits

* A GM has to be online for every change.
* Items with a quantity of zero, spells, features and similar things that are not physical items cannot be handed over.
* Only player characters can claim loot. Everybody else is a source of loot, not a recipient.
