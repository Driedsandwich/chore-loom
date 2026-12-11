import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { draftDeck, moveCard, proposeShuffle, resolveDeck, sourceLines, totals } from '../src/rules.mjs';
import { scenes } from '../src/scenes.mjs';

const notes = 'A: I noticed the deadline, checked the size and sent a reminder.\n\nB: I printed the signs.\nSomeone checked the room.';

test('source preserves line numbers, CRLF and neutral ownership', () => {
  const lines = sourceLines(notes.replaceAll('\n', '\r\n'));
  assert.deepEqual(lines.map(line => [line.line, line.owner]), [[1, 'A'], [3, 'B'], [4, 'open']]);
  assert.equal(lines[2].source, 'Someone checked the room.');
});

test('invalid input covers empty notes, unfilled labels and length limits', () => {
  for (const invalid of ['', 'A: ', 'x'.repeat(261), 'x'.repeat(1801), Array(9).fill('x').join('\n')]) {
    assert.throws(() => sourceLines(invalid));
  }
});

test('rules assign one base point plus supported cognitive phases', () => {
  const { cards } = draftDeck(notes);
  assert.deepEqual(cards.map(card => card.weight), [4, 1, 2]);
  assert.deepEqual(Object.keys(cards[0].phases), ['notice', 'plan', 'remember']);
  assert.deepEqual(Object.keys(cards[1].phases), ['execute']);
  assert.equal(draftDeck('A: The room was nice.').cards.length, 0);
});

test('model output uses source ownership and cannot count unsupported phases', () => {
  const output = { cards: [
    { line: 3, owner: 'A', title: 'Signs', notice: 'Spot a deadline', remember: 'Maybe: Track the signs', execute: 'Printed signs' },
    { line: 3, title: 'Duplicate', plan: 'Invented' },
    { line: 99, title: 'No source', notice: 'Invented' },
    { line: 4, title: 'Room', plan: 'Check which was free' },
    null,
  ], event: 'Who will remember next time?' };
  const { cards, event } = resolveDeck(notes, output);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].source, 'B: I printed the signs.');
  assert.equal(cards[0].owner, 'B');
  assert.equal(cards[0].phases.notice, undefined);
  assert.deepEqual(cards[0].phases.remember, { text: 'Track the signs', possible: true });
  assert.equal(cards[0].weight, 1);
  assert.equal(cards[1].weight, 2);
  assert.equal(event, output.event);
  assert.throws(() => resolveDeck(notes, { cards: {} }), /card list/);
});

test('moving a card preserves the evidence, weight and original board', () => {
  const { cards } = draftDeck(notes);
  const moved = moveCard(cards, cards[0].id, 'B');
  assert.deepEqual(totals(moved), { A: 0, B: 5, open: 2 });
  assert.equal(cards[0].owner, 'A');
  assert.deepEqual(moved[0], { ...cards[0], owner: 'B' });
  assert.throws(() => moveCard(cards, cards[0].id, 'C'), /Unknown player/);
});

test('shuffle finds the minimum gap and keeps the fewest possible handoffs', () => {
  const { cards } = draftDeck(notes);
  const next = proposeShuffle(cards);
  assert.equal(next.gap, 1);
  assert.equal(next.changes, 1);
  assert.deepEqual(totals(next.cards), { A: 4, B: 3, open: 0 });
  assert.equal(proposeShuffle(next.cards).changes, 0);
});

test('all published fictional outputs resolve to a grounded deck and a question', () => {
  const fixtures = JSON.parse(readFileSync(new URL('../src/sample-decks.json', import.meta.url), 'utf8'));
  for (const scene of scenes) {
    const { cards, event } = resolveDeck(scene.notes, fixtures[scene.id]);
    assert.ok(cards.some(card => card.owner === 'A'), scene.id);
    assert.ok(cards.some(card => card.owner === 'B'), scene.id);
    assert.ok(cards.every(card => scene.notes.split('\n')[card.line - 1] === card.source), scene.id);
    assert.match(fixtures[scene.id].event, /^Who .+\?$/);
    assert.equal(event, fixtures[scene.id].event);
  }
});

test('CLI returns the exact shared rules result over stdin/stdout', () => {
  const result = execFileSync(process.execPath, ['tools/cli.mjs'], { encoding: 'utf8', input: notes });
  assert.deepEqual(JSON.parse(result), draftDeck(notes));
});

test('MCP stdio advertises and invokes the same deterministic rules tool', async () => {
  const client = new Client({ name: 'chore-loom-test', version: '1.0.0' });
  const transport = new StdioClientTransport({ command: process.execPath, args: ['tools/mcp.mjs'] });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name), ['draft_deck']);
    const result = await client.callTool({ name: 'draft_deck', arguments: { notes } });
    assert.deepEqual(result.structuredContent, draftDeck(notes));
  } finally {
    await client.close();
  }
});
