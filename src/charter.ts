import type { Card } from './rules.mjs';

function wrap(context: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (context.measureText(line + character).width > width) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function charterPNG(cards: Card[], caption: string) {
  const width = 1040;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Image export is unavailable in this browser.');

  const owners = (['A', 'B'] as const).map(owner => {
    const assigned = cards.filter(card => card.owner === owner);
    const points = assigned.reduce((sum, card) => sum + card.weight, 0);
    const rows = assigned.map(card => {
      context.font = 'bold 21px system-ui';
      const title = wrap(context, card.title, 420);
      const trigger = card.phases.notice;
      const followUp = card.phases.remember;
      context.font = '18px system-ui';
      const details = [
        trigger ? `${trigger.possible ? 'Possible trigger' : 'Trigger'} · ${trigger.text}` : 'Trigger · Agree together',
        followUp ? `${followUp.possible ? 'Possible follow-up' : 'Follow-up'} · ${followUp.text}` : 'Follow-up · Agree together',
      ].flatMap(text => wrap(context, text, 420));
      return { title, details, height: title.length * 26 + details.length * 23 + 18 };
    });
    return { owner, points, rows, height: rows.reduce((sum, row) => sum + row.height, 0) };
  });
  canvas.height = 308 + Math.max(75, ...owners.map(player => player.height));

  context.fillStyle = '#faf6f0';
  context.fillRect(0, 0, width, canvas.height);
  context.fillStyle = '#2d203a';
  context.font = 'bold 20px system-ui';
  context.fillText('CHORE LOOM  /  TEAM CHARTER', 44, 60);
  context.font = 'bold 42px Georgia, serif';
  context.fillText(caption, 44, 116, width - 88);
  context.font = '20px system-ui';
  context.fillText('Each owner notices, plans, does and follows up on their cards.', 44, 155, width - 88);
  for (const [index, player] of owners.entries()) {
    const x = 44 + index * 486;
    context.fillStyle = player.owner === 'A' ? '#e9dbf8' : '#dee9d0';
    context.beginPath();
    context.roundRect(x, 195, 466, canvas.height - 237, 16);
    context.fill();
    context.fillStyle = '#2d203a';
    context.font = 'bold 22px system-ui';
    context.fillText(`Player ${player.owner} · ${player.points} pts`, x + 22, 232);
    if (!player.rows.length) {
      context.font = '18px system-ui';
      context.fillText('No cards assigned', x + 22, 272);
    }
    let y = 269;
    for (const row of player.rows) {
      context.font = 'bold 21px system-ui';
      for (const line of row.title) {
        context.fillText(line, x + 22, y);
        y += 26;
      }
      context.font = '18px system-ui';
      for (const line of row.details) {
        context.fillText(line, x + 22, y);
        y += 23;
      }
      y += 18;
    }
  }
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The browser could not create the PNG.');
  return blob;
}
