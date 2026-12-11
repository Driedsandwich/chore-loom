import { CreateMLCEngine } from '@mlc-ai/web-llm';
import type { MLCEngine } from '@mlc-ai/web-llm';
import { MODEL_ID, responseSchema, shuffleGrammar, shuffleMessagesFor } from './prompt.mjs';
import type { messagesFor } from './prompt.mjs';

export type Request = { type: 'load' } | {
  type: 'generate';
  messages: ReturnType<typeof messagesFor>;
  shuffleMessages: ReturnType<typeof shuffleMessagesFor>;
};
export type Reply = { type: 'progress'; value: number } | { type: 'done'; content: string } | { type: 'error'; message: string };

let engine: MLCEngine | undefined;
const reply = (payload: Reply) => self.postMessage(payload);
const options = { temperature: 0, seed: 43, extra_body: { enable_thinking: false } };
const withoutThinking = (content: string | null | undefined) => content?.replace(/^\s*<think>[\s\S]*?<\/think>\s*/, '').trim() ?? '';

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.type === 'load') {
      engine = await CreateMLCEngine(MODEL_ID, {
        initProgressCallback: ({ progress }) => reply({ type: 'progress', value: progress }),
      });
      reply({ type: 'done', content: '' });
      return;
    }
    if (!engine) throw new Error('Enable local AI first.');
    const result = await engine.chat.completions.create({
      messages: data.messages,
      response_format: { type: 'json_object', schema: JSON.stringify(responseSchema) },
      ...options,
      max_tokens: 1200,
    });
    if (result.choices[0]?.finish_reason === 'length') throw new Error('The output was cut off.');
    const content = JSON.parse(withoutThinking(result.choices[0]?.message.content));
    if (typeof content.event !== 'string' || !content.event.trim().endsWith('?')) {
      await engine.resetChat();
      try {
        const followUp = await engine.chat.completions.create({
          messages: data.shuffleMessages,
          response_format: { type: 'grammar', grammar: shuffleGrammar },
          ...options,
          max_tokens: 55,
        });
        content.event = withoutThinking(followUp.choices[0]?.message.content);
      } catch {
        // The board can use its fixed question if this optional reply fails.
      }
    }
    reply({ type: 'done', content: JSON.stringify(content) });
  } catch (error) {
    reply({ type: 'error', message: error instanceof Error ? error.message : 'Local AI is unavailable.' });
  } finally {
    if (data.type === 'generate') await engine?.resetChat();
  }
};
