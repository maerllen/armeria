import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  EquipeUnidade,
  RelatorioPlantaoChefeMotivo,
  RelatorioPlantaoImagem,
  RelatorioPlantaoImportWarning,
  RelatorioPlantaoIntegrante,
  RelatorioPlantaoRecord,
  RelatorioPlantaoSinopseModo,
  RelatorioPlantaoTurno,
  RelatorioPlantaoViaturaItem,
  User,
  ViaturaUnidade,
  compareTeamUsersByHierarchyAndMasp,
  parseMaspNumeric
} from '../types';
import { storage } from '../services/storage';

if (typeof window !== 'undefined' && pdfjsLib?.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export interface ParsedRelatorioPlantaoShift {
  tempId: string;
  selected: boolean;
  sourceLabel: string;
  rawExcerpt: string;
  dataPlantao: string;
  turno: RelatorioPlantaoTurno;
  horaInicio: string;
  horaFim: string;
  equipeId: string | null;
  equipeNome: string;
  equipeAbreviacao: string;
  teveAlteracaoEquipe: boolean;
  chefeEfetivoId: string | null;
  chefeEfetivoNome: string | null;
  chefeEfetivoMasp: string | null;
  chefeEfetivoMotivo: RelatorioPlantaoChefeMotivo | null;
  integrantes: RelatorioPlantaoIntegrante[];
  viaturas: RelatorioPlantaoViaturaItem[];
  topicos: string[];
  sinopseModo: RelatorioPlantaoSinopseModo;
  sinopseGeral: string;
  sinopsesPorTopico: Record<string, string>;
  imagensSinopse: RelatorioPlantaoImagem[];
  avisosDuvidosos: RelatorioPlantaoImportWarning[];
  alreadyExistsComunicacao: string | null;
}

export interface RelatorioPlantaoParseResult {
  shifts: ParsedRelatorioPlantaoShift[];
  isMultiShift: boolean;
  globalWarnings: string[];
}

export interface ExtractedFilePayload {
  text: string;
  tabularRows?: Array<Record<string, string>>;
  images: RelatorioPlantaoImagem[];
  warnings: string[];
  fileName: string;
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif'
]);

export const MAX_RELATORIO_PLANTAO_IMAGES = 15;

function normalizeStr(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function onlyDigits(s: string): string {
  return String(s || '').replace(/\D/g, '');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Lê e valida arquivos de imagem (PNG, JPG, WEBP, GIF), redimensionando se necessário
 * para manter cada imagem leve e segura dentro do relatório.
 */
export async function readImageFilesToRelatorioPlantaoImagens(
  files: FileList | File[],
  existingCount = 0
): Promise<{ images: RelatorioPlantaoImagem[]; errors: string[] }> {
  const list = Array.from(files || []);
  const images: RelatorioPlantaoImagem[] = [];
  const errors: string[] = [];
  let remaining = Math.max(0, MAX_RELATORIO_PLANTAO_IMAGES - existingCount);

  for (const file of list) {
    if (remaining <= 0) {
      errors.push(`Limite máximo de ${MAX_RELATORIO_PLANTAO_IMAGES} imagens por relatório atingido.`);
      break;
    }
    const mime = String(file.type || '').toLowerCase().trim();
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
      errors.push(`Arquivo "${file.name || 'imagem'}" ignorado: formato não suportado (use PNG, JPG, WEBP ou GIF).`);
      continue;
    }
    if (file.size > 10 * 1024 * 1024) {
      errors.push(`Arquivo "${file.name || 'imagem'}" excede 10 MB.`);
      continue;
    }

    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
        reader.readAsDataURL(file);
      });

      const finalDataUrl =
        rawDataUrl.length > 1_800_000 && mime !== 'image/gif'
          ? await compressImageDataUrl(rawDataUrl, 1600, 0.82)
          : rawDataUrl;

      if (finalDataUrl.length > 3_400_000) {
        errors.push(`Imagem "${file.name || 'imagem'}" continua muito grande após compressão.`);
        continue;
      }

      images.push({
        id: `img-plt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        nome: (file.name || `Imagem ${existingCount + images.length + 1}`).slice(0, 160),
        dataUrl: finalDataUrl,
        legenda: ''
      });
      remaining--;
    } catch {
      errors.push(`Não foi possível processar a imagem "${file.name || 'imagem'}".`);
    }
  }

  return { images, errors };
}

function compressImageDataUrl(dataUrl: string, maxDim = 1600, quality = 0.82): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Extrai imagens data:image/... eventualmente coladas em HTML rico (ex.: Ctrl+V do Word/SEI),
 * descartando imagens que estejam no cabeçalho institucional / logo da unidade.
 */
export function extractImagesFromPastedHtml(html: string): RelatorioPlantaoImagem[] {
  if (!html || !html.includes('<img')) return [];
  const results: RelatorioPlantaoImagem[] = [];
  const safeDataUrlRe = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
  const imgTagRe = /<img\b[^>]*src=["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = imgTagRe.exec(html)) !== null && results.length < MAX_RELATORIO_PLANTAO_IMAGES) {
    const src = String(match[1] || '').trim();
    if (!safeDataUrlRe.test(src) || src.length > 3_400_000) {
      idx++;
      continue;
    }

    const pos = match.index;
    const beforePlain = html
      .slice(0, pos)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const aroundNorm = normalizeStr(
      html
        .slice(Math.max(0, pos - 350), Math.min(html.length, pos + 350))
        .replace(/<[^>]+>/g, ' ')
    );

    const isHeaderLogo =
      beforePlain.length < 280 &&
      (aroundNorm.includes('governo do estado') ||
        aroundNorm.includes('policia civil') ||
        aroundNorm.includes('patrulha unificada') ||
        aroundNorm.includes('/coe/') ||
        aroundNorm.includes('pcmg'));

    if (!isHeaderLogo) {
      results.push({
        id: `img-paste-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        nome: `Imagem colada ${results.length + 1}`,
        dataUrl: src,
        legenda: ''
      });
    }
    idx++;
  }

  return results;
}

/**
 * Remove cabeçalhos institucionais PCMG/MG/Unidade, datas por extenso de cidade
 * ("Belo Horizonte, 19 de dezembro de 2026."), e blocos de assinatura/autenticidade SEI.
 */
function stripInstitutionalNoiseAndSeiFooter(rawText: string): string {
  let text = String(rawText || '').replace(/\r\n/g, '\n');

  // 1. Remove blocos de assinatura eletrônica SEI / autenticidade / referência de processo
  // Pode haver múltiplos blocos SEI se o arquivo contiver vários plantões concatenados.
  text = text.replace(
    /Documento\s+assinado\s+eletronicamente\s+por[\s\S]*?(?:(?:Refer[eê]ncia\s*:\s*Processo\s*n[º°o]?\.?\s*[\d./\-]+(?:\s+SEI\s*n[º°o]?\.?\s*\d+|\s+S\b)?)|(?:c[óo]digo\s+CRC\s+[A-Z0-9]+\.?))[^\n]*/gi,
    '\n'
  );
  // Caso o bloco SEI esteja truncado ou sem a linha de referência final
  text = text.replace(/Documento\s+assinado\s+eletronicamente\s+por[^\n]*(?:\n[^\n]*Decreto\s+n[º°o]?\s*47\.222[^\n]*)?/gi, '\n');
  text = text.replace(/A\s+autenticidade\s+deste\s+documento\s+pode\s+ser\s+conferida[\s\S]*?(?:c[óo]digo\s+CRC\s+[A-Z0-9]+\.?|acesso_externo=0[^\n]*)/gi, '\n');
  text = text.replace(/^\s*Refer[eê]ncia\s*:\s*Processo\s*n[º°o]?\.?\s*[\d./\-]+.*$/gim, '');
  text = text.replace(/^\s*SEI\s*n[º°o]?\.?\s*\d+\s*$/gim, '');

  // 2. Remove cabeçalho institucional PCMG / Governo de MG / Patrulha Unificada / COE / PCMG
  // Tanto em linha única concatenada quanto em múltiplas linhas
  text = text.replace(
    /GOVERNO\s+DO\s+ESTADO\s+DE\s+MINAS\s+GERAIS(?:\s+POL[IÍ]CIA\s+CIVIL\s+DO\s+ESTADO\s+DE\s+MINAS\s+GERAIS)?(?:\s+Patrulha\s+Unificada\s+Metropolitana\s+de\s+Apoio\s*\/\s*COE\s*\/\s*BELO\s+HORIZONTE\s*\/\s*PCMG)?/gi,
    ''
  );
  text = text.replace(/^\s*GOVERNO\s+DO\s+ESTADO\s+DE\s+MINAS\s+GERAIS\s*$/gim, '');
  text = text.replace(/^\s*POL[IÍ]CIA\s+CIVIL\s+DO\s+ESTADO\s+DE\s+MINAS\s+GERAIS\s*$/gim, '');
  text = text.replace(
    /^\s*Patrulha\s+Unificada\s+Metropolitana\s+de\s+Apoio\s*\/\s*COE\s*\/\s*BELO\s+HORIZONTE\s*\/\s*PCMG\s*$/gim,
    ''
  );
  text = text.replace(
    /Patrulha\s+Unificada\s+Metropolitana\s+de\s+Apoio\s*\/\s*COE\s*\/\s*BELO\s+HORIZONTE\s*\/\s*PCMG/gi,
    ''
  );
  // Cabeçalho genérico de unidade no padrão SEI: "<Nome Unidade>/<Sigla>/<Cidade>/PCMG"
  text = text.replace(/^\s*[^\n]{4,100}\/(?:COE|CORE|DEIC|DHPP|DENARC|DEOSP|PCMG)[^\n]*\/PCMG\s*$/gim, '');

  // 3. Desconsidera data por extenso de cabeçalho/localidade: "Belo Horizonte, 19 de dezembro de 2026."
  text = text.replace(
    /(?:^|\n)[ \t]*[A-ZÀ-Ý][A-Za-zÀ-ÿ\s.\-]{2,48},\s*\d{1,2}\s+de\s+(?:janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+20\d{2}\.?\s*(?=\n|$)/gim,
    '\n'
  );
  // Mesmo se colada em linha única junto a outro texto (ex.: "Belo Horizonte, 19 de dezembro de 2026.")
  text = text.replace(
    /\bBelo\s+Horizonte\s*,\s*\d{1,2}\s+de\s+(?:janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+20\d{2}\.?/gi,
    ''
  );

  // Limpa linhas em branco excessivas
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

const PT_MONTHS: Record<string, string> = {
  janeiro: '01',
  jan: '01',
  fevereiro: '02',
  fev: '02',
  marco: '03',
  mar: '03',
  abril: '04',
  abr: '04',
  maio: '05',
  mai: '05',
  junho: '06',
  jun: '06',
  julho: '07',
  jul: '07',
  agosto: '08',
  ago: '08',
  setembro: '09',
  set: '09',
  outubro: '10',
  out: '10',
  novembro: '11',
  nov: '11',
  dezembro: '12',
  dez: '12'
};

function getTodayBrazilIso(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback
  }
  return new Date().toISOString().slice(0, 10);
}

function parseDateStringToIso(raw: string): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;

  // Excel serial date number (e.g., 46375)
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial >= 40000 && serial <= 70000) {
      const utc = new Date(Math.round((serial - 25569) * 86400 * 1000));
      const y = utc.getUTCFullYear();
      const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
      const d = String(utc.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }

  // YYYY-MM-DD
  const isoM = s.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoM) {
    const y = isoM[1];
    const m = isoM[2].padStart(2, '0');
    const d = isoM[3].padStart(2, '0');
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m}-${d}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const brM = s.match(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](20\d{2}|\d{2})\b/);
  if (brM) {
    const d = brM[1].padStart(2, '0');
    const m = brM[2].padStart(2, '0');
    const y = brM[3].length === 2 ? `20${brM[3]}` : brM[3];
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m}-${d}`;
    }
  }

  // "19 de dezembro de 2026" (apenas se não for linha de localidade já removida)
  const norm = normalizeStr(s);
  const extM = norm.match(/\b(\d{1,2})\s+de\s+([a-z]+)\s+de\s+(20\d{2})\b/);
  if (extM && PT_MONTHS[extM[2]]) {
    return `${extM[3]}-${PT_MONTHS[extM[2]]}-${extM[1].padStart(2, '0')}`;
  }

  return null;
}

function extractTurnoAndHorario(text: string): {
  turno: RelatorioPlantaoTurno;
  horaInicio: string;
  horaFim: string;
  confident: boolean;
} {
  const norm = normalizeStr(text);

  // Explicit time range: 07:00 às 19:00, 07h as 19h, 19:00 - 07:00, 19h00 a 07h00
  const rangeM = norm.match(
    /\b([01]?\d|2[0-3])(?:[:h]([0-5]\d)|h)\s*(?:as|a|ate|-|–|—)\s*([01]?\d|2[0-3])(?:[:h]([0-5]\d)|h)?\b/
  );
  if (rangeM) {
    const h1 = Number(rangeM[1]);
    const m1 = (rangeM[2] || '00').padStart(2, '0');
    const h2 = Number(rangeM[3]);
    const m2 = (rangeM[4] || '00').padStart(2, '0');
    const horaInicio = `${String(h1).padStart(2, '0')}:${m1}`;
    const horaFim = `${String(h2).padStart(2, '0')}:${m2}`;
    const turno: RelatorioPlantaoTurno = h1 >= 17 || h1 < 5 ? 'NOTURNO' : 'DIURNO';
    return { turno, horaInicio, horaFim, confident: true };
  }

  if (/\b(noturno|noite|19h|19:00|plantao da noite)\b/.test(norm)) {
    return { turno: 'NOTURNO', horaInicio: '19:00', horaFim: '07:00', confident: true };
  }
  if (/\b(diurno|dia|07h|07:00|plantao do dia)\b/.test(norm)) {
    return { turno: 'DIURNO', horaInicio: '07:00', horaFim: '19:00', confident: true };
  }

  return { turno: 'DIURNO', horaInicio: '07:00', horaFim: '19:00', confident: false };
}

function resolveActingChief(integrantes: RelatorioPlantaoIntegrante[]): {
  chefeEfetivoId: string | null;
  chefeEfetivoNome: string | null;
  chefeEfetivoMasp: string | null;
  chefeEfetivoMotivo: RelatorioPlantaoChefeMotivo | null;
} {
  const working = integrantes.filter((m) => m.status === 'PRESENTE');
  if (working.length === 0) {
    return {
      chefeEfetivoId: null,
      chefeEfetivoNome: null,
      chefeEfetivoMasp: null,
      chefeEfetivoMotivo: null
    };
  }
  const titular = working.find((m) => m.isChefeOriginal);
  if (titular) {
    return {
      chefeEfetivoId: titular.userId,
      chefeEfetivoNome: titular.name,
      chefeEfetivoMasp: titular.masp,
      chefeEfetivoMotivo: 'TITULAR'
    };
  }
  const segundo = working.find((m) => m.isSegundoChefeOriginal);
  if (segundo) {
    return {
      chefeEfetivoId: segundo.userId,
      chefeEfetivoNome: segundo.name,
      chefeEfetivoMasp: segundo.masp,
      chefeEfetivoMotivo: 'SEGUNDO_CHEFE'
    };
  }
  const sorted = [...working].sort((a, b) => {
    const ma = parseMaspNumeric(a.masp);
    const mb = parseMaspNumeric(b.masp);
    if (ma !== mb) return ma - mb;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
  return {
    chefeEfetivoId: sorted[0].userId,
    chefeEfetivoNome: sorted[0].name,
    chefeEfetivoMasp: sorted[0].masp,
    chefeEfetivoMotivo: 'MENOR_MASP'
  };
}

// Synonym keyword heuristics for default + custom topics
const TOPIC_SYNONYMS: Array<{ keywords: string[]; targetNormSubstr: string }> = [
  { keywords: ['mandado de prisao', 'cumprimento de mp', 'cumprimentos de mp', 'mp cumprido', 'mandados de prisao'], targetNormSubstr: 'cumprimentos de mp' },
  { keywords: ['conducao de policial', 'policial civil conduzido'], targetNormSubstr: 'conducao de policial civil' },
  { keywords: ['apoio a policial civil', 'apoio ao policial', 'apoio policial civil'], targetNormSubstr: 'apoio a policial civil' },
  { keywords: ['mba', 'busca e apreensao', 'operacao policial', 'operacoes policial', 'apoio em operacao'], targetNormSubstr: 'operacoes policial' },
  { keywords: ['escolta', 'autoridade', 'comboio de autoridade'], targetNormSubstr: 'escolta' },
  { keywords: ['averiguacao', 'levantamento de informacoes', 'checagem de denuncia', 'verificacao de informacao'], targetNormSubstr: 'averiguacao' },
  { keywords: ['velorio', 'sepultamento', 'funeral', 'honras funebres'], targetNormSubstr: 'velorio' },
  { keywords: ['visita gratidao', 'gratidao'], targetNormSubstr: 'visita gratidao' },
  { keywords: ['flagrante', 'apfd', 'preso em flagrante', 'prisao em flagrante'], targetNormSubstr: 'prisao em flagrante' },
  { keywords: ['apreensao', 'recuperacao de veiculo', 'produto de crime', 'produtos de crime', 'entorpecente', 'arma apreendida'], targetNormSubstr: 'apreensao ou recuperacao' },
  { keywords: ['transporte de preso', 'recambiamento', 'escolta de preso', 'conducao de preso'], targetNormSubstr: 'transporte de presos' },
  { keywords: ['apoio a unidade', 'apoio a delegacia', 'apoio operacional a unidade'], targetNormSubstr: 'apoio a unidade policial' },
  { keywords: ['representacao em evento', 'solenidade', 'formatura', 'cerimonia'], targetNormSubstr: 'representacao em eventos' }
];

function matchTopicsInText(text: string, availableTopics: string[]): string[] {
  const norm = normalizeStr(text);
  const matched: string[] = [];

  for (const topic of availableTopics) {
    const tNorm = normalizeStr(topic);
    if (!tNorm) continue;

    if (norm.includes(tNorm)) {
      matched.push(topic);
      continue;
    }

    const stopWords = new Set(['para', 'com', 'sem', 'dos', 'das', 'nos', 'nas', 'por', 'uma', 'uns', 'pelo', 'pela', 'sobre']);
    const tokens = tNorm
      .split(/[^a-z0-9]+/)
      .filter((tok) => tok.length >= 4 && !stopWords.has(tok));
    if (tokens.length >= 2 && tokens.every((tok) => norm.includes(tok))) {
      matched.push(topic);
      continue;
    }

    const syn = TOPIC_SYNONYMS.find((s) => tNorm.includes(s.targetNormSubstr));
    if (syn && syn.keywords.some((kw) => norm.includes(kw))) {
      matched.push(topic);
    }
  }

  return Array.from(new Set(matched));
}

/**
 * Recorta a sinopse considerando:
 * - Início em saudações como "Senhor Inspetor", "Senhor Coordenador", "Senhor Delegado",
 *   "Senhor Sub Coordenador", "Senhor Sub Inspetor" (ou rótulo "Sinopse:").
 * - Final nas frases "Nada mais havendo a relatar.", "É o que temos a comunicar",
 *   "Respeitosamente," (juntas, separadas, todas ou qualquer uma delas), descartando
 *   tudo o que vier após esse encerramento (assinaturas, SEI, verificadores, etc.).
 */
function trimToReportClosingPhrases(input: string): string {
  const text = String(input || '').trim();
  if (!text) return '';

  // Matches any of the closing phrases (individually or sequentially combined)
  const closingRe =
    /(?:nada\s+mais\s+havendo\s+a\s+relatar[\s.,;:]*|[ée]\s+o\s+que\s+temos\s+a\s+(?:comunicar|relatar)[\s.,;:]*|respeitosamente[\s.,;:]*)+/gi;

  let lastEnd = -1;
  let m: RegExpExecArray | null;
  while ((m = closingRe.exec(text)) !== null) {
    if (m[0].trim().length >= 10) {
      lastEnd = m.index + m[0].length;
    }
  }

  if (lastEnd > 0) {
    return text.slice(0, lastEnd).trim();
  }
  return text;
}

const SALUTATION_START_RE =
  /(?:^|\n)[ \t]*(?:(?:ao|à|ilmo\.?|ilma\.?|exmo\.?|exma\.?|excelent[íi]ssimo|excelent[íi]ssima)\s+)?(?:senhor(?:a)?|sr\.?a?)\s+(?:inspetor(?:a)?|coordenador(?:a)?|delegad[oa]|sub[\s\-]*coordenador(?:a)?|sub[\s\-]*inspetor(?:a)?)\b/i;

function extractSalutationBoundedSinopse(text: string): string | null {
  const m = text.match(SALUTATION_START_RE);
  if (!m || m.index === undefined) return null;
  const startIdx = m.index + (m[0].startsWith('\n') ? 1 : 0);
  const sliced = text.slice(startIdx).trim();
  return trimToReportClosingPhrases(sliced);
}

function buildPerTopicSinopsesIfDetected(
  text: string,
  matchedTopics: string[]
): {
  sinopseModo: RelatorioPlantaoSinopseModo;
  sinopseGeral: string;
  sinopsesPorTopico: Record<string, string>;
} {
  // Primeiro tenta recortar pela saudação oficial ("Senhor Inspetor / Coordenador / Delegado / Sub Coordenador / Sub Inspetor")
  const salutationSinopse = extractSalutationBoundedSinopse(text);
  const effectiveSource = salutationSinopse || trimToReportClosingPhrases(text);

  const lines = effectiveSource.split(/\r?\n/);
  const topicLineIndexes: Array<{ idx: number; topic: string; inlineRest: string }> = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine) continue;
    const normLine = normalizeStr(rawLine);

    for (const topic of matchedTopics) {
      const tNorm = normalizeStr(topic);
      if (
        normLine.startsWith(tNorm) ||
        normLine.startsWith(`- ${tNorm}`) ||
        normLine.startsWith(`• ${tNorm}`) ||
        normLine.startsWith(`* ${tNorm}`)
      ) {
        const colonIdx = rawLine.indexOf(':');
        const inlineRest = colonIdx >= 0 ? rawLine.slice(colonIdx + 1).trim() : '';
        topicLineIndexes.push({ idx: i, topic, inlineRest });
        break;
      }
    }
  }

  const uniqueHeadings = new Set(topicLineIndexes.map((x) => x.topic));
  if (uniqueHeadings.size >= 2) {
    const sinopsesPorTopico: Record<string, string> = {};
    for (let k = 0; k < topicLineIndexes.length; k++) {
      const cur = topicLineIndexes[k];
      const nextIdx = k + 1 < topicLineIndexes.length ? topicLineIndexes[k + 1].idx : lines.length;
      const bodyLines: string[] = [];
      if (cur.inlineRest) bodyLines.push(cur.inlineRest);
      for (let j = cur.idx + 1; j < nextIdx; j++) {
        const l = lines[j].trim();
        if (l) bodyLines.push(l);
      }
      const combined = trimToReportClosingPhrases(bodyLines.join('\n').trim());
      if (combined) {
        sinopsesPorTopico[cur.topic] = sinopsesPorTopico[cur.topic]
          ? `${sinopsesPorTopico[cur.topic]}\n${combined}`
          : combined;
      }
    }
    if (Object.keys(sinopsesPorTopico).length >= 2) {
      return {
        sinopseModo: 'POR_TOPICO',
        sinopseGeral: '',
        sinopsesPorTopico
      };
    }
  }

  if (salutationSinopse) {
    return {
      sinopseModo: 'UNICA',
      sinopseGeral: salutationSinopse.slice(0, 20000),
      sinopsesPorTopico: {}
    };
  }

  // Otherwise extract Sinopse section if labeled, or clean full text bounded by closing phrases
  const sinopseStart = lines.findIndex((l) =>
    /^(?:\d+[\.\)]\s*)?(?:sinopse|relato|ocorrencias|resumo do plantao|historico|atividades|fatos)\b/i.test(
      normalizeStr(l)
    )
  );
  let sinopseGeral = '';
  if (sinopseStart >= 0) {
    const firstLine = lines[sinopseStart];
    const colonIdx = firstLine.indexOf(':');
    const firstRest = colonIdx >= 0 ? firstLine.slice(colonIdx + 1).trim() : '';
    const body = [firstRest, ...lines.slice(sinopseStart + 1)]
      .map((l) => l.trimEnd())
      .join('\n')
      .trim();
    sinopseGeral = trimToReportClosingPhrases(body);
  } else {
    sinopseGeral = effectiveSource.trim();
  }

  return {
    sinopseModo: 'UNICA',
    sinopseGeral: sinopseGeral.slice(0, 20000),
    sinopsesPorTopico: {}
  };
}

/**
 * Interpreta o segmento textual logo após a placa de uma viatura, reconhecendo:
 * - "QXW-4E37 Km final:  Alteração: Sim ( ) Não ( X )" -> teveAlteracao = false
 * - "TEF0B42 Km final:  Alteração : Sim (X) Não ( ) Necessário reparo no Giroflex (pouca luminosidade)"
 *   -> teveAlteracao = true, alteracaoDescricao = "Necessário reparo no Giroflex (pouca luminosidade)"
 */
function parseViaturaAlteracaoFromSegment(segment: string): {
  recognized: boolean;
  teveAlteracao: boolean;
  alteracaoDescricao: string;
  truncated: boolean;
} {
  const seg = String(segment || '').trim();
  if (!seg) {
    return { recognized: false, teveAlteracao: false, alteracaoDescricao: '', truncated: false };
  }

  // 1. Checkbox explícito com X em SIM: "Alteração : Sim (X) Não ( ) <descrição>"
  const simCheckedRe =
    /altera[çc][aã]o\s*[:\-]?\s*sim\s*[\(\[]\s*[xX✓✔]\s*[\)\]]\s*(?:n[aã]o\s*[\(\[]\s*[\)\]])?\s*[:\-–—]?\s*([\s\S]*)/i;
  const simM = seg.match(simCheckedRe);
  if (simM) {
    // Recorta descrição antes de próxima placa, cabeçalho ou saudação da sinopse
    let rawDesc = String(simM[1] || '').trim();
    const stopIdx = rawDesc.search(
      /(?:\b[A-Z]{3}[-\s]?\d[A-Z0-9]\d{2}\b|\b(?:senhor(?:a)?|sr\.?a?)\s+(?:inspetor|coordenador|delegad|sub[\s\-]*coordenador|sub[\s\-]*inspetor)\b|\b(?:sinopse|t[óo]picos|equipe\s*[:\-]|policiais\s*[:\-]|integrantes\s*[:\-]|nada\s+mais\s+havendo)\b)/i
    );
    if (stopIdx >= 0) {
      rawDesc = rawDesc.slice(0, stopIdx).trim();
    }
    rawDesc = rawDesc.replace(/\s+/g, ' ').replace(/^[\s:;\-–—]+/, '').trim();
    const truncated = rawDesc.length > 200;
    return {
      recognized: true,
      teveAlteracao: true,
      alteracaoDescricao: rawDesc.slice(0, 200),
      truncated
    };
  }

  // 2. Checkbox explícito com X em NÃO: "Alteração: Sim ( ) Não ( X )" ou "Não (X) Sim ( )"
  const naoCheckedRe =
    /altera[çc][aã]o\s*[:\-]?\s*(?:sim\s*[\(\[]\s*[\)\]]\s*)?n[aã]o\s*[\(\[]\s*[xX✓✔]\s*[\)\]]/i;
  const naoCheckedAltRe =
    /n[aã]o\s*[\(\[]\s*[xX✓✔]\s*[\)\]]\s*(?:sim\s*[\(\[]\s*[\)\]])?/i;
  if (naoCheckedRe.test(seg) || (seg.toLowerCase().includes('altera') && naoCheckedAltRe.test(seg))) {
    return {
      recognized: true,
      teveAlteracao: false,
      alteracaoDescricao: '',
      truncated: false
    };
  }

  return { recognized: false, teveAlteracao: false, alteracaoDescricao: '', truncated: false };
}

function splitMultiShiftText(rawText: string): string[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  const lines = cleaned.split('\n');
  const splitIndices: number[] = [];

  const headerRegex =
    /^(?:comunicacao\s+pcmg|relatorio\s+de\s+plantao|plantao\s+(?:do\s+dia|dia|de)|data\s*(?:do\s+plantao)?\s*[:\-]\s*\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}|={4,}|-{6,})/i;

  for (let i = 0; i < lines.length; i++) {
    const norm = normalizeStr(lines[i]);
    if (!norm) continue;
    if (headerRegex.test(norm)) {
      const prevIdx = splitIndices[splitIndices.length - 1];
      if (prevIdx !== undefined && i - prevIdx <= 3) {
        continue;
      }
      const lookahead = lines.slice(i, i + 6).join(' ');
      if (parseDateStringToIso(lookahead) || /comunicacao|relatorio|plantao|equipe/i.test(normalizeStr(lookahead))) {
        splitIndices.push(i);
      }
    }
  }

  if (splitIndices.length <= 1) {
    return [cleaned];
  }

  const blocks: string[] = [];
  for (let i = 0; i < splitIndices.length; i++) {
    const start = i === 0 ? 0 : splitIndices[i];
    const end = i + 1 < splitIndices.length ? splitIndices[i + 1] : lines.length;
    const block = lines
      .slice(start, end)
      .join('\n')
      .replace(/^[=\-]{4,}\s*/gm, '')
      .trim();
    if (block.length >= 15) {
      blocks.push(block);
    }
  }

  return blocks.length > 0 ? blocks : [cleaned];
}

function parseSingleBlockToShift(params: {
  blockText: string;
  sourceLabel: string;
  index: number;
  unitEquipes: EquipeUnidade[];
  unitUsers: User[];
  allUsers: User[];
  unitViaturas: ViaturaUnidade[];
  availableTopics: string[];
  existingReports: RelatorioPlantaoRecord[];
  imagensSinopse?: RelatorioPlantaoImagem[];
  extraWarnings?: string[];
  explicitFields?: {
    dataPlantao?: string;
    turno?: string;
    horario?: string;
    equipe?: string;
    integrantes?: string;
    viaturas?: string;
    topicos?: string;
    sinopse?: string;
  };
}): ParsedRelatorioPlantaoShift {
  const {
    blockText: rawBlockText,
    sourceLabel,
    index,
    unitEquipes,
    unitUsers,
    allUsers,
    unitViaturas,
    availableTopics,
    existingReports,
    imagensSinopse = [],
    extraWarnings = [],
    explicitFields
  } = params;

  // Limpa cabeçalho institucional PCMG/MG/COE, datas de localidade ("Belo Horizonte, 19 de dezembro de 2026.")
  // e blocos de assinatura eletrônica SEI antes de extrair qualquer campo!
  const blockText = stripInstitutionalNoiseAndSeiFooter(rawBlockText);

  const avisos: RelatorioPlantaoImportWarning[] = [];
  for (const w of extraWarnings) {
    avisos.push({ campo: 'Documento', nivel: 'AVISO', mensagem: w });
  }

  // 1. Date
  const dateSource = explicitFields?.dataPlantao
    ? stripInstitutionalNoiseAndSeiFooter(explicitFields.dataPlantao)
    : blockText;
  let dataPlantao = parseDateStringToIso(dateSource);
  if (!dataPlantao) {
    dataPlantao = getTodayBrazilIso();
    avisos.push({
      campo: 'Data do Plantão',
      nivel: 'ERRO',
      mensagem:
        'Não foi possível identificar uma data clara no trecho importado. Foi preenchida a data atual para revisão manual.'
    });
  }

  // 2. Shift & Time
  const turnoSource = [explicitFields?.turno, explicitFields?.horario, blockText].filter(Boolean).join(' ');
  const { turno, horaInicio, horaFim, confident: turnoConfident } = extractTurnoAndHorario(turnoSource);
  if (!turnoConfident) {
    avisos.push({
      campo: 'Turno / Horário',
      nivel: 'AVISO',
      mensagem:
        'Horário ou turno (Diurno/Noturno) não encontrado explicitamente. Definido como Diurno (07:00 às 19:00) — confirme antes de salvar.'
    });
  }

  // 3. Team matching
  const teamSearchText = normalizeStr(explicitFields?.equipe || blockText);
  let matchedEquipe: EquipeUnidade | null = null;
  let equipeNome = '';
  let equipeAbreviacao = '';

  const explicitTeamLabelMatch = (explicitFields?.equipe || blockText).match(
    /(?:equipe(?:\s+de\s+plant[aã]o)?|plant[aã]o\s+da\s+equipe)\s*[:\-]\s*([^\n,;]{2,80})/i
  );
  const extractedTeamHint = explicitFields?.equipe?.trim() || explicitTeamLabelMatch?.[1]?.trim() || '';

  for (const eq of unitEquipes) {
    const eqNameNorm = normalizeStr(eq.nome);
    const eqAbbrNorm = normalizeStr(eq.abreviacao || '');
    if (extractedTeamHint) {
      const hintNorm = normalizeStr(extractedTeamHint);
      if (
        (eqNameNorm && (hintNorm.includes(eqNameNorm) || eqNameNorm.includes(hintNorm))) ||
        (eqAbbrNorm && eqAbbrNorm.length >= 2 && new RegExp(`\\b${eqAbbrNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(hintNorm))
      ) {
        matchedEquipe = eq;
        break;
      }
    }
    if (eqNameNorm && teamSearchText.includes(eqNameNorm)) {
      matchedEquipe = eq;
      break;
    }
    if (
      eqAbbrNorm &&
      eqAbbrNorm.length >= 2 &&
      new RegExp(`\\bequipe\\s+${eqAbbrNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(teamSearchText)
    ) {
      matchedEquipe = eq;
      break;
    }
  }

  if (matchedEquipe) {
    equipeNome = matchedEquipe.nome;
    equipeAbreviacao = matchedEquipe.abreviacao || '';
  } else if (extractedTeamHint) {
    equipeNome = extractedTeamHint.slice(0, 140);
    avisos.push({
      campo: 'Equipe',
      nivel: 'AVISO',
      mensagem: `Equipe "${equipeNome}" encontrada no documento não corresponde exatamente a nenhuma equipe cadastrada na unidade. Verifique o vínculo.`
    });
  } else {
    equipeNome = unitEquipes[0]?.nome || 'Equipe Importada';
    avisos.push({
      campo: 'Equipe',
      nivel: 'ERRO',
      mensagem:
        'Não foi possível identificar o nome da equipe no documento. Informe ou selecione a equipe correta antes de confirmar.'
    });
  }

  // 4. Officers / Integrantes matching (somente na parte anterior ao encerramento do relatório)
  const boundedBlockText = trimToReportClosingPhrases(blockText);
  const allUsersMap = new Map<string, User>();
  for (const u of allUsers) allUsersMap.set(u.id, u);
  for (const u of unitUsers) allUsersMap.set(u.id, u);

  const memberSearchRaw = explicitFields?.integrantes || boundedBlockText;
  const memberSearchNorm = normalizeStr(memberSearchRaw);
  const blockLines = memberSearchRaw.split(/\r?\n/);

  const maspTokensFound = new Set<string>();
  const maspRegex = /\b\d{1,3}\.?\d{3,4}[-.\s]?\d\b/g;
  let mMatch: RegExpExecArray | null;
  while ((mMatch = maspRegex.exec(memberSearchRaw)) !== null) {
    const digits = onlyDigits(mMatch[0]);
    if (digits.length >= 6 && digits.length <= 9) {
      maspTokensFound.add(digits);
    }
  }

  const candidateUsers = unitUsers.length > 0 ? unitUsers : allUsers;
  const mentionedUsers = new Map<string, User>();
  const matchedMasps = new Set<string>();

  for (const u of candidateUsers) {
    const uMasp = onlyDigits(u.masp || '');
    if (uMasp && maspTokensFound.has(uMasp)) {
      mentionedUsers.set(u.id, u);
      matchedMasps.add(uMasp);
      continue;
    }
    const uNameNorm = normalizeStr(u.name || '');
    if (uNameNorm.length >= 5 && memberSearchNorm.includes(uNameNorm)) {
      mentionedUsers.set(u.id, u);
      continue;
    }
    const parts = uNameNorm.split(' ').filter((p) => p.length >= 3);
    if (parts.length >= 2) {
      const firstLast = `${parts[0]} ${parts[parts.length - 1]}`;
      if (memberSearchNorm.includes(firstLast)) {
        mentionedUsers.set(u.id, u);
      }
    }
  }

  for (const digits of maspTokensFound) {
    if (!matchedMasps.has(digits)) {
      if (!/^20\d{4,}/.test(digits)) {
        const foundAnywhere = allUsers.find((u) => onlyDigits(u.masp || '') === digits);
        if (foundAnywhere) {
          mentionedUsers.set(foundAnywhere.id, foundAnywhere);
        } else {
          avisos.push({
            campo: 'Integrantes / MASP',
            nivel: 'AVISO',
            mensagem: `MASP/número "${digits}" citado no documento não foi localizado no cadastro de policiais. Verifique se trata-se de policial ou REDS/ocorrência.`
          });
        }
      }
    }
  }

  let integrantes: RelatorioPlantaoIntegrante[] = [];
  let teveAlteracaoEquipe = false;

  if (matchedEquipe) {
    const teamUserObjs: User[] = (matchedEquipe.membros || [])
      .map((m) => allUsersMap.get(m.userId))
      .filter((u): u is User => Boolean(u));
    const orderedTeam = [...teamUserObjs].sort((a, b) =>
      compareTeamUsersByHierarchyAndMasp(a, b, { equipe: matchedEquipe! })
    );

    integrantes = orderedTeam.map((u) => {
      const uNorm = normalizeStr(u.name);
      const uFirst = uNorm.split(' ')[0] || '';
      const uMasp = onlyDigits(u.masp || '');
      const relevantLine = blockLines.find((l) => {
        const ln = normalizeStr(l);
        return (uNorm && ln.includes(uNorm)) || (uMasp && onlyDigits(l).includes(uMasp)) || (uFirst.length >= 4 && ln.includes(uFirst));
      });
      const lineNorm = normalizeStr(relevantLine || '');

      let status: RelatorioPlantaoIntegrante['status'] = 'PRESENTE';
      let observacao = '';
      if (lineNorm) {
        if (/\b(ferias)\b/.test(lineNorm)) {
          status = 'FERIAS';
          teveAlteracaoEquipe = true;
        } else if (/\b(afastad[oa]|licenca|atestado|baixad[oa])\b/.test(lineNorm)) {
          status = 'AFASTADO';
          teveAlteracaoEquipe = true;
        } else if (/\b(substitu|permuta|trocad[oa]|coberto por)\b/.test(lineNorm)) {
          status = 'SUBSTITUIDO';
          teveAlteracaoEquipe = true;
          observacao = relevantLine ? relevantLine.trim().slice(0, 200) : '';
        } else if (/\b(ausente|faltou|falta)\b/.test(lineNorm)) {
          status = 'AUSENTE';
          teveAlteracaoEquipe = true;
        }
      }

      return {
        userId: u.id,
        name: u.name,
        masp: u.masp || '',
        cargo: u.cargo || '',
        ocupacaoEstrategica: u.ocupacaoEstrategica || null,
        isChefeOriginal: matchedEquipe!.chefeEquipeId === u.id,
        isSegundoChefeOriginal: matchedEquipe!.segundoChefeEquipeId === u.id,
        isExtra: false,
        status,
        observacao
      };
    });

    const baseIds = new Set(integrantes.map((i) => i.userId));
    for (const u of mentionedUsers.values()) {
      if (!baseIds.has(u.id)) {
        teveAlteracaoEquipe = true;
        integrantes.push({
          userId: u.id,
          name: u.name,
          masp: u.masp || '',
          cargo: u.cargo || '',
          ocupacaoEstrategica: u.ocupacaoEstrategica || null,
          isChefeOriginal: false,
          isSegundoChefeOriginal: false,
          isExtra: true,
          status: 'PRESENTE',
          observacao: 'Identificado no documento importado (fora da escala base da equipe).'
        });
      }
    }
  } else {
    const orderedMentioned = Array.from(mentionedUsers.values()).sort((a, b) =>
      compareTeamUsersByHierarchyAndMasp(a, b)
    );
    integrantes = orderedMentioned.map((u) => ({
      userId: u.id,
      name: u.name,
      masp: u.masp || '',
      cargo: u.cargo || '',
      ocupacaoEstrategica: u.ocupacaoEstrategica || null,
      isChefeOriginal: false,
      isSegundoChefeOriginal: false,
      isExtra: false,
      status: 'PRESENTE',
      observacao: ''
    }));
  }

  if (integrantes.length === 0) {
    avisos.push({
      campo: 'Integrantes',
      nivel: 'AVISO',
      mensagem:
        'Nenhum policial da unidade foi vinculado automaticamente a partir do documento. Revise e selecione a equipe/integrantes.'
    });
  }

  const chief = resolveActingChief(integrantes);

  // 5. Viaturas matching (com suporte completo a "PLACA Km final: Alteração: Sim ( ) Não ( X )" e "Sim (X) Não ( ) <descrição>")
  const vtrSource = explicitFields?.viaturas || boundedBlockText;
  const vtrLines = vtrSource.split(/\r?\n/);
  const plateOccurrences: Array<{ plateClean: string; startIdx: number; endIdx: number }> = [];
  const plateRegex = /\b([A-Z]{3}[-\s]?\d[A-Z0-9]\d{2})\b/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = plateRegex.exec(vtrSource)) !== null) {
    plateOccurrences.push({
      plateClean: pMatch[1].replace(/[-\s]/g, '').toUpperCase(),
      startIdx: pMatch.index,
      endIdx: pMatch.index + pMatch[0].length
    });
  }
  const foundPlatesInText = new Set(plateOccurrences.map((o) => o.plateClean));

  const matchedPlates = new Set<string>();
  const viaturas: RelatorioPlantaoViaturaItem[] = unitViaturas.map((v) => {
    const plateClean = String(v.placa || '').replace(/[-\s]/g, '').toUpperCase();
    const descLabel = (v.descricao || '').trim() || v.placa;
    const descNorm = normalizeStr(descLabel);

    const occIndex = plateClean
      ? plateOccurrences.findIndex((o) => o.plateClean === plateClean)
      : -1;

    if (plateClean && foundPlatesInText.has(plateClean)) {
      matchedPlates.add(plateClean);
    }

    let teveAlteracao = false;
    let alteracaoDescricao = '';
    let handledByCheckbox = false;

    if (occIndex >= 0) {
      const occ = plateOccurrences[occIndex];
      const nextOccStart =
        occIndex + 1 < plateOccurrences.length
          ? plateOccurrences[occIndex + 1].startIdx
          : Math.min(vtrSource.length, occ.endIdx + 360);
      const segment = vtrSource.slice(occ.endIdx, Math.min(nextOccStart, occ.endIdx + 360));
      const parsedCb = parseViaturaAlteracaoFromSegment(segment);
      if (parsedCb.recognized) {
        handledByCheckbox = true;
        teveAlteracao = parsedCb.teveAlteracao;
        alteracaoDescricao = parsedCb.alteracaoDescricao;
        if (parsedCb.truncated) {
          avisos.push({
            campo: `Viatura ${v.placa}`,
            nivel: 'AVISO',
            mensagem: `Descrição de alteração da viatura ${v.placa} excedeu 200 caracteres e foi resumida automaticamente. Revise o texto.`
          });
        } else if (teveAlteracao && !alteracaoDescricao) {
          avisos.push({
            campo: `Viatura ${v.placa}`,
            nivel: 'AVISO',
            mensagem: `A viatura ${v.placa} foi marcada com Alteração = SIM, mas não havia descrição logo após. Informe o motivo da alteração.`
          });
        }
      }
    }

    if (!handledByCheckbox) {
      const matchedLine = vtrLines.find((l) => {
        const lPlate = l.replace(/[-\s]/g, '').toUpperCase();
        if (plateClean && lPlate.includes(plateClean)) return true;
        if (descNorm.length >= 4 && normalizeStr(l).includes(descNorm)) {
          return true;
        }
        return false;
      });

      if (matchedLine) {
        const parsedLineCb = parseViaturaAlteracaoFromSegment(matchedLine);
        if (parsedLineCb.recognized) {
          teveAlteracao = parsedLineCb.teveAlteracao;
          alteracaoDescricao = parsedLineCb.alteracaoDescricao;
          if (parsedLineCb.truncated) {
            avisos.push({
              campo: `Viatura ${v.placa}`,
              nivel: 'AVISO',
              mensagem: `Descrição de alteração da viatura ${v.placa} excedeu 200 caracteres e foi resumida automaticamente. Revise o texto.`
            });
          }
        } else {
          const ln = normalizeStr(matchedLine);
          const isNoChange =
            /\b(sem alterac|s\/\s*alterac|sem novidades|normal|operante|em ordem|ok|nao teve alterac)\b/.test(ln);
          const hasAlterKeyword =
            /\b(alterac|avaria|defeito|manutencao|oficina|pneu|batida|colisao|farol|sirene|giroflex|bateria|guincho|problema|danific|arranh|quebr|sim\b)\b/.test(
              ln
            );

          if (!isNoChange && hasAlterKeyword) {
            teveAlteracao = true;
            const cleanDesc = matchedLine.trim();
            if (cleanDesc.length > 200) {
              avisos.push({
                campo: `Viatura ${v.placa}`,
                nivel: 'AVISO',
                mensagem: `Descrição de alteração da viatura ${v.placa} excedeu 200 caracteres e foi resumida automaticamente. Revise o texto.`
              });
            }
            alteracaoDescricao = cleanDesc.slice(0, 200);
          } else if (!isNoChange && descNorm && ln.length > 25) {
            avisos.push({
              campo: `Viatura ${v.placa}`,
              nivel: 'AVISO',
              mensagem: `A viatura ${v.placa} foi citada no texto ("${matchedLine.trim().slice(0, 90)}"). Confirme se houve alteração ou se está sem alterações.`
            });
          }
        }
      }
    }

    return {
      viaturaId: v.id,
      placa: v.placa || '',
      descricao: descLabel,
      teveAlteracao,
      alteracaoDescricao
    };
  });

  // Unrecognized vehicle plates
  for (const plate of foundPlatesInText) {
    if (!matchedPlates.has(plate)) {
      avisos.push({
        campo: 'Viaturas',
        nivel: 'AVISO',
        mensagem: `A placa "${plate}" mencionada no documento não pertence às viaturas cadastradas desta unidade (pode ser veículo de ocorrência ou placa não cadastrada).`
      });
    }
  }

  // 6. Topics matching (usa a sinopse limpa / texto sem ruído SEI)
  const sinopseSource = explicitFields?.sinopse
    ? stripInstitutionalNoiseAndSeiFooter(explicitFields.sinopse)
    : blockText;
  const topicSource = [explicitFields?.topicos, sinopseSource].filter(Boolean).join('\n');
  const topicos = matchTopicsInText(topicSource, availableTopics);
  if (topicos.length === 0) {
    avisos.push({
      campo: 'Tópicos',
      nivel: 'AVISO',
      mensagem:
        'Nenhum tópico de atendimento foi identificado automaticamente. Selecione os tópicos correspondentes, se aplicável.'
    });
  }

  // 7. Synopsis (início na saudação "Senhor Inspetor / Coordenador / Delegado..." e fim em "Nada mais havendo a relatar / É o que temos a comunicar / Respeitosamente")
  const { sinopseModo, sinopseGeral, sinopsesPorTopico } = buildPerTopicSinopsesIfDetected(
    sinopseSource,
    topicos
  );
  const totalSinopseLen =
    sinopseModo === 'UNICA'
      ? sinopseGeral.trim().length
      : Object.values(sinopsesPorTopico).join('').trim().length;
  if (totalSinopseLen < 15 && imagensSinopse.length === 0) {
    avisos.push({
      campo: 'Sinopse',
      nivel: 'AVISO',
      mensagem: 'A sinopse extraída está muito curta ou vazia. Revise e complemente o relato antes de encerrar.'
    });
  }

  // 8. Check duplicate shift already saved in DB
  const dup = existingReports.find((r) => r.dataPlantao === dataPlantao && r.turno === turno);
  if (dup) {
    avisos.push({
      campo: 'Duplicidade',
      nivel: 'ERRO',
      mensagem: `Já existe um relatório salvo para ${dataPlantao.split('-').reverse().join('/')} (${turno}) — ${dup.comunicacaoNumero}. Em importação em lote este turno será ignorado.`
    });
  }

  return {
    tempId: `imp-${Date.now()}-${index}-${Math.floor(Math.random() * 10000)}`,
    selected: !dup,
    sourceLabel,
    rawExcerpt: blockText.slice(0, 600),
    dataPlantao,
    turno,
    horaInicio,
    horaFim,
    equipeId: matchedEquipe?.id || null,
    equipeNome,
    equipeAbreviacao,
    teveAlteracaoEquipe,
    chefeEfetivoId: chief.chefeEfetivoId,
    chefeEfetivoNome: chief.chefeEfetivoNome,
    chefeEfetivoMasp: chief.chefeEfetivoMasp,
    chefeEfetivoMotivo: chief.chefeEfetivoMotivo,
    integrantes,
    viaturas,
    topicos,
    sinopseModo,
    sinopseGeral,
    sinopsesPorTopico,
    imagensSinopse: [...imagensSinopse],
    avisosDuvidosos: avisos,
    alreadyExistsComunicacao: dup?.comunicacaoNumero || null
  };
}

/**
 * Extrai imagens embutidas no corpo do PDF (desconsiderando a primeira imagem de cabeçalho/logo na página 1).
 */
async function extractPdfBodyImages(pdf: any, fileName: string): Promise<RelatorioPlantaoImagem[]> {
  if (typeof document === 'undefined') return [];
  const images: RelatorioPlantaoImagem[] = [];
  const seenKeys = new Set<string>();
  const OPS = (pdfjsLib as any).OPS || {};
  const paintXObj = OPS.paintImageXObject;
  const paintJpeg = OPS.paintJpegXObject;

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages && images.length < MAX_RELATORIO_PLANTAO_IMAGES; pageNum++) {
      const page = await pdf.getPage(pageNum);
      // Warm up resources with tiny offscreen render if needed, or inspect operator list directly
      const opList = await page.getOperatorList();
      if (!opList || !Array.isArray(opList.fnArray)) continue;

      let pageImgIdx = 0;
      for (let i = 0; i < opList.fnArray.length && images.length < MAX_RELATORIO_PLANTAO_IMAGES; i++) {
        const fn = opList.fnArray[i];
        if (fn !== paintXObj && fn !== paintJpeg) continue;
        const imgName = opList.argsArray?.[i]?.[0];
        if (!imgName || typeof imgName !== 'string') continue;

        const key = `${pageNum}:${imgName}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        // Desconsidera a logo institucional/da unidade no topo da página 1
        const isFirstPageLogoCandidate = pageNum === 1 && pageImgIdx === 0;
        pageImgIdx++;

        try {
          const imgObj: any = await new Promise((resolve) => {
            try {
              if (page.objs?.has?.(imgName)) {
                page.objs.get(imgName, (obj: any) => resolve(obj));
              } else if (page.commonObjs?.has?.(imgName)) {
                page.commonObjs.get(imgName, (obj: any) => resolve(obj));
              } else {
                resolve(null);
              }
            } catch {
              resolve(null);
            }
          });
          if (!imgObj) continue;

          const width = Number(imgObj.width || imgObj.bitmap?.width || 0);
          const height = Number(imgObj.height || imgObj.bitmap?.height || 0);
          if (width < 40 || height < 40) continue;

          // Se for a 1ª imagem da página 1 e parecer brasão/logo (pequena/quadrada ou banner curto), pula
          if (isFirstPageLogoCandidate && (width <= 420 || height <= 260)) {
            continue;
          }

          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 1400 / Math.max(width, height));
          const targetW = Math.max(1, Math.round(width * scale));
          const targetH = Math.max(1, Math.round(height * scale));
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;

          if (imgObj.bitmap) {
            ctx.drawImage(imgObj.bitmap, 0, 0, targetW, targetH);
          } else if (imgObj.data) {
            const tmpCanvas = document.createElement('canvas');
            tmpCanvas.width = width;
            tmpCanvas.height = height;
            const tmpCtx = tmpCanvas.getContext('2d');
            if (!tmpCtx) continue;
            const imgData = tmpCtx.createImageData(width, height);
            const src = imgObj.data;
            if (src.length === width * height * 4) {
              imgData.data.set(src);
            } else if (src.length === width * height * 3) {
              let p = 0;
              for (let k = 0; k < src.length; k += 3) {
                imgData.data[p++] = src[k];
                imgData.data[p++] = src[k + 1];
                imgData.data[p++] = src[k + 2];
                imgData.data[p++] = 255;
              }
            } else {
              continue;
            }
            tmpCtx.putImageData(imgData, 0, 0);
            ctx.drawImage(tmpCanvas, 0, 0, targetW, targetH);
          } else {
            continue;
          }

          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          if (dataUrl && dataUrl.length < 3_400_000) {
            images.push({
              id: `img-pdf-${Date.now()}-${pageNum}-${pageImgIdx}`,
              nome: `Imagem ${images.length + 1} (${fileName.slice(0, 35)} p.${pageNum}).jpg`,
              dataUrl,
              legenda: ''
            });
          }
        } catch {
          // ignore unreadable image object
        }
      }
    }
  } catch {
    // Non-fatal: continue with PDF text
  }
  return images;
}

export async function extractDocumentForRelatorioPlantao(
  file: File,
  unitId: string
): Promise<ExtractedFilePayload> {
  const fileName = file.name || 'documento';
  const lower = fileName.toLowerCase();
  const warnings: string[] = [];

  if (file.size > 12 * 1024 * 1024) {
    throw new Error('O arquivo excede o tamanho máximo permitido de 12 MB.');
  }

  // 0. Direct image file import -> attach directly into synopsis
  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.gif')
  ) {
    const { images, errors } = await readImageFilesToRelatorioPlantaoImagens([file], 0);
    if (images.length === 0) {
      throw new Error(errors[0] || 'Não foi possível importar esta imagem.');
    }
    return {
      text: '',
      images,
      warnings: [
        'Imagem importada diretamente para a sinopse do relatório. Preencha ou revise data, turno, equipe e texto complementar antes de salvar.'
      ],
      fileName
    };
  }

  // 1. Excel / CSV
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    const ab = await file.arrayBuffer();
    const workbook = XLSX.read(ab, { type: 'array', cellDates: false });
    const allTabularRows: Array<Record<string, string>> = [];
    const textChunks: string[] = [];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, raw: false, defval: '' });
      const nonEmptyRows = matrix.filter((r) => Array.isArray(r) && r.some((c) => String(c || '').trim() !== ''));
      if (nonEmptyRows.length === 0) continue;

      const headerRow = nonEmptyRows[0].map((c) => normalizeStr(String(c || '')));
      const hasDateCol = headerRow.some((h) => /\b(data|dia|plantao)\b/.test(h));
      const hasContentCol = headerRow.some((h) =>
        /\b(sinopse|relato|equipe|turno|horario|topico|ocorrencia|resumo|viatura|policiais|integrantes)\b/.test(h)
      );

      if (hasDateCol && hasContentCol && nonEmptyRows.length >= 2) {
        const rawHeaders = nonEmptyRows[0].map((c, idx) => String(c || `Coluna ${idx + 1}`).trim());
        for (let r = 1; r < nonEmptyRows.length; r++) {
          const rowArr = nonEmptyRows[r];
          const obj: Record<string, string> = {};
          let hasAny = false;
          for (let c = 0; c < rawHeaders.length; c++) {
            const val = String(rowArr[c] ?? '').trim();
            if (val) hasAny = true;
            obj[rawHeaders[c]] = val;
          }
          if (hasAny) {
            obj.__sheetName = sheetName;
            allTabularRows.push(obj);
          }
        }
      } else {
        const sheetText = nonEmptyRows
          .map((r) =>
            r
              .map((c) => String(c ?? '').trim())
              .filter(Boolean)
              .join(' | ')
          )
          .join('\n');
        textChunks.push(sheetText);
      }
    }

    if (allTabularRows.length === 0 && textChunks.join('').trim() === '') {
      throw new Error('A planilha não contém dados legíveis para importação.');
    }

    return {
      text: textChunks.join('\n\n========\n\n'),
      tabularRows: allTabularRows.length > 0 ? allTabularRows : undefined,
      images: [],
      warnings,
      fileName
    };
  }

  // 2. PDF
  if (lower.endsWith('.pdf')) {
    const ab = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(ab) });
    const pdf = await loadingTask.promise;
    const pageTexts: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const linesByY = new Map<number, Array<{ x: number; str: string }>>();

      for (const item of content.items as any[]) {
        const str = String(item?.str || '');
        if (!str.trim()) continue;
        const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
        const x = Number(transform[4] || 0);
        const y = Math.round(Number(transform[5] || 0) / 4) * 4;
        const arr = linesByY.get(y) || [];
        arr.push({ x, str });
        linesByY.set(y, arr);
      }

      const sortedY = Array.from(linesByY.keys()).sort((a, b) => b - a);
      const pageLines = sortedY.map((y) => {
        const items = (linesByY.get(y) || []).sort((a, b) => a.x - b.x);
        return items.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim();
      });
      pageTexts.push(pageLines.join('\n'));
    }

    const pdfImages = await extractPdfBodyImages(pdf, fileName);
    const fullText = pageTexts.join('\n').trim();
    if (!fullText && pdfImages.length === 0) {
      throw new Error(
        'O PDF não possui camada de texto selecionável (pode ser imagem digitalizada). Copie o texto e utilize "Transcrever Documento".'
      );
    }

    return { text: fullText, images: pdfImages, warnings, fileName };
  }

  // 3. Word (.docx / .doc) or .txt -> authenticated server extraction via mammoth (text + body images)
  if (lower.endsWith('.docx') || lower.endsWith('.doc') || lower.endsWith('.txt')) {
    const ab = await file.arrayBuffer();
    const base64Data = arrayBufferToBase64(ab);
    const res = await storage.extractRelatorioPlantaoWordDocument({
      unitId,
      fileName,
      base64Data
    });
    if (!res.success || (!res.text && (!res.images || res.images.length === 0))) {
      throw new Error(res.error || 'Não foi possível extrair o conteúdo do documento.');
    }
    return {
      text: res.text || '',
      images: res.images || [],
      warnings: res.warnings || [],
      fileName
    };
  }

  throw new Error(
    'Formato não suportado. Selecione um arquivo Word (.docx, .doc), Excel (.xlsx, .xls, .csv), PDF (.pdf) ou imagem (.png, .jpg).'
  );
}

export function parseRelatorioPlantaoContent(params: {
  text?: string;
  tabularRows?: Array<Record<string, string>>;
  images?: RelatorioPlantaoImagem[];
  sourceName?: string;
  unitEquipes: EquipeUnidade[];
  unitUsers: User[];
  allUsers: User[];
  unitViaturas: ViaturaUnidade[];
  availableTopics: string[];
  existingReports: RelatorioPlantaoRecord[];
  extraWarnings?: string[];
}): RelatorioPlantaoParseResult {
  const {
    text = '',
    tabularRows,
    images = [],
    sourceName = 'Documento',
    unitEquipes,
    unitUsers,
    allUsers,
    unitViaturas,
    availableTopics,
    existingReports,
    extraWarnings = []
  } = params;

  const shifts: ParsedRelatorioPlantaoShift[] = [];
  const globalWarnings: string[] = [...extraWarnings];

  // 1. Parse structured Excel rows first if present
  if (Array.isArray(tabularRows) && tabularRows.length > 0) {
    tabularRows.forEach((row, idx) => {
      const entries = Object.entries(row).filter(([k]) => k !== '__sheetName');
      const findCol = (regex: RegExp) => {
        const hit = entries.find(([k]) => regex.test(normalizeStr(k)));
        return hit ? hit[1] : undefined;
      };

      const dataVal = findCol(/\b(data|dia)\b/);
      const turnoVal = findCol(/\b(turno|periodo)\b/);
      const horarioVal = findCol(/\b(horario|hora)\b/);
      const equipeVal = findCol(/\b(equipe|plantao|guarnicao)\b/);
      const integrantesVal = findCol(/\b(integrante|policia|equipe_membros|membro|servidor|efetivo|chefe)\b/);
      const viaturasVal = findCol(/\b(viatura|vtr|placa|veiculo)\b/);
      const topicosVal = findCol(/\b(topico|tipo|atendimento|natureza|assunto)\b/);
      const sinopseVal = findCol(/\b(sinopse|relato|resumo|ocorrencia|historico|descricao|observacao)\b/);

      const combinedText = entries
        .filter(([, v]) => Boolean(v))
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n');

      shifts.push(
        parseSingleBlockToShift({
          blockText: combinedText,
          sourceLabel: `${sourceName} — Linha ${idx + 2}${row.__sheetName ? ` (${row.__sheetName})` : ''}`,
          index: shifts.length,
          unitEquipes,
          unitUsers,
          allUsers,
          unitViaturas,
          availableTopics,
          existingReports,
          imagensSinopse: idx === 0 && tabularRows.length === 1 ? images : [],
          explicitFields: {
            dataPlantao: dataVal,
            turno: turnoVal,
            horario: horarioVal,
            equipe: equipeVal,
            integrantes: integrantesVal,
            viaturas: viaturasVal,
            topicos: topicosVal,
            sinopse: sinopseVal
          }
        })
      );
    });
  }

  // 2. Parse free text blocks (Word, PDF, non-tabular Excel, Pasted Transcription, or direct image)
  if (text.trim() || (shifts.length === 0 && images.length > 0)) {
    const cleanedFull = stripInstitutionalNoiseAndSeiFooter(text);
    const blocks = cleanedFull ? splitMultiShiftText(cleanedFull) : [''];
    blocks.forEach((block, idx) => {
      shifts.push(
        parseSingleBlockToShift({
          blockText: block,
          sourceLabel:
            blocks.length > 1
              ? `${sourceName} — Plantão ${idx + 1} de ${blocks.length}`
              : sourceName,
          index: shifts.length,
          unitEquipes,
          unitUsers,
          allUsers,
          unitViaturas,
          availableTopics,
          existingReports,
          imagensSinopse: idx === 0 ? images : [],
          extraWarnings: idx === 0 ? extraWarnings : []
        })
      );
    });
  }

  const isMultiShift = shifts.length > 1;
  if (isMultiShift) {
    globalWarnings.push(
      `Foram identificados ${shifts.length} plantões diferentes. Ao confirmar o salvamento em lote, eles ficarão disponíveis no histórico para revisão/correção por até 30 dias (após 30 dias serão encerrados automaticamente).`
    );
  }

  return {
    shifts,
    isMultiShift,
    globalWarnings
  };
}
