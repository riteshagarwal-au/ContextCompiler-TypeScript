/**
 * index.ts — Standalone HTTP proxy server.
 * Equivalent to Python context_compiler2/main.py
 *
 * Starts an Express server on $PORT (default 8181) that:
 *  1. Intercepts POST /v1/chat/completions
 *  2. Runs the CC2 pipeline (strip → detect → extract → trim)
 *  3. Forwards the optimised request upstream to Copilot Proxy
 *
 * This file is only used when running CC2 as a standalone service.
 * The VS Code extension uses pipeline.ts directly without this server.
 */

import express, { type Request, type Response } from 'express';
import * as http from 'http';
import { config } from './config.js';
import { runPipeline } from './pipeline.js';
import { record } from './observability.js';
import { computeStats } from './stats.js';
import type { Message } from './boilerplate-stripper.js';
import type { CallLLM } from './extractor.js';

// ── LLM caller for standalone mode (proxies through Copilot Proxy) ────────────

function makeCallLLM(authHeader: string): CallLLM {
  return async (systemPrompt, userPrompt) => {
    const body = {
      model: config.extractionModel,
      max_tokens: 512,
      stream: false,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    };

    const url = new URL(`${config.copilotProxyUrl.replace(/\/$/, '')}/v1/chat/completions`);
    const resp = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify(body),
    });

    if (!resp.ok) throw new Error(`Extraction LLM returned ${resp.status}`);
    const json = (await resp.json()) as {
      choices: Array<{ message: { content: string } }>;
      usage?: { prompt_tokens: number; completion_tokens: number };
    };

    return {
      text: json.choices[0].message.content,
      usage: {
        inputTokens: json.usage?.prompt_tokens ?? 0,
        outputTokens: json.usage?.completion_tokens ?? 0,
      },
    };
  };
}

// ── Hop-by-hop headers to strip when forwarding ───────────────────────────────

const HOP_BY_HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailers', 'transfer-encoding', 'upgrade', 'host', 'content-length',
]);

// ── App ───────────────────────────────────────────────────────────────────────

const app = express();
app.use(express.json({ limit: '10mb' }));

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'context-compiler-ts', port: config.port });
});

app.get('/stats', (_req: Request, res: Response) => {
  res.json(computeStats());
});

app.post('/v1/chat/completions', async (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown>;
  const messages = (body.messages ?? []) as Message[];
  const authHeader = req.headers['authorization'] ?? '';
  const model = (body.model as string) ?? 'unknown';

  const callLLM = makeCallLLM(typeof authHeader === 'string' ? authHeader : authHeader[0] ?? '');

  let pipelineResult;
  try {
    pipelineResult = await runPipeline({
      messages,
      headers: req.headers as Record<string, string | string[] | undefined>,
      body,
      callLLM,
      recentTurns: config.recentTurns,
      maxToolChars: config.maxToolChars,
    });
  } catch (err) {
    console.error('[server] pipeline error, forwarding original:', err);
    pipelineResult = {
      messages,
      mode: 'ask' as const,
      tokensBefore: 0,
      tokensAfter: 0,
      removedSections: [],
      extractionUsage: { inputTokens: 0, outputTokens: 0 },
    };
  }

  const optimisedBody = { ...body, messages: pipelineResult.messages };

  // Observability (non-blocking)
  record({
    ts: new Date().toISOString(),
    mode: pipelineResult.mode,
    tokensBefore: pipelineResult.tokensBefore,
    tokensAfter: pipelineResult.tokensAfter,
    tokensSaved: pipelineResult.tokensBefore - pipelineResult.tokensAfter,
    removedSections: pipelineResult.removedSections,
    model,
    extractionModel: config.extractionModel,
    extractionUsage: pipelineResult.extractionUsage,
  });

  // Forward to upstream Copilot Proxy
  const targetUrl = `${config.copilotProxyUrl.replace(/\/$/, '')}/v1/chat/completions`;
  const forwardHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (!HOP_BY_HOP.has(k.toLowerCase()) && typeof v === 'string') {
      forwardHeaders[k] = v;
    }
  }
  forwardHeaders['content-type'] = 'application/json';

  const isStream = body.stream === true;

  const upstream = await fetch(targetUrl, {
    method: 'POST',
    headers: forwardHeaders,
    body: JSON.stringify(optimisedBody),
  });

  // Copy response headers (skip hop-by-hop)
  upstream.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) {
      res.setHeader(key, value);
    }
  });
  res.status(upstream.status);

  if (isStream && upstream.body) {
    const reader = upstream.body.getReader();
    const write = (): Promise<void> =>
      reader.read().then(({ done, value }) => {
        if (done) { res.end(); return; }
        res.write(value);
        return write();
      });
    await write();
  } else {
    const responseBody = await upstream.arrayBuffer();
    res.end(Buffer.from(responseBody));
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────

const server = http.createServer(app);
server.listen(config.port, () => {
  console.log(`[cc-ts] Context Compiler TypeScript started on port ${config.port}`);
  console.log(`[cc-ts] Upstream: ${config.copilotProxyUrl}`);
  console.log(`[cc-ts] Extraction model: ${config.extractionModel}`);
});

export default app;
