# Chore Loom

**Advocacy & Social Impact** · A free, two-player web board game for sharing the work of noticing.

## Submission description

Women and girls in households and student teams often carry the work that keeps a group running, including spotting what is missing, checking options and remembering to follow up. Chore Loom turns a week of English notes into evidence-linked cards. Two people share one screen and hand over the whole card, from the trigger to the follow-up. They can try a suggested split and export an agreed charter as an image. Three example weeks let one person play both roles. The board makes the hidden steps discussable and gives players a way to record who will take each next step.

## Try it in 30 seconds

1. Select **Try a sample** to deal the four **Festival team** sample cards and scroll to the board. The message above the cards shows how many were dealt and points to **Move…**. You can also pick one of the two other example weeks on the board.
2. Open **Source · line 1** to see the original sentence and how its weight was counted. Drag a card to the other player or use its **Move** menu. The point totals update as the whole card moves.
3. Select **Draw a shuffle** for a question and a suggested split of whole cards between players. **Try this split** applies the suggestion. Under **Make a team charter**, both players can confirm and download a PNG once all cards are assigned. The PNG contains each player’s total points, assigned card titles, triggers and follow-ups.

## How the AI and rules work

- **Sample mode and your own notes.** Play an example week right away in Sample mode. To try your own notes right away, open **Use your own notes** and select **Make a rules draft**. Both options work during AI setup and on browsers without WebGPU.
- **Local AI.** To turn your own notes into cards with AI on this device, select **Enable local AI**. The first setup downloads about 335 MB of model files (weight shards and tokenizer files) plus the WebGPU runtime. Once ready, select **Generate AI cards**. WebLLM 0.2.89 runs `Qwen3-0.6B-q4f16_1-MLC` in a browser worker over WebGPU with `shader-f16` support. The model reads numbered activity lines, names the cards, proposes descriptions for Notice, Plan, Remember and Do, and writes a question for the handoff. The selected model has 0.6B parameters. WebLLM lists 1,403.34 MB estimated VRAM. [WebLLM package](https://github.com/mlc-ai/web-llm) · [MLC quantization](https://huggingface.co/mlc-ai/Qwen3-0.6B-q4f16_1-MLC)
- **Model choice.** Qwen3-0.6B q4f16 was chosen for non-thinking structured instruction following and a 1,403.34 MB WebLLM estimate. Qwen2.5-1.5B-Instruct q4f16 (1,629.75 MB) and Qwen3-0.6B q4f32 (1,924.98 MB) exceeded the approximately 1.5 GB target in the installed catalog.
- **Rules.** The app sets ownership from `A:` and `B:` prefixes, attaches the original line and rejects duplicate or out-of-range source references. Each card earns 1 base point. Each Notice, Plan or Remember phase adds 1 when there is a matching verb in the source and the phase is presented as supported. If the model supplies generic wording, the board uses a matching phrase from the source. Inferred phrases with a source cue appear as **Possible** and are for discussion only. The score is a discussion aid. **Make a rules draft** extracts matching words without a model.
- **Shuffle.** The math tries the two-player assignments and minimizes the absolute point difference, then the number of moves. The generated question asks players to discuss the handoff before applying a suggestion. Both players decide which split works in their situation.
- **Privacy and cost.** Notes stay on this device. Closing or reloading the tab, or choosing **Clear session**, clears notes, cards, shuffle suggestions and approvals. **Clear session** also stops the AI worker. The browser can cache public model files from Hugging Face and the compiled model library from the WebLLM project. The downloaded PNG is saved as a separate file on the device. There are no accounts, external AI calls, analytics, ads, keys, or external font downloads. Chore Loom is free to play.

### Sample provenance

All sample logs and chat-style notes are original. `src/sample-decks.json` stores the model’s extracted card fields and a separately generated shuffle question. Both were generated on a CPU with the official [Qwen3-0.6B Q8_0 GGUF](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/tree/23749fefcc72300e3a2ad315e1317431b06b590a) and [llama.cpp b7918](https://github.com/ggml-org/llama.cpp/releases/tag/b7918). WebLLM and the CPU generator use quantizations of the same Qwen3-0.6B checkpoint. The browser uses the shared validation and scoring code to render these stored responses. Quantization and runtime differences may change live wording.

To reproduce, download the pinned `Qwen3-0.6B-Q8_0.gguf` (SHA-256 `9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031`) and unpack the CPU build of llama.cpp. Then run from the source root:

```sh
node tools/generate-samples.mjs /path/to/llama-completion /path/to/Qwen3-0.6B-Q8_0.gguf
```

The script uses Qwen's ChatML format with thinking disabled, temperature 0, seed 43 and zero GPU layers. It uses JSON-schema constrained decoding for cards (720 tokens maximum, four threads) and a short grammar for the question (55 tokens maximum, two threads). Pass a scene ID (`festival`, `household` or `sharehouse`) after the model path to regenerate one scene. Pass `--events-only` to regenerate only the questions.

## Run and publish

Requirements for rebuilding are Node.js 22.12+ and npm. Files in `dist/` are ready to serve. Use a static server for local preview and HTTPS for public WebGPU.

```sh
npm ci
npm run dev
npm run build
npm run preview -- --base /chore-loom/
```

At `http://localhost:4173/chore-loom/`, the preview serves the same relative asset structure used on a GitHub Pages project site. Deploy the contents of `dist/` as the Pages site artifact, including `.nojekyll`. The bundle inherits the repository path from its location. No server process is needed for the deployed app. The project URL and source repository are to be added by the submitting team after publishing. See [DEMO_SCRIPT.md](DEMO_SCRIPT.md) for the English recording script.

### Local agent tools

The CLI and MCP tool both call `draftDeck` from `src/rules.mjs`, as does the **Make a rules draft** button. They accept up to eight non-empty lines of English notes and return JSON with cards, evidence, owner, phase labels, points and a fixed discussion question. MCP uses standard input/output and `draft_deck` is read-only. `llms.txt` and `agent.json` are served from the site root.

```sh
printf '%s\n' 'A: I noticed the signs were late and checked the print slot.' | node tools/cli.mjs
node tools/mcp.mjs
```

```json
{"mcpServers":{"chore-loom":{"command":"node","args":["/absolute/path/to/chore-loom/tools/mcp.mjs"]}}}
```

### Checks

```sh
npx playwright install chromium
npm test
npm run build
npm run test:e2e
```

`npm run build` type-checks the TypeScript (`tsc --noEmit`) before Vite builds the site.

## Limits and AI disclosure

Use short English notes with anonymous roles. Leave out personal or health information. The model can miss work, paraphrase poorly or over-interpret a sentence. The keyword rules cover a small vocabulary. A point total cannot establish whether a split is fair or predict a social outcome. This prototype offers no diagnosis, legal advice or safety guarantee. It is designed for one screen with two players or one person playing a sample. Sample mode was verified in Chromium. Live inference needs a browser and GPU that support WebGPU with `shader-f16`; it ran on an Apple Silicon Mac in Chrome.

AI tools helped design and build Chore Loom. OpenAI Codex assisted with product design, code, test creation and documentation. OpenAI ImageGen generated the design mockups. The shipped board graphics, sample input notes and project code were created for this project. The Qwen sample answers were produced on a CPU as described above.

## Licenses

| Component | License |
| --- | --- |
| Original project code and assets | [MIT](LICENSE) |
| Qwen3-0.6B weights (MLC and CPU GGUF) | [Apache-2.0](https://huggingface.co/Qwen/Qwen3-0.6B/blob/main/LICENSE) |
| WebLLM, MLC Web Runtime, MLC Web Tokenizers, MLC Web XGrammar | Apache-2.0 |
| Model Context Protocol TypeScript SDK, Zod, loglevel | MIT |
| Vite and its esbuild compiler | MIT |
| TypeScript and Playwright | Apache-2.0 |
| llama.cpp CPU fixture generator runtime | MIT |
| Interface fonts | Browser-supplied system fonts |

See [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) for notices for bundled dependencies.
