// Punto de entrada de las reglas de coincidencia.

import { compareProperties } from './score.js';

export { MATCHING_CONFIG, DECISIONS } from './config.js';
export { normalizeAddress, addressSimilarity } from './normalize.js';
export { distanceMeters } from './geo.js';
export { compareProperties };

// Compara un inmueble nuevo contra el catálogo y devuelve las comparaciones
// con score > 0, ordenadas de mayor a menor.
export function findMatches(candidate, catalog) {
  return catalog
    .map((property) => ({ property, ...compareProperties(candidate, property) }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score);
}
