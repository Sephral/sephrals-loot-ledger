/**
 * Document changes as one unit. Foundry 14 can apply a batch of changes all or nothing. Foundry 13 cannot, and neither
 * can changes on unlinked tokens, so there the changes run one after another: first everything that adds, then
 * everything that takes away, and if a step fails the steps before it are rolled back.
 */

import {MODULE_ID, generation} from "./config.mjs";

/** While the module changes documents itself (see the edit detection in service.mjs). */
let busy = 0;

/**
 * Is the module changing documents right now?
 * @returns {boolean}
 */
export function isBusy() {
  return busy > 0;
}

/**
 * The options of an operation with the module's mark, which travels to every client: the same GM may be logged in in a
 * second window, where nothing is busy and the change would look like one made past the module.
 * @param {object} [options]
 * @returns {object}
 */
export function markOwn(options={}) {
  return {...options, [MODULE_ID]: {...options[MODULE_ID], own: true}};
}

/**
 * Did the module make this change itself, in this or another window?
 * @param {object} [options]   The options of a document hook
 * @returns {boolean}
 */
export function isOwn(options) {
  return options?.[MODULE_ID]?.own === true;
}

/**
 * @typedef Operation
 * @property {"create"|"update"|"delete"} action
 * @property {"Item"|"Actor"} documentName
 * @property {Actor} [parent]       The actor of embedded items
 * @property {object[]} [data]      Create data
 * @property {object[]} [updates]   Updates with _id
 * @property {string[]} [ids]       Ids to delete
 * @property {object} [options]     Extra operation options (for example keepId)
 */

/**
 * Apply operations, in the order given (adding steps first is the caller's job).
 * @param {Operation[]} operations
 * @returns {Promise<void>}
 */
export async function applyOperations(operations) {
  operations = operations.filter(o => (o.data?.length || o.updates?.length || o.ids?.length));
  if ( !operations.length ) return;
  busy++;
  try {
    const batchable = (generation() >= 14) && (typeof foundry.documents?.modifyBatch === "function")
      && operations.every(o => !o.parent?.isToken);
    if ( batchable ) {
      await foundry.documents.modifyBatch(operations.map(o => {
        const op = {action: o.action, documentName: o.documentName, ...markOwn(o.options)};
        if ( o.parent ) op.parent = o.parent;
        if ( o.action === "create" ) op.data = o.data;
        else if ( o.action === "update" ) op.updates = o.updates;
        else op.ids = o.ids;
        return op;
      }));
      return;
    }
    await sequential(operations);
  }
  finally {
    busy--;
  }
}

/**
 * Apply operations one after another and roll back on failure.
 * @param {Operation[]} operations
 * @returns {Promise<void>}
 */
async function sequential(operations) {
  const undo = [];
  try {
    for ( const o of operations ) {
      const cls = CONFIG[o.documentName].documentClass;
      const context = markOwn(o.options);
      if ( o.parent ) context.parent = o.parent;
      if ( o.action === "create" ) {
        const created = await cls.createDocuments(o.data, context);
        undo.push(() => cls.deleteDocuments(created.map(d => d.id), {...markOwn(), parent: o.parent}));
      }
      else if ( o.action === "update" ) {
        const collection = o.parent ? o.parent.getEmbeddedCollection(o.documentName) : game.collections.get(o.documentName);
        const before = o.updates.map(u => {
          const doc = collection.get(u._id);
          const flat = foundry.utils.flattenObject(foundry.utils.deepClone(u));
          const prior = {_id: u._id};
          for ( const key of Object.keys(flat) ) if ( key !== "_id" ) prior[key] = foundry.utils.getProperty(doc?._source ?? {}, key);
          return prior;
        });
        await cls.updateDocuments(o.updates, context);
        undo.push(() => cls.updateDocuments(before, {...markOwn(), parent: o.parent}));
      }
      else {
        const collection = o.parent.getEmbeddedCollection(o.documentName);
        const data = o.ids.map(id => collection.get(id)?.toObject()).filter(Boolean);
        await cls.deleteDocuments(o.ids, context);
        undo.push(() => cls.createDocuments(data, {...markOwn(), parent: o.parent, keepId: true}));
      }
    }
  } catch(err) {
    for ( const step of undo.reverse() ) {
      try {
        await step();
      } catch(rollbackError) {
        console.error("sephrals-loot-ledger | Rollback failed", rollbackError);
      }
    }
    throw err;
  }
}

/**
 * Merge the plain actor updates of a list of operations into one operation (at the place of the first), so adapters
 * with coins on the actor keep one actor update, and leave every other operation as it is.
 * @param {Operation[]} operations
 * @returns {Operation[]}
 */
export function mergeActorUpdates(operations) {
  const out = [];
  let merged = null;
  for ( const o of operations ) {
    if ( (o.action === "update") && (o.documentName === "Actor") && !o.parent && !o.options ) {
      if ( merged ) merged.updates.push(...o.updates);
      else {
        merged = {...o, updates: [...o.updates]};
        out.push(merged);
      }
    }
    else out.push(o);
  }
  return out;
}

/**
 * Apply coin operations to one actor outside a batch (an Item Pile's actor, which may be a token's own actor).
 * @param {Actor} actor
 * @param {Operation[]} operations
 * @returns {Promise<void>}
 */
export async function applyToActor(actor, operations) {
  for ( const o of operations ) {
    if ( (o.action === "update") && (o.documentName === "Actor") && !o.parent ) {
      for ( const {_id, ...update} of o.updates ) await actor.update(update);
    }
    else await applyOperations([o]);
  }
}
