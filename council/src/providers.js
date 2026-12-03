// Fournisseurs de modèles : un seul client « compatible OpenAI » (Gemini, Groq, OpenRouter)
// + un fournisseur simulé pour les tests hors ligne.
// Aucune clé n'est jamais écrite sur disque ni dans les journaux : elles sont lues dans l'environnement.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const PROVIDERS = {
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyEnv: 'GEMINI_API_KEY', rpm: 8 },
  groq: { baseUrl: 'https://api.groq.com/openai/v1', keyEnv: 'GROQ_API_KEY', rpm: 6 },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1', keyEnv: 'OPENROUTER_API_KEY', rpm: 15 },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class ProviderError extends Error {
  constructor(message, { status, retryable, quotaExhausted = false } = {}) {
    super(message);
    this.status = status;
    this.retryable = retryable;
    this.quotaExhausted = quotaExhausted;
  }
}

// Client HTTP compatible OpenAI, avec cadence (requêtes/minute), reprises sur 429/5xx et cache disque.
export class OpenAICompatClient {
  constructor({ provider, cacheDir, maxRetries = 10, fetchImpl = globalThis.fetch, env = process.env, rpm } = {}) {
    const conf = PROVIDERS[provider];
    if (!conf) throw new Error(`Fournisseur inconnu : ${provider}`);
    this.provider = provider;
    this.conf = { ...conf, rpm: rpm || conf.rpm };
    this.key = env[conf.keyEnv];
    this.cacheDir = cacheDir;
    this.maxRetries = maxRetries;
    this.fetch = fetchImpl;
    this.nextSlot = 0;
  }

  get available() {
    return Boolean(this.key);
  }

  async pace() {
    const interval = 60000 / this.conf.rpm;
    const now = Date.now();
    const wait = Math.max(0, this.nextSlot - now);
    this.nextSlot = Math.max(now, this.nextSlot) + interval;
    if (wait) await sleep(wait);
  }

  // Retourne { text, usage: { input, output }, latencyMs, cached }
  async chat({ model, messages, temperature = 0.7, maxTokens = 4096, cacheKey = '', extra = {} }) {
    if (!this.key) throw new ProviderError(`Clé absente : définir ${this.conf.keyEnv}`, { retryable: false });
    const keyHash = createHash('sha256')
      .update(JSON.stringify({ p: this.provider, model, messages, temperature, maxTokens, cacheKey, extra }))
      .digest('hex');
    const cachePath = this.cacheDir ? join(this.cacheDir, `${keyHash}.json`) : null;
    if (cachePath && existsSync(cachePath)) return { ...JSON.parse(readFileSync(cachePath, 'utf8')), cached: true };

    let attempt = 0;
    for (;;) {
      await this.pace();
      const t0 = Date.now();
      let res;
      try {
        res = await this.fetch(`${this.conf.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${this.key}` },
          body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens, ...extra }),
        });
      } catch (e) {
        res = { ok: false, status: 0, headers: new Map(), text: async () => String(e) };
      }
      if (res.ok) {
        const data = await res.json();
        const text = data.choices?.[0]?.message?.content ?? '';
        const out = {
          text,
          usage: { input: data.usage?.prompt_tokens ?? null, output: data.usage?.completion_tokens ?? null },
          latencyMs: Date.now() - t0,
          provider: this.provider,
          model,
        };
        if (cachePath) {
          mkdirSync(this.cacheDir, { recursive: true });
          writeFileSync(cachePath, JSON.stringify(out));
        }
        return { ...out, cached: false };
      }
      const status = res.status;
      const body = (await res.text()).slice(0, 2000);
      // Quota JOURNALIER épuisé : inutile d'insister, on arrête le lot (reprise possible demain grâce au cache).
      const daily = status === 429 && /exceeded your current quota|per day|PerDay|\(TPD\)|\(RPD\)/i.test(body);
      if (daily) throw new ProviderError(`${this.provider}/${model} : quota journalier épuisé (${body.replace(/\s+/g, " ").slice(0, 200)})`, { status, retryable: false, quotaExhausted: true });
      // gpt-oss sur Groq tente parfois d'appeler son outil Python intégré (400 tool_use_failed) : réessayer.
      const retryable = status === 0 || status === 429 || status >= 500 || (status === 400 && /tool_use_failed/.test(body));
      if (!retryable || attempt >= this.maxRetries) {
        throw new ProviderError(`${this.provider}/${model} : HTTP ${status} ${body}`, { status, retryable });
      }
      const ra = Number(res.headers.get?.('retry-after'));
      const backoff = Number.isFinite(ra) && ra > 0 ? ra * 1000 : Math.min(60000, 2000 * 2 ** attempt);
      attempt += 1;
      await sleep(backoff);
    }
  }
}

// Fournisseur simulé : `respond(messages, model)` renvoie le texte. Sert aux tests et au mode --dry-run.
export class MockClient {
  constructor(respond) {
    this.respond = respond;
    this.provider = 'mock';
    this.calls = [];
  }
  get available() {
    return true;
  }
  async chat({ model, messages }) {
    const text = await this.respond(messages, model, this.calls.length);
    this.calls.push({ model, messages });
    const input = Math.ceil(messages.map((m) => m.content).join('\n').length / 4);
    return { text, usage: { input, output: Math.ceil(text.length / 4) }, latencyMs: 0, cached: false, provider: 'mock', model };
  }
}

// Registre : associe chaque fournisseur à un client et expose call(modelRef, ...).
// modelRef = { id: 'groq:openai/gpt-oss-120b', provider: 'groq', model: 'openai/gpt-oss-120b' }
export class Registry {
  constructor(clients, modelParams = {}) {
    this.clients = clients; // { groq: client, gemini: client, mock: client }
    this.modelParams = modelParams; // { 'groq:openai/gpt-oss-120b': { reasoning_effort: 'low' } }
    this.log = [];
  }
  async call(modelRef, messages, opts = {}) {
    const client = this.clients[modelRef.provider];
    if (!client) throw new Error(`Pas de client pour ${modelRef.provider}`);
    const r = await client.chat({ model: modelRef.model, messages, ...opts, extra: this.modelParams[modelRef.id] || {} });
    const entry = { model: modelRef.id, step: opts.step || '', usage: r.usage, latencyMs: r.latencyMs, cached: r.cached };
    this.log.push(entry);
    return r;
  }
}

export function parseModelRef(id) {
  const i = id.indexOf(':');
  if (i < 0) throw new Error(`Modèle « ${id} » : format attendu fournisseur:modèle`);
  return { id, provider: id.slice(0, i), model: id.slice(i + 1) };
}
