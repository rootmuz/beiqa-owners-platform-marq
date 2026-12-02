// Comparación de un inmueble nuevo contra uno existente del catálogo (D-010).
// Cada señal devuelve puntos y una razón legible para el asesor.

import { MATCHING_CONFIG as C, DECISIONS } from './config.js';
import { normalizeAddress, addressSimilarity } from './normalize.js';
import { distanceMeters } from './geo.js';

// Margen para comparar porcentajes sin errores de punto flotante.
const EPSILON = 1e-9;

const isPresent = (value) => typeof value === 'string' && value.trim() !== '';
const isPositiveNumber = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const hasCoordinates = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng);
const percent = (ratio) => `${Math.round(ratio * 100)} %`;

// Diferencia relativa respecto al valor mayor.
const relativeDiff = (a, b) => Math.abs(a - b) / Math.max(a, b);

// "Local 3", "local-3" y "LOCAL 3" se consideran el mismo identificador.
const normalizeUnitId = (value) =>
  isPresent(value) ? value.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '') : '';

const normalizeRfc = (value) => (isPresent(value) ? value.toUpperCase().replace(/[^A-Z0-9&Ñ]/g, '') : '');
const phoneDigits = (value) => {
  const digits = isPresent(value) ? value.replace(/\D/g, '') : '';
  return digits.length >= C.owner.phoneDigits ? digits.slice(-C.owner.phoneDigits) : '';
};
const emailDomain = (value) => {
  if (!isPresent(value) || !value.includes('@')) return '';
  return value.trim().toLowerCase().split('@').pop();
};

function decide(score) {
  if (score >= C.thresholds.probableDuplicate) return DECISIONS.PROBABLE_DUPLICATE;
  if (score >= C.thresholds.review) return DECISIONS.REVIEW;
  return DECISIONS.NEW;
}

function scoreLocation(a, b) {
  if (!hasCoordinates(a) || !hasCoordinates(b)) {
    return {
      distance: null,
      reason: { signal: 'location', points: 0, text: 'Sin coordenadas para comparar la ubicación' },
    };
  }
  const distance = distanceMeters(a, b);
  const meters = Math.round(distance);
  const approximate = a.locationPrecision === 'approximate' || b.locationPrecision === 'approximate';

  let points = 0;
  if (distance <= C.location.near.maxMeters) points = C.location.near.points;
  else if (distance <= C.location.mid.maxMeters) points = C.location.mid.points;

  let text = points > 0 ? `Ubicación cercana: a ${meters} m` : `Ubicación lejana: a ${meters} m`;
  if (approximate && points > C.location.approximateMaxPoints) {
    points = C.location.approximateMaxPoints;
    text += ` (ubicación aproximada: suma como máximo ${points} puntos)`;
  }
  return { distance, reason: { signal: 'location', points, text } };
}

function scoreAddress(a, b) {
  if (!isPresent(a.address) || !isPresent(b.address)) {
    return { signal: 'address', points: 0, text: 'Falta la dirección en uno de los inmuebles' };
  }
  if (normalizeAddress(a.address) === normalizeAddress(b.address)) {
    return { signal: 'address', points: C.address.exactPoints, text: 'Misma dirección (ya normalizada)' };
  }
  const similarity = addressSimilarity(a.address, b.address);
  if (similarity >= C.address.minSimilarity) {
    return {
      signal: 'address',
      points: C.address.similarPoints,
      text: `Dirección parecida (similitud ${percent(similarity)})`,
    };
  }
  return { signal: 'address', points: 0, text: `Dirección distinta (similitud ${percent(similarity)})` };
}

function scoreArea(a, b) {
  if (!isPositiveNumber(a.areaM2) || !isPositiveNumber(b.areaM2)) {
    return { signal: 'area', points: 0, text: 'Falta la superficie en uno de los inmuebles' };
  }
  const diff = relativeDiff(a.areaM2, b.areaM2);
  const detail = `${a.areaM2} m² vs ${b.areaM2} m², diferencia ${percent(diff)}`;
  if (diff <= C.area.close.maxDiff + EPSILON) {
    return { signal: 'area', points: C.area.close.points, text: `Superficie casi igual (${detail})` };
  }
  if (diff <= C.area.near.maxDiff + EPSILON) {
    return { signal: 'area', points: C.area.near.points, text: `Superficie parecida (${detail})` };
  }
  return { signal: 'area', points: 0, text: `Superficie distinta (${detail})` };
}

function scoreOwner(a, b) {
  const ownerA = a.owner ?? {};
  const ownerB = b.owner ?? {};
  const matches = [];

  const rfcA = normalizeRfc(ownerA.rfc);
  if (rfcA && rfcA === normalizeRfc(ownerB.rfc)) matches.push('mismo RFC');

  const phoneA = phoneDigits(ownerA.phone);
  if (phoneA && phoneA === phoneDigits(ownerB.phone)) matches.push('mismo teléfono');

  const domainA = emailDomain(ownerA.email);
  if (domainA && domainA === emailDomain(ownerB.email) && !C.owner.publicEmailDomains.includes(domainA)) {
    matches.push(`mismo dominio de correo (${domainA})`);
  }

  if (matches.length === 0) {
    return { signal: 'owner', points: 0, text: 'Sin datos del owner en común' };
  }
  return { signal: 'owner', points: C.owner.points, text: `Mismo owner: ${matches.join(', ')}` };
}

function scoreUnit(a, b) {
  const unitA = normalizeUnitId(a.unitId);
  const unitB = normalizeUnitId(b.unitId);
  if (unitA && unitB) {
    // Si fueran distintos, el filtro ya habría descartado la comparación.
    return { signal: 'unit', points: C.unit.samePoints, text: `Mismo identificador de unidad (${a.unitId})` };
  }
  if (unitA || unitB) {
    return { signal: 'unit', points: 0, text: 'Solo uno de los inmuebles tiene identificador de unidad' };
  }
  return { signal: 'unit', points: 0, text: 'Ninguno tiene identificador de unidad' };
}

function scorePrice(a, b) {
  if (!isPositiveNumber(a.priceMonthly) || !isPositiveNumber(b.priceMonthly)) {
    return { signal: 'price', points: 0, text: 'Falta el precio en uno de los inmuebles' };
  }
  if (!isPresent(a.currency) || !isPresent(b.currency) || a.currency.toUpperCase() !== b.currency.toUpperCase()) {
    return {
      signal: 'price',
      points: 0,
      text: `Precio no comparable: monedas distintas (${a.currency ?? '?'} vs ${b.currency ?? '?'})`,
    };
  }
  const diff = relativeDiff(a.priceMonthly, b.priceMonthly);
  if (diff <= C.price.maxDiff + EPSILON) {
    return { signal: 'price', points: C.price.points, text: `Precio parecido (diferencia ${percent(diff)})` };
  }
  return { signal: 'price', points: 0, text: `Precio distinto (diferencia ${percent(diff)})` };
}

export function compareProperties(candidate, existing) {
  // Filtro 1: tipo distinto.
  if (isPresent(candidate.type) && isPresent(existing.type) && candidate.type !== existing.type) {
    return {
      score: 0,
      decision: DECISIONS.DISTINCT,
      reasons: [
        { signal: 'type', points: 0, text: `Tipo de inmueble distinto (${candidate.type} vs ${existing.type})` },
      ],
    };
  }

  // Filtro 2: ambos tienen identificador de unidad y son distintos.
  const unitA = normalizeUnitId(candidate.unitId);
  const unitB = normalizeUnitId(existing.unitId);
  if (unitA && unitB && unitA !== unitB) {
    return {
      score: 0,
      decision: DECISIONS.DISTINCT,
      reasons: [
        {
          signal: 'unit',
          points: 0,
          text: `Otra unidad del mismo conjunto (${candidate.unitId} vs ${existing.unitId})`,
        },
      ],
    };
  }

  const location = scoreLocation(candidate, existing);
  const reasons = [
    location.reason,
    scoreAddress(candidate, existing),
    scoreArea(candidate, existing),
    scoreOwner(candidate, existing),
    scoreUnit(candidate, existing),
    scorePrice(candidate, existing),
  ];

  const score = reasons.reduce((total, reason) => total + reason.points, 0);
  let decision = decide(score);

  // Regla extra: misma ubicación y solo uno tiene identificador de unidad → mínimo "review".
  const onlyOneHasUnitId = Boolean(unitA) !== Boolean(unitB);
  if (
    decision === DECISIONS.NEW &&
    onlyOneHasUnitId &&
    location.distance !== null &&
    location.distance <= C.unit.missingIdReviewMaxMeters
  ) {
    decision = DECISIONS.REVIEW;
    reasons.push({
      signal: 'unit',
      points: 0,
      text: 'Misma ubicación sin identificador de unidad: requiere revisión humana',
    });
  }

  return { score, decision, reasons };
}
