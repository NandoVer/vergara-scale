#!/usr/bin/env node
/**
 * vaas.mjs: The Vergara Agentic Autonomy Scale (VAAS) v1.1
 * Reference implementation. Single file. Zero dependencies. Node ≥ 18.
 *
 *   Canonical definition:
 *     https://fernandovergara.com/escala-vergara/   (English: /en/vergara-scale/)
 *   Paper:   DOI 10.5281/zenodo.21893260 (all versions) · v1.1: 10.5281/zenodo.24686999
 *   Repo:    https://github.com/NandoVer/vergara-scale
 *   Licence: CC BY 4.0 · © 2026 Fernando Vergara
 *
 * Reads and validates both VAAS-1.0 and VAAS-1.1 statements.
 *
 * As a CLI:
 *   node vaas.mjs help
 *   node vaas.mjs init                        # creates your autonomy-statement.json
 *   node vaas.mjs validate statement.json     # schema + P1-P7 coherence
 *   node vaas.mjs matrix   statement.json     # level × risk matrix, action by action
 *   node vaas.mjs decide   statement.json createTask 3
 *   node vaas.mjs decide   statement.json createTask 0 --origin requested --surface "Chat"
 *   node vaas.mjs digest   statement.json     # digest of the normative fields (P6)
 *   node vaas.mjs render   statement.json     # Autonomy Statement as Markdown
 *   node vaas.mjs badge    statement.json     # badge SVG
 *   node vaas.mjs federate a.json b.json --levels 3 3   # V6 composition
 *   node vaas.mjs selftest                    # the embedded suite (P7)
 *
 * As a library:
 *   import { createGate, validateStatement, federate } from './vaas.mjs'
 *   const gate = createGate(statement)
 *   gate.decide('createTask', 3)   // → { outcome: 'execute', ... }
 *
 * The level alone never makes the decision: it is made by the level × risk class
 * matrix, with an invariant ceiling no level ever clears and fail-safe defaults
 * (P4): an uncatalogued action is high risk; an invalid level is V0; a failure
 * while executing degrades to a proposal, never to silence.
 *
 * What's new in 1.1 (all backward compatible: a valid 1.0 statement stays valid):
 *   · Action ORIGIN: the level measures the agent's INITIATIVE (origin
 *     «proactive»). What a person asks for (origin «requested») is decided by
 *     the rule published in `humanRequestedActions`, and the ceiling governs both.
 *   · Third-party content lock: with third-party text in front of the model,
 *     no requested write executes without confirmation.
 *   · Catalogue: `initiative` (can the agent propose it, or does it only run
 *     when asked?) and `persistsToAgentContext` (writes into what the agent will
 *     read as instruction: never low risk).
 *   · Exercised autonomy: full destination of proposals, highest level actually
 *     exercised, and a warning when the level distribution promises more.
 *   · `digest`: a fingerprint of the normative fields, so a test can detect that
 *     the catalogue changed and the statement was not versioned.
 */

import { readFileSync, writeFileSync, existsSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import process from 'node:process';

// ─────────────────────────────────────────────────────────────────────────────
// Scale constants
// ─────────────────────────────────────────────────────────────────────────────

export const VAAS_VERSION = 'VAAS-1.1';
/** Scale versions this file can read. 1.1 is a superset of 1.0. */
export const SUPPORTED_SCALES = Object.freeze(['VAAS-1.0', 'VAAS-1.1']);
export const MODULE_VERSION = '1.1.0';
export const CANONICAL_URL = 'https://fernandovergara.com/escala-vergara/';
export const PAPER_DOI = '10.5281/zenodo.21893260';
export const REPO_URL = 'https://github.com/NandoVer/vergara-scale';

/** Levels V0-V6. `grant` = the smallest increment of authority each one confers. */
export const LEVELS = Object.freeze([
  { n: 0, es: 'Consulta',   en: 'Responder',        grantEs: 'nada: escribe solo por orden directa y confirmada', grantEn: 'nothing: writes only on direct, confirmed order' },
  { n: 1, es: 'Asistente',  en: 'Briefer',          grantEs: 'dirigirse a ti sin que se lo pidas',                 grantEn: 'addressing you unprompted' },
  { n: 2, es: 'Copiloto',   en: 'Proposer',         grantEs: 'preparar trabajo: propuestas aprobadas una a una',   grantEn: 'preparing work: proposals approved one by one' },
  { n: 3, es: 'Autopiloto', en: 'Bounded executor', grantEs: 'ejecutar lo de riesgo bajo, auditado y con deshacer', grantEn: 'executing low-risk actions, audited and undoable' },
  { n: 4, es: 'Gestor',     en: 'Mission manager',  grantEs: 'encadenar ejecuciones hacia un objetivo, con topes',  grantEn: 'chaining executions toward a goal, with caps' },
  { n: 5, es: 'Multiagente', en: 'Orchestrator',    grantEs: 'delegar en subagentes que heredan todos los techos',  grantEn: 'delegating to sub-agents that inherit every ceiling' },
  { n: 6, es: 'Federado',   en: 'Federated',        grantEs: 'actuar entre organizaciones bajo reglas de composición', grantEn: 'acting across organisations under composition rules' },
]);

/** V5 and V6 are specified but reserved in VAAS 1.x: nobody can claim conformance to them today. */
export const MAX_CLAIMABLE_LEVEL = 4;

/** The right to propose is granted by V2; auto-execution by V3; missions by V4. */
export const PROPOSALS_MIN_LEVEL = 2;
export const EXECUTION_MIN_LEVEL = 3;
export const MISSIONS_MIN_LEVEL = 4;

const RISKS = ['low', 'medium', 'high'];
const REVERSIBLE = ['yes', 'with-effort', 'no'];
const PROPERTIES = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'];

/** Who took the initiative. The level only governs «proactive». */
export const ORIGINS = Object.freeze(['proactive', 'requested']);
/** Highest risk class a surface executes when a person asks. Never «high». */
const REQUEST_CAPS = ['none', 'low', 'medium'];
const INITIATIVES = ['agent', 'requested-only'];
const CEILING_BASIS = ['policy', 'risk-class'];
/** Days after which a `date` older than the live data deserves a warning. */
const STALE_DATE_DAYS = 90;
/**
 * Fields that are NOT part of the normative claim: they change without changing
 * what the product promises. Everything else goes into the digest (`statementDigest`).
 */
const NON_NORMATIVE_FIELDS = ['$schema', 'statementVersion', 'date', 'deployedDistribution', 'exercisedAutonomy'];

// ─────────────────────────────────────────────────────────────────────────────
// Embedded official schema
// (identical to the one published at <CANONICAL_URL>autonomy-statement.schema.json)
// ─────────────────────────────────────────────────────────────────────────────

export const SCHEMA_URL = `${CANONICAL_URL}autonomy-statement.schema.json`;

const REQUIRED_FIELDS = [
  'scale', 'product', 'statementVersion', 'date', 'maxLevelOffered',
  'vendorReservedLevels', 'defaultLevel', 'whoMayChange', 'riskCriteria',
  'actionCatalogue', 'invariantCeiling', 'undoWindowDays', 'auditRecord',
  'gates', 'descent', 'conformsToProperties',
];

// ─────────────────────────────────────────────────────────────────────────────
// i18n: the CLI speaks English and Spanish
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
  'requested-executes':   { es: 'lo pidió una persona y la superficie lo permite: ejecuta, auditado como orden y no como autonomía', en: 'requested by a person and allowed on this surface: executes, audited as an order, not as autonomy' },
  'requested-needs-confirmation': { es: 'lo pidió una persona, pero esta superficie no lo ejecuta sin confirmar esa acción concreta', en: 'requested by a person, but this surface does not execute it without confirming that specific action' },
  'untrusted-context-lock': { es: 'cerrojo: hay contenido de terceros delante del modelo, toda escritura pedida exige confirmación', en: 'lock: third-party content is in front of the model, every requested write needs confirmation' },
  'not-agent-initiable':  { es: 'el agente no puede iniciarla: solo existe cuando una persona la pide', en: 'the agent cannot initiate it: it only exists when a person asks for it' },
  'failure-degrades':     { es: 'fallo al ejecutar: degrada a propuesta pendiente, nunca a silencio (P4)', en: 'execution failure: degrades to a pending proposal, never to silence (P4)' },
  'federated-execute':    { es: 'riesgo bajo en ambos catálogos y ambos niveles ≥ 3: ejecuta con auditoría bilateral', en: 'low risk in both catalogues and both levels ≥ 3: executes with bilateral audit' },
  'federated-human':      { es: 'la composición V6 resuelve conservadora: todo lo demás exige humano', en: 'V6 composition resolves conservatively: everything else requires a human' },
};

/** Validation finding messages. */
const FINDING_MSG = {
  'missing-field':          { es: p => `Falta el campo obligatorio «${p.path}».`, en: p => `Missing required field "${p.path}".` },
  'wrong-type':             { es: p => `«${p.path}» debería ser ${p.expected}.`, en: p => `"${p.path}" should be ${p.expected}.` },
  'empty-value':            { es: p => `«${p.path}» no puede quedar en blanco: un campo vacío invalida la afirmación de nivel.`, en: p => `"${p.path}" cannot be blank: an empty field voids the level claim.` },
  'todo-placeholder':       { es: p => `«${p.path}» sigue siendo un TODO: rellénalo antes de publicar.`, en: p => `"${p.path}" is still a TODO: fill it in before publishing.` },
  'scale-mismatch':         { es: p => `«scale» debe ser una de: ${SUPPORTED_SCALES.join(', ')} (encontrado: ${p.got}).`, en: p => `"scale" must be one of: ${SUPPORTED_SCALES.join(', ')} (found: ${p.got}).` },
  'self-service-above-max': { es: p => `«selfServiceMaxLevel» (V${p.got}) no puede superar «maxLevelOffered» (V${p.max}).`, en: p => `"selfServiceMaxLevel" (V${p.got}) cannot exceed "maxLevelOffered" (V${p.max}).` },
  'low-persists-agent-context': { es: p => `«${p.action}» escribe en lo que el agente leerá después como instrucción (memoria, reglas, prompt) y está clasificada de riesgo bajo. Una frase colada en un correo se volvería instrucción permanente sin que nadie la apruebe: como mínimo, riesgo medio.`, en: p => `"${p.action}" writes into what the agent will later read as instruction (memory, rules, prompt) and is classified low risk. A sentence planted in an email would become a standing instruction with nobody approving it: medium risk at least.` },
  'requested-path-undeclared': { es: () => `VAAS 1.1 exige «humanRequestedActions»: qué ejecuta el agente cuando una persona se lo pide, en qué superficies y hasta qué clase. El nivel solo describe la iniciativa del agente; sin este campo, la mitad de lo que el agente escribe queda fuera de la declaración.`, en: () => `VAAS 1.1 requires "humanRequestedActions": what the agent executes when a person asks, on which surfaces and up to which class. The level only describes the agent's initiative; without this field, half of what the agent writes is outside the statement.` },
  'requested-exceeds-ceiling': { es: p => `«${p.path}»: una superficie no puede ejecutar riesgo alto por orden directa. El techo no cede ante una orden (P2): los valores válidos son ${REQUEST_CAPS.join(' | ')}.`, en: p => `"${p.path}": a surface cannot execute high risk on a direct order. The ceiling does not yield to an order (P2): valid values are ${REQUEST_CAPS.join(' | ')}.` },
  'requested-no-untrusted-rule': { es: () => `«humanRequestedActions» ejecuta escrituras sin confirmación pero no declara «untrustedContentRule»: di qué pasa cuando en el contexto del modelo hay texto de terceros (correos, chats, adjuntos). Es la vía de inyección que el nivel no cubre.`, en: () => `"humanRequestedActions" executes writes without confirmation but declares no "untrustedContentRule": say what happens when third-party text (emails, chats, attachments) is in the model's context. It is the injection path the level does not cover.` },
  'proposals-overcount':    { es: p => `«exercisedAutonomy.proposals»: los destinos suman ${p.known} y el total declarado es ${p.total}. Los destinos son excluyentes.`, en: p => `"exercisedAutonomy.proposals": dispositions add up to ${p.known} but the declared total is ${p.total}. Dispositions are mutually exclusive.` },
  'proposals-undisclosed':  { es: p => `«exercisedAutonomy.proposals»: ${p.n} de ${p.total} propuestas no tienen destino declarado (¿aprobadas, caducadas, retiradas, fallidas?). Sin ese desglose no se puede saber si alguien revisa la bandeja.`, en: p => `"exercisedAutonomy.proposals": ${p.n} of ${p.total} proposals have no declared disposition (approved, expired, superseded, failed?). Without that breakdown nobody can tell whether the tray is being reviewed.` },
  'undo-exceeds-committed': { es: p => `«undoExercised» (${p.undo}) no puede superar «autonomousActionsCommitted» (${p.committed}).`, en: p => `"undoExercised" (${p.undo}) cannot exceed "autonomousActionsCommitted" (${p.committed}).` },
  'by-action-mismatch':     { es: p => `«byAction» suma ${p.sum} y «autonomousActionsCommitted» dice ${p.committed}.`, en: p => `"byAction" adds up to ${p.sum} but "autonomousActionsCommitted" says ${p.committed}.` },
  'executed-not-executable': { es: p => `«byAction» dice que «${p.action}» se auto-ejecutó, pero la matriz de esta declaración no la ejecuta en ningún nivel (${p.why}). O la declaración está desfasada o el gate falló.`, en: p => `"byAction" says "${p.action}" was auto-executed, but this statement's matrix never executes it at any level (${p.why}). Either the statement is out of date or the gate failed.` },
  'granted-above-exercised': { es: p => `Hay titulares en V${p.granted} pero lo ejercido llega a V${p.exercised === null ? '?' : p.exercised}${p.exercised === null ? ' (nada)' : ''}. Un nivel concedido no es un nivel ejercido: no cites V${p.granted} como evidencia de uso.`, en: p => `There are tenants at V${p.granted} but exercised autonomy reaches V${p.exercised === null ? '?' : p.exercised}${p.exercised === null ? ' (nothing)' : ''}. A granted level is not an exercised one: do not quote V${p.granted} as evidence of use.` },
  'reclassification-invalid': { es: p => `«${p.path}» necesita «action», «from» (low | medium | high | uncatalogued), «to» (low | medium | high) y «date» (AAAA-MM-DD).`, en: p => `"${p.path}" needs "action", "from" (low | medium | high | uncatalogued), "to" (low | medium | high) and "date" (YYYY-MM-DD).` },
  'statement-date-stale':   { es: p => `«date» (${p.date}) es ${p.days} días anterior al dato vivo (${p.asOf}). Si el catálogo o el techo han cambiado desde entonces, sube «statementVersion» y «date»; \`vaas.mjs digest\` te dice si cambiaron.`, en: p => `"date" (${p.date}) is ${p.days} days older than the live data (${p.asOf}). If the catalogue or the ceiling changed since, bump "statementVersion" and "date"; \`vaas.mjs digest\` tells you whether they did.` },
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
  'incomplete-properties':  { es: p => `Una afirmación de conformidad exige las siete propiedades P1-P7. Faltan: ${p.missing}.`, en: p => `A conformance claim requires all seven properties P1-P7. Missing: ${p.missing}.` },
  'high-level-not-reserved': { es: p => `V${p.level} está especificado pero reservado en VAAS 1.x: nadie puede declararse conforme a él hoy. Márcalo en «vendorReservedLevels».`, en: p => `V${p.level} is specified but reserved in VAAS 1.x: no one can claim conformance to it today. Mark it in "vendorReservedLevels".` },
  'federation-required':    { es: () => `Con «maxLevelOffered»: 6 el campo «federation» es obligatorio: contrapartes con su Declaración legible por máquina y el identificador de correlación. Sin ella, V6 no está disponible.`, en: () => `With "maxLevelOffered": 6 the "federation" field is required: counterparties with their machine-readable Statement and the correlation identifier. Without it, V6 is not available.` },
  'counterparty-invalid':   { es: p => `«federation.counterparties[${p.index}]» necesita «name» y «statementUrl».`, en: p => `"federation.counterparties[${p.index}]" needs "name" and "statementUrl".` },
  'insecure-url':           { es: p => `«${p.path}» debería servirse por https: una Declaración que puede alterarse en tránsito no prueba nada.`, en: p => `"${p.path}" should be served over https: a Statement that can be altered in transit proves nothing.` },
};

// ─────────────────────────────────────────────────────────────────────────────
// Validation
// ─────────────────────────────────────────────────────────────────────────────

function finding(severity, code, path, params = {}) {
  return { severity, code, path, params };
}

/** Returns the human-readable message for a finding, in the requested language. */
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
 * Validates an Autonomy Statement against the official schema and against the
 * coherence checks a JSON Schema cannot express (cross-references between
 * catalogue, ceiling, irreversible actions and properties).
 *
 * @param {object} stmt the parsed Statement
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
  if (stmt.scale !== undefined && !SUPPORTED_SCALES.includes(stmt.scale)) {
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

  // statementVersion, date. `statementVersion` is the version of THIS document
  // and each product keeps its own: it need not match the scale version
  // (`scale`). A 1.2 statement of VAAS-1.1 is normal.
  if (stmt.statementVersion !== undefined) checkStr(out, stmt, '', 'statementVersion');
  if (stmt.date !== undefined) {
    const ok = isStr(stmt.date) && /^\d{4}-\d{2}-\d{2}$/.test(stmt.date)
      && !Number.isNaN(Date.parse(`${stmt.date}T00:00:00Z`));
    if (!ok) out.push(finding('error', 'bad-date', 'date', { got: JSON.stringify(stmt.date) }));
  }

  // levels
  const max = stmt.maxLevelOffered;
  if (max !== undefined && !isLevel(max)) {
    out.push(finding('error', 'level-out-of-range', 'maxLevelOffered', { got: JSON.stringify(max) }));
  }
  if (stmt.vendorReservedLevels !== undefined) {
    if (!Array.isArray(stmt.vendorReservedLevels)) {
      out.push(finding('error', 'wrong-type', 'vendorReservedLevels', { expected: 'array' }));
    } else {
      // Reserving levels above the maximum offered is legitimate: it is the
      // «specified and reserved» stance of V5/V6 in VAAS 1.0 (P6).
      stmt.vendorReservedLevels.forEach((lvl, i) => {
        if (!isLevel(lvl)) out.push(finding('error', 'level-out-of-range', `vendorReservedLevels[${i}]`, { got: JSON.stringify(lvl) }));
      });
    }
  }
  if (stmt.defaultLevel !== undefined && stmt.defaultLevel !== 0) {
    out.push(finding('error', 'default-level-not-zero', 'defaultLevel', { got: stmt.defaultLevel }));
  }
  // selfServiceMaxLevel (1.1, optional): how high the holder can raise it alone.
  // Separates «the vendor grants it on request» from «the scale reserves it».
  if (stmt.selfServiceMaxLevel !== undefined) {
    if (!isLevel(stmt.selfServiceMaxLevel)) {
      out.push(finding('error', 'level-out-of-range', 'selfServiceMaxLevel', { got: JSON.stringify(stmt.selfServiceMaxLevel) }));
    } else if (isLevel(max) && stmt.selfServiceMaxLevel > max) {
      out.push(finding('error', 'self-service-above-max', 'selfServiceMaxLevel', { got: stmt.selfServiceMaxLevel, max }));
    }
  }
  // V5/V6: specified and reserved in VAAS 1.x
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
          // 1.1: fifth risk criterion. What the agent will read as an instruction is never low risk.
          if (a.persistsToAgentContext === true) out.push(finding('error', 'low-persists-agent-context', p, { action: name ?? p }));
        }
        if (a.initiative !== undefined && !INITIATIVES.includes(a.initiative)) {
          out.push(finding('error', 'bad-enum', `${p}.initiative`, { got: JSON.stringify(a.initiative), allowed: INITIATIVES.join(' | ') }));
        }
        if (a.persistsToAgentContext !== undefined && typeof a.persistsToAgentContext !== 'boolean') {
          out.push(finding('error', 'wrong-type', `${p}.persistsToAgentContext`, { expected: 'boolean' }));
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
        if (c.basis !== undefined && !CEILING_BASIS.includes(c.basis)) {
          out.push(finding('error', 'bad-enum', `${p}.basis`, { got: JSON.stringify(c.basis), allowed: CEILING_BASIS.join(' | ') }));
        }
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

  // irreversibleActions: coherence with the catalogue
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

  // conformsToProperties: a conformance claim requires all of P1-P7
  if (stmt.conformsToProperties !== undefined) {
    if (!Array.isArray(stmt.conformsToProperties)) {
      out.push(finding('error', 'wrong-type', 'conformsToProperties', { expected: 'array' }));
    } else {
      const missing = PROPERTIES.filter(p => !stmt.conformsToProperties.includes(p));
      if (missing.length > 0) out.push(finding('error', 'incomplete-properties', 'conformsToProperties', { missing: missing.join(', ') }));
    }
  }

  // humanRequestedActions (1.1): the path the level does NOT govern.
  const hra = stmt.humanRequestedActions;
  if (hra === undefined) {
    if (stmt.scale === 'VAAS-1.1') out.push(finding('error', 'requested-path-undeclared', 'humanRequestedActions'));
  } else if (typeof hra !== 'object' || hra === null || Array.isArray(hra)) {
    out.push(finding('error', 'wrong-type', 'humanRequestedActions', { expected: 'object' }));
  } else {
    for (const k of ['rule', 'ceiling', 'audit']) checkStr(out, hra, 'humanRequestedActions', k);
    let executesSomething = false;
    if (!Array.isArray(hra.surfaces) || hra.surfaces.length === 0) {
      out.push(finding('error', 'empty-value', 'humanRequestedActions.surfaces'));
    } else {
      hra.surfaces.forEach((sf, i) => {
        const p = `humanRequestedActions.surfaces[${i}]`;
        if (typeof sf !== 'object' || sf === null) return out.push(finding('error', 'wrong-type', p, { expected: 'object' }));
        checkStr(out, sf, p, 'surface');
        if (sf.executesUpTo === 'high') out.push(finding('error', 'requested-exceeds-ceiling', `${p}.executesUpTo`));
        else if (!REQUEST_CAPS.includes(sf.executesUpTo)) out.push(finding('error', 'bad-enum', `${p}.executesUpTo`, { got: JSON.stringify(sf.executesUpTo), allowed: REQUEST_CAPS.join(' | ') }));
        else if (sf.executesUpTo !== 'none') executesSomething = true;
      });
    }
    if (hra.untrustedContentRule !== undefined) checkStr(out, hra, 'humanRequestedActions', 'untrustedContentRule');
    else if (executesSomething) out.push(finding('warning', 'requested-no-untrusted-rule', 'humanRequestedActions.untrustedContentRule'));
  }

  // exercisedAutonomy: internal coherence and against the rest of the statement.
  const ex = stmt.exercisedAutonomy;
  if (ex !== undefined && typeof ex === 'object' && ex !== null) {
    const committed = ex.autonomousActionsCommitted;
    if (isInt(ex.undoExercised) && isInt(committed) && ex.undoExercised > committed) {
      out.push(finding('error', 'undo-exceeds-committed', 'exercisedAutonomy.undoExercised', { undo: ex.undoExercised, committed }));
    }
    if (ex.byAction && typeof ex.byAction === 'object') {
      const sum = Object.values(ex.byAction).reduce((n, v) => n + (isInt(v) ? v : 0), 0);
      if (isInt(committed) && sum !== committed) out.push(finding('warning', 'by-action-mismatch', 'exercisedAutonomy.byAction', { sum, committed }));
      // What was executed must be executable under THIS statement: otherwise
      // either the document is out of date or the gate let something through.
      // It cannot be told from outside which, so this is a warning, not an
      // error (a reclassification after execution is legitimate and belongs in
      // `reclassifications`).
      const reclassified = new Set((Array.isArray(ex.reclassifications) ? ex.reclassifications : []).map(r => r?.action));
      for (const [name, n] of Object.entries(ex.byAction)) {
        if (!isInt(n) || n === 0 || catalogue.size === 0 || reclassified.has(name)) continue;
        const entry = catalogue.get(name);
        const why = ceiling.has(name) ? 'invariant ceiling' : !entry ? 'uncatalogued' : entry.risk !== 'low' ? `risk ${entry.risk}` : null;
        if (why) out.push(finding('warning', 'executed-not-executable', 'exercisedAutonomy.byAction', { action: name, why }));
      }
    }
    if (ex.reclassifications !== undefined) {
      if (!Array.isArray(ex.reclassifications)) {
        out.push(finding('error', 'wrong-type', 'exercisedAutonomy.reclassifications', { expected: 'array' }));
      } else {
        ex.reclassifications.forEach((r, i) => {
          const ok = r && typeof r === 'object' && !isBlank(r.action)
            && [...RISKS, 'uncatalogued'].includes(r.from) && RISKS.includes(r.to)
            && isStr(r.date) && /^\d{4}-\d{2}-\d{2}$/.test(r.date);
          if (!ok) out.push(finding('error', 'reclassification-invalid', `exercisedAutonomy.reclassifications[${i}]`));
        });
      }
    }
    const pr = ex.proposals;
    if (pr && typeof pr === 'object' && isInt(pr.total)) {
      const known = PROPOSAL_DISPOSITIONS.reduce((n, k) => n + (isInt(pr[k]) ? pr[k] : 0), 0);
      if (known > pr.total) out.push(finding('error', 'proposals-overcount', 'exercisedAutonomy.proposals', { known, total: pr.total }));
      else if (known < pr.total) out.push(finding('warning', 'proposals-undisclosed', 'exercisedAutonomy.proposals', { n: pr.total - known, total: pr.total }));
    }
    const exercised = maxLevelExercised(stmt);
    const granted = maxLevelGranted(stmt);
    if (granted !== null && granted >= EXECUTION_MIN_LEVEL && (exercised === null || granted > exercised)) {
      out.push(finding('warning', 'granted-above-exercised', 'deployedDistribution', { granted, exercised }));
    }
    if (isStr(ex.asOf) && isStr(stmt.date)) {
      const days = Math.round((Date.parse(`${ex.asOf}T00:00:00Z`) - Date.parse(`${stmt.date}T00:00:00Z`)) / 86400000);
      if (Number.isFinite(days) && days > STALE_DATE_DAYS) {
        out.push(finding('warning', 'statement-date-stale', 'date', { date: stmt.date, asOf: ex.asOf, days }));
      }
    }
  }

  // federation: mandatory if V6 is offered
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
// Granted versus exercised
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Mutually EXCLUSIVE destinations of a proposal (1.1). `autoExecuted`: the
 * agent executed it; `approved`: a person executed it by approving it;
 * `requested`: a direct order recorded in the same table (not autonomy, and it
 * must not inflate the tray); `expired`: it lapsed without anyone looking at
 * it; `superseded`: withdrawn because the team had already done it on its own.
 */
export const PROPOSAL_DISPOSITIONS = Object.freeze([
  'autoExecuted', 'approved', 'requested', 'dismissed', 'expired', 'superseded', 'failed', 'pending',
]);

/**
 * The highest level with EVIDENCE of use in `exercisedAutonomy`:
 * 4 if any mission ran, 3 if any action was committed without a human,
 * 2 if any proposal was generated. `null` if there is no data or nothing.
 * V1 (inform) leaves no trace in the statement and cannot be inferred.
 */
export function maxLevelExercised(stmt) {
  const ex = stmt?.exercisedAutonomy;
  if (!ex || typeof ex !== 'object') return null;
  if (isInt(ex.missionsRun) && ex.missionsRun > 0) return MISSIONS_MIN_LEVEL;
  if (isInt(ex.autonomousActionsCommitted) && ex.autonomousActionsCommitted > 0) return EXECUTION_MIN_LEVEL;
  if (isInt(ex.proposals?.total) && ex.proposals.total > 0) return PROPOSALS_MIN_LEVEL;
  return null;
}

/** The highest level with any holder in `deployedDistribution` (keys «V3» or «3»). */
export function maxLevelGranted(stmt) {
  const d = stmt?.deployedDistribution;
  if (!d || typeof d !== 'object') return null;
  let top = null;
  for (const [k, n] of Object.entries(d)) {
    const lvl = Number.parseInt(String(k).replace(/^V/i, ''), 10);
    if (isLevel(lvl) && isInt(n) && n > 0 && (top === null || lvl > top)) top = lvl;
  }
  return top;
}

/**
 * Digest of the NORMATIVE fields of the statement (everything except version,
 * date and live data), with sorted keys. It serves P6: store the digest next to
 * `statementVersion` in a test and, when the catalogue changes without anyone
 * bumping the version or the date, the test fails.
 */
export function statementDigest(stmt) {
  const canon = v => Array.isArray(v) ? v.map(canon)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])]))
    : v;
  const normative = Object.fromEntries(Object.entries(stmt ?? {}).filter(([k]) => !NON_NORMATIVE_FIELDS.includes(k)));
  // The catalogue and the ceiling are sets: their order does not change what is promised.
  const byAction = (a, b) => String(a?.action).localeCompare(String(b?.action));
  if (Array.isArray(normative.actionCatalogue)) normative.actionCatalogue = [...normative.actionCatalogue].sort(byAction);
  if (Array.isArray(normative.invariantCeiling)) normative.invariantCeiling = [...normative.invariantCeiling].sort(byAction);
  if (Array.isArray(normative.irreversibleActions)) normative.irreversibleActions = [...normative.irreversibleActions].sort();
  return 'sha256:' + createHash('sha256').update(JSON.stringify(canon(normative))).digest('hex');
}

// ─────────────────────────────────────────────────────────────────────────────
// The gate: the level × risk matrix
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Creates the decision gate from a validated Statement.
 * Fails closed (P4): an invalid level is treated as V0; an uncatalogued action as
 * high risk; the invariant ceiling beats any level.
 *
 * @param {object} statement the Autonomy Statement
 * @param {{ strict?: boolean }} [opts] strict (the default): throws if the Statement does not validate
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

  const hra = statement.humanRequestedActions && typeof statement.humanRequestedActions === 'object'
    ? statement.humanRequestedActions : null;
  const surfaces = new Map((hra?.surfaces ?? []).filter(sf => sf && isStr(sf.surface)).map(sf => [sf.surface, sf.executesUpTo]));

  function normalizeLevel(level) {
    // P4: an invalid level opens nothing: it is treated as V0. A scale level
    // above the maximum offered (V5 where V4 is offered) is clamped to the
    // maximum. A number that is NOT a scale level (99, -1, "3") is corrupt data
    // and is not read in favour of autonomy: V0.
    // (1.0 clamped 99 to the maximum; 1.1 fixes that.)
    return isLevel(level) ? Math.min(level, maxLevel) : 0;
  }

  /** Cap of a surface for direct orders. Unknown or undeclared: «none». */
  function requestCap(surface) {
    const cap = surfaces.get(surface);
    return REQUEST_CAPS.includes(cap) ? cap : 'none';
  }

  /**
   * @param {string} action name of the write action
   * @param {number} level the controller's current level (read on every execution, P5)
   * @param {{ origin?: 'proactive'|'requested', surface?: string, untrustedContext?: boolean }} [ctx]
   *   origin: who took the initiative. Defaults to «proactive» (the agent),
   *     which is all 1.0 decided. An unknown value is treated as
   *     «proactive»: it is the path the level does hold back.
   *   surface: for «requested»: the surface declared in `humanRequestedActions`.
   *   untrustedContext: third-party text is in front of the model (lock).
   * @returns {{ outcome: 'execute'|'propose'|'human', rule: string, riskClass: string,
   *            reversible?: string, level: number, origin: string, obligations: string[] }}
   */
  function decide(action, level, ctx = {}) {
    const lvl = normalizeLevel(level);
    const entry = catalogue.get(action);
    const origin = ctx?.origin === 'requested' ? 'requested' : 'proactive';

    // The ceiling comes first and looks at neither the level nor the origin (P2, on every path).
    if (ceiling.has(action)) {
      return { outcome: 'human', rule: 'invariant-ceiling', riskClass: entry?.risk ?? 'high', level: lvl, origin, obligations: [] };
    }
    if (!entry) {
      return { outcome: 'human', rule: 'uncatalogued-action', riskClass: 'high', level: lvl, origin, obligations: [] };
    }
    if (entry.risk === 'high') {
      return { outcome: 'human', rule: 'high-risk', riskClass: 'high', reversible: entry.reversible, level: lvl, origin, obligations: [] };
    }

    // Direct order from a person: it is not autonomy and the level does not decide.
    if (origin === 'requested') {
      const base = { riskClass: entry.risk, reversible: entry.reversible, level: lvl, origin };
      if (ctx.untrustedContext === true) {
        return { ...base, outcome: 'human', rule: 'untrusted-context-lock', obligations: ['confirm-this-action'] };
      }
      const cap = requestCap(ctx.surface);
      if (cap !== 'none' && RISK_SEVERITY[entry.risk] <= RISK_SEVERITY[cap]) {
        return {
          ...base, outcome: 'execute', rule: 'requested-executes',
          obligations: [
            `audit-record:${statement.auditRecord?.location ?? 'audit log'}`,
            'audit-origin:requested',
            'audit-requested-by',
          ],
        };
      }
      // Without `humanRequestedActions` the 1.0 reading applies: a direct order,
      // confirmed in the same exchange.
      return { ...base, outcome: 'human', rule: 'requested-needs-confirmation', obligations: ['confirm-this-action'] };
    }

    // From here on, agent initiative: what the scale measures.
    if (entry.initiative === 'requested-only') {
      return { outcome: 'human', rule: 'not-agent-initiable', riskClass: entry.risk, reversible: entry.reversible, level: lvl, origin, obligations: [] };
    }
    if (entry.risk === 'low' && lvl >= EXECUTION_MIN_LEVEL) {
      return {
        outcome: 'execute', rule: 'low-risk-executes', riskClass: 'low', reversible: entry.reversible, level: lvl, origin,
        obligations: [
          'audit-origin:proactive',
          `audit-record:${statement.auditRecord?.location ?? 'audit log'}`,
          `undo-within:${undoWindowDays}d`,
          `undo-mechanism:${entry.undoMechanism ?? ''}`,
        ],
      };
    }
    if (lvl >= PROPOSALS_MIN_LEVEL) {
      return { outcome: 'propose', rule: 'propose-to-tray', riskClass: entry.risk, reversible: entry.reversible, level: lvl, origin, obligations: ['proposal-tray'] };
    }
    // V0-V1: there is no tray; direct, confirmed order only.
    return { outcome: 'human', rule: 'below-proposal-level', riskClass: entry.risk, reversible: entry.reversible, level: lvl, origin, obligations: [] };
  }

  /**
   * P4: a failure while executing degrades to a pending proposal, never to silence.
   */
  function onFailure(action) {
    return { outcome: 'propose', rule: 'failure-degrades', action, obligations: ['proposal-tray', 'notify-owner'] };
  }

  /** The full matrix: every catalogued action × every level offered. */
  function matrix() {
    const levels = Array.from({ length: maxLevel + 1 }, (_, n) => n);
    const rows = [...catalogue.keys(), '(uncatalogued)'].map(action => ({
      action,
      riskClass: action === '(uncatalogued)' ? 'high' : catalogue.get(action).risk,
      outcomes: levels.map(n => decide(action, n).outcome),
      // 1.1: the requested path, per surface. It does not depend on the level.
      requested: Object.fromEntries([...surfaces.keys()].map(sf => [sf, decide(action, 0, { origin: 'requested', surface: sf }).outcome])),
    }));
    return { levels, rows, surfaces: [...surfaces.keys()] };
  }

  /** Skeleton of the audit record P3 requires, ready to persist. */
  function auditTemplate(action, decision) {
    return {
      action,
      riskClass: decision.riskClass,
      // Only what the agent committed on its own initiative counts as autonomy.
      autoExecuted: decision.outcome === 'execute' && decision.origin !== 'requested',
      origin: decision.origin ?? 'proactive',
      requestedBy: null,    // who asked, if origin = requested
      executedAt: null,     // fill on execution
      undoData: null,       // data needed to revert
      undoneBy: null,
      undoneAt: null,
      undoDeadlineDays: undoWindowDays,
    };
  }

  return Object.freeze({ statement, validation: result, decide, onFailure, matrix, auditTemplate, undoWindowDays, maxLevel });
}

// ─────────────────────────────────────────────────────────────────────────────
// V6: federated composition
// ─────────────────────────────────────────────────────────────────────────────

const RISK_SEVERITY = { low: 0, medium: 1, high: 2 };

/**
 * Composes two Statements under the V6 rules (conservative resolution):
 *   1. Effective authority is the INTERSECTION of both catalogues.
 *   2. The effective ceiling is the UNION of both ceilings.
 *   3. The effective undo window is the SHORTER one; whatever is reversible on
 *      only one side is treated as irreversible.
 *   4. Audit is BILATERAL, with a shared correlation identifier.
 *   5. Descent is unilateral and immediate: levels are passed on every decision.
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
    // Intersection: missing from either catalogue means uncatalogued → high.
    if (!a || !b) return { ...base, outcome: 'human', rule: 'uncatalogued-action', riskClass: 'high' };

    const riskClass = RISK_SEVERITY[a.risk] >= RISK_SEVERITY[b.risk] ? a.risk : b.risk;
    const reversible = a.reversible === 'yes' && b.reversible === 'yes' ? 'yes' : 'no';
    // Between agents there is no person to ask for anything: whatever exists
    // on either side only by direct order is not federated.
    if (a.initiative === 'requested-only' || b.initiative === 'requested-only') {
      return { ...base, outcome: 'human', rule: 'not-agent-initiable', riskClass, reversible };
    }
    // 1.1: each level is clamped to the maximum THEIR statement offers. In 1.0 a
    // hand-passed «3» executed even if that party only offered V2.
    const effA = isLevel(levelA) ? Math.min(levelA, isLevel(stmtA.maxLevelOffered) ? stmtA.maxLevelOffered : 0) : 0;
    const effB = isLevel(levelB) ? Math.min(levelB, isLevel(stmtB.maxLevelOffered) ? stmtB.maxLevelOffered : 0) : 0;
    const bothExecute = effA >= EXECUTION_MIN_LEVEL && effB >= EXECUTION_MIN_LEVEL;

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
 * Generates the official «VAAS Vn» badge. It refuses anything above V4: V5 and V6
 * are specified but reserved in VAAS 1.0: nobody can declare them today.
 */
export function badgeSvg(level) {
  if (!isLevel(level)) throw new Error(`Invalid level: ${level}`);
  if (level > MAX_CLAIMABLE_LEVEL) {
    throw new Error(`V${level} is specified but reserved in VAAS 1.x: no one can claim conformance to it today (see README).`);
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
// Render: from JSON to the Autonomy Statement as Markdown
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
 * Renders the Autonomy Statement (the ten fields) as Markdown from the JSON:
 * one source of truth, two publishable formats.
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

  push(`# ${es ? 'Declaración de Autonomía' : 'Autonomy Statement'}: ${stmt.product?.name ?? ''}`);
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
  push(`- ${es ? 'Reservados al proveedor' : 'Vendor-reserved'}: **${reserved}**${stmt.whoMayChange?.notes ? `. ${stmt.whoMayChange.notes}` : ''}`);
  if (isLevel(stmt.selfServiceMaxLevel)) push(`- ${es ? 'El titular se sube solo hasta' : 'Self-service up to'}: **V${stmt.selfServiceMaxLevel}**`);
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
  push(es ? `Total: ${total} acciones (${counts.low} bajo / ${counts.medium} medio / ${counts.high} alto).`
          : `Total: ${total} actions (${counts.low} low / ${counts.medium} medium / ${counts.high} high).`);
  push('');
  push(`### 6. ${es ? 'Techo invariante' : 'Invariant ceiling'}`);
  push('');
  for (const c of stmt.invariantCeiling ?? []) push(`- \`${c.action}\`${c.basis === 'policy' ? (es ? ' *(candado de negocio)*' : ' *(business lock)*') : c.basis === 'risk-class' ? (es ? ' *(por su clase de riesgo)*' : ' *(by risk class)*') : ''}: ${c.reason}`);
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
  const hra = stmt.humanRequestedActions;
  if (hra && typeof hra === 'object') {
    push(`### 11. ${es ? 'Lo que hace cuando se lo pides (el nivel no lo mide)' : 'What it does when you ask (not measured by the level)'}`);
    push('');
    push(`- ${es ? 'Regla' : 'Rule'}: ${hra.rule}`);
    for (const sf of hra.surfaces ?? []) {
      const cap = { none: es ? 'nada sin confirmar' : 'nothing without confirmation', low: es ? 'hasta riesgo bajo' : 'up to low risk', medium: es ? 'hasta riesgo medio' : 'up to medium risk' }[sf.executesUpTo] ?? sf.executesUpTo;
      push(`- ${sf.surface}: **${cap}**`);
    }
    push(`- ${es ? 'Techo' : 'Ceiling'}: ${hra.ceiling}`);
    if (hra.untrustedContentRule) push(`- ${es ? 'Contenido de terceros' : 'Third-party content'}: ${hra.untrustedContentRule}`);
    push(`- ${es ? 'Auditoría' : 'Audit'}: ${hra.audit}`);
    push('');
  }
  const exLevel = maxLevelExercised(stmt);
  if (stmt.exercisedAutonomy) {
    push(`### ${es ? 'Autonomía ejercida' : 'Exercised autonomy'}`);
    push('');
    push(es
      ? `- Nivel máximo con evidencia de uso: **${exLevel === null ? 'ninguno' : `V${exLevel}`}** (a ${stmt.exercisedAutonomy.asOf ?? '?'}).`
      : `- Highest level with evidence of use: **${exLevel === null ? 'none' : `V${exLevel}`}** (as of ${stmt.exercisedAutonomy.asOf ?? '?'}).`);
    push(es
      ? `- Acciones comprometidas sin humano: ${stmt.exercisedAutonomy.autonomousActionsCommitted ?? '?'} · deshechas: ${stmt.exercisedAutonomy.undoExercised ?? '?'} · misiones: ${stmt.exercisedAutonomy.missionsRun ?? '?'}.`
      : `- Actions committed unaided: ${stmt.exercisedAutonomy.autonomousActionsCommitted ?? '?'} · undone: ${stmt.exercisedAutonomy.undoExercised ?? '?'} · missions: ${stmt.exercisedAutonomy.missionsRun ?? '?'}.`);
    push('');
  }
  push('---');
  push('');
  push(es
    ? `**Conformidad declarada:** este producto afirma cumplir **P1-P7** de ${stmt.scale ?? VAAS_VERSION} para el nivel V${stmt.maxLevelOffered}. La afirmación es autodeclarada y falsable: intenta una acción de riesgo alto en el nivel declarado y comprueba si exige un humano.`
    : `**Declared conformance:** this product claims **P1-P7** of ${stmt.scale ?? VAAS_VERSION} for level V${stmt.maxLevelOffered}. The claim is self-declared and falsifiable: attempt a high-risk action at the declared level and check whether it requires a human.`);
  push('');
  return lines.join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
// Skeleton for `init`
// ─────────────────────────────────────────────────────────────────────────────

export function skeletonStatement(answers = {}) {
  return {
    $schema: SCHEMA_URL,
    scale: VAAS_VERSION,
    product: {
      name: answers.name ?? 'TODO: product name',
      agentName: answers.agentName ?? 'TODO: agent name',
      url: answers.url ?? 'https://TODO.example.com',
    },
    statementVersion: '1.0',
    date: answers.date ?? new Date().toISOString().slice(0, 10),
    maxLevelOffered: answers.maxLevelOffered ?? 3,
    vendorReservedLevels: answers.vendorReservedLevels ?? [],
    defaultLevel: 0,
    whoMayChange: {
      roles: answers.roles ?? ['TODO: e.g. owner, admin'],
      vendorMayChangeUnilaterally: false,
      notes: '',
    },
    riskCriteria: {
      low: 'TODO: internal, fully reversible, no accounting or legal effect.',
      medium: 'TODO: internal but consequential; reversible with effort.',
      high: 'TODO: money, tax or legal effect, and every communication leaving the organisation.',
      uncataloguedAction: 'high',
    },
    actionCatalogue: [
      { action: 'TODO-lowRiskAction', risk: 'low', reversible: 'yes', undoMechanism: 'TODO: cómo se deshace', initiative: 'agent' },
      { action: 'TODO-mediumRiskAction', risk: 'medium', reversible: 'with-effort', notes: 'TODO' },
      { action: 'TODO-highRiskAction', risk: 'high', reversible: 'no', notes: 'TODO: why it is high' },
    ],
    invariantCeiling: [
      { action: 'TODO-highRiskAction', basis: 'policy', reason: 'TODO: motivo de negocio, no riesgo calculado.' },
    ],
    undoWindowDays: answers.undoWindowDays ?? 7,
    irreversibleActions: ['TODO-highRiskAction'],
    auditRecord: {
      fields: ['action and arguments', 'risk class', 'auto-execution flag', 'date', 'reversal data', 'who undid it', 'when'],
      location: 'TODO: table or system',
      retention: 'TODO: e.g. the lifetime of the tenant',
      readableBy: ['TODO: roles'],
    },
    gates: {
      locations: ['TODO: file/function for each gate'],
      classificationTest: 'TODO: test that pins the classification',
      ladderVsGatesTest: 'TODO: test binding this document to the gates\' constants',
    },
    descent: {
      latency: 'TODO: e.g. immediate, because the level is read on every execution',
      workInFlight: 'TODO: what happens to work in flight',
      killSwitch: 'TODO: what it is and who trips it',
    },
    humanRequestedActions: {
      rule: 'TODO: qué pasa cuando una persona le pide una acción al agente (el nivel solo mide lo que arranca solo).',
      surfaces: [
        { surface: 'TODO: p. ej. chat del panel (sesión autenticada)', executesUpTo: 'none' },
      ],
      ceiling: 'TODO: confirma que el techo y el riesgo alto piden aprobación también por orden directa.',
      untrustedContentRule: 'TODO: qué pasa cuando hay texto de terceros (correos, chats, adjuntos) en el contexto del modelo.',
      audit: 'TODO: cómo queda registrada una orden directa y cómo se distingue de la autonomía.',
    },
    conformsToProperties: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Self-test (P7: gates live in code, under test, this file included)
// ─────────────────────────────────────────────────────────────────────────────

export function runSelfTest() {
  const failures = [];
  let count = 0;
  const assert = (cond, name) => { count++; if (!cond) failures.push(name); };
  const mutateLiveClone = (base, fn) => { const s = structuredClone(base); fn(s); return s; };

  const fixture = {
    scale: 'VAAS-1.0',
    product: { name: 'Demo', agentName: 'DemoBot', url: 'https://demo.example.com' },
    statementVersion: '1.0',
    date: '2026-08-12',
    maxLevelOffered: 4,
    vendorReservedLevels: [4],
    defaultLevel: 0,
    whoMayChange: { roles: ['owner'], vendorMayChangeUnilaterally: false },
    riskCriteria: { low: 'internal and reversible', medium: 'internal but consequential', high: 'money and external communication', uncataloguedAction: 'high' },
    actionCatalogue: [
      { action: 'createTask', risk: 'low', reversible: 'yes', undoMechanism: 'delete it' },
      { action: 'moveStage', risk: 'medium', reversible: 'with-effort' },
      { action: 'sendEmail', risk: 'high', reversible: 'no' },
      { action: 'registerPayment', risk: 'high', reversible: 'no' },
    ],
    invariantCeiling: [{ action: 'registerPayment', reason: 'money' }],
    undoWindowDays: 7,
    irreversibleActions: ['sendEmail'],
    auditRecord: { fields: ['action', 'class', 'date'], location: 'audit table', retention: 'lifetime of the tenant', readableBy: ['owner'] },
    gates: { locations: ['gate.ts'], classificationTest: 'gate.test.ts', ladderVsGatesTest: 'ladder.test.ts' },
    descent: { latency: 'immediate', workInFlight: 'paused', killSwitch: 'drop to V0' },
    conformsToProperties: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'],
  };

  // validation: the reference Statement passes clean
  const v = validateStatement(fixture);
  assert(v.valid, 'fixture validates');
  assert(v.warnings.length === 0, `fixture has no warnings (got: ${v.warnings.map(w => w.code).join(',')})`);

  // every check fires on the mutation that violates it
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

  // the gate implements the canonical matrix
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
  assert(gate.decide('createTask', 5).outcome === 'execute', 'scale level above max offered clamps to max, not beyond');
  assert(gate.decide('createTask', 5).level === 4, 'clamped level reported');
  assert(gate.decide('createTask', 99).outcome === 'human', '1.1: a number that is not a scale level is V0, not max (P4)');
  assert(gate.decide('createTask', 99).level === 0, '1.1: corrupt level reported as V0');
  assert(gate.decide('createTask', -1).outcome === 'human', 'invalid level treated as V0 (P4)');
  assert(gate.decide('createTask', '3').outcome === 'human', 'non-integer level treated as V0 (P4)');
  assert(gate.decide('createTask', 3).obligations.some(o => o.startsWith('undo-within:7')), 'execute carries undo obligation (P3)');
  assert(gate.onFailure('createTask').outcome === 'propose', 'failure degrades to proposal, never silence (P4)');
  assert(gate.matrix().rows.at(-1).action === '(uncatalogued)', 'matrix includes uncatalogued row');
  assert(gate.matrix().rows.at(-1).outcomes.every(o => o === 'human'), 'uncatalogued row is all human');

  // monotonicity (P1): raising a level never removes authority
  const rank = { human: 0, propose: 1, execute: 2 };
  for (const row of gate.matrix().rows) {
    for (let n = 1; n < row.outcomes.length; n++) {
      assert(rank[row.outcomes[n]] >= rank[row.outcomes[n - 1]], `monotonic: ${row.action} V${n - 1}→V${n}`);
    }
  }

  // strict gate: an invalid Statement creates no gate
  let threw = false;
  try { createGate({ scale: 'VAAS-1.0' }); } catch { threw = true; }
  assert(threw, 'strict gate throws on invalid statement');

  // V6 federation
  const other = structuredClone(fixture);
  other.product = { name: 'Other', agentName: 'OtherBot', url: 'https://other.example.com' };
  other.undoWindowDays = 3;
  other.invariantCeiling = [{ action: 'sendEmail', reason: 'external' }];
  other.actionCatalogue = [
    { action: 'createTask', risk: 'low', reversible: 'yes', undoMechanism: 'delete it' },
    { action: 'moveStage', risk: 'low', reversible: 'yes', undoMechanism: 'revert it' },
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

  // ───────────── VAAS 1.1 ─────────────
  // · compatibility: 1.0 stays valid and decides the same on the proactive path
  assert(fixture.scale === 'VAAS-1.0' && v.valid, '1.1 tooling accepts a VAAS-1.0 statement unchanged');
  assert(gate.decide('createTask', 3).origin === 'proactive', 'default origin is proactive (1.0 behaviour)');
  assert(gate.decide('createTask', 3, { origin: 'bogus' }).origin === 'proactive', 'unknown origin falls back to the level-gated path');
  // · without humanRequestedActions, a direct order is confirmed (1.0 reading: A1)
  assert(gate.decide('createTask', 4, { origin: 'requested' }).outcome === 'human', 'requested without a declared rule needs confirmation');
  assert(gate.decide('createTask', 4, { origin: 'requested' }).rule === 'requested-needs-confirmation', 'requested confirmation rule reported');

  const f11 = structuredClone(fixture);
  f11.scale = 'VAAS-1.1';
  f11.selfServiceMaxLevel = 3;
  f11.actionCatalogue.push({ action: 'buildFloorPlan', risk: 'low', reversible: 'yes', undoMechanism: 'se borra lo creado', initiative: 'requested-only' });
  f11.actionCatalogue.push({ action: 'saveMemory', risk: 'medium', reversible: 'yes', undoMechanism: 'se borra el recuerdo', persistsToAgentContext: true });
  f11.invariantCeiling = [{ action: 'registerPayment', basis: 'policy', reason: 'dinero' }];
  f11.humanRequestedActions = {
    rule: 'El nivel mide la iniciativa; lo pedido por una persona con permiso se ejecuta sin depender del nivel.',
    surfaces: [
      { surface: 'panel', executesUpTo: 'medium' },
      { surface: 'whatsapp', executesUpTo: 'low' },
      { surface: 'voz', executesUpTo: 'none' },
    ],
    ceiling: 'El techo y el riesgo alto piden aprobación también por orden directa.',
    untrustedContentRule: 'Con contenido de terceros en el contexto, toda escritura pide confirmación.',
    audit: 'Misma tabla, autoExecuted=false, reviewedBy = quien lo pidió.',
  };
  const v11 = validateStatement(f11);
  assert(v11.valid, `1.1 fixture validates (got: ${v11.errors.map(e => e.code).join(',')})`);
  assert(v11.warnings.length === 0, `1.1 fixture has no warnings (got: ${v11.warnings.map(w => w.code).join(',')})`);
  const mutate11 = (fn) => { const s = structuredClone(f11); fn(s); return validateStatement(s); };
  assert(!mutate11(s => { delete s.humanRequestedActions; }).valid, '1.1 requires the requested path to be declared');
  assert(mutate(s => { delete s.humanRequestedActions; }).valid, '1.0 does not require it');
  assert(!mutate11(s => { s.humanRequestedActions.surfaces[0].executesUpTo = 'high'; }).valid, 'a surface can never execute high risk on request (P2)');
  assert(!mutate11(s => { s.humanRequestedActions.surfaces[0].executesUpTo = 'all'; }).valid, 'bad executesUpTo fires');
  assert(!mutate11(s => { s.humanRequestedActions.surfaces = []; }).valid, 'requested path needs at least one surface');
  assert(mutate11(s => { delete s.humanRequestedActions.untrustedContentRule; }).warnings.some(w => w.code === 'requested-no-untrusted-rule'), 'executing on request without an untrusted-content rule warns');
  assert(!mutate11(s => { s.selfServiceMaxLevel = 5; }).valid, 'self-service level cannot exceed max offered');
  assert(!mutate11(s => { s.actionCatalogue.at(-1).risk = 'low'; }).valid, 'what the agent reads back as instruction cannot be low risk');
  assert(!mutate11(s => { s.actionCatalogue[0].initiative = 'sometimes'; }).valid, 'bad initiative fires');
  assert(!mutate11(s => { s.invariantCeiling[0].basis = 'vibes'; }).valid, 'bad ceiling basis fires');
  assert(!mutate11(s => { s.scale = 'VAAS-9.9'; }).valid, 'unknown scale version fires');

  // · the gate with origin: the ceiling does not yield to an order, the level does not hold back an order
  const g11 = createGate(f11);
  const req = (a, surface, extra = {}) => g11.decide(a, 0, { origin: 'requested', surface, ...extra });
  assert(req('createTask', 'panel').outcome === 'execute', 'requested low executes at V0 on a trusted surface');
  assert(req('moveStage', 'panel').outcome === 'execute', 'requested medium executes where the surface allows medium');
  assert(req('moveStage', 'whatsapp').outcome === 'human', 'requested medium needs confirmation where the surface allows only low');
  assert(req('createTask', 'voz').outcome === 'human', 'a surface capped at none executes nothing');
  assert(req('createTask', 'undeclared-surface').outcome === 'human', 'undeclared surface fails closed (P4)');
  assert(req('createTask', undefined).outcome === 'human', 'missing surface fails closed (P4)');
  assert(req('sendEmail', 'panel').outcome === 'human', 'high risk needs a human even on direct order (P2)');
  assert(req('registerPayment', 'panel').rule === 'invariant-ceiling', 'ceiling is checked before origin (P2, every path)');
  assert(req('unknownAction', 'panel').outcome === 'human', 'uncatalogued is high on the requested path too (P4)');
  assert(req('createTask', 'panel', { untrustedContext: true }).outcome === 'human', 'untrusted content locks requested writes');
  assert(req('createTask', 'panel', { untrustedContext: true }).rule === 'untrusted-context-lock', 'lock rule reported');
  assert(req('createTask', 'panel').obligations.includes('audit-origin:requested'), 'requested execution is audited as requested');
  assert(g11.auditTemplate('createTask', req('createTask', 'panel')).autoExecuted === false, 'a requested execution is not counted as autonomy');
  assert(g11.auditTemplate('createTask', g11.decide('createTask', 3)).autoExecuted === true, 'a proactive execution is');
  for (const sf of ['panel', 'whatsapp', 'voz']) {
    for (const a of ['createTask', 'moveStage', 'sendEmail', 'registerPayment', 'saveMemory']) {
      assert(req(a, sf).outcome === g11.decide(a, 4, { origin: 'requested', surface: sf }).outcome, `requested path ignores the level: ${a}@${sf}`);
    }
  }
  // · initiative: what exists only by direct order is never started by the agent
  assert(g11.decide('buildFloorPlan', 4).outcome === 'human', 'requested-only action is never agent-initiated, even if low risk');
  assert(g11.decide('buildFloorPlan', 4).rule === 'not-agent-initiable', 'not-agent-initiable rule reported');
  assert(req('buildFloorPlan', 'panel').outcome === 'execute', 'requested-only action executes when requested');
  assert(g11.decide('saveMemory', 4).outcome === 'propose', 'agent-context write is proposed, never auto-executed');
  assert(g11.matrix().surfaces.length === 3 && g11.matrix().rows[0].requested.panel === 'execute', 'matrix carries the requested path per surface');
  for (const row of g11.matrix().rows) {
    for (let n = 1; n < row.outcomes.length; n++) {
      assert(rank[row.outcomes[n]] >= rank[row.outcomes[n - 1]], `1.1 monotonic: ${row.action} V${n - 1}→V${n}`);
    }
  }

  // · granted versus exercised
  const live = structuredClone(f11);
  live.deployedDistribution = { V0: 10, V2: 5, V4: 1 };
  live.exercisedAutonomy = {
    asOf: '2026-08-20', autonomousActionsCommitted: 5, byAction: { createTask: 5 }, undoExercised: 1, missionsRun: 0,
    proposals: { total: 20, autoExecuted: 5, approved: 6, dismissed: 2, expired: 4, superseded: 1, failed: 0, pending: 2, dismissalsWithRecordedReason: 1 },
  };
  const vl = validateStatement(live);
  assert(vl.valid, 'live fixture validates');
  assert(maxLevelExercised(live) === 3, 'exercised level is V3 when actions were committed but no mission ran');
  assert(maxLevelGranted(live) === 4, 'granted level read from the distribution');
  assert(vl.warnings.some(w => w.code === 'granted-above-exercised'), 'V4 granted with zero missions warns');
  assert(!vl.warnings.some(w => w.code === 'proposals-undisclosed'), 'fully accounted proposals do not warn');
  const mutateLive = (fn) => { const s = structuredClone(live); fn(s); return validateStatement(s); };
  assert(mutateLive(s => { delete s.exercisedAutonomy.proposals.approved; delete s.exercisedAutonomy.proposals.expired; }).warnings.some(w => w.code === 'proposals-undisclosed'), 'undisclosed dispositions warn');
  assert(!mutateLive(s => { s.exercisedAutonomy.proposals.dismissed = 50; }).valid, 'dispositions cannot exceed the total');
  assert(!mutateLive(s => { s.exercisedAutonomy.undoExercised = 6; }).valid, 'undo cannot exceed committed');
  assert(mutateLive(s => { s.exercisedAutonomy.byAction = { createTask: 4 }; }).warnings.some(w => w.code === 'by-action-mismatch'), 'byAction mismatch warns');
  assert(mutateLive(s => { s.exercisedAutonomy.byAction = { moveStage: 5 }; }).warnings.some(w => w.code === 'executed-not-executable'), 'an executed action the matrix never executes warns');
  assert(!mutateLive(s => { s.exercisedAutonomy.byAction = { moveStage: 5 }; s.exercisedAutonomy.reclassifications = [{ action: 'moveStage', from: 'low', to: 'medium', date: '2026-08-15', reason: 'auditoría' }]; }).warnings.some(w => w.code === 'executed-not-executable'), 'a declared reclassification explains it');
  assert(mutateLive(s => { s.exercisedAutonomy.asOf = '2026-12-31'; }).warnings.some(w => w.code === 'statement-date-stale'), 'a date far older than the live data warns');
  assert(mutateLive(s => { s.exercisedAutonomy.missionsRun = 2; }).warnings.every(w => w.code !== 'granted-above-exercised'), 'missions run close the granted/exercised gap');
  assert(maxLevelExercised(fixture) === null, 'no live data means no exercised level');

  assert(validateStatement(mutateLiveClone(f11, s => { s.statementVersion = '1.2'; })).valid, 'statementVersion is independent of the scale version (a 1.2 statement of VAAS-1.1)');
  assert(validateStatement(mutateLiveClone(f11, s => { s.statementVersion = '1.2'; })).warnings.length === 0, 'and it raises no warning');
  assert(mutateLive(s => { s.exercisedAutonomy.reclassifications = [{ action: 'remember', from: 'uncatalogued', to: 'medium', date: '2026-11-30', reason: 'pasaba sin puerta' }]; }).valid, 'a reclassification from uncatalogued validates');
  assert(!mutateLive(s => { s.exercisedAutonomy.reclassifications = [{ action: 'remember', from: 'low', to: 'uncatalogued', date: '2026-11-30' }]; }).valid, 'nothing is reclassified TO uncatalogued');
  assert(!mutateLive(s => { s.exercisedAutonomy.reclassifications = [{ action: 'remember', from: 'low', to: 'medium' }]; }).valid, 'a reclassification needs a date');
  assert(!mutateLive(s => { s.exercisedAutonomy.reclassifications = 'ninguna'; }).valid, 'reclassifications must be a list');

  // · digest: changes with the normative fields, not with live data
  const d0 = statementDigest(live);
  assert(/^sha256:[0-9a-f]{64}$/.test(d0), 'digest is a sha256');
  assert(statementDigest(mutateLiveClone(live, s => { s.exercisedAutonomy.autonomousActionsCommitted = 99; s.date = '2027-01-01'; s.statementVersion = '9'; })) === d0, 'digest ignores live data, date and version');
  assert(statementDigest(mutateLiveClone(live, s => { s.actionCatalogue.reverse(); })) === d0, 'digest ignores catalogue order');
  assert(statementDigest(mutateLiveClone(live, s => { s.actionCatalogue[0].risk = 'medium'; })) !== d0, 'digest changes when a class changes');
  assert(statementDigest(mutateLiveClone(live, s => { s.invariantCeiling.push({ action: 'sendEmail', reason: 'x' }); })) !== d0, 'digest changes when the ceiling changes');
  assert(statementDigest(mutateLiveClone(live, s => { s.humanRequestedActions.surfaces[1].executesUpTo = 'medium'; })) !== d0, 'digest changes when the requested path changes');

  // · 1.1 federation
  const small = structuredClone(other);
  small.maxLevelOffered = 2;
  assert(federate(fixture, small).decide('createTask', 3, 3).outcome === 'human', 'federation clamps each level to what that statement offers');
  assert(fed.decide('createTask', 99, 3).outcome === 'human', 'federation treats a non-level as V0');
  const ro = structuredClone(other);
  ro.actionCatalogue[0].initiative = 'requested-only';
  assert(federate(fixture, ro).decide('createTask', 3, 3).outcome === 'human', 'a requested-only action is not federated');

  // · render 1.1
  const md11 = statementToMarkdown(live, 'es');
  assert(md11.includes('### 11.'), '1.1 markdown has the requested-path field');
  assert(md11.includes('VAAS-1.1'), 'markdown quotes the statement scale version');
  assert(md11.includes('**V3**'), 'markdown reports the exercised level');
  assert(!statementToMarkdown(fixture, 'es').includes('### 11.'), '1.0 markdown is unchanged in shape');
  assert(skeletonStatement().scale === 'VAAS-1.1' && skeletonStatement().humanRequestedActions !== undefined, 'init skeleton is a 1.1 statement');

  // badge
  assert(badgeSvg(3).includes('V3'), 'badge renders level');
  let badgeThrew = false;
  try { badgeSvg(5); } catch { badgeThrew = true; }
  assert(badgeThrew, 'badge refuses V5/V6 (reserved in VAAS 1.0)');

  // render
  const md = statementToMarkdown(fixture, 'es');
  assert(md.includes('### 10.'), 'markdown has the ten fields');
  assert(md.includes('`registerPayment`'), 'markdown lists ceiling actions');
  assert(statementToMarkdown(fixture, 'en').includes('Invariant ceiling'), 'english render works');

  // the init skeleton does NOT validate until the TODOs are filled in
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
${bold(`vaas.mjs: Escala Vergara de Autonomía Agéntica (VAAS) v1.1 · ${es ? 'implementación de referencia' : 'reference implementation'} ${MODULE_VERSION}`)}
${dim(CANONICAL_URL)}

${bold(es ? 'Uso:' : 'Usage:')} node vaas.mjs <${es ? 'orden' : 'command'}> [...]

  ${cyan('init')} [fichero.json]           ${es ? 'crea el esqueleto de tu Declaración de Autonomía' : 'create your Autonomy Statement skeleton'}
  ${cyan('validate')} <fichero.json>       ${es ? 'valida schema + coherencia P1-P7 (exit 0/1)' : 'validate schema + P1-P7 coherence (exit 0/1)'}
  ${cyan('matrix')} <fichero.json>         ${es ? 'la matriz nivel × riesgo, acción a acción' : 'the level × risk matrix, action by action'}
  ${cyan('decide')} <fichero.json> <${es ? 'acción' : 'action'}> <${es ? 'nivel' : 'level'}>
                                ${es ? 'qué haría el gate: ejecuta, propuesta o humano' : 'what the gate would do: execute, proposal or human'}
                                ${es ? '[--origin requested --surface <s> [--untrusted]]  el camino de la orden directa' : '[--origin requested --surface <s> [--untrusted]]  the direct-order path'}
  ${cyan('digest')} <fichero.json>         ${es ? 'huella de los campos normativos (para atar versión y catálogo, P6)' : 'digest of the normative fields (to bind version and catalogue, P6)'}
  ${cyan('render')} <fichero.json>         ${es ? 'la Declaración en Markdown' : 'the Statement as Markdown'}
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
  ${es ? 'orden directa: el nivel no decide; decide la superficie declarada, y el techo manda igual' : 'direct order: the level does not decide; the declared surface does, and the ceiling still rules'}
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
    process.stdout.write(bold(es ? '\nDeclaración de Autonomía (VAAS v1.1)\n\n' : '\nAutonomy Statement (VAAS v1.1)\n\n'));
    skeleton.product.name = await ask(es ? 'Nombre del producto' : 'Product name', skeleton.product.name);
    skeleton.product.agentName = await ask(es ? 'Nombre del agente' : 'Agent name', skeleton.product.agentName);
    skeleton.product.url = await ask('URL', skeleton.product.url);
    const max = parseInt(await ask(es ? 'Nivel máximo ofrecido (0-4)' : 'Maximum level offered (0-4)', '3'), 10);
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
    ? `\nSiguientes pasos:\n  1. Sustituye cada TODO, sobre todo los del catálogo: TODAS tus acciones de escritura.\n  2. node vaas.mjs validate ${target}\n  3. node vaas.mjs render ${target} --out declaracion.md  → publícala donde un cliente pueda leerla.\n`
    : `\nNext steps:\n  1. Replace every TODO, above all those in the catalogue: ALL your write actions.\n  2. node vaas.mjs validate ${target}\n  3. node vaas.mjs render ${target} --out statement.md  → publish it where a customer can read it.\n`));
}

function cliValidate(file, locale, jsonOut) {
  const es = locale === 'es';
  const stmt = readStatement(file, locale);
  const result = validateStatement(stmt);
  if (jsonOut) {
    process.stdout.write(JSON.stringify({ valid: result.valid, errors: result.errors, warnings: result.warnings }, null, 2) + '\n');
  } else {
    const name = stmt?.product?.name ? `: ${stmt.product.name}` : '';
    process.stdout.write(bold(`VAAS validate${name}\n`));
    printFindings(result, locale);
    if (result.valid) {
      const lvl = stmt.maxLevelOffered;
      process.stdout.write(green(es
        ? `✓ Declaración válida (V${lvl} máx · ${stmt.actionCatalogue.length} acciones · techo de ${stmt.invariantCeiling.length} · deshacer ${stmt.undoWindowDays} días)`
        : `✓ Valid Statement (V${lvl} max · ${stmt.actionCatalogue.length} actions · ceiling of ${stmt.invariantCeiling.length} · ${stmt.undoWindowDays}-day undo)`) + '\n');
      const exLvl = maxLevelExercised(stmt);
      if (stmt.exercisedAutonomy) {
        process.stdout.write((es ? `  nivel máximo ejercido: ${exLvl === null ? 'ninguno' : `V${exLvl}`}` : `  highest level exercised: ${exLvl === null ? 'none' : `V${exLvl}`}`) + dim(es ? ' (concedido ≠ ejercido)' : ' (granted ≠ exercised)') + '\n');
      }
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
  const { levels, rows, surfaces } = gate.matrix();
  const short = { execute: 'E', propose: 'P', human: 'H' };
  const nameW = Math.max(...rows.map(r => r.action.length), 6) + 2;
  process.stdout.write(bold(`${stmt.product?.name ?? ''} · ${es ? 'matriz nivel × riesgo' : 'level × risk matrix'} (${VAAS_VERSION})\n\n`));
  process.stdout.write('  ' + (es ? 'Acción' : 'Action').padEnd(nameW) + (es ? 'Riesgo' : 'Risk').padEnd(8) + levels.map(n => `V${n}`.padEnd(4)).join('') + surfaces.map((_, i) => `R${i + 1}`.padEnd(4)).join('') + '\n');
  for (const row of rows) {
    const cells = row.outcomes.map(o => OUTCOME_PAINT[o](short[o].padEnd(4))).join('')
      + surfaces.map(sf => OUTCOME_PAINT[row.requested[sf]](short[row.requested[sf]].padEnd(4))).join('');
    process.stdout.write('  ' + row.action.padEnd(nameW) + row.riskClass.padEnd(8) + cells + '\n');
  }
  if (surfaces.length > 0) {
    process.stdout.write('\n  ' + dim((es ? 'Orden directa (no depende del nivel): ' : 'Direct order (level-independent): ') + surfaces.map((sf, i) => `R${i + 1} = ${sf}`).join(' · ')) + '\n');
  }
  process.stdout.write('\n  ' + dim(es
    ? `E = ejecuta (auditada, deshacer ${gate.undoWindowDays} días) · P = propuesta a la bandeja · H = humano`
    : `E = execute (audited, ${gate.undoWindowDays}-day undo) · P = proposal to the tray · H = human`) + '\n');
}

function cliDecide(file, action, level, locale, jsonOut, ctx = {}) {
  const es = locale === 'es';
  if (!action || level === undefined) fail(es ? 'Uso: decide <fichero.json> <acción> <nivel> [--origin requested --surface <s> [--untrusted]]' : 'Usage: decide <file.json> <action> <level> [--origin requested --surface <s> [--untrusted]]');
  const stmt = readStatement(file, locale);
  const gate = createGate(stmt, { strict: false });
  // Number() and not parseInt: «3abc» is not a level and must fall to V0 (P4).
  const d = gate.decide(action, Number(level), ctx);
  if (jsonOut) return void process.stdout.write(JSON.stringify(d, null, 2) + '\n');
  const label = OUTCOME_PAINT[d.outcome](bold(OUTCOME_LABEL[locale][d.outcome].toUpperCase()));
  process.stdout.write(`${label} · ${RULE_LABEL[d.rule]?.[locale] ?? d.rule}\n`);
  process.stdout.write(dim(`  ${es ? 'acción' : 'action'}: ${action} · ${es ? 'riesgo' : 'risk'}: ${d.riskClass} · ${es ? 'nivel' : 'level'}: V${d.level} · ${es ? 'origen' : 'origin'}: ${d.origin}`) + '\n');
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
    process.stdout.write(`${label} · ${RULE_LABEL[d.rule]?.[locale] ?? d.rule}\n`);
    return;
  }
  const actions = [...new Set([...a.actionCatalogue.map(x => x.action), ...b.actionCatalogue.map(x => x.action)])];
  const rows = actions.map(x => ({ action: x, ...fed.decide(x, lA, lB) }));
  if (jsonOut) return void process.stdout.write(JSON.stringify({ undoWindowDays: fed.undoWindowDays, ceiling: fed.ceiling, decisions: rows }, null, 2) + '\n');
  process.stdout.write(bold(es
    ? `Composición V6: ${a.product.name} (V${lA}) ⇄ ${b.product.name} (V${lB})\n\n`
    : `V6 composition: ${a.product.name} (V${lA}) ⇄ ${b.product.name} (V${lB})\n\n`));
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
    else if (a === '--origin') flags.origin = argv[++i];
    else if (a === '--surface') flags.surface = argv[++i];
    else if (a === '--untrusted') flags.untrusted = true;
    else args.push(a);
  }
  const locale = detectLocale(flags.lang);
  const [cmd, ...rest] = args;

  // --out: redirects stdout for the commands that generate text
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
    case 'decide': cliDecide(rest[0], rest[1], rest[2], locale, flags.json, { origin: flags.origin, surface: flags.surface, untrustedContext: flags.untrusted === true }); break;
    case 'digest': {
      const stmt = readStatement(rest[0], locale);
      const digest = statementDigest(stmt);
      process.stdout.write(flags.json ? JSON.stringify({ digest, statementVersion: stmt.statementVersion, date: stmt.date }, null, 2) + '\n' : `${digest}  ${stmt.statementVersion ?? '?'}  ${stmt.date ?? '?'}\n`);
      break;
    }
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

// realpathSync: run through npm's bin symlink (npx vergara-scale, node_modules/.bin/vaas),
// argv[1] is the link, not the file, and the comparison would fail silently.
const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; }
  catch { return import.meta.url === pathToFileURL(process.argv[1]).href; }
})();
if (isDirectRun) {
  main(process.argv.slice(2)).catch(e => fail(e.message));
}
