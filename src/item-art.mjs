// Fixed public asset origin. Resource fields are identifiers, never URLs.
export const DRAW_ASSET_ROOT = "https://web.sanguosha.com/10/pc/";

export function createItemArt(skins, classical) {
  const path = (dir, resource) =>
    /^[a-z0-9_-]{1,80}$/i.test(String(resource ?? ""))
      ? "res/assets/runtime/" + dir + "/" + resource + ".png"
      : "";
  return r => {
    const type = Number(r?.ItemType) || 0;
    const skin = type === 5 ? skins.get(Number(r.SkinID)) :
      type === 4 || type === 235 ? classical.get(Number(r.GeneralID)) : null;
    const icon = skin ? path("general/head", skin.Resource) :
      type === 6 ? path("dress/static/head", r.Resource) :
      [4, 5, 235, 45, 157].includes(type) ? "" : path("item/80x80", r?.Resource);
    return { type, icon, preview: skin ? path("general/big/static", skin.Resource) : "" };
  };
}

export function buildItemArt(tables, items) {
  const skins = new Map(), classical = new Map();
  const rows = tables["GeneralSkinInfoConfig.sgs"]?.SkinConf;
  for (const skin of Array.isArray(rows) ? rows : []) {
    if (!skin?.SkinID) continue;
    skins.set(Number(skin.SkinID), skin);
    if (Number(skin.SkinGradeType) === 1 && Array.isArray(skin.RelationGeneralID))
      for (const id of skin.RelationGeneralID)
        if (!classical.has(Number(id))) classical.set(Number(id), skin);
  }
  const resolve = createItemArt(skins, classical), artwork = {};
  for (const [id, row] of items) artwork[id] = resolve(row);
  return artwork;
}
