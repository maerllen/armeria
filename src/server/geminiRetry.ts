import { GoogleGenAI, GenerateContentParameters, GenerateContentResponse } from '@google/genai';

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

export function isTransientGeminiError(err: any): boolean {
  const status = extractErrorStatusCode(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = String(err?.message || '');
  return /UNAVAILABLE|OVERLOADED|HIGH DEMAND|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|INTERNAL|ECONNRESET|ETIMEDOUT|EAI_AGAIN|FETCH FAILED|SOCKET HANG UP/i.test(
    msg
  );
}

function isAuthOrBadRequestError(err: any): boolean {
  const status = extractErrorStatusCode(err);
  const msg = String(err?.message || '');
  if (status === 401 || status === 403) return true;
  if (/API_KEY_INVALID|PERMISSION_DENIED|UNAUTHENTICATED/i.test(msg)) return true;
  if (status === 400 && !isTransientGeminiError(err)) return true;
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function generateContentWithRetryAndFallback(
  ai: GoogleGenAI,
  paramsWithoutModel: Omit<GenerateContentParameters, 'model'>,
  options?: {
    models?: readonly string[];
    maxAttemptsPerModel?: number;
    baseDelayMs?: number;
    contextLabel?: string;
    extraHintOnFailure?: string;
  }
): Promise<{ response: GenerateContentResponse; modelUsed: string }> {
  const models = options?.models && options.models.length > 0
    ? options.models
    : DEFAULT_GEMINI_FALLBACK_MODELS;
  const maxAttemptsPerModel = options?.maxAttemptsPerModel ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 1500;
  const contextLabel = options?.contextLabel || 'Falha na leitura do documento PDF por IA';
  const extraHint = options?.extraHintOnFailure ? ` ${options.extraHintOnFailure}` : '';

  let lastError: any = null;

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];

    for (let attempt = 1; attempt <= maxAttemptsPerModel; attempt++) {
      try {
        const response = await ai.models.generateContent({
          ...paramsWithoutModel,
          model
        });
        return { response, modelUsed: model };
      } catch (err: any) {
        lastError = err;

        // Erros de autenticação ou requisição inválida não devem ser retentados
        if (isAuthOrBadRequestError(err)) {
          break;
        }

        const transient = isTransientGeminiError(err);
        const status = extractErrorStatusCode(err);

        // Se for 404 (modelo indisponível/não encontrado), tenta imediatamente o próximo modelo da lista
        if (status === 404) {
          console.warn(`[Gemini] Modelo ${model} indisponível (404). Tentando próximo modelo...`);
          break;
        }

        if (!transient) {
          break;
        }

        if (attempt < maxAttemptsPerModel) {
          const jitter = Math.floor(Math.random() * 400);
          const delayMs = baseDelayMs * Math.pow(2, attempt - 1) + jitter;
          console.warn(
            `[Gemini] Erro transitório (${status || 'UNAVAILABLE'}) em ${model} (tentativa ${attempt}/${maxAttemptsPerModel}). Nova tentativa em ${delayMs}ms...`
          );
          await sleep(delayMs);
        } else if (mIdx < models.length - 1) {
          console.warn(
            `[Gemini] Modelo ${model} permaneceu sobrecarregado após ${maxAttemptsPerModel} tentativas. Alternando automaticamente para ${models[mIdx + 1]}...`
          );
        }
      }
    }

    if (isAuthOrBadRequestError(lastError)) {
      break;
    }
  }

  const status = extractErrorStatusCode(lastError);
  const rawMsg = String(lastError?.message || 'Erro desconhecido na API de IA.');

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

  if (status === 503 || /UNAVAILABLE|HIGH DEMAND|OVERLOADED/i.test(rawMsg)) {
    const wrapped: any = new Error(
      `Os servidores de IA estão temporariamente com alta demanda (503). O sistema realizou tentativas automáticas inclusive em modelo alternativo, mas o serviço segue instável no momento. Aguarde alguns segundos e tente novamente.${extraHint}`
    );
    wrapped.statusCode = 503;
    throw wrapped;
  }

  const wrapped: any = new Error(`${contextLabel}: ${rawMsg}`);
  wrapped.statusCode = status >= 400 && status < 600 ? status : 502;
  throw wrapped;
}
