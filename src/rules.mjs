/** @typedef {'A' | 'B' | 'open'} Owner */
/** @typedef {'notice' | 'plan' | 'remember' | 'execute'} Phase */
/** @typedef {{line: number, source: string, owner: Owner, text: string}} SourceLine */
/** @typedef {{id: string, line: number, source: string, owner: Owner, title: string, phases: Partial<Record<Phase, {text: string, possible: boolean}>>, weight: number}} Card */

export const phases = /** @type {const} */ (['notice', 'plan', 'remember', 'execute']);
export const cognitivePhases = phases.slice(0, 3);
export const owners = /** @type {const} */ (['A', 'B', 'open']);
export const MAX_NOTES = 1800;
export const MAX_LINES = 8;
export const MAX_LINE = 260;

const patterns = {
  notice: /\b(?:noticed|spotted|saw|realized|found out|flagged)\b/i,
  plan: /\b(?:checked|compared|looked up|researched|arranged|scheduled|booked|planned|coordinated)\b/i,
  remember: /\b(?:remembered|reminded|(?:set|sent) (?:a|the) reminder|reminder|followed up|tracked|added .{1,20} to the list)\b/i,
  execute: /\b(?:bought|printed|folded|returned|washed|cleaned|submitted|delivered|put it|put them|replaced|refilled|moved)\b/i,
};

/** @returns {SourceLine[]} */
export function sourceLines(notes) {
  if (typeof notes !== 'string' || !notes.trim()) throw new Error('Enter at least one line of notes.');
  if (notes.length > MAX_NOTES) throw new Error(`Use ${MAX_NOTES} characters or fewer.`);
  const lines = notes.split(/\r\n?|\n/).flatMap((raw, index) => {
    const source = raw.trim();
    if (!source) return [];
    if (source.length > MAX_LINE) throw new Error(`Line ${index + 1} is longer than ${MAX_LINE} characters.`);
    const prefix = /^([AB])\s*:\s*/i.exec(source);
    const text = source.slice(prefix?.[0].length ?? 0);
    return text ? [{ line: index + 1, source, owner: prefix ? /** @type {Owner} */ (prefix[1].toUpperCase()) : 'open', text }] : [];
  });
  if (!lines.length) throw new Error('Add some notes after the player label.');
  if (lines.length > MAX_LINES) throw new Error(`Use up to ${MAX_LINES} non-empty lines.`);
  return lines;
}

/** @param {string} text */
function evidencePhrases(text) {
  const matches = phases.flatMap(phase => [...text.matchAll(new RegExp(patterns[phase], 'gi'))]
    .map(match => ({ phase, index: match.index })))
    .sort((a, b) => a.index - b.index);
  /** @type {Card['phases']} */
  const values = {};
  for (const [index, mark] of matches.entries()) {
    if (values[mark.phase]) continue;
    const next = matches.slice(index + 1).find(candidate => candidate.phase !== mark.phase);
    const phrase = text.slice(mark.index, next?.index)
      .replace(/\s+(?:and|then|before|after)(?:\s+[AB])?\s*$/i, '')
      .replace(/[.,]\s+(?:I|we|[AB])\s*$/i, '')
      .replace(/[,.!?;:\s]+$/g, '')
      .slice(0, 120);
    if (phrase) values[mark.phase] = { text: phrase, possible: false };
  }
  return values;
}

const commonWords = new Set(['maybe', 'notice', 'noticing', 'remember', 'planning', 'doing', 'could', 'their', 'they', 'with', 'from', 'there', 'that', 'this', 'then', 'when', 'will', 'were', 'where', 'which', 'next', 'someone', 'task', 'work']);

/** @param {string} suggestion @param {string} evidence */
function mentionsEvidence(suggestion, evidence) {
  const tokens = (/** @type {string} */ text) => text.toLowerCase().match(/[a-z]{4,}/g) ?? [];
  const context = new Set(tokens(evidence));
  return tokens(suggestion).some(word => !commonWords.has(word) && context.has(word));
}

/** @param {string} text */
function sentenceCase(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** @param {Card['phases']} values */
export function cardWeight(values) {
  return 1 + cognitivePhases.filter(phase => values[phase] && !values[phase].possible).length;
}

/** @param {SourceLine} line @param {string} title @param {Card['phases']} values @returns {Card} */
function buildCard(line, title, values) {
  return { id: `line-${line.line}`, line: line.line, source: line.source, owner: line.owner, title, phases: values, weight: cardWeight(values) };
}

export const RULE_EVENT = 'If a card changes hands, what clue will tell the next player when to start?';

export function draftDeck(notes) {
  const cards = sourceLines(notes).flatMap(line => {
    const values = evidencePhrases(line.text);
    if (!Object.keys(values).length) return [];
    const title = line.text.length > 58 ? `${line.text.slice(0, 57).trimEnd()}…` : line.text;
    return [buildCard(line, title, values)];
  });
  return { cards, event: RULE_EVENT };
}

/** @param {string} text @param {number} maxLength */
function cleanText(text, maxLength) {
  return typeof text === 'string' ? text.trim().replace(/\s+/g, ' ').slice(0, maxLength) : '';
}

/** @param {unknown} output The parsed model response. */
export function resolveDeck(notes, output) {
  if (!output || typeof output !== 'object' || !('cards' in output) || !Array.isArray(output.cards)) {
    throw new Error('The model did not return a card list. Try again with a shorter note.');
  }
  const lines = new Map(sourceLines(notes).map(line => [line.line, line]));
  const cards = [];
  for (const item of output.cards) {
    if (!item || typeof item !== 'object') continue;
    const line = lines.get(item.line);
    const title = cleanText(item.title, 64);
    if (!line || !title || cards.some(card => card.line === line.line)) continue;
    const evidence = evidencePhrases(line.text);
    /** @type {Card['phases']} */
    const values = {};
    for (const phase of phases) {
      const value = cleanText(item[phase], 120);
      const marked = /^maybe:\s*/i.test(value);
      const text = value.replace(/^maybe:\s*/i, '');
      const supported = evidence[phase];
      if (supported) values[phase] = !marked && mentionsEvidence(text, supported.text) ? { text, possible: false } : supported;
      else if (text && mentionsEvidence(text, line.text) && !phases.some(other => other !== phase && patterns[other].test(text))) {
        values[phase] = { text, possible: true };
      }
    }
    const first = phases.map(phase => values[phase]).find(Boolean);
    if (first) {
      const name = mentionsEvidence(title, line.text) ? title : sentenceCase(cleanText(first.text, 64));
      cards.push(buildCard(line, name, values));
    }
  }
  return {
    cards: cards.sort((a, b) => a.line - b.line),
    event: ('event' in output && typeof output.event === 'string' && cleanText(output.event, 160).endsWith('?'))
      ? cleanText(output.event, 160)
      : RULE_EVENT,
  };
}

/** @param {Card[]} cards */
export function totals(cards) {
  const scores = { A: 0, B: 0, open: 0 };
  for (const card of cards) scores[card.owner] += card.weight;
  return scores;
}

/** @param {Card[]} cards @param {string} id @param {Owner} owner */
export function moveCard(cards, id, owner) {
  if (!owners.includes(owner)) throw new Error('Unknown player.');
  return cards.map(card => card.id === id ? { ...card, owner } : card);
}

/** @param {Card[]} cards */
export function proposeShuffle(cards) {
  if (cards.length > MAX_LINES) throw new Error('Too many cards.');
  let best = { cards, gap: Infinity, changes: Infinity };
  for (let assignment = 0; assignment < 2 ** cards.length; assignment += 1) {
    const assigned = cards.map((card, index) => ({
      ...card,
      owner: /** @type {Owner} */ (assignment & (1 << index) ? 'B' : 'A'),
    }));
    const score = totals(assigned);
    const gap = Math.abs(score.A - score.B);
    const changes = assigned.filter((card, index) => card.owner !== cards[index].owner).length;
    if (gap < best.gap || (gap === best.gap && changes < best.changes)) best = { cards: assigned, gap, changes };
  }
  return best;
}
