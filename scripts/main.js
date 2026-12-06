/* Ki Ring — +1 к максимуму Ки, пока кольцо надето.
 * Работает с классовой особенностью "Ki" (identifier ki / monks-focus) в dnd5e 5.x.
 */

const MODULE_ID = "ki-ring";
const RING_FLAG = "isKiRing";
const BASE_FLAG = "kiBaseMax";
const BONUS = 1;
const RING_NAME = "Кольцо Ци";

const busy = new Set();

function log(...args) {
  console.log(`${MODULE_ID} |`, ...args);
}

function isKiFeature(item) {
  if (!item || item.type !== "feat") return false;
  const type = item.system?.type?.value;
  if (type && type !== "class") return false;
  const identifier = String(item.system?.identifier ?? "").toLowerCase();
  const name = String(item.name ?? "").trim().toLowerCase();
  return identifier === "ki" || identifier === "monks-focus" || name === "ki" || name === "ци";
}

function findKi(actor) {
  return actor?.items?.find(isKiFeature) ?? null;
}

function findRing(actor) {
  return actor?.items?.find(i => i.getFlag(MODULE_ID, RING_FLAG) === true) ?? null;
}

function isEquipped(item) {
  return item?.system?.equipped === true;
}

async function syncActor(actor) {
  if (!game.user.isGM) return;
  if (!actor || busy.has(actor.id)) return;

  const ki = findKi(actor);
  if (!ki) return;

  const ring = findRing(actor);
  const active = !!ring && isEquipped(ring);
  const stored = ki.getFlag(MODULE_ID, BASE_FLAG);
  const hasBase = stored !== undefined && stored !== null;

  if (active === hasBase) return;

  busy.add(actor.id);
  try {
    if (active) {
      const original = ki.system?.uses?.max;
      if (original === undefined || original === null || String(original).trim() === "") return;
      await ki.update({
        "system.uses.max": `(${original}) + ${BONUS}`,
        [`flags.${MODULE_ID}.${BASE_FLAG}`]: String(original)
      });
      log("apply", actor.name, String(original));
    } else {
      await ki.update({ "system.uses.max": String(stored) });
      await ki.unsetFlag(MODULE_ID, BASE_FLAG);
      log("restore", actor.name, String(stored));
    }
  } catch (err) {
    console.error(`${MODULE_ID} |`, err);
  } finally {
    busy.delete(actor.id);
  }
}

function ringData() {
  return {
    name: RING_NAME,
    type: "equipment",
    img: "icons/equipment/finger/ring-cabochon-silver-gold-red.webp",
    system: {
      description: {
        value: "<p>Пока это кольцо надето, максимум ваших Ки увеличивается на 1.</p><p><em>Работает с классовой особенностью «Ki».</em></p>",
        chat: ""
      },
      source: { custom: "", book: "", page: "", license: "", rules: "2014" },
      quantity: 1,
      weight: { value: 0, units: "lb" },
      price: { value: 80, denomination: "gp" },
      attunement: "",
      equipped: false,
      rarity: "uncommon",
      identified: true,
      cover: null,
      crewed: false,
      uses: { max: "", spent: 0, recovery: [] },
      armor: { value: 0, dex: 0, magicalBonus: null },
      hp: { value: 0, max: 0, dt: null, conditions: "" },
      speed: { value: null, conditions: "" },
      strength: null,
      proficient: null,
      type: { value: "ring", baseItem: "" },
      unidentified: { description: "" },
      container: null,
      properties: ["mgc"],
      activities: {},
      attuned: false,
      identifier: "ring-of-focus"
    },
    flags: { [MODULE_ID]: { [RING_FLAG]: true } }
  };
}

async function renameRings() {
  const targets = [];
  for (const item of game.items) {
    if (item.getFlag(MODULE_ID, RING_FLAG) === true && item.name !== RING_NAME) targets.push(item);
  }
  for (const actor of game.actors) {
    for (const item of actor.items) {
      if (item.getFlag(MODULE_ID, RING_FLAG) === true && item.name !== RING_NAME) targets.push(item);
    }
  }
  for (const item of targets) {
    try {
      await item.update({ name: RING_NAME });
      log("renamed", item.name);
    } catch (err) {
      console.error(`${MODULE_ID} | rename failed`, err);
    }
  }
}

async function seed() {
  if (game.settings.get(MODULE_ID, "seeded")) return;
  try {
    const existing = game.items.find(i => i.getFlag(MODULE_ID, RING_FLAG));
    if (!existing) await Item.create(ringData());
    for (const actor of game.actors) {
      if (!findKi(actor) || findRing(actor)) continue;
      await actor.createEmbeddedDocuments("Item", [ringData()]);
      log("seeded ring on", actor.name);
    }
    await game.settings.set(MODULE_ID, "seeded", true);
  } catch (err) {
    console.error(`${MODULE_ID} | seed failed`, err);
  }
}

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "seeded", {
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });
});

Hooks.once("ready", async () => {
  if (!game.user.isGM) return;
  await renameRings();
  await seed();
  for (const actor of game.actors) await syncActor(actor);
  game.kiRing = { syncActor, ringData, findKi, findRing, renameRings };
  log("ready");
});

Hooks.on("createItem", (item) => {
  if (!game.user.isGM) return;
  if (item.parent?.documentName !== "Actor") return;
  syncActor(item.parent);
});

Hooks.on("deleteItem", (item) => {
  if (!game.user.isGM) return;
  if (item.parent?.documentName !== "Actor") return;
  syncActor(item.parent);
});

Hooks.on("updateItem", (item, changes) => {
  if (!game.user.isGM) return;
  if (item.parent?.documentName !== "Actor") return;
  if (item.getFlag(MODULE_ID, RING_FLAG) !== true) return;
  if (!changes.system || !("equipped" in changes.system)) return;
  syncActor(item.parent);
});
