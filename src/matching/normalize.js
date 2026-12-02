// Normalización de direcciones y similitud entre ellas.

const ABBREVIATIONS = Object.freeze({
  av: 'avenida',
  blvd: 'bulevar',
  col: 'colonia',
  carr: 'carretera',
});

// Minúsculas, sin acentos ni puntuación, abreviaturas expandidas,
// sin "no." ni "#", y espacios colapsados.
export function normalizeAddress(text) {
  if (typeof text !== 'string') return '';
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\bno\.\s*/g, ' ')
    .replace(/#/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => ABBREVIATIONS[token] ?? token)
    .join(' ');
}

function tokenSet(text) {
  const normalized = normalizeAddress(text);
  return new Set(normalized ? normalized.split(' ') : []);
}

// Similitud de Jaccard entre los tokens de dos direcciones: de 0 a 1.
export function addressSimilarity(a, b) {
  const tokensA = tokenSet(a);
  const tokensB = tokenSet(b);
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return intersection / union;
}
