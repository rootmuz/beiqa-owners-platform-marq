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

// Relación de quien registra con el inmueble: no suma puntos, informa la autoridad (D-002, D-007).
const RELATIONSHIP_LABELS = {
  direct_owner: 'Propietario directo',
  manager: 'Administradora o FIBRA',
  broker: 'Broker con mandato',
};

const DOCUMENT_PLACEHOLDERS = {
  direct_owner: 'Escritura o boleta predial',
  manager: 'Contrato de administración',
  broker: 'Carta de mandato y su vigencia',
};

// Términos internos: solo se muestran en la app del asesor.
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
  linked: 'Vinculado al existente',
  'confirmed-distinct': 'Marcado como distinto',
};

const relationshipLabel = (value) => RELATIONSHIP_LABELS[value] ?? 'Sin dato';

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
  role: null, // 'owner' | 'advisor' | null (inicio)
  pendingCase: null, // caso esperando respuesta del owner
  lastResult: null, // mensaje final mostrado al owner
  queue: [], // casos enviados al asesor; se conserva al cambiar de rol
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
    else if (value === true) node.setAttribute(key, '');
    else if (value !== false && value != null) node.setAttribute(key, value);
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

// ---------- Inicio de sesión simulado ----------

const VIEWS = { null: 'view-login', owner: 'view-owner', advisor: 'view-advisor' };

function setRole(role) {
  state.role = role;
  for (const [key, id] of Object.entries(VIEWS)) {
    document.getElementById(id).hidden = key !== String(role);
  }
  if (role === 'owner') showOwnerForm({ reset: true });
  if (role === 'advisor') renderQueue();
  window.scrollTo(0, 0);
}

document.getElementById('login-owner').addEventListener('click', () => setRole('owner'));
document.getElementById('login-advisor').addEventListener('click', () => setRole('advisor'));
for (const button of document.querySelectorAll('[data-logout]')) {
  // Cerrar sesión: el caso sin responder se descarta; la cola del asesor se conserva.
  button.addEventListener('click', () => {
    state.pendingCase = null;
    state.lastResult = null;
    setRole(null);
  });
}

// ---------- Vista owner: alta ----------

const form = document.getElementById('register-form');

const textValue = (name) => form.elements[name].value.trim();
const numberValue = (name) => {
  const raw = form.elements[name].value.trim();
  return raw === '' ? undefined : Number(raw);
};

function readForm() {
  return {
    registeredBy: textValue('registeredBy'),
    authorityDocument: textValue('authorityDocument'),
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

// El placeholder del documento depende de la relación elegida.
function updateDocumentPlaceholder() {
  form.elements.authorityDocument.placeholder =
    DOCUMENT_PLACEHOLDERS[form.elements.registeredBy.value] ?? 'Primero elige tu relación con el inmueble';
}
form.elements.registeredBy.addEventListener('change', updateDocumentPlaceholder);

function fillForm(property) {
  clearErrors();
  const values = { ...property, ...property.owner };
  for (const name of Object.keys(values)) {
    const field = form.elements[name];
    if (field && !(field instanceof RadioNodeList)) field.value = values[name] ?? '';
  }
  updateDocumentPlaceholder();
}

// ---------- Validación en línea ----------

const REQUIRED_FIELDS = {
  address: 'Escribe la dirección del inmueble.',
  registeredBy: 'Elige tu relación con este inmueble.',
  authorityDocument: 'Indica el documento que acredita tu relación.',
};

function setFieldError(name, message) {
  const field = form.elements[name];
  const error = document.getElementById(`error-${name}`);
  field.setAttribute('aria-invalid', String(Boolean(message)));
  error.textContent = message ?? '';
  error.hidden = !message;
}

function clearErrors() {
  for (const name of Object.keys(REQUIRED_FIELDS)) setFieldError(name, null);
}

// Devuelve true si todo está completo; si no, marca cada campo vacío y enfoca el primero.
function validate(candidate) {
  const missing = Object.keys(REQUIRED_FIELDS).filter((name) => !candidate[name]);
  for (const name of Object.keys(REQUIRED_FIELDS)) {
    setFieldError(name, missing.includes(name) ? REQUIRED_FIELDS[name] : null);
  }
  if (missing.length > 0) form.elements[missing[0]].focus();
  return missing.length === 0;
}

// Al corregir un campo, su error desaparece.
for (const name of Object.keys(REQUIRED_FIELDS)) {
  const field = form.elements[name];
  const clearIfFilled = () => {
    if (field.value.trim()) setFieldError(name, null);
  };
  field.addEventListener('input', clearIfFilled);
  field.addEventListener('change', clearIfFilled);
}

form.addEventListener('reset', () => {
  clearErrors();
  // El reset cambia los valores después del evento; se actualiza el placeholder al terminar.
  setTimeout(updateDocumentPlaceholder);
});

// ---------- Barra de demo ----------

const demoBar = document.getElementById('demo-examples');
for (const example of EXAMPLES) {
  demoBar.append(
    el('button', {
      type: 'button',
      class: 'btn small',
      'data-example': example.key,
      text: example.label,
      onclick: () => {
        showOwnerForm();
        fillForm(example.property);
      },
    }),
  );
}

// ---------- Vista owner: flujo alta → aviso ----------

function showOwnerForm({ reset = false } = {}) {
  if (reset) {
    form.reset();
    clearErrors();
    updateDocumentPlaceholder();
  }
  document.getElementById('owner-form-step').hidden = false;
  document.getElementById('owner-notice-step').hidden = true;
}

function showOwnerNotice() {
  document.getElementById('owner-form-step').hidden = true;
  document.getElementById('owner-notice-step').hidden = false;
  renderNotice();
  window.scrollTo(0, 0);
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const candidate = readForm();
  if (!validate(candidate)) return;

  const evaluation = evaluateCandidate(candidate);
  const newCase = { id: state.nextId++, candidate, ...evaluation, ownerAnswer: null, status: 'pending' };

  if (evaluation.flagged.length > 0) {
    // Hay coincidencias: el owner responde antes de enviar el caso.
    state.pendingCase = newCase;
    state.lastResult = null;
  } else {
    // Sin coincidencias: se confirma el alta y el caso va a la cola del asesor.
    newCase.ownerAnswer = { kind: 'none' };
    submitCase(newCase);
    state.lastResult = { kind: 'created' };
  }
  showOwnerNotice();
});

function submitCase(newCase) {
  state.queue.unshift(newCase);
  state.pendingCase = null;
}

function answer(kind, propertyId) {
  const newCase = state.pendingCase;
  if (!newCase) return;
  newCase.ownerAnswer = { kind, propertyId };
  submitCase(newCase);
  state.lastResult = { kind };
  renderNotice();
}

// El owner nunca ve términos internos (decisión, score ni nombres de reglas).
function renderNotice() {
  const title = document.getElementById('notice-title');
  const lead = document.getElementById('notice-lead');
  const body = document.getElementById('notice-body');
  body.replaceChildren();

  if (state.pendingCase) {
    const { flagged } = state.pendingCase;
    title.textContent = '¿Es este tu inmueble?';
    lead.textContent = 'Te mostramos solo datos generales; nunca los datos de otro owner.';
    const card = el('div', { class: 'card notice warn' }, [
      el('h3', {
        text:
          flagged.length === 1
            ? 'Encontramos un inmueble parecido ya registrado'
            : `Encontramos ${flagged.length} inmuebles parecidos ya registrados`,
      }),
      el('p', { class: 'muted', text: 'Si alguno es el que estás registrando, avísanos para no publicarlo dos veces.' }),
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

  const messages = {
    created: ['Inmueble registrado', 'Tu alta quedó registrada. Un asesor de BEIQA validará el documento que indicaste.'],
    same: ['Gracias por confirmarlo', 'Un asesor de BEIQA revisará tu registro y el documento que indicaste.'],
    different: ['Gracias, lo registramos', 'Un asesor de BEIQA revisará tu registro para confirmar que es otro inmueble.'],
  };
  const [heading, text] = messages[state.lastResult?.kind] ?? messages.created;
  title.textContent = 'Alta enviada';
  lead.textContent = '';
  body.append(
    el('div', { class: 'card notice ok' }, [
      el('h3', { text: heading }),
      el('p', { class: 'muted', text }),
      el('div', { class: 'actions' }, [
        el('button', {
          type: 'button',
          class: 'btn',
          text: 'Registrar otro inmueble',
          onclick: () => showOwnerForm({ reset: true }),
        }),
      ]),
    ]),
  );
}

// ---------- Vista asesor: cola de revisión ----------

function describeOwnerAnswer(ownerAnswer) {
  if (ownerAnswer.kind === 'same') return `Dijo que es ${ownerAnswer.propertyId}`;
  if (ownerAnswer.kind === 'different') return 'Dijo que es otro inmueble';
  return 'Sin aviso: alta directa';
}

// "Nuevo: Broker con mandato · Existente: Administradora o FIBRA"
function describeAuthority(item) {
  const existing = [...new Set(item.comparisons.map((m) => relationshipLabel(m.property.registeredBy)))];
  const parts = [`Nuevo: ${relationshipLabel(item.candidate.registeredBy)}`];
  parts.push(`Existente: ${existing.length > 0 ? existing.join(', ') : 'sin coincidencias'}`);
  return parts.join(' · ');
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
  const hasComparisons = item.comparisons.length > 0;
  const comparisons = hasComparisons
    ? item.comparisons.map((m) =>
        el('div', { class: 'comparison' }, [
          el('h4', {}, [
            `${m.property.id} · ${TYPE_LABELS[m.property.type] ?? m.property.type} · ${m.property.address}`,
            m.property.unitId ? ` (${m.property.unitId})` : null,
            el('span', { class: 'muted', text: `score ${m.score}` }),
            badge(m.decision),
            el('span', { class: 'muted', text: `registrado por: ${relationshipLabel(m.property.registeredBy)}` }),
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
    el('div', { class: 'authority' }, [
      el('p', {}, ['Relación: ', el('strong', { class: 'case-authority', text: describeAuthority(item) })]),
      el('p', { class: 'case-document', text: `Documento del nuevo registro: ${c.authorityDocument}` }),
    ]),
    ...comparisons,
    el('div', { class: 'actions' }, [
      el('button', {
        type: 'button',
        class: 'btn small',
        text: 'Vincular al inmueble existente',
        disabled: !hasComparisons,
        onclick: () => setStatus(item.id, 'linked'),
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
  const queue = document.getElementById('queue');
  queue.replaceChildren(
    ...(state.queue.length > 0
      ? state.queue.map(renderCase)
      : [el('div', { class: 'card empty', text: 'Todavía no hay casos. Entra como owner y registra un inmueble.' })]),
  );
}

setRole(null);
