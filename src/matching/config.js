// Pesos y umbrales de las reglas de coincidencia (D-010).
// Único lugar donde viven: cambiarlos requiere aprobación humana (AGENTS.md).

export const MATCHING_CONFIG = Object.freeze({
  location: Object.freeze({
    near: Object.freeze({ maxMeters: 100, points: 30 }),
    mid: Object.freeze({ maxMeters: 250, points: 15 }),
    // Si alguna ubicación es "approximate", la ubicación suma como máximo esto.
    approximateMaxPoints: 15,
  }),
  address: Object.freeze({
    exactPoints: 20,
    similarPoints: 10,
    minSimilarity: 0.7,
  }),
  area: Object.freeze({
    // Diferencia relativa respecto a la superficie mayor.
    close: Object.freeze({ maxDiff: 0.1, points: 15 }),
    near: Object.freeze({ maxDiff: 0.15, points: 8 }),
  }),
  owner: Object.freeze({
    points: 15,
    // Número nacional en México; quita +52 y prefijos viejos.
    phoneDigits: 10,
    // Dominios de correo públicos: compartirlos no indica el mismo owner.
    publicEmailDomains: Object.freeze([
      'gmail.com',
      'googlemail.com',
      'hotmail.com',
      'hotmail.es',
      'outlook.com',
      'outlook.es',
      'live.com',
      'live.com.mx',
      'msn.com',
      'yahoo.com',
      'yahoo.com.mx',
      'icloud.com',
      'me.com',
      'aol.com',
      'protonmail.com',
      'proton.me',
    ]),
  }),
  unit: Object.freeze({
    samePoints: 15,
    // Regla extra: a esta distancia o menos, si solo uno tiene unitId, mínimo "review".
    missingIdReviewMaxMeters: 100,
  }),
  price: Object.freeze({
    maxDiff: 0.15,
    points: 5,
  }),
  thresholds: Object.freeze({
    probableDuplicate: 85,
    review: 60,
  }),
});

export const DECISIONS = Object.freeze({
  DISTINCT: 'distinct',
  PROBABLE_DUPLICATE: 'probable_duplicate',
  REVIEW: 'review',
  NEW: 'new',
});
