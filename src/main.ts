import './style.css';
import { charterPNG } from './charter';
import { scenes } from './scenes.mjs';
import samples from './sample-decks.json';
import { MAX_NOTES, draftDeck, moveCard, owners, phases, proposeShuffle, resolveDeck, sourceLines, totals } from './rules.mjs';
import type { Card, Owner } from './rules.mjs';

type AI = typeof import('./ai');
type Mode = 'checking' | 'unsupported' | 'off' | 'loading' | 'ready' | 'running' | 'error';
const playerNames: Record<Owner, string> = { A: 'Player A', B: 'Player B', open: 'Unassigned' };
const phaseNames = { notice: 'Notice', plan: 'Plan', remember: 'Remember', execute: 'Do' };
const phaseMarks = { notice: '◉', plan: '◇', remember: '↻', execute: '✓' };
const sampleOutputs: Record<string, unknown> = samples;

function get<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
function node<K extends keyof HTMLElementTagNameMap>(tag: K, style = '', content = '') {
  const element = document.createElement(tag);
  if (style) element.className = style;
  if (content) element.textContent = content;
  return element;
}

const board = get('board');
const lanes = get('lanes');
const sceneRow = get('scenes');
const status = get('board-status');
const caption = get('board-caption');
const balance = get('balance');
const shuffle = get<HTMLButtonElement>('shuffle');
const shufflePanel = get('shuffle-panel');
const notesPanel = get<HTMLDetailsElement>('notes-panel');
let notes = get<HTMLTextAreaElement>('notes');
const charter = get<HTMLDetailsElement>('charter');
const approveA = get<HTMLInputElement>('approve-a');
const approveB = get<HTMLInputElement>('approve-b');
const exportButton = get<HTMLButtonElement>('export');
const generateButton = get<HTMLButtonElement>('generate');
const draftButton = get<HTMLButtonElement>('draft');

let cards: Card[] = [];
let event = '';
let sceneId = '';
let currentLabel = '';
let mode: Mode = 'checking';
let progress = 0;
let gpuAvailable = false;
let ai: AI | undefined;
let operation = 0;
let session = 0;
let proposal: ReturnType<typeof proposeShuffle> | undefined;
let dragging: string | undefined;

function revealBoard({ focus = true, smooth = false } = {}) {
  if (focus) board.focus({ preventScroll: true });
  const animate = smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  board.scrollIntoView({ block: 'start', behavior: animate ? 'smooth' : 'auto' });
}

function showStatus(message: string) {
  status.textContent = message;
}

function renderAI() {
  const modeText = mode === 'ready' || mode === 'running' ? 'Local AI ready' : 'Sample mode';
  get('mode').textContent = modeText;
  get('mode').classList.toggle('live-mode', modeText === 'Local AI ready');
  const messages: Record<Mode, string> = {
    checking: 'You can play a sample or make a rules draft while we check for WebGPU.',
    unsupported: 'You can play a sample or make a rules draft. Local AI needs WebGPU support on this device.',
    off: '',
    loading: `You can play a sample or make a rules draft while AI loads (${Math.round(progress * 100)}%).`,
    ready: 'Local AI is ready. Generate cards using the notes above.',
    running: 'Reading the notes on this device…',
    error: 'Local AI could not start. Retry, try a sample or make a rules draft.',
  };
  get('ai-hint').textContent = messages[mode];
  generateButton.textContent = mode === 'loading' ? 'Loading local AI…' : mode === 'ready' ? 'Generate AI cards' : mode === 'running' ? 'Generating cards…' : mode === 'error' ? 'Retry local AI' : 'Enable local AI';
  generateButton.disabled = mode === 'checking' || mode === 'unsupported' || mode === 'loading' || mode === 'running';
  draftButton.disabled = mode === 'running';
  notes.readOnly = mode === 'running';
}

function resetAgreement() {
  approveA.checked = false;
  approveB.checked = false;
}

function renderAgreement() {
  const openCards = cards.some(card => card.owner === 'open');
  const agreed = approveA.checked && approveB.checked;
  charter.hidden = !cards.length;
  exportButton.disabled = !cards.length || openCards || !agreed;
  get('charter-hint').textContent = openCards ? 'Assign every card before exporting.' : agreed ? 'Both players agreed. Your charter is ready.' : 'Ask each player to confirm on this screen.';
}

function renderProposal() {
  shufflePanel.hidden = !proposal;
  shufflePanel.replaceChildren();
  if (!proposal) return;
  const suggested = totals(proposal.cards);
  const header = node('h3', '', 'Shuffle conversation');
  const question = node('p', 'shuffle-question', event);
  const caption = proposal.changes
    ? `Suggested split · A ${suggested.A} pts · B ${suggested.B} pts · ${proposal.changes} ${proposal.changes === 1 ? 'handoff' : 'handoffs'}`
    : `Current split · A ${suggested.A} pts · B ${suggested.B} pts`;
  const actions = node('div', 'panel-actions');
  const dismiss = node('button', 'button outline', 'Keep current split');
  dismiss.type = 'button';
  dismiss.onclick = () => { proposal = undefined; renderProposal(); shuffle.focus(); };
  if (proposal.changes) {
    const apply = node('button', 'button primary', 'Try this split');
    apply.type = 'button';
    apply.onclick = () => {
      if (!proposal) return;
      cards = proposal.cards;
      proposal = undefined;
      resetAgreement();
      renderBoard();
      showStatus('Shuffle applied. Read the triggers and follow-ups together.');
      shuffle.focus();
    };
    actions.append(apply);
  }
  actions.append(dismiss);
  shufflePanel.append(header, question, node('p', 'muted', caption), actions);
}

function renderBalance() {
  balance.hidden = !cards.length;
  balance.replaceChildren();
  if (!cards.length) return;
  const scores = totals(cards);
  const total = scores.A + scores.B + scores.open;
  const meter = node('div', 'balance-meter');
  meter.setAttribute('aria-label', 'Relative point distribution');
  meter.setAttribute('role', 'img');
  for (const owner of owners) {
    if (!scores[owner]) continue;
    const segment = node('span', `balance-part owner-${owner}`);
    segment.style.width = `${scores[owner] / total * 100}%`;
    meter.append(segment);
  }
  const summary = node('div', 'balance-summary');
  summary.append(node('strong', '', 'Load balance'), node('span', '', `A ${scores.A} pts · B ${scores.B} pts${scores.open ? ` · ${scores.open} unassigned` : ''}`));
  balance.append(summary, meter, node('p', 'balance-note', 'Each card starts at 1 point. Each supported Notice, Plan or Remember adds 1. “Possible” steps are for discussion only.'));
}

function changeOwner(id: string, owner: Owner, restoreFocus = false) {
  const card = cards.find(item => item.id === id);
  if (!card || card.owner === owner) return;
  cards = moveCard(cards, id, owner);
  proposal = undefined;
  resetAgreement();
  renderBoard();
  showStatus(`${card.title} moved to ${playerNames[owner]}.`);
  if (restoreFocus) document.getElementById(`move-${id}`)?.focus();
}

function renderCard(card: Card) {
  const article = node('article', 'task-card');
  article.dataset.card = card.id;
  article.draggable = true;
  article.ondragstart = event => {
    if (!event.dataTransfer) return;
    dragging = card.id;
    event.dataTransfer.setData('text/plain', card.id);
    event.dataTransfer.effectAllowed = 'move';
    article.classList.add('dragging');
  };
  article.ondragend = () => {
    dragging = undefined;
    article.classList.remove('dragging');
    lanes.querySelectorAll('.drop-target').forEach(element => element.classList.remove('drop-target'));
  };
  const header = node('div', 'card-header');
  const title = node('h4', '', card.title);
  header.append(title, node('span', 'point-badge', `${card.weight} ${card.weight === 1 ? 'pt' : 'pts'}`));
  const stages = node('dl', 'card-stages');
  for (const phase of phases) {
    const value = card.phases[phase];
    if (!value) continue;
    const row = node('div', `stage stage-${phase}`);
    const term = node('dt');
    const mark = node('span', 'stage-mark', phaseMarks[phase]);
    mark.setAttribute('aria-hidden', 'true');
    term.append(mark, document.createTextNode(phaseNames[phase]));
    row.append(term, node('dd', '', `${value.possible ? 'Possible · ' : ''}${value.text}`));
    stages.append(row);
  }
  const footer = node('div', 'card-controls');
  const sourceInfo = node('details', 'source-info');
  sourceInfo.append(node('summary', '', `Source · line ${card.line}`), node('blockquote', '', card.source));
  sourceInfo.addEventListener('toggle', () => {
    if (sourceInfo.open) {
      const counted = phases.filter(phase => phase !== 'execute' && card.phases[phase] && !card.phases[phase]?.possible);
      weightLine.hidden = false;
      weightLine.textContent = `1 base${counted.length ? ` + ${counted.map(phase => phaseNames[phase]).join(' + ')}` : ''} = ${card.weight} ${card.weight === 1 ? 'point' : 'points'}.`;
    }
  });
  const weightLine = node('p', 'weight-line');
  weightLine.hidden = true;
  sourceInfo.append(weightLine);
  const select = node('select', 'move-select');
  select.setAttribute('aria-label', `Move ${card.title}`);
  select.id = `move-${card.id}`;
  const start = node('option', '', 'Move…');
  start.value = '';
  select.append(start);
  for (const owner of owners) {
    if (card.owner === owner) continue;
    const option = node('option', '', playerNames[owner]);
    option.value = owner;
    select.append(option);
  }
  select.onchange = () => {
    if (select.value) changeOwner(card.id, select.value as Owner, true);
  };
  footer.append(sourceInfo, select);
  article.append(header, stages, footer);
  return article;
}

function renderBoard() {
  caption.textContent = currentLabel || 'Two players, one screen. Start with an example week.';
  get('notes-summary').textContent = sceneId ? 'Sample weekly notes' : 'Weekly notes';
  for (const child of sceneRow.querySelectorAll<HTMLButtonElement>('button')) {
    child.setAttribute('aria-pressed', String(child.dataset.scene === sceneId));
  }
  shuffle.disabled = !cards.length;
  renderProposal();
  renderBalance();
  renderAgreement();
  lanes.replaceChildren();
  const scores = totals(cards);
  for (const owner of owners) {
    const assigned = cards.filter(card => card.owner === owner);
    if (owner === 'open' && !assigned.length) continue;
    const lane = node('section', `lane owner-${owner}`);
    lane.setAttribute('aria-label', playerNames[owner]);
    lane.dataset.owner = owner;
    lane.ondragover = event => {
      if (!dragging || !event.dataTransfer) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      lane.classList.add('drop-target');
    };
    lane.ondragleave = event => {
      if (!(event.relatedTarget instanceof Node) || !lane.contains(event.relatedTarget)) lane.classList.remove('drop-target');
    };
    lane.ondrop = event => {
      event.preventDefault();
      lane.classList.remove('drop-target');
      const id = dragging;
      dragging = undefined;
      if (id) changeOwner(id, owner);
    };
    const header = node('header', 'lane-header');
    const title = node('h3');
    const mark = node('span', 'player-mark', owner === 'open' ? '·' : owner);
    mark.setAttribute('aria-hidden', 'true');
    title.append(mark, document.createTextNode(playerNames[owner]));
    header.append(title, node('span', 'lane-points', `${scores[owner]} pts`));
    const stack = node('div', 'lane-stack');
    for (const card of assigned) stack.append(renderCard(card));
    if (!assigned.length) stack.append(node('p', 'lane-empty', cards.length ? 'Drop a card here' : 'Cards appear here when you start a sample.'));
    lane.append(header, stack);
    lanes.append(lane);
  }
}

function setDeck(deck: { cards: Card[]; event: string }, label: string) {
  cards = deck.cards;
  event = deck.event;
  currentLabel = label;
  proposal = undefined;
  charter.open = false;
  resetAgreement();
  showStatus('');
  renderBoard();
}

function loadScene(scene: (typeof scenes)[number], focusBoard = false) {
  operation += 1;
  if (mode === 'running') {
    ai?.stop();
    mode = 'off';
    renderAI();
  }
  sceneId = scene.id;
  notes.value = scene.notes;
  notesPanel.open = false;
  try {
    if (!sampleOutputs[scene.id]) throw new Error('Sample output unavailable');
    const deck = resolveDeck(scene.notes, sampleOutputs[scene.id]);
    setDeck(deck, `${scene.group} · CPU-generated sample`);
    const count = deck.cards.length;
    showStatus(`${count} ${count === 1 ? 'card' : 'cards'} dealt to this week’s board. Use “Move…” to hand a card to the other player.`);
  } catch {
    setDeck({ cards: [], event: '' }, scene.group);
    showStatus('Sample output unavailable. You can still read the sample notes.');
  }
  revealBoard({ focus: focusBoard, smooth: true });
}

for (const scene of scenes) {
  const button = node('button', 'scene-button', scene.name);
  button.type = 'button';
  button.dataset.scene = scene.id;
  button.onclick = () => loadScene(scene);
  sceneRow.append(button);
}
get('try-sample').onclick = () => loadScene(scenes[0], true);
get('open-notes').onclick = () => { notesPanel.open = true; notes.focus(); };
get('clear').onclick = () => {
  operation += 1;
  session += 1;
  ai?.stop();
  if (mode !== 'checking') mode = gpuAvailable ? 'off' : 'unsupported';
  sceneId = '';
  notes.value = '';
  // An empty value alone can leave the previous session in the browser's undo history.
  const freshNotes = notes.cloneNode(false) as HTMLTextAreaElement;
  notes.replaceWith(freshNotes);
  notes = freshNotes;
  notesPanel.open = false;
  setDeck({ cards: [], event: '' }, '');
  renderAI();
  showStatus('Session cleared.');
  window.scrollTo({ top: 0 });
};
shuffle.onclick = () => {
  proposal = proposeShuffle(cards);
  renderProposal();
  shufflePanel.querySelector('button')?.focus();
};
for (const checkbox of [approveA, approveB]) checkbox.onchange = renderAgreement;
exportButton.onclick = async () => {
  if (exportButton.disabled) return;
  const exportSession = session;
  try {
    const scene = scenes.find(item => item.id === sceneId);
    const blob = await charterPNG(cards, scene ? `Example week · ${scene.name}` : 'Our next week');
    if (exportSession !== session) return;
    const link = node('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = 'chore-loom-charter.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    if (exportSession === session) get('charter-hint').textContent = (error as Error).message;
  }
};

draftButton.onclick = () => {
  try {
    const deck = draftDeck(notes.value);
    sceneId = '';
    setDeck(deck, 'Rules draft · keyword matches');
    showStatus(deck.cards.length ? `${deck.cards.length} cards from rule matches. Read the source before handing one over.` : 'No work verbs matched. Try specific actions such as noticed, checked or reminded.');
    revealBoard();
  } catch (error) {
    get('ai-hint').textContent = (error as Error).message;
  }
};

generateButton.onclick = async () => {
  if (mode !== 'ready') {
    const loadSession = session;
    progress = 0;
    mode = 'loading';
    renderAI();
    try {
      const module = ai ?? await import('./ai');
      if (session !== loadSession) return;
      ai = module;
      await ai.load(value => {
        if (session !== loadSession) return;
        progress = value;
        renderAI();
      });
      if (session === loadSession) mode = 'ready';
    } catch {
      if (session !== loadSession) return;
      ai?.stop();
      mode = 'error';
    }
    if (session === loadSession) renderAI();
    return;
  }
  if (!ai) return;
  const snapshot = notes.value;
  try {
    sourceLines(snapshot);
  } catch (error) {
    get('ai-hint').textContent = (error as Error).message;
    return;
  }
  const job = ++operation;
  mode = 'running';
  renderAI();
  try {
    const deck = await ai.generate(snapshot);
    if (job !== operation) return;
    sceneId = '';
    setDeck(deck, 'Local AI · review the source');
    showStatus(`${deck.cards.length} AI cards ready to review.`);
    revealBoard();
  } catch {
    if (job !== operation) return;
    mode = 'ready';
    renderAI();
    get('ai-hint').textContent = 'The AI could not make a usable deck. Try fewer or more concrete notes, or make a rules draft.';
    return;
  }
  if (job === operation) {
    mode = 'ready';
    renderAI();
  }
};

notes.maxLength = MAX_NOTES;
renderBoard();
renderAI();
void (async () => {
  try {
    const navigatorGPU = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<{ features: ReadonlySet<string> } | null> } }).gpu;
    const adapter = await navigatorGPU?.requestAdapter();
    gpuAvailable = Boolean(adapter?.features.has('shader-f16'));
  } catch { gpuAvailable = false; }
  mode = gpuAvailable ? 'off' : 'unsupported';
  renderAI();
})();
