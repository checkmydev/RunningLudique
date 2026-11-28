// Atlas de textures : rangement de rectangles en étagères sur des pages carrées (calcul pur).

/**
 * Range les rectangles { l, h } (px, marge comprise) sur des pages `taille` × `taille`.
 * Rend, dans l'ordre d'entrée, { page, x, y } ; les rectangles trop grands sont réduits par l'appelant.
 */
export function rangerEtageres(rects, taille) {
  const ordre = rects.map((r, i) => i).sort((a, b) => rects[b].h - rects[a].h || rects[b].l - rects[a].l);
  const places = new Array(rects.length);
  const pages = [];
  const nouvellePage = () => {
    const p = { etageres: [], yLibre: 0 };
    pages.push(p);
    return p;
  };
  for (const i of ordre) {
    const { l, h } = rects[i];
    if (l > taille || h > taille) throw new Error(`rectangle ${l}×${h} plus grand que la page ${taille}`);
    let place = null;
    for (let p = 0; p < pages.length && !place; p++) {
      for (const e of pages[p].etageres) {
        if (h <= e.h && e.xLibre + l <= taille) {
          place = { page: p, x: e.xLibre, y: e.y };
          e.xLibre += l;
          break;
        }
      }
      if (!place && pages[p].yLibre + h <= taille) {
        const e = { y: pages[p].yLibre, h, xLibre: l };
        pages[p].etageres.push(e);
        pages[p].yLibre += h;
        place = { page: p, x: 0, y: e.y };
      }
    }
    if (!place) {
      const p = nouvellePage();
      p.etageres.push({ y: 0, h, xLibre: l });
      p.yLibre = h;
      place = { page: pages.length - 1, x: 0, y: 0 };
    }
    places[i] = place;
  }
  return { places, pages: pages.length, hauteurs: pages.map((p) => p.yLibre) };
}
