import { messagesFor, shuffleMessagesFor } from './prompt.mjs';
import { resolveDeck, sourceLines } from './rules.mjs';
import type { Request, Reply } from './llm-worker';

let worker: Worker | undefined;
let pending: AbortController | undefined;

export function stop() {
  pending?.abort();
  worker?.terminate();
  worker = undefined;
}

function ask(activeWorker: Worker, request: Request, onProgress?: (progress: number) => void) {
  const operation = new AbortController();
  pending = operation;
  return new Promise<string>((resolve, reject) => {
    const fail = () => reject(new Error('The local model worker stopped.'));
    const { signal } = operation;
    activeWorker.addEventListener('error', fail, { signal });
    activeWorker.addEventListener('messageerror', fail, { signal });
    activeWorker.addEventListener('message', (event: MessageEvent<Reply>) => {
      const reply = event.data;
      if (reply.type === 'progress') onProgress?.(reply.value);
      if (reply.type === 'done') resolve(reply.content);
      if (reply.type === 'error') reject(new Error(reply.message));
    }, { signal });
    signal.addEventListener('abort', fail, { once: true });
    activeWorker.postMessage(request);
  }).finally(() => {
    if (pending === operation) pending = undefined;
    operation.abort();
  });
}

export async function load(onProgress: (progress: number) => void) {
  stop();
  worker = new Worker(new URL('./llm-worker.ts', import.meta.url), { type: 'module' });
  await ask(worker, { type: 'load' }, onProgress);
}

export async function generate(notes: string) {
  if (!worker) throw new Error('Enable local AI first.');
  const lines = sourceLines(notes);
  const content = await ask(worker, { type: 'generate', messages: messagesFor(lines), shuffleMessages: shuffleMessagesFor(lines) });
  const deck = resolveDeck(notes, JSON.parse(content));
  if (!deck.cards.length) throw new Error('The notes did not produce any grounded cards.');
  return deck;
}
