// Passive items. OWNER: weapons & items agent (placeholder for now).
// def: { id, name, icon, rarity: 'common'|'rare'|'epic'|'legendary', desc, mods: {stat: v},
//        max: stack limit, tags, init(player, count) / hooks }
export const ITEM_DEFS = {};
export function registerItem(def) { ITEM_DEFS[def.id] = { rarity: 'common', max: 5, mods: {}, tags: [], ...def }; return ITEM_DEFS[def.id]; }
registerItem({ id: 'muscle', name: 'Muscle Fiber', icon: '💪', desc: 'Hit harder.', mods: { might: 0.1 } });
registerItem({ id: 'scales', name: 'Scales', icon: '🛡', desc: 'Take less damage.', mods: { armor: 3 } });
