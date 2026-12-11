import { draftDeck } from '../src/rules.mjs';

if (process.argv.includes('--help')) {
  console.log('Usage: node tools/cli.mjs < notes.txt\nPass a plain-text log, one event per line. Optional A: or B: prefixes mark owners.');
} else {
  try {
    let notes = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) notes += chunk;
    console.log(JSON.stringify(draftDeck(notes), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
