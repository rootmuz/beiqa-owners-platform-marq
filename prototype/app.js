// Lógica del prototipo: usa las reglas reales de src/matching, sin copiarlas.

import {
  findMatches,
  compareProperties,
  distanceMeters,
  DECISIONS,
  MATCHING_CONFIG,
} from '../src/matching/index.js';
import { CATALOG, EXAMPLES } from './data.js';

// ---------- Textos de la interfaz ----------

const TYPE_LABELS = {
  office: 'Oficina',
  warehouse: 'Bodega',
  retail: 'Local comercial',
  apartment: 'Departamento',
  house: 'Casa',
};

const DECISION_LABELS = {
  [DECISIONS.PROBABLE_DUPLICATE]: 'Duplicado probable',
  [DECISIONS.REVIEW]: 'Revisión',
  [DECISIONS.NEW]: 'Nuevo',
  [DECISIONS.DISTINCT]: 'Distinto',
};

const SIGNAL_LABELS = {
  type: 'Tipo',
  location: 'Ubicación',
  address: 'Dirección',
  area: 'Superficie',
  owner: 'Owner',
  unit: 'Unidad',
  price: 'Precio',
};

const STATUS_LABELS = {
  pending: 'Pendiente',
  'confirmed-duplicate': 'Marcado como duplicado',
  'confirmed-distinct': 'Marcado como distinto',
};

// ---------- Evaluación de un caso ----------

// Decisiones que generan aviso al owner.
const NEEDS_NOTICE = [DECISIONS.PROBABLE_DUPLICATE, DECISIONS.REVIEW];

const hasCoordinates = (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng);

// Otra unidad del mismo edificio: las reglas la descartan por unidad distinta y está cerca.
// El radio sale de la configuración de las reglas; no se define uno nuevo aquí.
function isOtherUnitNearby(candidate, comparison) {
  if (comparison.decision !== DECISIONS.DISTINCT) return false;
  if (comparison.reasons[0]?.signal !== 'unit') return false;
  if (!hasCoordinates(candidate) || !hasCoordinates(comparison.property)) return false;
  return distanceMeters(candidate, comparison.property) <= MATCHING_CONFIG.location.near.maxMeters;
}

// Decisión del caso completo: gana la más fuerte entre todas las comparaciones.
function evaluateCandidate(candidate) {
  const matches = findMatches(candidate, CATALOG);
  const otherUnits = CATALOG.map((property) => ({ property, ...compareProperties(candidate, property) })).filter(
    (comparison) => isOtherUnitNearby(candidate, comparison),
  );

  const flagged = matches.filter((m) => NEEDS_NOTICE.includes(m.decision));
  const byDecision = (decision) => matches.find((m) => m.decision === decision);
  const deciding = byDecision(DECISIONS.PROBABLE_DUPLICATE) ?? byDecision(DECISIONS.REVIEW);

  let decision = DECISIONS.NEW;
  if (deciding) decision = deciding.decision;
  else if (otherUnits.length > 0) decision = DECISIONS.DISTINCT;

  const score = deciding?.score ?? matches[0]?.score ?? 0;
  return { decision, score, flagged, comparisons: [...matches, ...otherUnits] };
}

// ---------- Estado en memoria (sin localStorage) ----------

const state = {
  pendingCase: null, // caso esperando respuesta del owner
  lastResult: null, // mensaje final mostrado al owner
  queue: [], // casos enviados al revisor
  nextId: 1,
};

// ---------- Utilidades de DOM ----------

// Crea un elemento; el texto siempre va con textContent para no inyectar HTML.
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) {
    if (child == null) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const badge = (decision) => el('span', { class: `badge ${decision}`, text: DECISION_LABELS[decision] });

const formatArea = (value) => (Number.isFinite(value) ? `${value.toLocaleString('es-MX')} m²` : 'Superficie sin dato');

// Dirección resumida para el owner: calle sin número ni unidad, más la colonia.
function summarizeAddress(property) {
  const street = (property.address ?? '')
    .replace(/\b(no\.?\s*)?#?\s*\d+[a-z]?\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return [street, property.neighborhood].filter(Boolean).join(', ') || 'Ubicación cercana';
}

// Ícono genérico de inmueble (el mismo para todos).
function propertyIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML =
    '<rect x="1" y="1" width="46" height="46" rx="8" fill="currentColor" opacity=".08"/>' +
    '<path d="M12 36V22l12-9 12 9v14H28v-8h-8v8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>';
  return svg;
}

// ---------- Pestañas ----------

const TABS = ['register', 'notice', 'review'];

function showView(name) {
  for (const tab of TABS) {
    const selected = tab === name;
    document.getElementById(`tab-${tab}`).setAttribute('aria-selected', String(selected));
    document.getElementById(`view-${tab}`).hidden = !selected;
  }
}

for (const tab of TABS) {
  document.getElementById(`tab-${tab}`).addEventListener('click', () => showView(tab));
}

// ---------- Vista 1: alta ----------

const form = document.getElementById('register-form');

const textValue = (name) => form.elements[name].value.trim();
const numberValue = (name) => {
  const raw = form.elements[name].value.trim();
  return raw === '' ? undefined : Number(raw);
};

function readForm() {
  return {
    type: textValue('type'),
    address: textValue('address'),
    neighborhood: textValue('neighborhood'),
    unitId: textValue('unitId'),
    lat: numberValue('lat'),
    lng: numberValue('lng'),
    locationPrecision: textValue('locationPrecision'),
    areaM2: numberValue('areaM2'),
    priceMonthly: numberValue('priceMonthly'),
    currency: textValue('currency'),
    owner: { rfc: textValue('rfc'), phone: textValue('phone'), email: textValue('email') },
  };
}

function fillForm(property) {
  const values = { ...property, ...property.owner };
  for (const name of Object.keys(values)) {
    const field = form.elements[name];
    if (field && !(field instanceof RadioNodeList)) field.value = values[name] ?? '';
  }
}

const examples = document.getElementById('examples');
for (const example of EXAMPLES) {
  examples.append(
    el('button', {
      type: 'button',
      class: 'btn small',
      'data-example': example.key,
      text: example.label,
      onclick: () => fillForm(example.property),
    }),
  );
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const candidate = readForm();
  if (!candidate.address) {
    form.elements.address.focus();
    return;
  }
  const evaluation = evaluateCandidate(candidate);
  const newCase = { id: state.nextId++, candidate, ...evaluation, ownerAnswer: null, status: 'pending' };

  if (evaluation.flagged.length > 0) {
    // Hay coincidencias: el owner debe responder antes de enviar el caso.
    state.pendingCase = newCase;
    state.lastResult = null;
  } else {
    // Sin coincidencias: se confirma el alta como nuevo y el caso va a la cola.
    newCase.ownerAnswer = { kind: 'none' };
    submitCase(newCase);
    state.lastResult = { kind: 'created' };
  }
  renderNotice();
  showView('notice');
});

// ---------- Vista 2: aviso al owner ----------

function submitCase(newCase) {
  state.queue.unshift(newCase);
  state.pendingCase = null;
  renderQueue();
}

function answer(kind, propertyId) {
  const newCase = state.pendingCase;
  if (!newCase) return;
  newCase.ownerAnswer = { kind, propertyId };
  submitCase(newCase);
  state.lastResult = { kind };
  renderNotice();
}

function renderNotice() {
  const body = document.getElementById('notice-body');
  body.replaceChildren();

  if (state.pendingCase) {
    const { flagged } = state.pendingCase;
    const card = el('div', { class: 'card notice warn' }, [
      el('h3', {
        text:
          flagged.length === 1
            ? 'Encontramos un inmueble parecido ya registrado'
            : `Encontramos ${flagged.length} inmuebles parecidos ya registrados`,
      }),
      el('p', { class: 'muted', text: 'Si alguno es tuyo, avísanos para no publicarlo dos veces.' }),
    ]);
    for (const match of flagged) {
      const p = match.property;
      card.append(
        el('div', { class: 'match' }, [
          propertyIcon(),
          el('div', { class: 'info' }, [
            el('strong', { text: TYPE_LABELS[p.type] ?? 'Inmueble' }),
            el('p', { text: summarizeAddress(p) }),
            el('p', { text: formatArea(p.areaM2) }),
          ]),
          el('button', {
            type: 'button',
            class: 'btn primary',
            text: 'Sí, es este',
            onclick: () => answer('same', p.id),
          }),
        ]),
      );
    }
    card.append(
      el('div', { class: 'actions' }, [
        el('button', { type: 'button', class: 'btn', text: 'No, es otro', onclick: () => answer('different') }),
      ]),
    );
    body.append(card);
    return;
  }

  if (state.lastResult) {
    const messages = {
      created: ['Inmueble registrado como nuevo', 'No encontramos inmuebles parecidos. Tu alta quedó confirmada.'],
      same: ['Gracias por confirmarlo', 'Un asesor revisará el caso y unirá la información con el inmueble existente.'],
      different: ['Gracias, lo registramos', 'Un asesor revisará el caso para confirmar que es un inmueble distinto.'],
    };
    const [title, text] = messages[state.lastResult.kind];
    body.append(
      el('div', { class: 'card notice ok' }, [
        el('h3', { text: title }),
        el('p', { class: 'muted', text }),
        el('div', { class: 'actions' }, [
          el('button', { type: 'button', class: 'btn', text: 'Registrar otro inmueble', onclick: () => showView('register') }),
        ]),
      ]),
    );
    return;
  }

  body.append(el('div', { class: 'card empty', text: 'Primero registra un inmueble en la vista "Alta de inmueble".' }));
}

// ---------- Vista 3: revisor interno ----------

function describeOwnerAnswer(ownerAnswer) {
  if (ownerAnswer.kind === 'same') return `Dijo que es ${ownerAnswer.propertyId}`;
  if (ownerAnswer.kind === 'different') return 'Dijo que es otro inmueble';
  return 'Sin aviso: alta directa';
}

function reasonsTable(reasons) {
  return el('table', {}, [
    el('thead', {}, el('tr', {}, [
      el('th', { text: 'Señal' }),
      el('th', { class: 'points', text: 'Puntos' }),
      el('th', { text: 'Razón' }),
    ])),
    el(
      'tbody',
      {},
      reasons.map((reason) =>
        el('tr', {}, [
          el('td', { class: 'signal', text: SIGNAL_LABELS[reason.signal] ?? reason.signal }),
          el('td', { class: 'points', text: reason.points }),
          el('td', { text: reason.text }),
        ]),
      ),
    ),
  ]);
}

function setStatus(caseId, status) {
  const found = state.queue.find((c) => c.id === caseId);
  if (found) found.status = status;
  renderQueue();
}

function renderCase(item) {
  const c = item.candidate;
  const comparisons =
    item.comparisons.length > 0
      ? item.comparisons.map((m) =>
          el('div', { class: 'comparison' }, [
            el('h4', {}, [
              `${m.property.id} · ${TYPE_LABELS[m.property.type] ?? m.property.type} · ${m.property.address}`,
              m.property.unitId ? ` (${m.property.unitId})` : null,
              el('span', { class: 'muted', text: `score ${m.score}` }),
              badge(m.decision),
            ]),
            reasonsTable(m.reasons),
          ]),
        )
      : [el('p', { class: 'muted', text: 'Sin coincidencias en el catálogo.' })];

  return el('article', { class: 'card', 'data-case': item.id }, [
    el('div', { class: 'case-head' }, [
      el('h3', {
        text: `Caso #${item.id} · ${TYPE_LABELS[c.type] ?? c.type} · ${c.address}${c.unitId ? ` (${c.unitId})` : ''}`,
      }),
      el('span', { class: `badge ${item.status}`, text: STATUS_LABELS[item.status] }),
    ]),
    el('ul', { class: 'meta' }, [
      el('li', {}, ['Score: ', el('strong', { class: 'case-score', text: item.score })]),
      el('li', {}, ['Decisión: ', badge(item.decision)]),
      el('li', {}, ['Respuesta del owner: ', el('strong', { text: describeOwnerAnswer(item.ownerAnswer) })]),
    ]),
    ...comparisons,
    el('div', { class: 'actions' }, [
      el('button', {
        type: 'button',
        class: 'btn small',
        text: 'Es duplicado',
        onclick: () => setStatus(item.id, 'confirmed-duplicate'),
      }),
      el('button', {
        type: 'button',
        class: 'btn small',
        text: 'Es distinto',
        onclick: () => setStatus(item.id, 'confirmed-distinct'),
      }),
    ]),
  ]);
}

function renderQueue() {
  document.getElementById('queue-count').textContent = String(state.queue.length);
  const queue = document.getElementById('queue');
  queue.replaceChildren(
    ...(state.queue.length > 0
      ? state.queue.map(renderCase)
      : [el('div', { class: 'card empty', text: 'Todavía no hay casos. Registra un inmueble para verlo aquí.' })]),
  );
}

renderNotice();
renderQueue();
