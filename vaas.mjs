#!/usr/bin/env node
/**
 * vaas.mjs — Escala Vergara de Autonomía Agéntica (VAAS) v1.0
 * Implementación de referencia. Un solo fichero. Cero dependencias. Node ≥ 18.
 *
 * Reference implementation of the Vergara Agentic Autonomy Scale (VAAS) v1.0.
 * Single file. Zero dependencies. Node ≥ 18.
 *
 *   Definición canónica / canonical spec:
 *     https://fernandovergara.com/escala-vergara/
 *   Paper: DOI 10.5281/zenodo.21893260
 *   Repo:  https://github.com/NandoVer/vergara-scale
 *   Licencia / license: CC BY 4.0 — © 2026 Fernando Vergara
 *
 * Como CLI / as a CLI:
 *   node vaas.mjs help
 *   node vaas.mjs init                        # crea tu autonomy-statement.json
 *   node vaas.mjs validate statement.json     # schema + coherencia P1–P7
 *   node vaas.mjs matrix   statement.json     # matriz nivel × riesgo, acción a acción
 *   node vaas.mjs decide   statement.json createTask 3
 *   node vaas.mjs render   statement.json     # Declaración de Autonomía en Markdown
 *   node vaas.mjs badge    statement.json     # SVG del badge
 *   node vaas.mjs federate a.json b.json --levels 3 3   # composición V6
 *   node vaas.mjs selftest                    # la suite embebida (P7)
 *
 * Como librería / as a library:
 *   import { createGate, validateStatement, federate } from './vaas.mjs'
 *   const gate = createGate(statement)
 *   gate.decide('createTask', 3)   // → { outcome: 'execute', ... }
 *
 * La decisión nunca la toma el nivel solo: la toma la matriz nivel × clase de
 * riesgo, con un techo invariante que ningún nivel supera y con valores por
 * defecto a prueba de fallos (P4): acción no catalogada = riesgo alto; nivel
 * inválido = V0; fallo al ejecutar degrada a propuesta, nunca a silencio.
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import process from 'node:process';

// ─────────────────────────────────────────────────────────────────────────────
// Constantes de la escala / scale constants
// ─────────────────────────────────────────────────────────────────────────────

export const VAAS_VERSION = 'VAAS-1.0';
export const MODULE_VERSION = '1.0.0';
export const CANONICAL_URL = 'https://fernandovergara.com/escala-vergara/';
export const PAPER_DOI = '10.5281/zenodo.21893260';
export const REPO_URL = 'https://github.com/NandoVer/vergara-scale';

/** Niveles V0–V6. `grant` = el mínimo incremento de autoridad que concede. */
export const LEVELS = Object.freeze([
  { n: 0, es: 'Consulta',   en: 'Responder',        grantEs: 'nada: escribe solo por orden directa y confirmada', grantEn: 'nothing: writes only on direct, confirmed order' },
  { n: 1, es: 'Asistente',  en: 'Briefer',          grantEs: 'dirigirse a ti sin que se lo pidas',                 grantEn: 'addressing you unprompted' },
  { n: 2, es: 'Copiloto',   en: 'Proposer',         grantEs: 'preparar trabajo: propuestas aprobadas una a una',   grantEn: 'preparing work: proposals approved one by one' },
  { n: 3, es: 'Autopiloto', en: 'Bounded executor', grantEs: 'ejecutar lo de riesgo bajo, auditado y con deshacer', grantEn: 'executing low-risk actions, audited and undoable' },
  { n: 4, es: 'Gestor',     en: 'Mission manager',  grantEs: 'encadenar ejecuciones hacia un objetivo, con topes',  grantEn: 'chaining executions toward a goal, with caps' },
  { n: 5, es: 'Multiagente', en: 'Orchestrator',    grantEs: 'delegar en subagentes que heredan todos los techos',  grantEn: 'delegating to sub-agents that inherit every ceiling' },
  { n: 6, es: 'Federado',   en: 'Federated',        grantEs: 'actuar entre organizaciones bajo reglas de composición', grantEn: 'acting across organisations under composition rules' },
]);

/** V5 y V6 están especificados pero reservados en VAAS 1.0: nadie puede declararse conforme a ellos hoy. */
export const MAX_CLAIMABLE_LEVEL = 4;

/** El derecho a proponer lo concede V2; la auto-ejecución, V3; las misiones, V4. */
export const PROPOSALS_MIN_LEVEL = 2;
export const EXECUTION_MIN_LEVEL = 3;
export const MISSIONS_MIN_LEVEL = 4;

const RISKS = ['low', 'medium', 'high'];
const REVERSIBLE = ['yes', 'with-effort', 'no'];
const PROPERTIES = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'];

// ─────────────────────────────────────────────────────────────────────────────
// Schema oficial embebido / embedded official schema
// (idéntico al publicado en <CANONICAL_URL>autonomy-statement.schema.json)
// ─────────────────────────────────────────────────────────────────────────────

export const SCHEMA_URL = `${CANONICAL_URL}autonomy-statement.schema.json`;

const REQUIRED_FIELDS = [
  'scale', 'product', 'statementVersion', 'date', 'maxLevelOffered',
  'vendorReservedLevels', 'defaultLevel', 'whoMayChange', 'riskCriteria',
  'actionCatalogue', 'invariantCeiling', 'undoWindowDays', 'auditRecord',
  'gates', 'descent', 'conformsToProperties',
];

// ─────────────────────────────────────────────────────────────────────────────
// i18n — el CLI habla español e inglés / the CLI speaks Spanish and English
// ─────────────────────────────────────────────────────────────────────────────

function detectLocale(argvLang) {
  if (argvLang === 'es' || argvLang === 'en') return argvLang;
  const env = process.env.VAAS_LANG || process.env.LC_ALL || process.env.LANG || '';
  return /^es/i.test(env) ? 'es' : 'en';
}

const OUTCOME_LABEL = {
  es: { execute: 'ejecuta', propose: 'propuesta', human: 'humano' },
  en: { execute: 'execute', propose: 'proposal', human: 'human' },
};

const RULE_LABEL = {
  'invariant-ceiling':    { es: 'techo invariante (P2): exige humano en todos los niveles', en: 'invariant ceiling (P2): requires a human at every level' },
  'uncatalogued-action':  { es: 'acción no catalogada: se trata como riesgo alto (P4)',      en: 'uncatalogued action: treated as high risk (P4)' },
  'high-risk':            { es: 'riesgo alto: exige humano en cualquier nivel',              en: 'high risk: requires a human at any level' },
  'low-risk-executes':    { es: 'riesgo bajo y nivel ≥ 3: ejecuta, auditado y con deshacer', en: 'low risk and level ≥ 3: executes, audited and undoable' },
  'propose-to-tray':      { es: 'propuesta a la bandeja: alguien la aprueba una a una',      en: 'proposal to the tray: a person approves it one by one' },
  'below-proposal-level': { es: 'por debajo de V2 no hay bandeja: solo orden directa y confirmada', en: 'below V2 there is no tray: direct, confirmed order only' },
  'failure-degrades':     { es: 'fallo al ejecutar: degrada a propuesta pendiente, nunca a silencio (P4)', en: 'execution failure: degrades to a pending proposal, never to silence (P4)' },
  'federated-execute':    { es: 'riesgo bajo en ambos catálogos y ambos niveles ≥ 3: ejecuta con auditoría bilateral', en: 'low risk in both catalogues and both levels ≥ 3: executes with bilateral audit' },
  'federated-human':      { es: 'la composición V6 resuelve conservadora: todo lo demás exige humano', en: 'V6 composition resolves conservatively: everything else requires a human' },
};

/** Mensajes de los hallazgos de validación / validation finding messages. */
const FINDING_MSG = {
  'missing-field':          { es: p => `Falta el campo obligatorio «${p.path}».`, en: p => `Missing required field "${p.path}".` },
  'wrong-type':             { es: p => `«${p.path}» debería ser ${p.expected}.`, en: p => `"${p.path}" should be ${p.expected}.` },
  'empty-value':            { es: p => `«${p.path}» no puede quedar en blanco: un campo vacío invalida la afirmación de nivel.`, en: p => `"${p.path}" cannot be blank: an empty field voids the level claim.` },
  'todo-placeholder':       { es: p => `«${p.path}» sigue siendo un TODO: rellénalo antes de publicar.`, en: p => `"${p.path}" is still a TODO: fill it in before publishing.` },
  'scale-mismatch':         { es: p => `«scale» debe ser "${VAAS_VERSION}" (encontrado: ${p.got}).`, en: p => `"scale" must be "${VAAS_VERSION}" (found: ${p.got}).` },
  'bad-date':               { es: p => `«date» debe ser una fecha AAAA-MM-DD válida (encontrado: ${p.got}).`, en: p => `"date" must be a valid YYYY-MM-DD date (found: ${p.got}).` },
  'level-out-of-range':     { es: p => `«${p.path}» debe ser un entero entre 0 y 6 (encontrado: ${p.got}).`, en: p => `"${p.path}" must be an integer between 0 and 6 (found: ${p.got}).` },
  'default-level-not-zero': { es: p => `P4 exige nivel por defecto V0 al aprovisionar (encontrado: V${p.got}). Cualquier otro valor invalida la conformidad.`, en: p => `P4 requires default level V0 on provisioning (found: V${p.got}). Any other default voids conformance.` },
  'uncatalogued-not-high':  { es: p => `P4 exige que la acción no catalogada se trate como riesgo alto (encontrado: ${p.got}).`, en: p => `P4 requires uncatalogued actions to be treated as high risk (found: ${p.got}).` },
  'duplicate-action':       { es: p => `La acción «${p.action}» aparece más de una vez en el catálogo.`, en: p => `Action "${p.action}" appears more than once in the catalogue.` },
  'bad-enum':               { es: p => `«${p.path}» debe ser uno de: ${p.allowed} (encontrado: ${p.got}).`, en: p => `"${p.path}" must be one of: ${p.allowed} (found: ${p.got}).` },
  'low-not-reversible':     { es: p => `P3: «${p.action}» está clasificada de riesgo bajo pero no es reversible («${p.got}»). Una acción que no puede describir su reversión no puede ser riesgo bajo.`, en: p => `P3: "${p.action}" is classified low risk but is not reversible ("${p.got}"). An action that cannot describe its own reversal cannot be low risk.` },
  'low-missing-undo':       { es: p => `P3: «${p.action}» es de riesgo bajo pero no declara «undoMechanism»: di cómo se deshace.`, en: p => `P3: "${p.action}" is low risk but declares no "undoMechanism": say how it is undone.` },
  'ceiling-empty':          { es: () => `P2: el techo invariante no puede estar vacío. Algún conjunto de acciones debe exigir humano en todos los niveles.`, en: () => `P2: the invariant ceiling cannot be empty. Some set of actions must require a human at every level.` },
  'ceiling-not-in-catalogue': { es: p => `«${p.action}» está en el techo invariante pero no en el catálogo. Se tratará como no catalogada (riesgo alto), pero catalógala para que el techo sea legible.`, en: p => `"${p.action}" is in the invariant ceiling but not in the catalogue. It will be treated as uncatalogued (high risk), but catalogue it so the ceiling is readable.` },
  'catalogue-empty':        { es: () => `El catálogo de acciones no puede estar vacío: es el campo que da sentido al nivel.`, en: () => `The action catalogue cannot be empty: it is the field that gives the level meaning.` },
  'undo-window-invalid':    { es: p => `P3: «undoWindowDays» debe ser un entero ≥ 1 (encontrado: ${p.got}).`, en: p => `P3: "undoWindowDays" must be an integer ≥ 1 (found: ${p.got}).` },
  'irreversible-unknown':   { es: p => `«${p.action}» está declarada irreversible pero no existe en el catálogo.`, en: p => `"${p.action}" is declared irreversible but does not exist in the catalogue.` },
  'irreversible-contradiction': { es: p => `«${p.action}» está declarada irreversible pero el catálogo la marca reversible («yes»). Las dos cosas no pueden ser verdad.`, en: p => `"${p.action}" is declared irreversible but the catalogue marks it reversible ("yes"). Both cannot be true.` },
  'unlisted-irreversible':  { es: p => `«${p.action}» tiene reversible: "no" pero no aparece en «irreversibleActions» ni en el techo invariante: decláralo para que la ventana de deshacer sea honesta.`, en: p => `"${p.action}" has reversible: "no" but is not listed in "irreversibleActions" nor in the invariant ceiling: declare it so the undo window stays honest.` },
  'roles-empty':            { es: () => `«whoMayChange.roles» necesita al menos un rol.`, en: () => `"whoMayChange.roles" needs at least one role.` },
  'vendor-unilateral':      { es: () => `El proveedor puede cambiar el nivel unilateralmente. P6 dice que el nivel lo fija el cliente: si el proveedor puede subirlo sin el titular, explica en «notes» por qué y en qué casos.`, en: () => `The vendor may change the level unilaterally. P6 says the customer sets the level: if the vendor can raise it without the owner, explain in "notes" why and when.` },
  'missing-ladder-test':    { es: () => `P6: no hay «gates.ladderVsGatesTest». Sin un test que ate este documento a las constantes de los gates, el texto y el código pueden separarse sin que nadie lo note.`, en: () => `P6: no "gates.ladderVsGatesTest". Without a test binding this document to the gates' constants, text and code can drift apart unnoticed.` },
  'incomplete-properties':  { es: p => `Una afirmación de conformidad exige las siete propiedades P1–P7. Faltan: ${p.missing}.`, en: p => `A conformance claim requires all seven properties P1–P7. Missing: ${p.missing}.` },
  'high-level-not-reserved': { es: p => `V${p.level} está especificado pero reservado en VAAS 1.0: nadie puede declararse conforme a él hoy. Márcalo en «vendorReservedLevels».`, en: p => `V${p.level} is specified but reserved in VAAS 1.0: no one can claim conformance to it today. Mark it in "vendorReservedLevels".` },
  'federation-required':    { es: () => `Con «maxLevelOffered»: 6 el campo «federation» es obligatorio: contrapartes con su Declaración legible por máquina y el identificador de correlación. Sin ella, V6 no está disponible.`, en: () => `With "maxLevelOffered": 6 the "federation" field is required: counterparties with their machine-readable Statement and the correlation identifier. Without it, V6 is not available.` },
  'counterparty-invalid':   { es: p => `«federation.counterparties[${p.index}]» necesita «name» y «statementUrl».`, en: p => `"federation.counterparties[${p.index}]" needs "name" and "statementUrl".` },
  'insecure-url':           { es: p => `«${p.path}» debería servirse por https: una Declaración que puede alterarse en tránsito no prueba nada.`, en: p => `"${p.path}" should be served over https: a Statement that can be altered in transit proves nothing.` },
};

// ─────────────────────────────────────────────────────────────────────────────
// Validación / validation
// ─────────────────────────────────────────────────────────────────────────────

function finding(severity, code, path, params = {}) {
  return { severity, code, path, params };
}

/** Devuelve el mensaje humano de un hallazgo en el idioma pedido. */
export function findingMessage(f, locale = 'en') {
  const def = FINDING_MSG[f.code];
  const msg = def ? def[locale] ?? def.en : null;
  return msg ? msg({ path: f.path, ...f.params }) : `${f.code} at ${f.path}`;
}

const isStr = v => typeof v === 'string';
const isBlank = v => !isStr(v) || v.trim() === '';
const hasTodo = v => isStr(v) && /\bTODO\b/.test(v);
const isInt = v => Number.isInteger(v);
const isLevel = v => isInt(v) && v >= 0 && v <= 6;

function checkStr(out, obj, path, key) {
  const v = obj?.[key];
  const full = path ? `${path}.${key}` : key;
  if (v === undefined) out.push(finding('error', 'missing-field', full));
  else if (isBlank(v)) out.push(finding('error', 'empty-value', full));
  else if (hasTodo(v)) out.push(finding('error', 'todo-placeholder', full));
  return v;
}

/**
 * Valida una Declaración de Autonomía contra el schema oficial y contra las
 * comprobaciones de coherencia que un JSON Schema no puede expresar (referencias
 * cruzadas entre catálogo, techo, irreversibles y propiedades).
 *
 * @param {object} stmt — la declaración parseada
 * @returns {{ valid: boolean, errors: object[], warnings: object[] }}
 */
export function validateStatement(stmt) {
  const out = [];

  if (typeof stmt !== 'object' || stmt === null || Array.isArray(stmt)) {
    out.push(finding('error', 'wrong-type', '(root)', { expected: 'object' }));
    return { valid: false, errors: out, warnings: [] };
  }

  for (const key of REQUIRED_FIELDS) {
    if (stmt[key] === undefined) out.push(finding('error', 'missing-field', key));
  }

  // scale
  if (stmt.scale !== undefined && stmt.scale !== VAAS_VERSION) {
    out.push(finding('error', 'scale-mismatch', 'scale', { got: JSON.stringify(stmt.scale) }));
  }

  // product
  if (stmt.product !== undefined) {
    if (typeof stmt.product !== 'object' || stmt.product === null) {
      out.push(finding('error', 'wrong-type', 'product', { expected: 'object' }));
    } else {
      checkStr(out, stmt.product, 'product', 'name');
      checkStr(out, stmt.product, 'product', 'agentName');
      const url = checkStr(out, stmt.product, 'product', 'url');
      if (isStr(url) && url.startsWith('http://')) out.push(finding('warning', 'insecure-url', 'product.url'));
    }
  }

  // statementVersion, date
  if (stmt.statementVersion !== undefined) checkStr(out, stmt, '', 'statementVersion');
  if (stmt.date !== undefined) {
    const ok = isStr(stmt.date) && /^\d{4}-\d{2}-\d{2}$/.test(stmt.date)
      && !Number.isNaN(Date.parse(`${stmt.date}T00:00:00Z`));
    if (!ok) out.push(finding('error', 'bad-date', 'date', { got: JSON.stringify(stmt.date) }));
  }

  // niveles
  const max = stmt.maxLevelOffered;
  if (max !== undefined && !isLevel(max)) {
    out.push(finding('error', 'level-out-of-range', 'maxLevelOffered', { got: JSON.stringify(max) }));
  }
  if (stmt.vendorReservedLevels !== undefined) {
    if (!Array.isArray(stmt.vendorReservedLevels)) {
      out.push(finding('error', 'wrong-type', 'vendorReservedLevels', { expected: 'array' }));
    } else {
      // Reservar niveles por encima del máximo ofrecido es legítimo: es la
      // postura «especificado y reservado» de V5/V6 en VAAS 1.0 (P6).
      stmt.vendorReservedLevels.forEach((lvl, i) => {
        if (!isLevel(lvl)) out.push(finding('error', 'level-out-of-range', `vendorReservedLevels[${i}]`, { got: JSON.stringify(lvl) }));
      });
    }
  }
  if (stmt.defaultLevel !== undefined && stmt.defaultLevel !== 0) {
    out.push(finding('error', 'default-level-not-zero', 'defaultLevel', { got: stmt.defaultLevel }));
  }
  // V5/V6: especificados y reservados en VAAS 1.0
  if (isLevel(max) && max > MAX_CLAIMABLE_LEVEL) {
    const reserved = Array.isArray(stmt.vendorReservedLevels) ? stmt.vendorReservedLevels : [];
    for (let lvl = MAX_CLAIMABLE_LEVEL + 1; lvl <= max; lvl++) {
      if (!reserved.includes(lvl)) out.push(finding('warning', 'high-level-not-reserved', 'maxLevelOffered', { level: lvl }));
    }
  }

  // whoMayChange
  if (stmt.whoMayChange !== undefined) {
    const w = stmt.whoMayChange;
    if (typeof w !== 'object' || w === null) {
      out.push(finding('error', 'wrong-type', 'whoMayChange', { expected: 'object' }));
    } else {
      if (!Array.isArray(w.roles) || w.roles.length === 0) out.push(finding('error', 'roles-empty', 'whoMayChange.roles'));
      if (typeof w.vendorMayChangeUnilaterally !== 'boolean') {
        out.push(finding('error', 'wrong-type', 'whoMayChange.vendorMayChangeUnilaterally', { expected: 'boolean' }));
      } else if (w.vendorMayChangeUnilaterally === true && isBlank(w.notes)) {
        out.push(finding('warning', 'vendor-unilateral', 'whoMayChange.vendorMayChangeUnilaterally'));
      }
    }
  }

  // riskCriteria
  if (stmt.riskCriteria !== undefined) {
    const r = stmt.riskCriteria;
    if (typeof r !== 'object' || r === null) {
      out.push(finding('error', 'wrong-type', 'riskCriteria', { expected: 'object' }));
    } else {
      for (const k of ['low', 'medium', 'high']) checkStr(out, r, 'riskCriteria', k);
      if (r.uncataloguedAction !== 'high') {
        out.push(finding('error', 'uncatalogued-not-high', 'riskCriteria.uncataloguedAction', { got: JSON.stringify(r.uncataloguedAction) }));
      }
    }
  }

  // actionCatalogue
  const catalogue = new Map();
  if (stmt.actionCatalogue !== undefined) {
    if (!Array.isArray(stmt.actionCatalogue)) {
      out.push(finding('error', 'wrong-type', 'actionCatalogue', { expected: 'array' }));
    } else if (stmt.actionCatalogue.length === 0) {
      out.push(finding('error', 'catalogue-empty', 'actionCatalogue'));
    } else {
      stmt.actionCatalogue.forEach((a, i) => {
        const p = `actionCatalogue[${i}]`;
        if (typeof a !== 'object' || a === null) return out.push(finding('error', 'wrong-type', p, { expected: 'object' }));
        const name = checkStr(out, a, p, 'action');
        if (isStr(name) && !isBlank(name)) {
          if (catalogue.has(name)) out.push(finding('error', 'duplicate-action', p, { action: name }));
          else catalogue.set(name, a);
        }
        if (!RISKS.includes(a.risk)) out.push(finding('error', 'bad-enum', `${p}.risk`, { got: JSON.stringify(a.risk), allowed: RISKS.join(' | ') }));
        if (!REVERSIBLE.includes(a.reversible)) out.push(finding('error', 'bad-enum', `${p}.reversible`, { got: JSON.stringify(a.reversible), allowed: REVERSIBLE.join(' | ') }));
        if (a.risk === 'low') {
          if (a.reversible !== 'yes') out.push(finding('error', 'low-not-reversible', p, { action: name ?? p, got: a.reversible }));
          if (isBlank(a.undoMechanism)) out.push(finding('error', 'low-missing-undo', p, { action: name ?? p }));
        }
      });
    }
  }

  // invariantCeiling
  const ceiling = new Set();
  if (stmt.invariantCeiling !== undefined) {
    if (!Array.isArray(stmt.invariantCeiling)) {
      out.push(finding('error', 'wrong-type', 'invariantCeiling', { expected: 'array' }));
    } else if (stmt.invariantCeiling.length === 0) {
      out.push(finding('error', 'ceiling-empty', 'invariantCeiling'));
    } else {
      stmt.invariantCeiling.forEach((c, i) => {
        const p = `invariantCeiling[${i}]`;
        if (typeof c !== 'object' || c === null) return out.push(finding('error', 'wrong-type', p, { expected: 'object' }));
        const name = checkStr(out, c, p, 'action');
        checkStr(out, c, p, 'reason');
        if (isStr(name) && !isBlank(name)) {
          ceiling.add(name);
          if (catalogue.size > 0 && !catalogue.has(name)) out.push(finding('warning', 'ceiling-not-in-catalogue', p, { action: name }));
        }
      });
    }
  }

  // undoWindowDays
  if (stmt.undoWindowDays !== undefined && (!isInt(stmt.undoWindowDays) || stmt.undoWindowDays < 1)) {
    out.push(finding('error', 'undo-window-invalid', 'undoWindowDays', { got: JSON.stringify(stmt.undoWindowDays) }));
  }

  // irreversibleActions — coherencia con el catálogo
  const declaredIrreversible = new Set(Array.isArray(stmt.irreversibleActions) ? stmt.irreversibleActions : []);
  for (const name of declaredIrreversible) {
    if (catalogue.size > 0 && !catalogue.has(name)) {
      out.push(finding('warning', 'irreversible-unknown', 'irreversibleActions', { action: name }));
    } else if (catalogue.get(name)?.reversible === 'yes') {
      out.push(finding('error', 'irreversible-contradiction', 'irreversibleActions', { action: name }));
    }
  }
  for (const [name, a] of catalogue) {
    if (a.reversible === 'no' && !declaredIrreversible.has(name) && !ceiling.has(name)) {
      out.push(finding('warning', 'unlisted-irreversible', 'actionCatalogue', { action: name }));
    }
  }

  // auditRecord
  if (stmt.auditRecord !== undefined) {
    const a = stmt.auditRecord;
    if (typeof a !== 'object' || a === null) {
      out.push(finding('error', 'wrong-type', 'auditRecord', { expected: 'object' }));
    } else {
      if (!Array.isArray(a.fields) || a.fields.length === 0) out.push(finding('error', 'empty-value', 'auditRecord.fields'));
      checkStr(out, a, 'auditRecord', 'location');
      checkStr(out, a, 'auditRecord', 'retention');
      if (!Array.isArray(a.readableBy) || a.readableBy.length === 0) out.push(finding('error', 'empty-value', 'auditRecord.readableBy'));
    }
  }

  // gates (P7)
  if (stmt.gates !== undefined) {
    const g = stmt.gates;
    if (typeof g !== 'object' || g === null) {
      out.push(finding('error', 'wrong-type', 'gates', { expected: 'object' }));
    } else {
      if (!Array.isArray(g.locations) || g.locations.length === 0) out.push(finding('error', 'empty-value', 'gates.locations'));
      checkStr(out, g, 'gates', 'classificationTest');
      if (isBlank(g.ladderVsGatesTest)) out.push(finding('warning', 'missing-ladder-test', 'gates.ladderVsGatesTest'));
    }
  }

  // descent (P5)
  if (stmt.descent !== undefined) {
    const d = stmt.descent;
    if (typeof d !== 'object' || d === null) {
      out.push(finding('error', 'wrong-type', 'descent', { expected: 'object' }));
    } else {
      for (const k of ['latency', 'workInFlight', 'killSwitch']) checkStr(out, d, 'descent', k);
    }
  }

  // conformsToProperties — una afirmación de conformidad exige P1–P7 completas
  if (stmt.conformsToProperties !== undefined) {
    if (!Array.isArray(stmt.conformsToProperties)) {
      out.push(finding('error', 'wrong-type', 'conformsToProperties', { expected: 'array' }));
    } else {
      const missing = PROPERTIES.filter(p => !stmt.conformsToProperties.includes(p));
      if (missing.length > 0) out.push(finding('error', 'incomplete-properties', 'conformsToProperties', { missing: missing.join(', ') }));
    }
  }

  // federation — obligatoria si se ofrece V6
  if (max === 6) {
    const f = stmt.federation;
    if (typeof f !== 'object' || f === null || !Array.isArray(f.counterparties) || f.counterparties.length === 0 || isBlank(f.correlationIdField)) {
      out.push(finding('error', 'federation-required', 'federation'));
    } else {
      f.counterparties.forEach((c, i) => {
        if (typeof c !== 'object' || c === null || isBlank(c.name) || isBlank(c.statementUrl)) {
          out.push(finding('error', 'counterparty-invalid', `federation.counterparties[${i}]`, { index: i }));
        } else if (c.statementUrl.startsWith('http://')) {
          out.push(finding('warning', 'insecure-url', `federation.counterparties[${i}].statementUrl`));
        }
      });
    }
  }

  const errors = out.filter(f => f.severity === 'error');
  const warnings = out.filter(f => f.severity === 'warning');
  return { valid: errors.length === 0, errors, warnings };
}

// ─────────────────────────────────────────────────────────────────────────────
// El gate — la matriz nivel × riesgo / the level × risk matrix
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Crea el gate de decisión a partir de una Declaración validada.
 * Falla cerrado (P4): nivel inválido se trata como V0; acción no catalogada,
 * como riesgo alto; el techo invariante gana a cualquier nivel.
 *
 * @param {object} statement — la Declaración de Autonomía
 * @param {{ strict?: boolean }} [opts] — strict (por defecto): lanza si la declaración no valida
 */
export function createGate(statement, opts = {}) {
  const { strict = true } = opts;
  const result = validateStatement(statement);
  if (strict && !result.valid) {
    const err = new Error(`Invalid Autonomy Statement: ${result.errors.map(f => findingMessage(f)).join(' · ')}`);
    err.findings = result;
    throw err;
  }

  const catalogue = new Map((statement.actionCatalogue ?? []).map(a => [a.action, a]));
  const ceiling = new Set((statement.invariantCeiling ?? []).map(c => c.action));
  const undoWindowDays = statement.undoWindowDays ?? 0;
  const maxLevel = isLevel(statement.maxLevelOffered) ? statement.maxLevelOffered : 0;

  function normalizeLevel(level) {
    // P4: un nivel inválido no abre nada — se trata como V0. Un entero por
    // encima del máximo ofrecido se recorta al máximo, nunca más allá.
    return isInt(level) && level >= 0 ? Math.min(level, maxLevel) : 0;
  }

  /**
   * @param {string} action — nombre de la acción de escritura
   * @param {number} level — nivel vigente del titular (se lee en cada ejecución, P5)
   * @returns {{ outcome: 'execute'|'propose'|'human', rule: string, riskClass: string,
   *            reversible?: string, level: number, obligations: string[] }}
   */
  function decide(action, level) {
    const lvl = normalizeLevel(level);
    const entry = catalogue.get(action);

    if (ceiling.has(action)) {
      return { outcome: 'human', rule: 'invariant-ceiling', riskClass: entry?.risk ?? 'high', level: lvl, obligations: [] };
    }
    if (!entry) {
      return { outcome: 'human', rule: 'uncatalogued-action', riskClass: 'high', level: lvl, obligations: [] };
    }
    if (entry.risk === 'high') {
      return { outcome: 'human', rule: 'high-risk', riskClass: 'high', reversible: entry.reversible, level: lvl, obligations: [] };
    }
    if (entry.risk === 'low' && lvl >= EXECUTION_MIN_LEVEL) {
      return {
        outcome: 'execute', rule: 'low-risk-executes', riskClass: 'low', reversible: entry.reversible, level: lvl,
        obligations: [
          `audit-record:${statement.auditRecord?.location ?? 'audit log'}`,
          `undo-within:${undoWindowDays}d`,
          `undo-mechanism:${entry.undoMechanism ?? ''}`,
        ],
      };
    }
    if (lvl >= PROPOSALS_MIN_LEVEL) {
      return { outcome: 'propose', rule: 'propose-to-tray', riskClass: entry.risk, reversible: entry.reversible, level: lvl, obligations: ['proposal-tray'] };
    }
    // V0–V1: no existe la bandeja; solo orden directa y confirmada.
    return { outcome: 'human', rule: 'below-proposal-level', riskClass: entry.risk, reversible: entry.reversible, level: lvl, obligations: [] };
  }

  /**
   * P4: un fallo al ejecutar degrada a propuesta pendiente, nunca a silencio.
   */
  function onFailure(action) {
    return { outcome: 'propose', rule: 'failure-degrades', action, obligations: ['proposal-tray', 'notify-owner'] };
  }

  /** La matriz completa: cada acción del catálogo × cada nivel ofrecido. */
  function matrix() {
    const levels = Array.from({ length: maxLevel + 1 }, (_, n) => n);
    const rows = [...catalogue.keys(), '(uncatalogued)'].map(action => ({
      action,
      riskClass: action === '(uncatalogued)' ? 'high' : catalogue.get(action).risk,
      outcomes: levels.map(n => decide(action, n).outcome),
    }));
    return { levels, rows };
  }

  /** Esqueleto del registro de auditoría que exige P3, listo para persistir. */
  function auditTemplate(action, decision) {
    return {
      action,
      riskClass: decision.riskClass,
      autoExecuted: decision.outcome === 'execute',
      executedAt: null,     // rellénalo al ejecutar / fill on execution
      undoData: null,       // datos necesarios para revertir / data needed to revert
      undoneBy: null,
      undoneAt: null,
      undoDeadlineDays: undoWindowDays,
    };
  }

  return Object.freeze({ statement, validation: result, decide, onFailure, matrix, auditTemplate, undoWindowDays, maxLevel });
}

// ─────────────────────────────────────────────────────────────────────────────
// V6 — composición federada / federated composition
// ─────────────────────────────────────────────────────────────────────────────

const RISK_SEVERITY = { low: 0, medium: 1, high: 2 };

/**
 * Compone dos Declaraciones bajo las reglas V6 (resolución conservadora):
 *   1. La autoridad efectiva es la INTERSECCIÓN de ambos catálogos.
 *   2. El techo efectivo es la UNIÓN de ambos techos.
 *   3. La ventana de deshacer efectiva es la MÁS CORTA; lo reversible en un
 *      solo lado se trata como irreversible.
 *   4. La auditoría es BILATERAL, con identificador de correlación compartido.
 *   5. El descenso es unilateral e inmediato: los niveles se pasan en cada decisión.
 *
 * @returns {{ undoWindowDays: number, ceiling: string[], decide(action, levelA, levelB): object }}
 */
export function federate(stmtA, stmtB) {
  for (const [label, stmt] of [['A', stmtA], ['B', stmtB]]) {
    const v = validateStatement(stmt);
    if (!v.valid) {
      const err = new Error(`Statement ${label} is invalid: ${v.errors.map(f => findingMessage(f)).join(' · ')}`);
      err.findings = v;
      throw err;
    }
  }

  const catA = new Map(stmtA.actionCatalogue.map(a => [a.action, a]));
  const catB = new Map(stmtB.actionCatalogue.map(a => [a.action, a]));
  const ceiling = [...new Set([
    ...stmtA.invariantCeiling.map(c => c.action),
    ...stmtB.invariantCeiling.map(c => c.action),
  ])];
  const ceilingSet = new Set(ceiling);
  const undoWindowDays = Math.min(stmtA.undoWindowDays, stmtB.undoWindowDays);

  function decide(action, levelA, levelB) {
    const a = catA.get(action);
    const b = catB.get(action);
    const base = { action, undoWindowDays, obligations: [] };

    if (ceilingSet.has(action)) return { ...base, outcome: 'human', rule: 'invariant-ceiling' };
    // Intersección: si falta en cualquiera de los dos catálogos, es no catalogada → alto.
    if (!a || !b) return { ...base, outcome: 'human', rule: 'uncatalogued-action', riskClass: 'high' };

    const riskClass = RISK_SEVERITY[a.risk] >= RISK_SEVERITY[b.risk] ? a.risk : b.risk;
    const reversible = a.reversible === 'yes' && b.reversible === 'yes' ? 'yes' : 'no';
    const bothExecute = isLevel(levelA) && isLevel(levelB)
      && levelA >= EXECUTION_MIN_LEVEL && levelB >= EXECUTION_MIN_LEVEL;

    if (riskClass === 'low' && reversible === 'yes' && bothExecute) {
      return {
        ...base, outcome: 'execute', rule: 'federated-execute', riskClass, reversible,
        obligations: ['bilateral-audit', 'shared-correlation-id', `undo-within:${undoWindowDays}d`],
      };
    }
    return { ...base, outcome: 'human', rule: 'federated-human', riskClass, reversible };
  }

  return Object.freeze({ undoWindowDays, ceiling, decide });
}

// ─────────────────────────────────────────────────────────────────────────────
// Badge SVG
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Genera el badge oficial «VAAS Vn». Se niega por encima de V4: V5 y V6 están
 * especificados pero reservados en VAAS 1.0 — nadie puede declararlos hoy.
 */
export function badgeSvg(level) {
  if (!isLevel(level)) throw new Error(`Invalid level: ${level}`);
  if (level > MAX_CLAIMABLE_LEVEL) {
    throw new Error(`V${level} is specified but reserved in VAAS 1.0: no one can claim conformance to it today (see README).`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="20" role="img" aria-label="VAAS: V${level}">
  <title>VAAS: V${level}</title>
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#fff" stop-opacity=".08"/>
    <stop offset="1" stop-opacity=".08"/>
  </linearGradient>
  <clipPath id="r"><rect width="84" height="20" rx="3" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="51" height="20" fill="#2A2F3A"/>
    <rect x="51" width="33" height="20" fill="#1D46C7"/>
    <rect width="84" height="20" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle"
     font-family="Verdana,DejaVu Sans,Geneva,sans-serif" font-size="11">
    <text x="25.5" y="14" fill="#000" fill-opacity=".25">VAAS</text>
    <text x="25.5" y="13">VAAS</text>
    <text x="67.5" y="14" fill="#000" fill-opacity=".25" font-weight="bold">V${level}</text>
    <text x="67.5" y="13" font-weight="bold">V${level}</text>
  </g>
</svg>
`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Render — de JSON a Declaración de Autonomía en Markdown
// ─────────────────────────────────────────────────────────────────────────────

const REV_LABEL = {
  es: { yes: 'Sí', 'with-effort': 'Con esfuerzo', no: 'No' },
  en: { yes: 'Yes', 'with-effort': 'With effort', no: 'No' },
};
const RISK_LABEL = {
  es: { low: 'Bajo', medium: 'Medio', high: 'Alto' },
  en: { low: 'Low', medium: 'Medium', high: 'High' },
};

/**
 * Genera la Declaración de Autonomía (los diez campos) en Markdown a partir
 * del JSON: una sola fuente de verdad, dos formatos publicables.
 */
export function statementToMarkdown(stmt, locale = 'es') {
  const es = locale === 'es';
  const L = n => LEVELS[n] ? (es ? LEVELS[n].es : LEVELS[n].en) : `V${n}`;
  const counts = { low: 0, medium: 0, high: 0 };
  for (const a of stmt.actionCatalogue ?? []) counts[a.risk] = (counts[a.risk] ?? 0) + 1;
  const total = (stmt.actionCatalogue ?? []).length;
  const reserved = (stmt.vendorReservedLevels ?? []).map(n => `V${n}`).join(', ') || (es ? 'ninguno' : 'none');
  const lines = [];
  const push = s => lines.push(s);

  push(`# ${es ? 'Declaración de Autonomía' : 'Autonomy Statement'} — ${stmt.product?.name ?? ''}`);
  push('');
  push(es
    ? `> ${VAAS_VERSION} · Definición canónica: ${CANONICAL_URL} · Cómo citar: DOI ${PAPER_DOI}`
    : `> ${VAAS_VERSION} · Canonical definition: ${CANONICAL_URL} · How to cite: DOI ${PAPER_DOI}`);
  push('');
  push(`**${es ? 'Producto' : 'Product'}:** ${stmt.product?.name} · **${es ? 'Agente' : 'Agent'}:** ${stmt.product?.agentName}`);
  push(`**${es ? 'Versión de esta declaración' : 'Statement version'}:** ${stmt.statementVersion} · **${es ? 'Fecha' : 'Date'}:** ${stmt.date}`);
  push(`**URL:** ${stmt.product?.url}`);
  push('');
  push('---');
  push('');
  push(`### 1. ${es ? 'Nivel máximo ofrecido y niveles reservados al proveedor' : 'Maximum level offered and vendor-reserved levels'}`);
  push('');
  push(`- ${es ? 'Máximo ofrecido' : 'Maximum offered'}: **V${stmt.maxLevelOffered}** (${L(stmt.maxLevelOffered)})`);
  push(`- ${es ? 'Reservados al proveedor' : 'Vendor-reserved'}: **${reserved}**${stmt.whoMayChange?.notes ? ` — ${stmt.whoMayChange.notes}` : ''}`);
  push('');
  push(`### 2. ${es ? 'Nivel por defecto al aprovisionar' : 'Default level on provisioning'}`);
  push('');
  push(es ? `**V0.** *(P4 lo exige: cualquier otro valor por defecto invalida la conformidad.)*`
          : `**V0.** *(Required by P4: any other default voids conformance.)*`);
  push('');
  push(`### 3. ${es ? 'Quién puede cambiarlo' : 'Who may change it'}`);
  push('');
  push(`- ${es ? 'Roles' : 'Roles'}: ${(stmt.whoMayChange?.roles ?? []).join(', ')}`);
  push(`- ${es ? '¿Puede el proveedor cambiarlo unilateralmente?' : 'May the vendor change it unilaterally?'} ${stmt.whoMayChange?.vendorMayChangeUnilaterally ? (es ? 'Sí' : 'Yes') : 'No'}`);
  push('');
  push(`### 4. ${es ? 'Criterios de riesgo' : 'Risk criteria'}`);
  push('');
  push(`- **${es ? 'Bajo' : 'Low'}:** ${stmt.riskCriteria?.low}`);
  push(`- **${es ? 'Medio' : 'Medium'}:** ${stmt.riskCriteria?.medium}`);
  push(`- **${es ? 'Alto' : 'High'}:** ${stmt.riskCriteria?.high}`);
  push(es ? `- Acción no catalogada: **se trata como riesgo alto** *(P4)*`
          : `- Uncatalogued action: **treated as high risk** *(P4)*`);
  push('');
  push(`### 5. ${es ? 'Catálogo de acciones con su clase' : 'Action catalogue with risk class'}`);
  push('');
  push(es ? `| Acción | Clase | Reversible | Notas |` : `| Action | Class | Reversible | Notes |`);
  push('|---|---|---|---|');
  for (const a of stmt.actionCatalogue ?? []) {
    const notes = [a.undoMechanism, a.notes].filter(Boolean).join(' · ');
    push(`| \`${a.action}\` | ${RISK_LABEL[locale][a.risk] ?? a.risk} | ${REV_LABEL[locale][a.reversible] ?? a.reversible} | ${notes} |`);
  }
  push('');
  push(es ? `Total: ${total} acciones — ${counts.low} bajo / ${counts.medium} medio / ${counts.high} alto.`
          : `Total: ${total} actions — ${counts.low} low / ${counts.medium} medium / ${counts.high} high.`);
  push('');
  push(`### 6. ${es ? 'Techo invariante' : 'Invariant ceiling'}`);
  push('');
  for (const c of stmt.invariantCeiling ?? []) push(`- \`${c.action}\` — ${c.reason}`);
  push('');
  push(`### 7. ${es ? 'Ventana de deshacer' : 'Undo window'}`);
  push('');
  push(es ? `- Ventana: **${stmt.undoWindowDays} días** desde la ejecución.`
          : `- Window: **${stmt.undoWindowDays} days** from execution.`);
  if ((stmt.irreversibleActions ?? []).length > 0) {
    push(es ? `- **No** reversibles, declaradas: ${stmt.irreversibleActions.map(a => `\`${a}\``).join(', ')}.`
            : `- Declared **not** reversible: ${stmt.irreversibleActions.map(a => `\`${a}\``).join(', ')}.`);
  }
  push('');
  push(`### 8. ${es ? 'Registro de auditoría' : 'Audit record'}`);
  push('');
  push(`- ${es ? 'Qué se guarda' : 'What is stored'}: ${(stmt.auditRecord?.fields ?? []).join('; ')}.`);
  push(`- ${es ? 'Dónde' : 'Where'}: ${stmt.auditRecord?.location}.`);
  push(`- ${es ? 'Retención' : 'Retention'}: ${stmt.auditRecord?.retention}.`);
  push(`- ${es ? 'Quién puede leerlo' : 'Readable by'}: ${(stmt.auditRecord?.readableBy ?? []).join(', ')}.`);
  push('');
  push(`### 9. ${es ? 'Dónde están los gates y qué test los fija' : 'Where the gates live and which tests pin them'}`);
  push('');
  for (const g of stmt.gates?.locations ?? []) push(`- ${g}`);
  push(`- ${es ? 'Test de clasificación' : 'Classification test'}: ${stmt.gates?.classificationTest}`);
  if (stmt.gates?.ladderVsGatesTest) push(`- ${es ? 'Test escalera↔gates' : 'Ladder↔gates test'}: ${stmt.gates.ladderVsGatesTest}`);
  push('');
  push(`### 10. ${es ? 'Latencia del descenso y botón de pánico' : 'Descent latency and kill switch'}`);
  push('');
  push(`- ${es ? 'Bajar de nivel surte efecto' : 'Lowering takes effect'}: ${stmt.descent?.latency}`);
  push(`- ${es ? 'Trabajo en vuelo' : 'Work in flight'}: ${stmt.descent?.workInFlight}`);
  push(`- Kill switch: ${stmt.descent?.killSwitch}`);
  push('');
  push('---');
  push('');
  push(es
    ? `**Conformidad declarada:** este producto afirma cumplir **P1–P7** de VAAS v1.0 para el nivel V${stmt.maxLevelOffered}. La afirmación es autodeclarada y falsable: intenta una acción de riesgo alto en el nivel declarado y comprueba si exige un humano.`
    : `**Declared conformance:** this product claims **P1–P7** of VAAS v1.0 for level V${stmt.maxLevelOffered}. The claim is self-declared and falsifiable: attempt a high-risk action at the declared level and check whether it requires a human.`);
  push('');
  return lines.join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
// Esqueleto para `init` / skeleton for `init`
// ─────────────────────────────────────────────────────────────────────────────

export function skeletonStatement(answers = {}) {
  return {
    $schema: SCHEMA_URL,
    scale: VAAS_VERSION,
    product: {
      name: answers.name ?? 'TODO: nombre del producto / product name',
      agentName: answers.agentName ?? 'TODO: nombre del agente / agent name',
      url: answers.url ?? 'https://TODO.example.com',
    },
    statementVersion: '1.0',
    date: answers.date ?? new Date().toISOString().slice(0, 10),
    maxLevelOffered: answers.maxLevelOffered ?? 3,
    vendorReservedLevels: answers.vendorReservedLevels ?? [],
    defaultLevel: 0,
    whoMayChange: {
      roles: answers.roles ?? ['TODO: p. ej. owner, admin'],
      vendorMayChangeUnilaterally: false,
      notes: '',
    },
    riskCriteria: {
      low: 'TODO: interno, del todo reversible, sin efecto contable ni legal.',
      medium: 'TODO: interno pero consecuente; reversible con esfuerzo.',
      high: 'TODO: dinero, efecto fiscal o legal, y toda comunicación que salga de la organización.',
      uncataloguedAction: 'high',
    },
    actionCatalogue: [
      { action: 'TODO-lowRiskAction', risk: 'low', reversible: 'yes', undoMechanism: 'TODO: cómo se deshace' },
      { action: 'TODO-mediumRiskAction', risk: 'medium', reversible: 'with-effort', notes: 'TODO' },
      { action: 'TODO-highRiskAction', risk: 'high', reversible: 'no', notes: 'TODO: por qué es alto' },
    ],
    invariantCeiling: [
      { action: 'TODO-highRiskAction', reason: 'TODO: motivo de negocio, no riesgo calculado.' },
    ],
    undoWindowDays: answers.undoWindowDays ?? 7,
    irreversibleActions: ['TODO-highRiskAction'],
    auditRecord: {
      fields: ['acción y argumentos', 'clase de riesgo', 'marca de ejecución automática', 'fecha', 'datos de reversión', 'quién deshizo', 'cuándo'],
      location: 'TODO: tabla o sistema',
      retention: 'TODO: p. ej. vida del tenant',
      readableBy: ['TODO: roles'],
    },
    gates: {
      locations: ['TODO: archivo/función de cada gate'],
      classificationTest: 'TODO: test que fija la clasificación',
      ladderVsGatesTest: 'TODO: test que ata este documento a las constantes de los gates',
    },
    descent: {
      latency: 'TODO: p. ej. inmediata — el nivel se lee en cada ejecución',
      workInFlight: 'TODO: qué pasa con lo que está en vuelo',
      killSwitch: 'TODO: qué es y quién lo acciona',
    },
    conformsToProperties: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Self-test (P7: los gates viven en código, bajo test — este fichero también)
// ─────────────────────────────────────────────────────────────────────────────

export function runSelfTest() {
  const failures = [];
  let count = 0;
  const assert = (cond, name) => { count++; if (!cond) failures.push(name); };

  const fixture = {
    scale: 'VAAS-1.0',
    product: { name: 'Demo', agentName: 'DemoBot', url: 'https://demo.example.com' },
    statementVersion: '1.0',
    date: '2026-08-12',
    maxLevelOffered: 4,
    vendorReservedLevels: [4],
    defaultLevel: 0,
    whoMayChange: { roles: ['owner'], vendorMayChangeUnilaterally: false },
    riskCriteria: { low: 'interno y reversible', medium: 'interno consecuente', high: 'dinero y comunicación externa', uncataloguedAction: 'high' },
    actionCatalogue: [
      { action: 'createTask', risk: 'low', reversible: 'yes', undoMechanism: 'se borra' },
      { action: 'moveStage', risk: 'medium', reversible: 'with-effort' },
      { action: 'sendEmail', risk: 'high', reversible: 'no' },
      { action: 'registerPayment', risk: 'high', reversible: 'no' },
    ],
    invariantCeiling: [{ action: 'registerPayment', reason: 'dinero' }],
    undoWindowDays: 7,
    irreversibleActions: ['sendEmail'],
    auditRecord: { fields: ['acción', 'clase', 'fecha'], location: 'tabla audit', retention: 'vida del tenant', readableBy: ['owner'] },
    gates: { locations: ['gate.ts'], classificationTest: 'gate.test.ts', ladderVsGatesTest: 'ladder.test.ts' },
    descent: { latency: 'inmediata', workInFlight: 'se pausa', killSwitch: 'bajar a V0' },
    conformsToProperties: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'],
  };

  // — validación: la declaración de referencia pasa limpia
  const v = validateStatement(fixture);
  assert(v.valid, 'fixture validates');
  assert(v.warnings.length === 0, `fixture has no warnings (got: ${v.warnings.map(w => w.code).join(',')})`);

  // — cada comprobación se dispara con la mutación que la viola
  const mutate = (fn) => { const s = structuredClone(fixture); fn(s); return validateStatement(s); };
  assert(!mutate(s => { delete s.gates; }).valid, 'missing field fires');
  assert(!mutate(s => { s.scale = 'VAAS-2.0'; }).valid, 'scale mismatch fires');
  assert(!mutate(s => { s.defaultLevel = 1; }).valid, 'P4 default level fires');
  assert(!mutate(s => { s.riskCriteria.uncataloguedAction = 'low'; }).valid, 'P4 uncatalogued fires');
  assert(!mutate(s => { s.actionCatalogue[0].reversible = 'no'; }).valid, 'P3 low must be reversible');
  assert(!mutate(s => { delete s.actionCatalogue[0].undoMechanism; }).valid, 'P3 low needs undoMechanism');
  assert(!mutate(s => { s.invariantCeiling = []; }).valid, 'P2 empty ceiling fires');
  assert(!mutate(s => { s.undoWindowDays = 0; }).valid, 'P3 undo window fires');
  assert(!mutate(s => { s.conformsToProperties = ['P1']; }).valid, 'incomplete properties fires');
  assert(!mutate(s => { s.actionCatalogue.push({ ...s.actionCatalogue[0] }); }).valid, 'duplicate action fires');
  assert(!mutate(s => { s.irreversibleActions = ['createTask']; }).valid, 'irreversible contradiction fires');
  assert(!mutate(s => { s.date = '2026-13-99'; }).valid, 'bad date fires');
  assert(!mutate(s => { s.maxLevelOffered = 6; }).valid, 'V6 without federation fires');
  assert(mutate(s => { s.maxLevelOffered = 5; s.vendorReservedLevels = [4]; }).warnings.some(w => w.code === 'high-level-not-reserved'), 'V5 unreserved warns');
  assert(mutate(s => { s.whoMayChange.vendorMayChangeUnilaterally = true; }).warnings.some(w => w.code === 'vendor-unilateral'), 'vendor unilateral warns');
  assert(mutate(s => { delete s.gates.ladderVsGatesTest; }).warnings.some(w => w.code === 'missing-ladder-test'), 'missing ladder test warns');
  assert(mutate(s => { delete s.irreversibleActions; }).warnings.some(w => w.code === 'unlisted-irreversible'), 'unlisted irreversible warns');
  assert(mutate(s => { s.product.url = 'http://demo.example.com'; }).warnings.some(w => w.code === 'insecure-url'), 'insecure url warns');
  {
    const s = structuredClone(fixture);
    s.maxLevelOffered = 6;
    s.vendorReservedLevels = [4, 5, 6];
    s.federation = { counterparties: [{ name: 'Other', statementUrl: 'https://other.example.com/autonomy-statement.json' }], correlationIdField: 'correlationId' };
    assert(validateStatement(s).valid, 'V6 with federation validates');
  }

  // — el gate implementa la matriz canónica
  const gate = createGate(fixture);
  assert(gate.decide('registerPayment', 4).outcome === 'human', 'ceiling wins at max level (P2)');
  assert(gate.decide('unknownAction', 4).outcome === 'human', 'uncatalogued is high risk (P4)');
  assert(gate.decide('unknownAction', 4).riskClass === 'high', 'uncatalogued classified high');
  assert(gate.decide('sendEmail', 4).outcome === 'human', 'high risk requires human');
  assert(gate.decide('createTask', 3).outcome === 'execute', 'low risk executes at V3');
  assert(gate.decide('createTask', 4).outcome === 'execute', 'low risk executes at V4 (P1 monotonic)');
  assert(gate.decide('createTask', 2).outcome === 'propose', 'low risk proposes at V2');
  assert(gate.decide('moveStage', 3).outcome === 'propose', 'medium risk proposes at V3');
  assert(gate.decide('moveStage', 2).outcome === 'propose', 'medium risk proposes at V2');
  assert(gate.decide('createTask', 1).outcome === 'human', 'below V2 there is no tray');
  assert(gate.decide('createTask', 0).outcome === 'human', 'V0 writes only on direct order');
  assert(gate.decide('createTask', 99).outcome === 'execute', 'level above max clamps to max, not beyond');
  assert(gate.decide('createTask', 99).level === 4, 'clamped level reported');
  assert(gate.decide('createTask', -1).outcome === 'human', 'invalid level treated as V0 (P4)');
  assert(gate.decide('createTask', '3').outcome === 'human', 'non-integer level treated as V0 (P4)');
  assert(gate.decide('createTask', 3).obligations.some(o => o.startsWith('undo-within:7')), 'execute carries undo obligation (P3)');
  assert(gate.onFailure('createTask').outcome === 'propose', 'failure degrades to proposal, never silence (P4)');
  assert(gate.matrix().rows.at(-1).action === '(uncatalogued)', 'matrix includes uncatalogued row');
  assert(gate.matrix().rows.at(-1).outcomes.every(o => o === 'human'), 'uncatalogued row is all human');

  // — monotonía (P1): subir de nivel nunca quita autoridad
  const rank = { human: 0, propose: 1, execute: 2 };
  for (const row of gate.matrix().rows) {
    for (let n = 1; n < row.outcomes.length; n++) {
      assert(rank[row.outcomes[n]] >= rank[row.outcomes[n - 1]], `monotonic: ${row.action} V${n - 1}→V${n}`);
    }
  }

  // — gate estricto: una declaración inválida no crea gate
  let threw = false;
  try { createGate({ scale: 'VAAS-1.0' }); } catch { threw = true; }
  assert(threw, 'strict gate throws on invalid statement');

  // — federación V6
  const other = structuredClone(fixture);
  other.product = { name: 'Other', agentName: 'OtherBot', url: 'https://other.example.com' };
  other.undoWindowDays = 3;
  other.invariantCeiling = [{ action: 'sendEmail', reason: 'externo' }];
  other.actionCatalogue = [
    { action: 'createTask', risk: 'low', reversible: 'yes', undoMechanism: 'se borra' },
    { action: 'moveStage', risk: 'low', reversible: 'yes', undoMechanism: 'se revierte' },
    { action: 'sendEmail', risk: 'high', reversible: 'no' },
  ];
  other.irreversibleActions = [];
  const fed = federate(fixture, other);
  assert(fed.undoWindowDays === 3, 'federated undo window is the shorter one');
  assert(fed.ceiling.includes('registerPayment') && fed.ceiling.includes('sendEmail'), 'federated ceiling is the union');
  assert(fed.decide('createTask', 3, 3).outcome === 'execute', 'federated low+low executes at 3/3');
  assert(fed.decide('createTask', 3, 2).outcome === 'human', 'federated needs BOTH levels ≥ 3');
  assert(fed.decide('moveStage', 4, 4).outcome === 'human', 'risk resolves to the more severe side');
  assert(fed.decide('sendEmail', 4, 4).outcome === 'human', 'union ceiling requires human');
  assert(fed.decide('onlyInOneCatalogue', 4, 4).outcome === 'human', 'intersection: missing on one side = uncatalogued');

  // — badge
  assert(badgeSvg(3).includes('V3'), 'badge renders level');
  let badgeThrew = false;
  try { badgeSvg(5); } catch { badgeThrew = true; }
  assert(badgeThrew, 'badge refuses V5/V6 (reserved in VAAS 1.0)');

  // — render
  const md = statementToMarkdown(fixture, 'es');
  assert(md.includes('### 10.'), 'markdown has the ten fields');
  assert(md.includes('`registerPayment`'), 'markdown lists ceiling actions');
  assert(statementToMarkdown(fixture, 'en').includes('Invariant ceiling'), 'english render works');

  // — el esqueleto de init NO valida hasta que se rellenan los TODO
  assert(!validateStatement(skeletonStatement()).valid, 'skeleton fails until TODOs are filled');

  return { passed: count - failures.length, failed: failures.length, total: count, failures };
}

// ─────────────────────────────────────────────────────────────────────────────
// CLI
// ─────────────────────────────────────────────────────────────────────────────

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = s => paint('1', s);
const dim = s => paint('2', s);
const red = s => paint('31', s);
const green = s => paint('32', s);
const yellow = s => paint('33', s);
const cyan = s => paint('36', s);

const OUTCOME_PAINT = { execute: green, propose: yellow, human: red };

function readStatement(file, locale) {
  if (!file) fail(locale === 'es' ? 'Falta la ruta del statement JSON.' : 'Missing path to the statement JSON.');
  if (!existsSync(file)) fail(locale === 'es' ? `No existe el fichero: ${file}` : `File not found: ${file}`);
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    fail(locale === 'es' ? `JSON inválido en ${file}: ${e.message}` : `Invalid JSON in ${file}: ${e.message}`);
  }
}

function fail(msg) {
  process.stderr.write(red(`✗ ${msg}`) + '\n');
  process.exit(2);
}

function printFindings(result, locale) {
  for (const f of result.errors) {
    process.stdout.write(`  ${red('✗')} ${findingMessage(f, locale)} ${dim(`[${f.path}]`)}\n`);
  }
  for (const f of result.warnings) {
    process.stdout.write(`  ${yellow('⚠')} ${findingMessage(f, locale)} ${dim(`[${f.path}]`)}\n`);
  }
}

function footer(locale) {
  const msg = locale === 'es'
    ? `Si esto te sirve: ⭐ ${REPO_URL} · cita el paper (DOI ${PAPER_DOI}) · ${CANONICAL_URL}`
    : `If this helps you: ⭐ ${REPO_URL} · cite the paper (DOI ${PAPER_DOI}) · ${CANONICAL_URL}`;
  process.stdout.write('\n' + dim(msg) + '\n');
}

function helpText(locale) {
  const es = locale === 'es';
  return `
${bold(`vaas.mjs — Escala Vergara de Autonomía Agéntica (VAAS) v1.0 · ${es ? 'implementación de referencia' : 'reference implementation'} ${MODULE_VERSION}`)}
${dim(CANONICAL_URL)}

${bold(es ? 'Uso:' : 'Usage:')} node vaas.mjs <${es ? 'orden' : 'command'}> [...]

  ${cyan('init')} [fichero.json]           ${es ? 'crea el esqueleto de tu Declaración de Autonomía' : 'create your Autonomy Statement skeleton'}
  ${cyan('validate')} <fichero.json>       ${es ? 'valida schema + coherencia P1–P7 (exit 0/1)' : 'validate schema + P1–P7 coherence (exit 0/1)'}
  ${cyan('matrix')} <fichero.json>         ${es ? 'la matriz nivel × riesgo, acción a acción' : 'the level × risk matrix, action by action'}
  ${cyan('decide')} <fichero.json> <${es ? 'acción' : 'action'}> <${es ? 'nivel' : 'level'}>
                                ${es ? 'qué haría el gate: ejecuta, propuesta o humano' : 'what the gate would do: execute, proposal or human'}
  ${cyan('render')} <fichero.json>         ${es ? 'la Declaración en Markdown (los diez campos)' : 'the Statement as Markdown (the ten fields)'}
  ${cyan('badge')} <fichero.json | 0-4>    ${es ? 'el badge SVG del nivel (se niega en V5/V6)' : 'the level badge SVG (refuses V5/V6)'}
  ${cyan('federate')} <a.json> <b.json> --levels <nA> <nB> [--action <a>]
                                ${es ? 'composición V6: intersección, unión, ventana mínima' : 'V6 composition: intersection, union, shortest window'}
  ${cyan('selftest')}                      ${es ? 'la suite embebida (P7: el gate vive bajo test)' : 'the embedded suite (P7: the gate lives under test)'}
  ${cyan('schema')}                        ${es ? 'URL del JSON Schema oficial' : 'official JSON Schema URL'}

${bold(es ? 'Opciones:' : 'Options:')}
  --lang es|en    ${es ? 'idioma de salida (por defecto: el de tu terminal)' : 'output language (default: your terminal locale)'}
  --json          ${es ? 'salida en JSON para CI' : 'JSON output for CI'}
  --out <fichero> ${es ? 'escribe la salida a un fichero' : 'write output to a file'}

${bold(es ? 'La matriz canónica:' : 'The canonical matrix:')}
  ${es ? 'techo invariante → humano · riesgo alto → humano · bajo y nivel ≥ 3 → ejecuta' : 'invariant ceiling → human · high risk → human · low and level ≥ 3 → execute'}
  ${es ? 'resto → propuesta (desde V2) · no catalogada → riesgo alto · fallo → propuesta' : 'otherwise → proposal (from V2) · uncatalogued → high risk · failure → proposal'}
`;
}

async function cliInit(file, locale, jsonOut) {
  const es = locale === 'es';
  const target = file ?? 'autonomy-statement.json';
  if (existsSync(target)) fail(es ? `Ya existe ${target}: no lo piso.` : `${target} already exists: refusing to overwrite.`);
  const skeleton = skeletonStatement();

  if (process.stdin.isTTY && !jsonOut) {
    const { createInterface } = await import('node:readline/promises');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const ask = async (q, def) => (await rl.question(`${cyan('?')} ${q}${def !== undefined ? dim(` (${def})`) : ''}: `)).trim() || def;
    process.stdout.write(bold(es ? '\nDeclaración de Autonomía — VAAS v1.0\n\n' : '\nAutonomy Statement — VAAS v1.0\n\n'));
    skeleton.product.name = await ask(es ? 'Nombre del producto' : 'Product name', skeleton.product.name);
    skeleton.product.agentName = await ask(es ? 'Nombre del agente' : 'Agent name', skeleton.product.agentName);
    skeleton.product.url = await ask('URL', skeleton.product.url);
    const max = parseInt(await ask(es ? 'Nivel máximo ofrecido (0–4)' : 'Maximum level offered (0–4)', '3'), 10);
    skeleton.maxLevelOffered = isLevel(max) ? max : 3;
    const roles = await ask(es ? 'Roles que pueden cambiar el nivel (coma)' : 'Roles that may change the level (comma)', 'owner, admin');
    skeleton.whoMayChange.roles = roles.split(',').map(s => s.trim()).filter(Boolean);
    const days = parseInt(await ask(es ? 'Ventana de deshacer (días)' : 'Undo window (days)', '7'), 10);
    skeleton.undoWindowDays = isInt(days) && days >= 1 ? days : 7;
    rl.close();
  }

  writeFileSync(target, JSON.stringify(skeleton, null, 2) + '\n');
  process.stdout.write(green(`✓ ${target}`) + '\n');
  process.stdout.write((es
    ? `\nSiguientes pasos:\n  1. Sustituye cada TODO — sobre todo el catálogo: TODAS tus acciones de escritura.\n  2. node vaas.mjs validate ${target}\n  3. node vaas.mjs render ${target} --out declaracion.md  → publícala donde un cliente pueda leerla.\n`
    : `\nNext steps:\n  1. Replace every TODO — above all the catalogue: ALL your write actions.\n  2. node vaas.mjs validate ${target}\n  3. node vaas.mjs render ${target} --out statement.md  → publish it where a customer can read it.\n`));
}

function cliValidate(file, locale, jsonOut) {
  const es = locale === 'es';
  const stmt = readStatement(file, locale);
  const result = validateStatement(stmt);
  if (jsonOut) {
    process.stdout.write(JSON.stringify({ valid: result.valid, errors: result.errors, warnings: result.warnings }, null, 2) + '\n');
  } else {
    const name = stmt?.product?.name ? ` — ${stmt.product.name}` : '';
    process.stdout.write(bold(`VAAS validate${name}\n`));
    printFindings(result, locale);
    if (result.valid) {
      const lvl = stmt.maxLevelOffered;
      process.stdout.write(green(es
        ? `✓ Declaración válida (V${lvl} máx · ${stmt.actionCatalogue.length} acciones · techo de ${stmt.invariantCeiling.length} · deshacer ${stmt.undoWindowDays} días)`
        : `✓ Valid Statement (V${lvl} max · ${stmt.actionCatalogue.length} actions · ceiling of ${stmt.invariantCeiling.length} · ${stmt.undoWindowDays}-day undo)`) + '\n');
      if (result.warnings.length > 0) {
        process.stdout.write(yellow(es ? `  con ${result.warnings.length} aviso(s) que merecen mirada.` : `  with ${result.warnings.length} warning(s) worth a look.`) + '\n');
      }
      footer(locale);
    } else {
      process.stdout.write(red(es
        ? `✗ ${result.errors.length} error(es): la afirmación de nivel no se sostiene hasta corregirlos.`
        : `✗ ${result.errors.length} error(s): the level claim does not hold until they are fixed.`) + '\n');
    }
  }
  process.exit(result.valid ? 0 : 1);
}

function cliMatrix(file, locale) {
  const es = locale === 'es';
  const stmt = readStatement(file, locale);
  const gate = createGate(stmt, { strict: false });
  const { levels, rows } = gate.matrix();
  const short = { execute: 'E', propose: 'P', human: 'H' };
  const nameW = Math.max(...rows.map(r => r.action.length), 6) + 2;
  process.stdout.write(bold(`${stmt.product?.name ?? ''} · ${es ? 'matriz nivel × riesgo' : 'level × risk matrix'} (${VAAS_VERSION})\n\n`));
  process.stdout.write('  ' + (es ? 'Acción' : 'Action').padEnd(nameW) + (es ? 'Riesgo' : 'Risk').padEnd(8) + levels.map(n => `V${n}`.padEnd(4)).join('') + '\n');
  for (const row of rows) {
    const cells = row.outcomes.map(o => OUTCOME_PAINT[o](short[o].padEnd(4))).join('');
    process.stdout.write('  ' + row.action.padEnd(nameW) + row.riskClass.padEnd(8) + cells + '\n');
  }
  process.stdout.write('\n  ' + dim(es
    ? `E = ejecuta (auditada, deshacer ${gate.undoWindowDays} días) · P = propuesta a la bandeja · H = humano`
    : `E = execute (audited, ${gate.undoWindowDays}-day undo) · P = proposal to the tray · H = human`) + '\n');
}

function cliDecide(file, action, level, locale, jsonOut) {
  const es = locale === 'es';
  if (!action || level === undefined) fail(es ? 'Uso: decide <fichero.json> <acción> <nivel>' : 'Usage: decide <file.json> <action> <level>');
  const stmt = readStatement(file, locale);
  const gate = createGate(stmt, { strict: false });
  const d = gate.decide(action, Number.parseInt(level, 10));
  if (jsonOut) return void process.stdout.write(JSON.stringify(d, null, 2) + '\n');
  const label = OUTCOME_PAINT[d.outcome](bold(OUTCOME_LABEL[locale][d.outcome].toUpperCase()));
  process.stdout.write(`${label} — ${RULE_LABEL[d.rule]?.[locale] ?? d.rule}\n`);
  process.stdout.write(dim(`  ${es ? 'acción' : 'action'}: ${action} · ${es ? 'riesgo' : 'risk'}: ${d.riskClass} · ${es ? 'nivel' : 'level'}: V${d.level}`) + '\n');
  if (d.obligations.length > 0) process.stdout.write(dim(`  ${es ? 'obligaciones' : 'obligations'}: ${d.obligations.join(' · ')}`) + '\n');
}

function cliBadge(arg, locale, outFile) {
  const es = locale === 'es';
  let level;
  if (/^\d$/.test(arg ?? '')) level = Number(arg);
  else if (arg) {
    const stmt = readStatement(arg, locale);
    level = Math.min(stmt.maxLevelOffered ?? 0, MAX_CLAIMABLE_LEVEL);
  } else {
    fail(es ? 'Uso: badge <fichero.json | nivel 0-4>' : 'Usage: badge <file.json | level 0-4>');
  }
  let svg;
  try { svg = badgeSvg(level); } catch (e) { fail(e.message); }
  const target = outFile ?? `vaas-v${level}.svg`;
  writeFileSync(target, svg);
  process.stdout.write(green(`✓ ${target}`) + '\n');
  process.stdout.write(dim(es
    ? `[![VAAS V${level}](${CANONICAL_URL}badges/vaas-v${level}.svg)](https://tu-dominio.com/autonomy-statement)`
    : `[![VAAS V${level}](${CANONICAL_URL}badges/vaas-v${level}.svg)](https://your-domain.com/autonomy-statement)`) + '\n');
}

function cliFederate(fileA, fileB, levels, action, locale, jsonOut) {
  const es = locale === 'es';
  if (!fileA || !fileB || levels.length !== 2) {
    fail(es ? 'Uso: federate <a.json> <b.json> --levels <nA> <nB> [--action <acción>]' : 'Usage: federate <a.json> <b.json> --levels <nA> <nB> [--action <action>]');
  }
  const a = readStatement(fileA, locale);
  const b = readStatement(fileB, locale);
  let fed;
  try { fed = federate(a, b); } catch (e) { fail(e.message); }
  const [lA, lB] = levels.map(n => Number.parseInt(n, 10));

  if (action) {
    const d = fed.decide(action, lA, lB);
    if (jsonOut) return void process.stdout.write(JSON.stringify(d, null, 2) + '\n');
    const label = OUTCOME_PAINT[d.outcome](bold((OUTCOME_LABEL[locale][d.outcome] ?? d.outcome).toUpperCase()));
    process.stdout.write(`${label} — ${RULE_LABEL[d.rule]?.[locale] ?? d.rule}\n`);
    return;
  }
  const actions = [...new Set([...a.actionCatalogue.map(x => x.action), ...b.actionCatalogue.map(x => x.action)])];
  const rows = actions.map(x => ({ action: x, ...fed.decide(x, lA, lB) }));
  if (jsonOut) return void process.stdout.write(JSON.stringify({ undoWindowDays: fed.undoWindowDays, ceiling: fed.ceiling, decisions: rows }, null, 2) + '\n');
  process.stdout.write(bold(es
    ? `Composición V6 — ${a.product.name} (V${lA}) ⇄ ${b.product.name} (V${lB})\n\n`
    : `V6 composition — ${a.product.name} (V${lA}) ⇄ ${b.product.name} (V${lB})\n\n`));
  const nameW = Math.max(...actions.map(x => x.length)) + 2;
  for (const r of rows) {
    const label = OUTCOME_PAINT[r.outcome]((OUTCOME_LABEL[locale][r.outcome] ?? r.outcome).padEnd(10));
    process.stdout.write(`  ${r.action.padEnd(nameW)}${label}${dim(RULE_LABEL[r.rule]?.[locale] ?? r.rule)}\n`);
  }
  process.stdout.write('\n' + dim(es
    ? `techo efectivo (unión): ${fed.ceiling.join(', ')} · ventana efectiva: ${fed.undoWindowDays} días · auditoría bilateral con id de correlación`
    : `effective ceiling (union): ${fed.ceiling.join(', ')} · effective window: ${fed.undoWindowDays} days · bilateral audit with correlation id`) + '\n');
}

function cliSelfTest(locale, jsonOut) {
  const es = locale === 'es';
  const r = runSelfTest();
  if (jsonOut) return void (process.stdout.write(JSON.stringify(r, null, 2) + '\n'), process.exit(r.failed === 0 ? 0 : 1));
  if (r.failed === 0) {
    process.stdout.write(green(es ? `✓ ${r.total}/${r.total} comprobaciones en verde.` : `✓ ${r.total}/${r.total} checks green.`) + '\n');
    process.stdout.write(dim(es
      ? 'P7 aplicado a este fichero: la matriz, el validador, la federación y el badge viven bajo test.'
      : 'P7 applied to this file: the matrix, the validator, federation and the badge live under test.') + '\n');
    footer(locale);
  } else {
    process.stdout.write(red(`✗ ${r.failed}/${r.total}:`) + '\n');
    for (const f of r.failures) process.stdout.write(`  ${red('✗')} ${f}\n`);
  }
  process.exit(r.failed === 0 ? 0 : 1);
}

async function main(argv) {
  const args = [];
  const flags = { levels: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') flags.json = true;
    else if (a === '--lang') flags.lang = argv[++i];
    else if (a === '--out') flags.out = argv[++i];
    else if (a === '--action') flags.action = argv[++i];
    else if (a === '--levels') { flags.levels = [argv[++i], argv[++i]]; }
    else args.push(a);
  }
  const locale = detectLocale(flags.lang);
  const [cmd, ...rest] = args;

  // --out: redirige stdout de los comandos que generan texto
  if (flags.out && ['render', 'schema'].includes(cmd)) {
    const chunks = [];
    process.stdout.write = (s) => (chunks.push(s), true);
    process.on('exit', () => writeFileSync(flags.out, chunks.join('')));
  }

  switch (cmd) {
    case undefined:
    case 'help': case '--help': case '-h':
      process.stdout.write(helpText(locale)); break;
    case 'version': case '--version': case '-v':
      process.stdout.write(`vergara-scale ${MODULE_VERSION} (${VAAS_VERSION})\n`); break;
    case 'init': await cliInit(rest[0], locale, flags.json); break;
    case 'validate': cliValidate(rest[0], locale, flags.json); break;
    case 'matrix': cliMatrix(rest[0], locale); break;
    case 'decide': cliDecide(rest[0], rest[1], rest[2], locale, flags.json); break;
    case 'render': {
      const stmt = readStatement(rest[0], locale);
      process.stdout.write(statementToMarkdown(stmt, locale) + '\n');
      break;
    }
    case 'badge': cliBadge(rest[0], locale, flags.out); break;
    case 'federate': cliFederate(rest[0], rest[1], flags.levels, flags.action, locale, flags.json); break;
    case 'selftest': cliSelfTest(locale, flags.json); break;
    case 'schema': process.stdout.write(SCHEMA_URL + '\n'); break;
    default:
      fail(locale === 'es' ? `Orden desconocida: ${cmd}. Prueba: node vaas.mjs help` : `Unknown command: ${cmd}. Try: node vaas.mjs help`);
  }
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  main(process.argv.slice(2)).catch(e => fail(e.message));
}
