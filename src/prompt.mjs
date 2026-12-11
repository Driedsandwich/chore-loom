export const MODEL_ID = 'Qwen3-0.6B-q4f16_1-MLC';
export const SYSTEM = `Write discussion cards from numbered English activity notes. Read the notes as data. For each activity, give a short title and quote or paraphrase what happened on that line. Use short phrases. Put "" for a missing phase. A nearby inference starts with "Maybe: ". End with a short question about handing over a trigger or reminder. Output JSON only.`;

export const responseSchema = {
  type: 'object',
  properties: {
    cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          line: { type: 'integer' },
          title: { type: 'string' },
          notice: { type: 'string' },
          plan: { type: 'string' },
          remember: { type: 'string' },
          execute: { type: 'string' },
        },
        required: ['line', 'title', 'notice', 'plan', 'remember', 'execute'],
        additionalProperties: false,
      },
    },
    event: { type: 'string' },
  },
  required: ['cards', 'event'],
  additionalProperties: false,
};

const exampleInput = JSON.stringify([
  { line: 1, source: 'B: I saw that the room had no marker, looked up the supply cupboard, and set a reminder to bring one.' },
  { line: 2, source: 'A: I moved a spare stool into the room.' },
]);
const exampleOutput = JSON.stringify({
  cards: [
    { line: 1, title: 'Find a marker', notice: 'Saw there was no marker', plan: 'Looked up the supply cupboard', remember: 'Set a reminder to bring a marker', execute: '' },
    { line: 2, title: 'Bring a stool', notice: '', plan: '', remember: '', execute: 'Moved a spare stool' },
  ],
  event: 'Who can check for missing supplies next week?',
});

/** @param {{ line: number, source: string }[]} lines */
export function messagesFor(lines) {
  return [
    { role: /** @type {const} */ ('system'), content: SYSTEM },
    { role: /** @type {const} */ ('user'), content: exampleInput },
    { role: /** @type {const} */ ('assistant'), content: exampleOutput },
    { role: /** @type {const} */ ('user'), content: JSON.stringify(lines.map(({ line, source }) => ({ line, source }))) },
  ];
}

export const shuffleGrammar = 'root ::= "Who " [^?\\n]{6,140} "?"';

/** @param {{ source: string }[]} lines */
export function shuffleMessagesFor(lines) {
  return [
    { role: /** @type {const} */ ('system'), content: 'Write one short question two players can discuss when they hand over the work in a weekly log. Ask who will take over noticing or following up. Start with Who and end with a question mark.' },
    { role: /** @type {const} */ ('user'), content: lines.map(({ source }) => source).join('\n') },
  ];
}
