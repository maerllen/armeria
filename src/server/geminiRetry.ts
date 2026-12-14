import {
  GoogleGenAI,
  GenerateContentParameters,
  GenerateContentResponse,
  ThinkingLevel
} from '@google/genai';

export const DEFAULT_GEMINI_FALLBACK_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite'
] as const;

export function createServerGeminiClient(missingKeyMessage?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err: any = new Error(
      missingKeyMessage ||
        'Chave GEMINI_API_KEY não configurada no servidor. Configure a chave no painel Settings > Secrets.'
    );
    err.statusCode = 503;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

function extractErrorStatusCode(err: any): number {
  const direct = Number(err?.status || err?.statusCode || err?.error?.code || 0);
  if (direct >= 400 && direct < 600) return direct;

  const rawMsg = String(err?.message || '');
  const jsonCodeMatch = rawMsg.match(/"code"\s*:\s*(\d{3})/);
  if (jsonCodeMatch) {
    const parsed = Number(jsonCodeMatch[1]);
    if (parsed >= 400 && parsed < 600) return parsed;
  }
  return 0;
}

function isNonRetryableError(err: any): boolean {
  const status = extractErrorStatusCode(err);
  const msg = String(err?.message || '');
  if (status === 401 || status === 402 || status === 403) return true;
  if (/API_KEY_INVALID|PERMISSION_DENIED|UNAUTHENTICATED|PREPAYMENT|CREDITS ARE DEPLETED/i.test(msg)) {
    return true;
  }
  if (status === 400 && !isTransientGeminiError(err)) return true;
  return false;
}

export function isTransientGeminiError(err: any): boolean {
  const status = extractErrorStatusCode(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = String(err?.message || '');
  return /UNAVAILABLE|OVERLOADED|HIGH DEMAND|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|INTERNAL|ECONNRESET|ETIMEDOUT|EAI_AGAIN|FETCH FAILED|SOCKET HANG UP|TIMEOUT/i.test(
    msg
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err: any = new Error(`Tempo limite excedido (${Math.round(timeoutMs / 1000)}s) aguardando resposta de ${label}.`);
      err.statusCode = 504;
      reject(err);
    }, timeoutMs);

    promise.then(
      val => {
        clearTimeout(timer);
        resolve(val);
      },
      err => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function parseGeminiJsonResponse<T = any>(rawText: string): T {
  let cleaned = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .trim();

  // Remove cercas markdown ```json ... ``` caso o modelo retorne formatado
  if (cleaned.startsWith('```')) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Tenta extrair o primeiro objeto/array JSON delimitado caso haja texto auxiliar antes/depois
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      return JSON.parse(cleaned.slice(firstBracket, lastBracket + 1)) as T;
    }
    throw new Error('A resposta estruturada da IA não pôde ser interpretada como JSON válido.');
  }
}

export async function generateContentWithRetryAndFallback(
  ai: GoogleGenAI,
  paramsWithoutModel: Omit<GenerateContentParameters, 'model'>,
  options?: {
    models?: readonly string[];
    maxAttemptsPerModel?: number;
    perAttemptTimeoutMs?: number;
    totalBudgetMs?: number;
    baseDelayMs?: number;
    contextLabel?: string;
    extraHintOnFailure?: string;
  }
): Promise<{ response: GenerateContentResponse; modelUsed: string }> {
  const models = options?.models && options.models.length > 0
    ? options.models
    : DEFAULT_GEMINI_FALLBACK_MODELS;
  const maxAttemptsPerModel = options?.maxAttemptsPerModel ?? 2;
  const perAttemptTimeoutMs = options?.perAttemptTimeoutMs ?? 24000;
  const totalBudgetMs = options?.totalBudgetMs ?? 48000;
  const baseDelayMs = options?.baseDelayMs ?? 900;
  const contextLabel = options?.contextLabel || 'Falha na leitura do documento PDF por IA';
  const extraHint = options?.extraHintOnFailure ? ` ${options.extraHintOnFailure}` : '';

  const startedAt = Date.now();
  let lastError: any = null;

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    const hasNextModel = mIdx < models.length - 1;

    for (let attempt = 1; attempt <= maxAttemptsPerModel; attempt++) {
      const elapsed = Date.now() - startedAt;
      const remainingBudget = totalBudgetMs - elapsed;
      if (remainingBudget < 5000) {
        break;
      }

      const callTimeout = Math.min(perAttemptTimeoutMs, Math.max(8000, remainingBudget - 1000));

      // Otimiza latência no gemini-4-hydrogen (default HIGH pode levar >30s em PDFs grandes)
      const baseConfig = paramsWithoutModel.config || {};
      const effectiveConfig =
        model === 'gemini-4-hydrogen' && !baseConfig.thinkingConfig
          ? {
              ...baseConfig,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
            }
          : baseConfig;

      try {
        const response = await withTimeout(
          ai.models.generateContent({
            ...paramsWithoutModel,
            model,
            config: effectiveConfig
          }),
          callTimeout,
          model
        );
        return { response, modelUsed: model };
      } catch (err: any) {
        lastError = err;

        if (isNonRetryableError(err)) {
          break;
        }

        const status = extractErrorStatusCode(err);
        const transient = isTransientGeminiError(err);

        // Em 404 ou 503/high-demand no modelo principal, alterna imediatamente para o modelo alternativo
        if (status === 404 || ((status === 503 || status === 504) && hasNextModel)) {
          console.warn(
            `[Gemini] Modelo ${model} retornou ${status} (indisponível/lento). Alternando imediatamente para ${models[mIdx + 1]}...`
          );
          break;
        }

        if (!transient) {
          break;
        }

        if (attempt < maxAttemptsPerModel) {
          const jitter = Math.floor(Math.random() * 300);
          const delayMs = baseDelayMs * attempt + jitter;
          if (Date.now() - startedAt + delayMs + 5000 >= totalBudgetMs) {
            break;
          }
          console.warn(
            `[Gemini] Erro transitório (${status || 'UNAVAILABLE'}) em ${model} (tentativa ${attempt}/${maxAttemptsPerModel}). Nova tentativa em ${delayMs}ms...`
          );
          await sleep(delayMs);
        }
      }
    }

    if (isNonRetryableError(lastError)) {
      break;
    }
  }

  const status = extractErrorStatusCode(lastError);
  const rawMsg = String(lastError?.message || 'Erro desconhecido na API de IA.');

  if (status === 402 || /PREPAYMENT|CREDITS ARE DEPLETED/i.test(rawMsg)) {
    const wrapped: any = new Error(
      `Créditos da chave da API Gemini esgotados no projeto vinculado. Verifique o faturamento/chave em Settings > Secrets.${extraHint}`
    );
    wrapped.statusCode = 402;
    throw wrapped;
  }

  if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
    const wrapped: any = new Error(
      `Não foi possível autenticar a chave da API Gemini. Verifique a chave configurada em Settings > Secrets.${extraHint}`
    );
    wrapped.statusCode = status || 403;
    throw wrapped;
  }

  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMsg)) {
    const wrapped: any = new Error(
      `Limite de requisições da API Gemini atingido no momento. Aguarde alguns instantes e tente novamente.${extraHint}`
    );
    wrapped.statusCode = 429;
    throw wrapped;
  }

  if (status === 503 || status === 504 || /UNAVAILABLE|HIGH DEMAND|OVERLOADED|TEMPO LIMITE/i.test(rawMsg)) {
    const wrapped: any = new Error(
      `Os servidores de IA estão temporariamente com alta demanda ou lentidão (${status || 503}). O sistema tentou inclusive o modelo alternativo, mas o serviço segue instável no momento. Aguarde alguns segundos e tente novamente.${extraHint}`
    );
    wrapped.statusCode = status === 504 ? 504 : 503;
    throw wrapped;
  }

  const wrapped: any = new Error(`${contextLabel}: ${rawMsg}`);
  wrapped.statusCode = status >= 400 && status < 600 ? status : 502;
  throw wrapped;
}
