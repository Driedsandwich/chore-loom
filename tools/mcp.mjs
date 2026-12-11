import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { draftDeck, MAX_NOTES } from '../src/rules.mjs';

const server = new McpServer({ name: 'chore-loom', version: '1.0.0' });
server.registerTool('draft_deck', {
  description: 'Extract a draft mental-load deck from English notes using rules. One event per line, with optional A: or B: owner prefixes.',
  inputSchema: { notes: z.string().min(1).max(MAX_NOTES) },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
}, async ({ notes }) => {
  try {
    const deck = draftDeck(notes);
    return { structuredContent: deck, content: [{ type: 'text', text: JSON.stringify(deck) }] };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error.message }] };
  }
});
await server.connect(new StdioServerTransport());
