// Lecture minimale de shapefiles MultiPatch (type 31) et de leurs tables .dbf (UrbIS 3D).
// Les fichiers téléchargés sont des données non fiables : on borne toutes les lectures.

/** Lit l'en-tête et les champs d'une table dBASE III ; renvoie un lecteur d'enregistrements par index. */
export function lireDbf(buf) {
  if (buf.length < 32) throw new Error('dbf trop court');
  const nRec = buf.readUInt32LE(4);
  const tailleEntete = buf.readUInt16LE(8);
  const tailleRec = buf.readUInt16LE(10);
  const champs = [];
  let decal = 1;
  for (let o = 32; o + 32 <= tailleEntete && buf[o] !== 0x0d; o += 32) {
    const nom = buf.toString('latin1', o, o + 11).replace(/\0.*$/s, '');
    const longueur = buf[o + 16];
    champs.push({ nom, type: String.fromCharCode(buf[o + 11]), decal, longueur });
    decal += longueur;
  }
  const lire = (i) => {
    if (i < 0 || i >= nRec) throw new Error(`enregistrement dbf ${i} hors limites`);
    const base = tailleEntete + i * tailleRec;
    if (base + tailleRec > buf.length) throw new Error('dbf tronqué');
    const rec = {};
    for (const c of champs) {
      const brut = buf.toString('utf8', base + c.decal, base + c.decal + c.longueur).trim();
      rec[c.nom] = c.type === 'N' || c.type === 'F' ? (brut === '' ? null : Number(brut)) : brut;
    }
    return rec;
  };
  return { nRec, champs, lire };
}

/** Types de parties d'un MultiPatch. */
export const PARTIE = { TRIANGLE_STRIP: 0, TRIANGLE_FAN: 1, OUTER_RING: 2, INNER_RING: 3, FIRST_RING: 4, RING: 5, TRIANGLES: 6 };

/**
 * Parcourt les enregistrements d'un .shp MultiPatch. `filtre(boite)` (boîte [xmin, ymin, xmax, ymax])
 * permet d'ignorer vite ce qui est hors zone. Rend { index, boite, parties: [{ type, points: [[x,y,z]…] }] }.
 */
export function* lireMultiPatch(buf, filtre = () => true) {
  if (buf.length < 100 || buf.readInt32BE(0) !== 9994) throw new Error('pas un shapefile');
  const typeFichier = buf.readInt32LE(32);
  if (typeFichier !== 31) throw new Error(`type de shapefile ${typeFichier} inattendu (31 = MultiPatch)`);
  let o = 100;
  let index = 0;
  while (o + 8 <= buf.length) {
    const longueurOctets = buf.readInt32BE(o + 4) * 2;
    const debut = o + 8;
    const fin = debut + longueurOctets;
    if (fin > buf.length) throw new Error('shapefile tronqué');
    o = fin;
    const i = index++;
    if (longueurOctets < 4 || buf.readInt32LE(debut) !== 31) continue; // forme nulle
    const boite = [0, 1, 2, 3].map((k) => buf.readDoubleLE(debut + 4 + 8 * k));
    if (!filtre(boite)) continue;
    const nParties = buf.readInt32LE(debut + 36);
    const nPoints = buf.readInt32LE(debut + 40);
    if (nParties < 0 || nPoints < 0 || nParties > 1e5 || nPoints > 1e6) throw new Error('enregistrement incohérent');
    const pParties = debut + 44;
    const pTypes = pParties + 4 * nParties;
    const pXY = pTypes + 4 * nParties;
    const pZ = pXY + 16 * nPoints + 16;
    if (pZ + 8 * nPoints > fin) throw new Error('enregistrement MultiPatch tronqué');
    const parties = [];
    for (let k = 0; k < nParties; k++) {
      const a = buf.readInt32LE(pParties + 4 * k);
      const b = k + 1 < nParties ? buf.readInt32LE(pParties + 4 * (k + 1)) : nPoints;
      if (a < 0 || b > nPoints || b < a) throw new Error('parties incohérentes');
      const points = [];
      for (let p = a; p < b; p++) {
        points.push([buf.readDoubleLE(pXY + 16 * p), buf.readDoubleLE(pXY + 16 * p + 8), buf.readDoubleLE(pZ + 8 * p)]);
      }
      parties.push({ type: buf.readInt32LE(pTypes + 4 * k), points });
    }
    yield { index: i, boite, parties };
  }
}
