# ContextCompiler-TypeScript

TypeScript port of [Context Compiler 2](../Context-Compiler2) — a token-optimising reverse proxy for GitHub Copilot.

This package is the **shared library** used by the `vscode-ContextCompilerCopilot` extension. It can also be run as a standalone HTTP proxy server (equivalent to the Python version).

---

## Architecture

```
src/
  config.ts             — Environment-variable based config
  boilerplate-stripper.ts — Strip VS Code injected XML blocks from user messages
  mode-detector.ts      — Detect Agent vs Ask mode from headers/body
  history-trimmer.ts    — Truncate old tool results beyond a recent-turns window
  token-counter.ts      — cl100k_base token counting (tiktoken)
  extractor.ts          — LLM-based system-prompt section filter (agent mode)
  observability.ts      — JSONL exchange log
  stats.ts              — Aggregate savings statistics
  pipeline.ts           — Orchestrate all steps; used by server + extension
  index.ts              — Standalone Express HTTP proxy server
```

## Pipeline

```
User message
  │
  ▼
Step 1: Boilerplate strip   ← always, free (regex)
  │
  ▼
Step 2: Mode detection      ← header or tools array
  │
  ├─ ask  → forward as-is
  │
  └─ agent
       │
       ▼
     Step 3: Section extraction  ← cheap LLM call
       │
       ▼
     Step 4: History trimming    ← keep last N turn-pairs
```

---

## Running as a standalone server

```bash
npm install
npm run build
npm start
# or for development:
npm run dev
```

Set environment variables (or create a `.env` file):

| Variable            | Default                    | Description                          |
|---------------------|----------------------------|--------------------------------------|
| `PORT`              | `8181`                     | Port to listen on                    |
| `COPILOT_PROXY_URL` | `http://localhost:4141`    | Upstream Copilot Proxy URL           |
| `EXTRACTION_MODEL`  | `claude-haiku-4.5`         | Model used for section extraction    |
| `EXCHANGES_PATH`    | `data/cc2_exchanges.jsonl` | JSONL log path                       |
| `RECENT_TURNS`      | `3`                        | History trimmer window               |
| `MAX_TOOL_CHARS`    | `200`                      | Max chars to keep from old tool msgs |

Configure VS Code Copilot to use the proxy:

```json
// settings.json
"github.copilot.advanced": {
  "debug.overrideProxyUrl": "http://localhost:8181"
}
```

---

## Tests

```bash
npm test
```

---

## Using as a library (VS Code extension)

```ts
import { runPipeline } from 'context-compiler-typescript';

const result = await runPipeline({
  messages,
  headers,
  body,
  callLLM: async (system, user) => {
    // backed by vscode.lm.sendRequest() — no Copilot Proxy needed
    const response = await vscode.lm.sendRequest(model, [
      vscode.LanguageModelChatMessage.User(user),
    ]);
    return { text: await collectStream(response), usage: { inputTokens: 0, outputTokens: 0 } };
  },
});
```
