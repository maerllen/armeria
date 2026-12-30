import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  EquipeUnidade,
  PlantaoEscalaConfig,
  RelatorioPlantaoChefeMotivo,
  RelatorioPlantaoImagem,
  RelatorioPlantaoImportWarning,
  RelatorioPlantaoIntegrante,
  RelatorioPlantaoRecord,
  RelatorioPlantaoSinopseModo,
  RelatorioPlantaoTurno,
  RelatorioPlantaoViaturaItem,
  User,
  UsuarioAfastamento,
  UsuarioFerias,
  ViaturaUnidade,
  compareTeamUsersByHierarchyAndMasp,
  parseMaspNumeric
} from '../types';
import {
  generatePlantaoTimelineCalendarMonth,
  getPlantaoTrackKey,
  sortPlantaoTrackVersions
} from './plantaoSchedule';
import { formatMasp } from './masks';
import { storage } from '../services/storage';

if (typeof window !== 'undefined' && pdfjsLib?.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export interface ParsedScalePreviousShiftOption {
  dataPlantao: string;
  turno: RelatorioPlantaoTurno;
  horaInicio: string;
  horaFim: string;
}

export interface ParsedScaleMismatchInfo {
  detected: boolean;
  parsedTeamId: string | null;
  parsedTeamName: string;
  scheduledTeamId: string | null;
  scheduledTeamName: string;
  previousShiftsForParsedTeam: ParsedScalePreviousShiftOption[];
  resolution: 'PENDING' | 'USE_DATE' | 'TEAM_SUBSTITUTION';
  selectedDateOption?: ParsedScalePreviousShiftOption | null;
}

export interface ParsedDivergentMember {
  id: string;
  userId: string | null;
  name: string;
  masp: string;
  cargo: string;
  rawRowText: string;
  reason: 'FORA_DA_EQUIPE' | 'NAO_CADASTRADO';
  resolution: 'PENDING' | 'SUBSTITUIR' | 'ADICIONAR_EXTRA' | 'EXCLUIR';
  replacedMemberUserId?: string | null;
}

export interface ParsedRemovedParentheticalMember {
  userId: string | null;
  name: string;
  masp: string;
  cargo: string;
  parentheticalText: string;
  sinopseLine: string;
}

export interface ParsedMissingTeamMember {
  userId: string;
  name: string;
  masp: string;
  cargo: string;
}

export interface ParsedRelatorioPlantaoShift {
  tempId: string;
  selected: boolean;
  sourceLabel: string;
  rawExcerpt: string;
  importedNumeroSequencial?: number | null;
  importedAno?: number | null;
  importedComunicacaoRaw?: string | null;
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
  viaturasEmpregadasOuAlteracoes?: boolean;
  viaturas: RelatorioPlantaoViaturaItem[];
  topicos: string[];
  sinopseModo: RelatorioPlantaoSinopseModo;
  sinopseGeral: string;
  sinopsesPorTopico: Record<string, string>;
  imagensSinopse: RelatorioPlantaoImagem[];
  avisosDuvidosos: RelatorioPlantaoImportWarning[];
  alreadyExistsComunicacao: string | null;
  alreadyExistsReportId?: string | null;
  scaleMismatch?: ParsedScaleMismatchInfo | null;
  divergentMembers?: ParsedDivergentMember[];
  removedParentheticalMembers?: ParsedRemovedParentheticalMember[];
  missingTeamMembers?: ParsedMissingTeamMember[];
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

const MERCOSUL_DIGIT_TO_LETTER = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

/**
 * Converte placas no padrão antigo (AAA1234 ou AAA-1234) ou Mercosul sem hífen (AAA1A11)
 * para o padrão Mercosul com hífen AAA-1A11 (convertendo o 2º dígito após o hífen pela tabela 0->A ... 9->J).
 */
export function normalizePlateToMercosul(rawPlate: string): string {
  const clean = String(rawPlate || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!clean) return '';

  // Padrão antigo: 3 letras + 4 números (AAA1234 -> AAA-1C34)
  const oldM = clean.match(/^([A-Z]{3})(\d)(\d)(\d{2})$/);
  if (oldM) {
    const letter = MERCOSUL_DIGIT_TO_LETTER[Number(oldM[3])] || oldM[3];
    return `${oldM[1]}-${oldM[2]}${letter}${oldM[4]}`;
  }

  // Padrão Mercosul: 3 letras + 1 número + 1 letra + 2 números (AAA1A11 -> AAA-1A11)
  const mercM = clean.match(/^([A-Z]{3})(\d[A-Z]\d{2})$/);
  if (mercM) {
    return `${mercM[1]}-${mercM[2]}`;
  }

  return clean;
}

/**
 * Extrai número sequencial e ano da linha "Comunicação PCMG/COE/CAP/PUMA nº. (539)/2026" ou "nº. 539/2026".
 * Ignora todo o restante do cabeçalho da comunicação.
 */
export function extractImportedComunicacaoNumber(rawText: string): {
  numeroSequencial: number;
  ano: number;
  rawLine: string;
} | null {
  const src = String(rawText || '').replace(/\r\n/g, '\n');
  const m = src.match(
    /Comunica[çc][ãa]o[^\n]{0,120}?n[º°o]?\.?\s*\(?\s*(\d{1,6})\s*\)?\s*\/\s*(20\d{2})/i
  );
  if (!m) return null;
  const seq = Number.parseInt(m[1], 10);
  const ano = Number.parseInt(m[2], 10);
  if (!Number.isFinite(seq) || seq <= 0 || !Number.isFinite(ano) || ano < 2000 || ano > 2100) {
    return null;
  }
  return {
    numeroSequencial: seq,
    ano,
    rawLine: m[0].trim()
  };
}

/**
 * Extrai o nome da equipe exclusivamente da linha de cabeçalho que contém
 * obrigatoriamente a palavra "EQUIPE" antes do nome (ex.: "EQUIPE ECHO" -> "ECHO"),
 * logo abaixo de "RELATÓRIO DE PLANTÃO" e antes de "DATA:" / "MEMBROS".
 */
export function extractHeaderEquipeFromRawText(rawText: string): string {
  const lines = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const cleanExtractedTeamName = (candidate: string): string => {
    const cleaned = String(candidate || '')
      .replace(/^[:\-–—\s]+/, '')
      .replace(/[.\s\-–—]+$/, '')
      .trim();
    if (!cleaned) return '';
    // Rejeita cabeçalhos genéricos sem nome real de equipe
    if (/^(?:DE\s+PLANT[ÃA]O|PLANTONISTA|OPERACIONAL|MEMBROS?)$/i.test(cleaned)) {
      return '';
    }
    return cleaned;
  };

  // 1. Prioriza a linha imediatamente após "RELATÓRIO DE PLANTÃO" (como "EQUIPE ECHO")
  for (let i = 0; i < lines.length; i++) {
    if (/RELAT[ÓO]RIO\s+DE\s+PLANT[ÃA]O/i.test(lines[i])) {
      // Verifica se "EQUIPE <NOME>" está na mesma linha ("RELATÓRIO DE PLANTÃO - EQUIPE ECHO")
      const sameLineM = lines[i].match(
        /RELAT[ÓO]RIO\s+DE\s+PLANT[ÃA]O[\s\-–—:]*\bEQUIPE(?:\s*[:\-])?\s+([A-ZÀ-Ý0-9][A-Za-zÀ-ÿ0-9\- ]{0,40})/i
      );
      if (sameLineM && sameLineM[1]) {
        const res = cleanExtractedTeamName(sameLineM[1]);
        if (res) return res;
      }
      // Ou nas próximas linhas do cabeçalho antes de DATA: / HORÁRIO: / MEMBROS
      for (let j = i + 1; j <= Math.min(lines.length - 1, i + 5); j++) {
        if (/^(?:DATA\s*[:\-]|HOR[ÁA]RIO\s*[:\-]|MEMBROS\b)/i.test(lines[j])) break;
        const eqM = lines[j].match(/^EQUIPE(?:\s*[:\-])?\s+([A-ZÀ-Ý0-9][A-Za-zÀ-ÿ0-9\- ]{0,40})\.?$/i);
        if (eqM && eqM[1] && !/[;]/.test(lines[j])) {
          const res = cleanExtractedTeamName(eqM[1]);
          if (res) return res;
        }
      }
    }
  }

  // 2. Fallback restrito exclusivamente ao cabeçalho superior (antes de DATA: / MEMBROS)
  for (let i = 0; i < Math.min(lines.length, 20); i++) {
    if (/^(?:DATA\s*[:\-]|MEMBROS\b)/i.test(lines[i])) break;
    const eqM = lines[i].match(/^EQUIPE(?:\s*[:\-])?\s+([A-ZÀ-Ý0-9][A-Za-zÀ-ÿ0-9\- ]{0,40})\.?$/i);
    if (eqM && eqM[1] && !/[;]/.test(lines[i])) {
      const res = cleanExtractedTeamName(eqM[1]);
      if (res) return res;
    }
  }

  return '';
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

function hasSeiFooterOrQrMarker(normStr: string): boolean {
  return (
    normStr.includes('documento assinado eletronicamente') ||
    normStr.includes('autenticidade deste documento') ||
    normStr.includes('codigo verificador') ||
    normStr.includes('codigo crc') ||
    normStr.includes('sei.mg.gov.br') ||
    normStr.includes('acao=documento_conferir') ||
    normStr.includes('referencia: processo') ||
    (normStr.includes('decreto') && normStr.includes('47.222')) ||
    /\bqr[\s\-_]*code\b/.test(normStr)
  );
}

/**
 * Extrai imagens data:image/... eventualmente coladas em HTML rico (ex.: Ctrl+V do Word/SEI),
 * descartando imagens do cabeçalho institucional / logo da unidade e o QR Code do SEI.
 */
export function extractImagesFromPastedHtml(html: string): RelatorioPlantaoImagem[] {
  if (!html || !html.includes('<img')) return [];
  const results: RelatorioPlantaoImagem[] = [];
  const safeDataUrlRe = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
  const imgTagRe = /<img\b[^>]*src=["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = imgTagRe.exec(html)) !== null && results.length < MAX_RELATORIO_PLANTAO_IMAGES) {
    const fullTag = String(match[0] || '').toLowerCase();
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
    const beforeNorm = normalizeStr(beforePlain);
    const afterNorm = normalizeStr(html.slice(pos).replace(/<[^>]+>/g, ' '));
    const aroundNorm = normalizeStr(
      html
        .slice(Math.max(0, pos - 700), Math.min(html.length, pos + 700))
        .replace(/<[^>]+>/g, ' ')
    );

    const isHeaderLogo =
      beforePlain.length < 280 &&
      (aroundNorm.includes('governo do estado') ||
        aroundNorm.includes('policia civil') ||
        aroundNorm.includes('patrulha unificada') ||
        aroundNorm.includes('/coe/') ||
        aroundNorm.includes('pcmg'));

    const isSeiQrCode =
      hasSeiFooterOrQrMarker(aroundNorm) ||
      hasSeiFooterOrQrMarker(beforeNorm) ||
      (afterNorm.length < 900 && hasSeiFooterOrQrMarker(afterNorm)) ||
      /\b(?:qrcode|qr[-_ ]?code|verificador|autenticidade|sei)\b/.test(fullTag);

    if (!isHeaderLogo && !isSeiQrCode) {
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
 * (Preserva delimitadores de múltiplos plantões quando chamado com preserveMultiShiftHeaders=true.)
 */
function stripInstitutionalNoiseAndSeiFooter(
  rawText: string,
  options?: { preserveMultiShiftHeaders?: boolean }
): string {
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
  // Rodapé de página do SEI: "Comunicação 539 (156340643) SEI 1510.01.0305338/2025-70 / pg. 2"
  text = text.replace(
    /^\s*Comunica[çc][ãa]o\s+\d+\s*\(\d+\)\s+SEI\s+[\d./\-]+\s*\/\s*pg\.?\s*\d+\s*$/gim,
    ''
  );
  text = text.replace(
    /Comunica[çc][ãa]o\s+\d+\s*\(\d+\)\s+SEI\s+[\d./\-]+\s*\/\s*pg\.?\s*\d+/gi,
    ''
  );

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

  // 4. Desconsidera o bloco de título da comunicação:
  //    "Comunicação PCMG/COE/CAP/PUMA nº. (539)/2026"
  //    "RELATÓRIO DE PLANTÃO"
  //    "EQUIPE ECHO."
  if (!options?.preserveMultiShiftHeaders) {
    text = text.replace(
      /^\s*Comunica[çc][ãa]o\s+PCMG(?:\/[^\s,\n]+)*\s*n[º°o]?\.?\s*\(?\s*\d+\s*\)?\s*\/\s*\d{4}[^\n]*$/gim,
      ''
    );
    text = text.replace(
      /Comunica[çc][ãa]o\s+PCMG(?:\/[^\s,\n]+)*\s*n[º°o]?\.?\s*\(?\s*\d+\s*\)?\s*\/\s*\d{4}\.?/gi,
      ''
    );
    text = text.replace(/^\s*RELAT[ÓO]RIO\s+DE\s+PLANT[ÃA]O\s*[:.\-–—]?\s*$/gim, '');
    text = text.replace(/\bRELAT[ÓO]RIO\s+DE\s+PLANT[ÃA]O\b\.?/gi, '');
    // Linha de subtítulo "EQUIPE ECHO." ou "EQUIPE ALFA" isolada (sem lista de integrantes após dois-pontos)
    text = text.replace(/^\s*EQUIPE\s+[A-ZÀ-Ý0-9][A-Za-zÀ-ÿ0-9\- ]{0,40}\.\s*$/gim, '');
    text = text.replace(
      /^\s*EQUIPE\s+(?:ALFA|ALPHA|BRAVO|CHARLIE|DELTA|ECHO|FOXTROT|GOLF|HOTEL|INDIA|JULIET|KILO|LIMA|MIKE|NOVEMBER|OSCAR|PAPA|QUEBEC|ROMEO|SIERRA|TANGO|UNIFORM|VICTOR|WHISKEY|XRAY|YANKEE|ZULU|[A-Z0-9]{1,20})\.?\s*$/gim,
      ''
    );
  }

  // Limpa linhas em branco excessivas
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function formatIsoToBrShort(iso: string): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso || '');
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export interface ActiveFeriasInfo {
  tipo: 'REGULAMENTAR' | 'PREMIO';
  tipoLabel: string;
  dataInicio: string;
  dataRetorno: string;
  periodo: string;
  label: string;
}

/**
 * Retorna informações da férias vigente (Férias Regulamentares ou Férias-Prêmio)
 * exatamente ativa na data informada (dataInicio <= dataPlantao < dataRetorno).
 */
export function getActiveFeriasForUserOnDate(
  userId: string,
  dataPlantao: string,
  feriasList?: UsuarioFerias[]
): ActiveFeriasInfo | null {
  if (!userId || !Array.isArray(feriasList) || feriasList.length === 0) return null;
  const targetIso = /^\d{4}-\d{2}-\d{2}$/.test(dataPlantao) ? dataPlantao : '';
  if (!targetIso) return null;
  const active = feriasList.find(
    (f) =>
      f.userId === userId &&
      f.dataInicio &&
      f.dataRetorno &&
      f.dataInicio <= targetIso &&
      targetIso < f.dataRetorno
  );
  if (!active) return null;
  const tipo: 'REGULAMENTAR' | 'PREMIO' = active.tipo === 'PREMIO' ? 'PREMIO' : 'REGULAMENTAR';
  const tipoLabel = tipo === 'PREMIO' ? 'Férias-Prêmio' : 'Férias Regulamentares';
  const periodo = `${formatIsoToBrShort(active.dataInicio)} a ${formatIsoToBrShort(active.dataRetorno)}`;
  return {
    tipo,
    tipoLabel,
    dataInicio: active.dataInicio,
    dataRetorno: active.dataRetorno,
    periodo,
    label: `${tipoLabel} (${periodo})`
  };
}

/**
 * Localiza o período de férias cadastrado para o usuário na data do plantão (ou mais próximo no mesmo ano)
 * e retorna o texto padronizado "Férias Regulamentares / Férias-Prêmio — Período: DD/MM/AAAA a DD/MM/AAAA".
 */
export function formatFeriasPeriodoForUser(
  userId: string,
  dataPlantao: string,
  feriasList?: UsuarioFerias[]
): string | null {
  if (!userId || !Array.isArray(feriasList) || feriasList.length === 0) return null;
  const userFerias = feriasList.filter(
    (f) => f.userId === userId && f.dataInicio && f.dataRetorno
  );
  if (userFerias.length === 0) return null;

  const targetIso = /^\d{4}-\d{2}-\d{2}$/.test(dataPlantao) ? dataPlantao : '';
  let chosen: UsuarioFerias | null = null;

  if (targetIso) {
    // 1. Férias ativas exatamente na data do plantão (dataInicio <= target < dataRetorno)
    chosen =
      userFerias.find((f) => f.dataInicio <= targetIso && targetIso < f.dataRetorno) ||
      // 2. Inclusivo no dia de retorno caso o relatório cite o dia de transição
      userFerias.find((f) => f.dataInicio <= targetIso && targetIso <= f.dataRetorno) ||
      null;

    // 3. Férias no mesmo ano de referência mais próximas da data do plantão
    if (!chosen) {
      const targetMs = new Date(`${targetIso}T12:00:00Z`).getTime();
      const targetYear = Number(targetIso.slice(0, 4));
      const sameYear = userFerias.filter(
        (f) => f.anoReferencia === targetYear || f.dataInicio.startsWith(`${targetYear}-`)
      );
      const pool = sameYear.length > 0 ? sameYear : userFerias;
      let bestDist = Infinity;
      for (const f of pool) {
        const startMs = new Date(`${f.dataInicio}T12:00:00Z`).getTime();
        const dist = Math.abs(startMs - targetMs);
        if (dist < bestDist) {
          bestDist = dist;
          chosen = f;
        }
      }
    }
  } else {
    chosen = [...userFerias].sort((a, b) => b.dataInicio.localeCompare(a.dataInicio))[0];
  }

  if (!chosen) return null;
  const tipoLabel = chosen.tipo === 'PREMIO' ? 'Férias-Prêmio' : 'Férias Regulamentares';
  return `${tipoLabel} (${formatIsoToBrShort(chosen.dataInicio)} a ${formatIsoToBrShort(chosen.dataRetorno)})`;
}

function extractExplicitFeriasPeriodoFromSnippet(snippet: string, referenceDateIso: string): string | null {
  const refYear = /^\d{4}/.test(referenceDateIso)
    ? referenceDateIso.slice(0, 4)
    : String(new Date().getFullYear());
  const rangeM = snippet.match(
    /(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](20\d{2}|\d{2}))?\s*(?:a|ate|até|-|–|—)\s*(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](20\d{2}|\d{2}))?/i
  );
  if (!rangeM) return null;
  const d1 = rangeM[1].padStart(2, '0');
  const m1 = rangeM[2].padStart(2, '0');
  const y2Raw = rangeM[6];
  const y2 = y2Raw ? (y2Raw.length === 2 ? `20${y2Raw}` : y2Raw) : refYear;
  const y1Raw = rangeM[3];
  const y1 = y1Raw ? (y1Raw.length === 2 ? `20${y1Raw}` : y1Raw) : y2;
  const d2 = rangeM[4].padStart(2, '0');
  const m2 = rangeM[5].padStart(2, '0');
  if (
    Number(m1) < 1 ||
    Number(m1) > 12 ||
    Number(d1) < 1 ||
    Number(d1) > 31 ||
    Number(m2) < 1 ||
    Number(m2) > 12 ||
    Number(d2) < 1 ||
    Number(d2) > 31
  ) {
    return null;
  }
  return `Férias — Período: ${d1}/${m1}/${y1} a ${d2}/${m2}/${y2}`;
}

/**
 * Detecta se o texto contém "(férias)" / "(ferias)" / "férias" escrito na frente ou após o nome do usuário
 * (mesmo em linhas com múltiplos nomes), retornando o texto formatado "Férias — Período: DD/MM/AAAA a DD/MM/AAAA".
 */
function detectFeriasInfoForUserInLines(params: {
  user: User;
  lines: string[];
  allCandidateUsers: User[];
  dataPlantao: string;
  feriasList?: UsuarioFerias[];
}): { isFerias: boolean; observacao: string; missingPeriod: boolean; matchedLine?: string } {
  const { user, lines, allCandidateUsers, dataPlantao, feriasList } = params;
  const uNorm = normalizeStr(user.name || '');
  const uParts = uNorm.split(' ').filter((p) => p.length >= 2);
  const uFirst = uParts[0] || '';
  const uFirstLast = uParts.length >= 2 ? `${uParts[0]} ${uParts[uParts.length - 1]}` : '';
  const uMasp = onlyDigits(user.masp || '');

  for (const rawLine of lines) {
    const lineNorm = normalizeStr(rawLine);
    if (!lineNorm) continue;

    let matchStart = -1;
    let matchEnd = -1;

    if (uNorm.length >= 4) {
      const idx = lineNorm.indexOf(uNorm);
      if (idx >= 0) {
        matchStart = idx;
        matchEnd = idx + uNorm.length;
      }
    }
    if (matchStart < 0 && uFirstLast.length >= 5) {
      const idx = lineNorm.indexOf(uFirstLast);
      if (idx >= 0) {
        matchStart = idx;
        matchEnd = idx + uFirstLast.length;
      }
    }
    if (matchStart < 0 && uMasp.length >= 6 && onlyDigits(rawLine).includes(uMasp)) {
      const maspRe = new RegExp(uMasp.split('').join('[^\\d]*'));
      const m = rawLine.match(maspRe);
      if (m && m.index !== undefined) {
        matchStart = m.index;
        matchEnd = m.index + m[0].length;
      } else {
        matchStart = 0;
        matchEnd = lineNorm.length;
      }
    }
    if (matchStart < 0 && uFirst.length >= 4) {
      const firstRe = new RegExp(`\\b${uFirst.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      const m = lineNorm.match(firstRe);
      if (m && m.index !== undefined) {
        matchStart = m.index;
        matchEnd = m.index + m[0].length;
      }
    }

    if (matchStart < 0) continue;

    // Verifica se há "(férias)" / "férias" imediatamente antes ou após o nome do usuário
    const prefix = lineNorm.slice(Math.max(0, matchStart - 45), matchStart);
    const suffixRaw = lineNorm.slice(matchEnd, Math.min(lineNorm.length, matchEnd + 95));
    // Limita sufixo antes de eventual separador de outro policial (, ; |), preservando parênteses
    const suffixBounded = suffixRaw.replace(/^([^,;|\n]*\([^)]*\)|[^,;|\n]*).*$/, '$1');

    const hasFeriasRightBefore = /(?:\(\s*ferias[^)]*\)|(?:\bem\s+)?ferias(?:\s*[:\-–—])?)\s*[\-–—:/|]*\s*$/.test(
      prefix
    );
    const hasFeriasRightAfter =
      /^[\s\-–—:/|]*(?:(?:masp|id)?\s*[\d.\-]{4,14}\s*[\-–—:/|]*\s*)?(?:\(\s*(?:em\s+)?ferias[^)]*\)|\b(?:em\s+)?ferias\b)/.test(
        suffixBounded
      );

    // Se a linha contém apenas este usuário e menciona "férias", também vincula a ele
    let lineHasOtherUser = false;
    if (!hasFeriasRightBefore && !hasFeriasRightAfter && /\bferias\b/.test(lineNorm)) {
      lineHasOtherUser = allCandidateUsers.some((other) => {
        if (other.id === user.id) return false;
        const oNorm = normalizeStr(other.name || '');
        const oFirst = oNorm.split(' ')[0] || '';
        const oMasp = onlyDigits(other.masp || '');
        return (
          (oNorm.length >= 5 && lineNorm.includes(oNorm)) ||
          (oMasp.length >= 6 && onlyDigits(rawLine).includes(oMasp)) ||
          (oFirst.length >= 4 && new RegExp(`\\b${oFirst.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lineNorm))
        );
      });
    }

    if (hasFeriasRightBefore || hasFeriasRightAfter || (!lineHasOtherUser && /\bferias\b/.test(lineNorm))) {
      const explicitSnippet = `${prefix} ${suffixBounded}`;
      const fromText =
        extractExplicitFeriasPeriodoFromSnippet(explicitSnippet, dataPlantao) ||
        (!lineHasOtherUser ? extractExplicitFeriasPeriodoFromSnippet(rawLine, dataPlantao) : null);
      const fromSchedule = formatFeriasPeriodoForUser(user.id, dataPlantao, feriasList);

      if (fromText) {
        return { isFerias: true, observacao: fromText, missingPeriod: false, matchedLine: rawLine };
      }
      if (fromSchedule) {
        return { isFerias: true, observacao: fromSchedule, missingPeriod: false, matchedLine: rawLine };
      }
      return {
        isFerias: true,
        observacao: 'Férias — Período: (informar período)',
        missingPeriod: true,
        matchedLine: rawLine
      };
    }
  }

  return { isFerias: false, observacao: '', missingPeriod: false };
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

  // Explicit time range: 07:00 às 19:00, 0700 h ás 19:00 h, 0700h as 1900h, 07h as 19h, 19:00 - 07:00, 19h00 a 07h00
  const parseTimeRangeIn = (src: string) => {
    const timeTok = '([01]?\\d|2[0-3])(?:[:h]([0-5]\\d)|([0-5]\\d)(?=\\s*(?:hrs?|hs?)?\\b)|\\s*(?:hrs?|hs?))';
    const re = new RegExp(
      `\\b${timeTok}\\s*(?:hrs?|hs?)?\\s*(?:as|a|ate|-|–|—)\\s*${timeTok}\\s*(?:hrs?|hs?)?\\b`
    );
    const m = src.match(re);
    if (!m) return null;
    const h1 = Number(m[1]);
    const m1 = (m[2] || m[3] || '00').padStart(2, '0');
    const h2 = Number(m[4]);
    const m2 = (m[5] || m[6] || '00').padStart(2, '0');
    const horaInicio = `${String(h1).padStart(2, '0')}:${m1}`;
    const horaFim = `${String(h2).padStart(2, '0')}:${m2}`;
    const turno: RelatorioPlantaoTurno = h1 >= 17 || h1 < 5 ? 'NOTURNO' : 'DIURNO';
    return { turno, horaInicio, horaFim, confident: true };
  };

  // Prefer explicit HORÁRIO: line near the top so times inside the narrative don't override the shift schedule
  const horarioLabelM = norm.match(/horario\s*[:\-]?\s*([^\n]{4,60})/);
  if (horarioLabelM?.[1]) {
    const labeledRange = parseTimeRangeIn(horarioLabelM[1]);
    if (labeledRange) return labeledRange;
  }

  const anyRange = parseTimeRangeIn(norm);
  if (anyRange) return anyRange;

  if (/\b(noturno|noite|19h|19:00|1900|plantao da noite)\b/.test(norm)) {
    return { turno: 'NOTURNO', horaInicio: '19:00', horaFim: '07:00', confident: true };
  }
  if (/\b(diurno|dia|07h|07:00|0700|plantao do dia)\b/.test(norm)) {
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
    /(?:nada\s+mais\s+havendo\s+a\s+(?:relatar|comunicar|tratar)[\s.,;:]*|[ée]\s+o\s+que\s+(?:tem|temos|h[aá])\s+a\s+(?:comunicar|relatar|informar)[\s.,;:]*|respeitosamente[\s.,;:]*)+/gi;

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

  // 1. Checkbox explícito com X em SIM: "Alteração : Sim (X) Não ( ) <descrição na mesma linha>"
  const simCheckedRe =
    /altera[çc][aã]o\s*[:\-]?\s*sim\s*[\(\[]\s*[xX✓✔]\s*[\)\]]\s*(?:n[aã]o\s*[\(\[]\s*[\)\]])?\s*[:\-–—]?\s*([^\n]*)/i;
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

interface ParsedMembrosTableRow {
  rawText: string;
  cleanName: string;
  parentheticalText: string | null;
  maspDigits: string;
  matchedUser: User | null;
}

function matchUserByMaspOrName(
  rawName: string,
  maspDigits: string,
  unitUsers: User[],
  allUsers: User[]
): User | null {
  const pool = [...unitUsers, ...allUsers.filter((u) => !unitUsers.some((uu) => uu.id === u.id))];
  const nameNorm = normalizeStr(rawName);
  const nameTokens = nameNorm.split(' ').filter((p) => p.length >= 2);
  const nameMatchesUser = (u: User): boolean => {
    const uNorm = normalizeStr(u.name || '');
    if (!uNorm || !nameNorm) return false;
    if (uNorm === nameNorm || uNorm.includes(nameNorm) || nameNorm.includes(uNorm)) return true;
    const uTokens = uNorm.split(' ').filter((p) => p.length >= 2);
    if (nameTokens.length >= 2 && uTokens.length >= 2) {
      return nameTokens[0] === uTokens[0] && nameTokens[nameTokens.length - 1] === uTokens[uTokens.length - 1];
    }
    return false;
  };

  if (maspDigits.length >= 6) {
    // 1. Exact digit match
    const exact = pool.find((u) => onlyDigits(u.masp || '') === maspDigits);
    if (exact) return exact;

    // 2. 7-digit MASP in document vs 8-digit MASP in system (without check digit) or vice-versa
    const prefixCandidates = pool.filter((u) => {
      const uDigits = onlyDigits(u.masp || '');
      if (uDigits.length < 6) return false;
      if (maspDigits.length === 7 && uDigits.length === 8 && uDigits.startsWith(maspDigits)) return true;
      if (maspDigits.length === 8 && uDigits.length === 7 && maspDigits.startsWith(uDigits)) return true;
      return false;
    });
    if (prefixCandidates.length === 1) return prefixCandidates[0];
    if (prefixCandidates.length > 1 && nameNorm) {
      const corroborated = prefixCandidates.find(nameMatchesUser);
      if (corroborated) return corroborated;
    }
  }

  // 3. Name match fallback
  if (nameNorm.length >= 5) {
    const exactName = pool.find((u) => normalizeStr(u.name || '') === nameNorm);
    if (exactName) return exactName;
    const partialName = pool.find(nameMatchesUser);
    if (partialName) return partialName;
  }

  return null;
}

/**
 * Extrai linhas estruturadas da tabela "MEMBROS | MASP" (se presente no documento),
 * preservando eventuais observações entre parênteses (ex.: "ELVIS NAIME COELHO (férias Regulamentares) | 1.479.916").
 */
function extractMembrosTableRows(
  text: string,
  unitUsers: User[],
  allUsers: User[]
): { foundTable: boolean; rows: ParsedMembrosTableRow[] } {
  const lines = String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const startIdx = lines.findIndex((l) =>
    /^(?:membros|integrantes|policiais|efetivo)(?:\s*[|\t ]+\s*masp)?$/i.test(normalizeStr(l))
  );
  if (startIdx < 0) {
    return { foundTable: false, rows: [] };
  }

  const endStopRe =
    /^(?:ausencias\s*\/\s*trocas|ausencias|trocas|viaturas?\b|vtr\b|sinopse\b|topicos?\b|(?:ao|a|ilmo\.?|exmo\.?)?\s*(?:senhor(?:a)?|sr\.?a?)\s+(?:inspetor|coordenador|delegad|sub[\s\-]*coordenador|sub[\s\-]*inspetor)\b)/i;

  const tableLines: string[] = [];
  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    const norm = normalizeStr(line);
    if (!norm) continue;
    // Pula cabeçalho separado "MASP" na linha logo abaixo de "MEMBROS"
    if (i === startIdx + 1 && /^masp$/i.test(norm)) continue;
    if (endStopRe.test(norm)) break;
    tableLines.push(line);
  }

  const rows: ParsedMembrosTableRow[] = [];
  const maspEndRe = /(\d{1,3}(?:\.\d{3}){1,2}(?:-\d)?|\d{6,9})\s*$/;
  const onlyMaspLineRe = /^(?:masp\s*[:\-]?\s*)?(\d{1,3}(?:\.\d{3}){1,2}(?:-\d)?|\d{6,9})$/i;

  for (let i = 0; i < tableLines.length; i++) {
    let rawLine = tableLines[i];
    // Se a linha seguinte contiver apenas o MASP (quebra de célula Word/PDF), une na mesma linha
    if (!maspEndRe.test(rawLine) && i + 1 < tableLines.length && onlyMaspLineRe.test(tableLines[i + 1])) {
      rawLine = `${rawLine} | ${tableLines[i + 1]}`;
      i++;
    }

    let maspDigits = '';
    let namePart = rawLine;

    const maspM = rawLine.match(maspEndRe);
    if (maspM && maspM.index !== undefined) {
      const candidateDigits = onlyDigits(maspM[1]);
      if (candidateDigits.length >= 6 && candidateDigits.length <= 9) {
        maspDigits = candidateDigits;
        namePart = rawLine.slice(0, maspM.index).replace(/[|\-\t:]+$/, '').trim();
      }
    }

    // Remove delimitadores soltos
    namePart = namePart.replace(/^[\-•*|\s]+/, '').replace(/[|\s]+$/, '').trim();
    if (!namePart && !maspDigits) continue;
    // Ignora eventual linha residual que seja só rótulo curto
    if (!maspDigits && namePart.length < 4) continue;

    // Captura conteúdo exato entre parênteses (ex.: "(férias Regulamentares)")
    const parenMatches: string[] = [];
    const cleanName = namePart
      .replace(/\(([^)]+)\)/g, (_m, inner) => {
        const cleanedInner = String(inner || '').trim();
        if (cleanedInner) parenMatches.push(cleanedInner);
        return ' ';
      })
      .replace(/\s+/g, ' ')
      .trim();

    const parentheticalText = parenMatches.length > 0 ? parenMatches.join(' / ') : null;
    const matchedUser = matchUserByMaspOrName(cleanName, maspDigits, unitUsers, allUsers);

    rows.push({
      rawText: rawLine,
      cleanName,
      parentheticalText,
      maspDigits,
      matchedUser
    });
  }

  return { foundTable: true, rows };
}

/**
 * Confronta a equipe/data/turno extraídos do documento com a escala oficial da unidade.
 * Se a equipe do documento não coincidir com a equipe escalada naquele dia/período,
 * retorna lista de plantões anteriores da equipe do documento para o usuário escolher
 * ou optar por substituição de equipe.
 */
function evaluateScaleMismatchForImportedShift(params: {
  dataPlantao: string;
  turno: RelatorioPlantaoTurno;
  matchedEquipe: EquipeUnidade | null;
  equipeNome: string;
  unitEscalas?: PlantaoEscalaConfig[];
  unitEquipes: EquipeUnidade[];
  allUsers: User[];
  feriasList: UsuarioFerias[];
  afastamentosList?: UsuarioAfastamento[];
}): ParsedScaleMismatchInfo | null {
  const {
    dataPlantao,
    turno,
    matchedEquipe,
    equipeNome,
    unitEscalas = [],
    unitEquipes,
    allUsers,
    feriasList,
    afastamentosList = []
  } = params;

  if (!unitEscalas || unitEscalas.length === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(dataPlantao)) {
    return null;
  }

  const tracks = new Map<string, PlantaoEscalaConfig[]>();
  for (const esc of unitEscalas) {
    const k = getPlantaoTrackKey(esc);
    const list = tracks.get(k) || [];
    list.push(esc);
    tracks.set(k, list);
  }
  let chosenVersions: PlantaoEscalaConfig[] = [];
  for (const [, vList] of tracks.entries()) {
    const sorted = sortPlantaoTrackVersions(vList);
    if (sorted[sorted.length - 1]?.tipoEscala === 'ESCALA_EQUIPES') {
      chosenVersions = sorted;
      break;
    }
    if (chosenVersions.length === 0) chosenVersions = sorted;
  }
  if (chosenVersions.length === 0) return null;

  const allUsersById = new Map<string, User>();
  for (const u of allUsers) allUsersById.set(u.id, u);

  const [yrStr, moStr] = dataPlantao.split('-');
  const year = Number.parseInt(yrStr, 10);
  const month = Number.parseInt(moStr, 10);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return null;

  const targetTimeline = generatePlantaoTimelineCalendarMonth({
    versions: chosenVersions,
    year,
    month,
    equipes: unitEquipes,
    allUsersById,
    feriasList,
    afastamentosList,
    isPatrimonial: false
  });

  const dayObj = targetTimeline.schedule.daysInMonth.find((d) => d.dateStr === dataPlantao);
  const slot = dayObj ? (turno === 'DIURNO' ? dayObj.diurnoInfo : dayObj.noturnoInfo) : null;
  const comp = slot ? slot.competitor || slot.replacedCompetitor : null;

  if (!comp) return null;

  const scheduledTeamId = comp.id || null;
  const scheduledTeamObj = unitEquipes.find((e) => e.id === scheduledTeamId);
  const scheduledTeamName = scheduledTeamObj?.nome || comp.nome || '';
  const scheduledTeamAbbr = scheduledTeamObj?.abreviacao || comp.abreviacao || '';

  const parsedNorm = normalizeStr(matchedEquipe?.nome || equipeNome);
  const parsedAbbrNorm = normalizeStr(matchedEquipe?.abreviacao || '');
  const schedNorm = normalizeStr(scheduledTeamName);
  const schedAbbrNorm = normalizeStr(scheduledTeamAbbr);

  const isSameTeam =
    (matchedEquipe && scheduledTeamId && matchedEquipe.id === scheduledTeamId) ||
    (Boolean(parsedNorm) && Boolean(schedNorm) && (parsedNorm === schedNorm || schedNorm.includes(parsedNorm) || parsedNorm.includes(schedNorm))) ||
    (Boolean(parsedAbbrNorm) && Boolean(schedAbbrNorm) && parsedAbbrNorm === schedAbbrNorm);

  if (isSameTeam) {
    return {
      detected: false,
      parsedTeamId: matchedEquipe?.id || null,
      parsedTeamName: matchedEquipe?.nome || equipeNome,
      scheduledTeamId,
      scheduledTeamName,
      previousShiftsForParsedTeam: [],
      resolution: 'USE_DATE'
    };
  }

  // Coleta plantões anteriores onde a equipe informada no documento (ex.: ECHO) esteve escalada (até 4 meses anteriores)
  const previousShifts: ParsedScalePreviousShiftOption[] = [];
  const todayIso = getTodayBrazilIso();
  const upperBoundIso = dataPlantao > todayIso ? dataPlantao : todayIso;

  const monthsToScan: Array<{ y: number; m: number }> = [];
  for (let delta = 0; delta < 4; delta++) {
    const dt = new Date(Date.UTC(year, month - 1 - delta, 1));
    monthsToScan.push({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1 });
  }
  // Também garante incluir mês atual se dataPlantao for anterior ao mês corrente
  const [curY, curM] = todayIso.split('-').map((n) => Number.parseInt(n, 10));
  if (!monthsToScan.some((x) => x.y === curY && x.m === curM)) {
    monthsToScan.unshift({ y: curY, m: curM });
  }

  const seenShiftKeys = new Set<string>();
  for (const { y, m } of monthsToScan) {
    const tl = generatePlantaoTimelineCalendarMonth({
      versions: chosenVersions,
      year: y,
      month: m,
      equipes: unitEquipes,
      allUsersById,
      feriasList,
      afastamentosList,
      isPatrimonial: false
    });
    const primaryVer = tl.primaryVersion || chosenVersions[chosenVersions.length - 1];
    const hD = primaryVer?.horaInicioDiurno || '07:00';
    const hN = primaryVer?.horaInicioNoturno || '19:00';

    for (const d of tl.schedule.daysInMonth) {
      if (d.dateStr > upperBoundIso) continue;
      const slotsToCheck: Array<{ t: RelatorioPlantaoTurno; info: typeof d.diurnoInfo }> = [
        { t: 'NOTURNO', info: d.noturnoInfo },
        { t: 'DIURNO', info: d.diurnoInfo }
      ];
      for (const s of slotsToCheck) {
        const c = s.info?.competitor || s.info?.replacedCompetitor;
        if (!c) continue;
        const cObj = unitEquipes.find((e) => e.id === c.id);
        const cNorm = normalizeStr(cObj?.nome || c.nome || '');
        const cAbbr = normalizeStr(cObj?.abreviacao || c.abreviacao || '');
        const matchesParsed =
          (matchedEquipe && c.id === matchedEquipe.id) ||
          (Boolean(parsedNorm) && Boolean(cNorm) && (cNorm === parsedNorm || cNorm.includes(parsedNorm) || parsedNorm.includes(cNorm))) ||
          (Boolean(parsedAbbrNorm) && Boolean(cAbbr) && cAbbr === parsedAbbrNorm);
        if (!matchesParsed) continue;
        const key = `${d.dateStr}|${s.t}`;
        if (seenShiftKeys.has(key)) continue;
        seenShiftKeys.add(key);
        previousShifts.push({
          dataPlantao: d.dateStr,
          turno: s.t,
          horaInicio: s.t === 'DIURNO' ? hD : hN,
          horaFim: s.t === 'DIURNO' ? hN : hD
        });
      }
    }
  }

  previousShifts.sort((a, b) => {
    if (a.dataPlantao !== b.dataPlantao) return b.dataPlantao.localeCompare(a.dataPlantao);
    return a.turno === 'NOTURNO' ? -1 : 1;
  });

  return {
    detected: true,
    parsedTeamId: matchedEquipe?.id || null,
    parsedTeamName: matchedEquipe?.nome || equipeNome,
    scheduledTeamId,
    scheduledTeamName,
    previousShiftsForParsedTeam: previousShifts.slice(0, 20),
    resolution: 'PENDING',
    selectedDateOption: null
  };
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
  feriasList?: UsuarioFerias[];
  afastamentosList?: UsuarioAfastamento[];
  unitEscalas?: PlantaoEscalaConfig[];
  isOperacionalUnit?: boolean;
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
    feriasList = [],
    afastamentosList = [],
    unitEscalas = [],
    isOperacionalUnit = false,
    imagensSinopse = [],
    extraWarnings = [],
    explicitFields
  } = params;

  // 0. Extrai Número Único da Comunicação ("Comunicação ... nº. (539)/2026")
  //    e a referência da equipe ("RELATÓRIO DE PLANTÃO / EQUIPE ECHO") ANTES de limpar o cabeçalho!
  const importedCom = extractImportedComunicacaoNumber(rawBlockText);
  const headerEquipeHint = extractHeaderEquipeFromRawText(rawBlockText);

  // Limpa cabeçalho institucional PCMG/MG/COE, datas de localidade ("Belo Horizonte, 19 de dezembro de 2026."),
  // e blocos de assinatura eletrônica SEI / rodapé pg. N
  const blockText = stripInstitutionalNoiseAndSeiFooter(rawBlockText);

  const avisos: RelatorioPlantaoImportWarning[] = [];
  for (const w of extraWarnings) {
    avisos.push({ campo: 'Documento', nivel: 'AVISO', mensagem: w });
  }

  // 1. Date (prioriza exclusivamente o campo "DATA: DD/MM/AAAA" do documento, como "DATA: 19/12/2026 HORÁRIO: 0700 h ás 19:00 h")
  const rawExplicitDataM = rawBlockText.match(
    /DATA(?:\s+DO\s+PLANT[ÃA]O)?\s*[:\-]\s*(\d{1,2}[/\-.]\d{1,2}[/\-.](?:20\d{2}|\d{2})|20\d{2}[/\-]\d{1,2}[/\-]\d{1,2})/i
  );
  const dateSource = explicitFields?.dataPlantao
    ? stripInstitutionalNoiseAndSeiFooter(explicitFields.dataPlantao)
    : blockText;
  const explicitDataLabelM = dateSource.match(/DATA(?:\s+DO\s+PLANT[ÃA]O)?\s*[:\-]\s*([^\n]{6,40})/i);
  let dataPlantao =
    (explicitFields?.dataPlantao ? parseDateStringToIso(dateSource) : null) ||
    (rawExplicitDataM?.[1] ? parseDateStringToIso(rawExplicitDataM[1]) : null) ||
    (explicitDataLabelM?.[1] ? parseDateStringToIso(explicitDataLabelM[1]) : null) ||
    parseDateStringToIso(dateSource);
  if (!dataPlantao) {
    dataPlantao = getTodayBrazilIso();
    avisos.push({
      campo: 'Data do Plantão',
      nivel: 'ERRO',
      mensagem:
        'Não foi possível identificar a data no campo "DATA:" do documento importado. Foi preenchida a data atual para revisão manual.'
    });
  }

  // 2. Shift & Time (prioriza "HORÁRIO: 0700 h ás 19:00 h" da linha de data/horário do documento)
  const rawHorarioLineM = rawBlockText.match(/HOR[ÁA]RIO\s*[:\-]\s*([^\n]{4,60})/i);
  const turnoSource = [
    explicitFields?.turno,
    explicitFields?.horario,
    rawHorarioLineM ? `HORÁRIO: ${rawHorarioLineM[1]}` : '',
    blockText
  ]
    .filter(Boolean)
    .join('\n');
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
  // Em unidades operacionais: considera EXCLUSIVAMENTE o cabeçalho com a palavra obrigatória "EQUIPE" antes do nome
  // (ex.: "EQUIPE ECHO" -> interpretado como "ECHO").
  let matchedEquipe: EquipeUnidade | null = null;
  let equipeNome = '';
  let equipeAbreviacao = '';

  const stripLeadingEquipeWord = (val: string): string =>
    String(val || '')
      .replace(/^\s*EQUIPE(?:\s*[:\-])?\s+/i, '')
      .replace(/[.\s]+$/, '')
      .trim();

  if (isOperacionalUnit && !explicitFields?.equipe) {
    const extractedTeamHint = stripLeadingEquipeWord(headerEquipeHint);
    if (extractedTeamHint) {
      const hintNorm = normalizeStr(extractedTeamHint);
      // 3.1 Exact match on normalized name (with or without leading "equipe ") or abbreviation
      for (const eq of unitEquipes) {
        const eqNameNorm = normalizeStr(eq.nome);
        const eqCoreNorm = normalizeStr(stripLeadingEquipeWord(eq.nome));
        const eqAbbrNorm = normalizeStr(eq.abreviacao || '');
        if (
          hintNorm === eqCoreNorm ||
          hintNorm === eqNameNorm ||
          (eqAbbrNorm && eqAbbrNorm.length >= 2 && hintNorm === eqAbbrNorm)
        ) {
          matchedEquipe = eq;
          break;
        }
      }
      // 3.2 Word-boundary match strictly against the extracted hint (never scanning the body text)
      if (!matchedEquipe) {
        const escapedHint = hintNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        for (const eq of unitEquipes) {
          const eqCoreNorm = normalizeStr(stripLeadingEquipeWord(eq.nome));
          const eqAbbrNorm = normalizeStr(eq.abreviacao || '');
          if (
            (eqCoreNorm &&
              (new RegExp(`\\b${escapedHint}\\b`).test(eqCoreNorm) ||
                new RegExp(`\\b${eqCoreNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(hintNorm))) ||
            (eqAbbrNorm &&
              eqAbbrNorm.length >= 2 &&
              new RegExp(`\\b${eqAbbrNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(hintNorm))
          ) {
            matchedEquipe = eq;
            break;
          }
        }
      }

      if (matchedEquipe) {
        equipeNome = stripLeadingEquipeWord(matchedEquipe.nome) || extractedTeamHint;
        equipeAbreviacao = matchedEquipe.abreviacao || '';
      } else {
        equipeNome = extractedTeamHint.slice(0, 140);
        avisos.push({
          campo: 'Equipe',
          nivel: 'AVISO',
          mensagem: `Equipe "${equipeNome}" extraída do cabeçalho do documento não corresponde exatamente a nenhuma equipe cadastrada na unidade. Verifique o vínculo.`
        });
      }
    } else {
      equipeNome = '';
      avisos.push({
        campo: 'Equipe',
        nivel: 'ERRO',
        mensagem:
          'Não foi possível identificar o nome da equipe no cabeçalho do documento. Deve constar obrigatoriamente a palavra "EQUIPE" antes do nome da equipe (ex.: "EQUIPE ECHO").'
      });
    }
  } else {
    const teamSearchText = normalizeStr(explicitFields?.equipe || headerEquipeHint || blockText);
    const explicitTeamLabelMatch = (explicitFields?.equipe || blockText).match(
      /(?:equipe(?:\s+de\s+plant[aã]o)?|plant[aã]o\s+da\s+equipe)\s*[:\-]\s*([^\n,;]{2,80})/i
    );
    const extractedTeamHint = stripLeadingEquipeWord(
      explicitFields?.equipe?.trim() ||
        headerEquipeHint ||
        explicitTeamLabelMatch?.[1]?.trim() ||
        ''
    );

    for (const eq of unitEquipes) {
      const eqNameNorm = normalizeStr(eq.nome);
      const eqCoreNorm = normalizeStr(stripLeadingEquipeWord(eq.nome));
      const eqAbbrNorm = normalizeStr(eq.abreviacao || '');
      if (extractedTeamHint) {
        const hintNorm = normalizeStr(extractedTeamHint);
        if (
          (eqCoreNorm && (hintNorm === eqCoreNorm || hintNorm.includes(eqCoreNorm) || eqCoreNorm.includes(hintNorm))) ||
          (eqNameNorm && (hintNorm === eqNameNorm || hintNorm.includes(eqNameNorm) || eqNameNorm.includes(hintNorm))) ||
          (eqAbbrNorm &&
            eqAbbrNorm.length >= 2 &&
            new RegExp(`\\b${eqAbbrNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(hintNorm))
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
      equipeNome = isOperacionalUnit
        ? stripLeadingEquipeWord(matchedEquipe.nome) || matchedEquipe.nome
        : matchedEquipe.nome;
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
  }

  // 3b. Em unidades operacionais, considera-se exclusivamente a data e o horário citados no documento,
  //     sem gerar erro caso não coincida com a previsão da escala de plantão.
  const scaleMismatch: ParsedScaleMismatchInfo | null = isOperacionalUnit
    ? null
    : evaluateScaleMismatchForImportedShift({
        dataPlantao,
        turno,
        matchedEquipe,
        equipeNome,
        unitEscalas,
        unitEquipes,
        allUsers,
        feriasList,
        afastamentosList
      });
  if (scaleMismatch?.detected) {
    avisos.push({
      campo: 'Escala / Equipe',
      nivel: 'ERRO',
      mensagem: `Equipe não coincide com o plantão (na escala para ${dataPlantao.split('-').reverse().join('/')} ${turno} está prevista a equipe "${scaleMismatch.scheduledTeamName}", mas o documento informa "${scaleMismatch.parsedTeamName}"). Selecione uma data de plantão da equipe ou confirme alteração da equipe.`
    });
  }

  // 4. Officers / Integrantes matching (confrontando tabela MEMBROS x equipe da escala + parênteses -> sinopse)
  const boundedBlockText = trimToReportClosingPhrases(blockText);
  const allUsersMap = new Map<string, User>();
  for (const u of allUsers) allUsersMap.set(u.id, u);
  for (const u of unitUsers) allUsersMap.set(u.id, u);

  const memberSearchRaw = explicitFields?.integrantes || boundedBlockText;
  const blockLines = memberSearchRaw.split(/\r?\n/);
  const candidateUsers = unitUsers.length > 0 ? unitUsers : allUsers;

  const parsedMembrosTable = extractMembrosTableRows(memberSearchRaw, unitUsers, allUsers);
  const removedParentheticalMembers: ParsedRemovedParentheticalMember[] = [];
  const divergentMembers: ParsedDivergentMember[] = [];
  const missingTeamMembers: ParsedMissingTeamMember[] = [];

  let integrantes: RelatorioPlantaoIntegrante[] = [];
  let teveAlteracaoEquipe = false;

  if (parsedMembrosTable.foundTable && parsedMembrosTable.rows.length > 0) {
    const teamMemberIdSet = new Set<string>(
      (matchedEquipe?.membros || []).map((m) => m.userId)
    );
    const presentInTableUserIds = new Set<string>();
    const removedByParenUserIds = new Set<string>();
    const workingUsersMap = new Map<string, User>();

    for (let rIdx = 0; rIdx < parsedMembrosTable.rows.length; rIdx++) {
      const row = parsedMembrosTable.rows[rIdx];
      const u = row.matchedUser;

      // Regra: integrante com informação entre parênteses na tabela MEMBROS é retirado da equipe
      // e inserido na sinopse com: "Integrante <CARGO>, <NOME>, <MASP> (<texto exato entre parênteses>)"
      if (row.parentheticalText) {
        teveAlteracaoEquipe = true;
        const cargoLabel = String(u?.cargo || 'Policial').trim();
        const nomeLabel = String(u?.name || row.cleanName).trim();
        const maspFormatted = formatMasp(u?.masp || row.maspDigits || '') || row.maspDigits || 'S/MASP';
        const sinopseLine = `Integrante ${cargoLabel}, ${nomeLabel}, ${maspFormatted} (${row.parentheticalText})`;
        if (u?.id) {
          removedByParenUserIds.add(u.id);
        }
        removedParentheticalMembers.push({
          userId: u?.id || null,
          name: nomeLabel,
          masp: maspFormatted,
          cargo: cargoLabel,
          parentheticalText: row.parentheticalText,
          sinopseLine
        });
        continue;
      }

      if (u) {
        presentInTableUserIds.add(u.id);
        if (matchedEquipe && teamMemberIdSet.size > 0 && !teamMemberIdSet.has(u.id)) {
          // Divergência: policial está na tabela MEMBROS do documento mas não faz parte da equipe na escala
          teveAlteracaoEquipe = true;
          divergentMembers.push({
            id: `div-${index}-${rIdx}-${u.id}`,
            userId: u.id,
            name: u.name,
            masp: formatMasp(u.masp || ''),
            cargo: u.cargo || '',
            rawRowText: row.rawText,
            reason: 'FORA_DA_EQUIPE',
            resolution: 'PENDING',
            replacedMemberUserId: null
          });
        } else {
          workingUsersMap.set(u.id, u);
        }
      } else {
        // Linha da tabela MEMBROS não localizada no cadastro
        teveAlteracaoEquipe = true;
        divergentMembers.push({
          id: `div-${index}-${rIdx}-unmatched`,
          userId: null,
          name: row.cleanName || row.rawText,
          masp: formatMasp(row.maspDigits || '') || row.maspDigits,
          cargo: '',
          rawRowText: row.rawText,
          reason: 'NAO_CADASTRADO',
          resolution: 'PENDING',
          replacedMemberUserId: null
        });
      }
    }

    if (matchedEquipe) {
      const teamUserObjs: User[] = (matchedEquipe.membros || [])
        .map((m) => allUsersMap.get(m.userId))
        .filter((u): u is User => Boolean(u));
      const orderedTeam = [...teamUserObjs].sort((a, b) =>
        compareTeamUsersByHierarchyAndMasp(a, b, { equipe: matchedEquipe! })
      );

      for (const u of orderedTeam) {
        if (removedByParenUserIds.has(u.id)) {
          // Retirado da equipe ativa conforme regra de parênteses na tabela MEMBROS
          continue;
        }
        if (presentInTableUserIds.has(u.id)) {
          integrantes.push({
            userId: u.id,
            name: u.name,
            masp: formatMasp(u.masp || ''),
            cargo: u.cargo || '',
            ocupacaoEstrategica: u.ocupacaoEstrategica || null,
            isChefeOriginal: matchedEquipe.chefeEquipeId === u.id,
            isSegundoChefeOriginal: matchedEquipe.segundoChefeEquipeId === u.id,
            isExtra: false,
            status: 'PRESENTE',
            observacao: ''
          });
        } else {
          // Integrante cadastrado na equipe mas ausente na tabela MEMBROS do documento
          missingTeamMembers.push({
            userId: u.id,
            name: u.name,
            masp: formatMasp(u.masp || ''),
            cargo: u.cargo || ''
          });
          const activeFerias = formatFeriasPeriodoForUser(u.id, dataPlantao, feriasList);
          integrantes.push({
            userId: u.id,
            name: u.name,
            masp: formatMasp(u.masp || ''),
            cargo: u.cargo || '',
            ocupacaoEstrategica: u.ocupacaoEstrategica || null,
            isChefeOriginal: matchedEquipe.chefeEquipeId === u.id,
            isSegundoChefeOriginal: matchedEquipe.segundoChefeEquipeId === u.id,
            isExtra: false,
            status: activeFerias ? 'FERIAS' : 'AUSENTE',
            observacao: activeFerias || 'Não listado na tabela MEMBROS do documento importado.'
          });
          teveAlteracaoEquipe = true;
        }
      }
    } else {
      const orderedWorking = Array.from(workingUsersMap.values()).sort((a, b) =>
        compareTeamUsersByHierarchyAndMasp(a, b)
      );
      integrantes = orderedWorking.map((u) => ({
        userId: u.id,
        name: u.name,
        masp: formatMasp(u.masp || ''),
        cargo: u.cargo || '',
        ocupacaoEstrategica: u.ocupacaoEstrategica || null,
        isChefeOriginal: false,
        isSegundoChefeOriginal: false,
        isExtra: false,
        status: 'PRESENTE',
        observacao: ''
      }));
    }

    if (divergentMembers.length > 0) {
      avisos.push({
        campo: 'Divergência na Equipe (MEMBROS)',
        nivel: 'ERRO',
        mensagem: `${divergentMembers.length} integrante(s) da tabela MEMBROS diverge(m) da composição atual da equipe "${equipeNome}". Resolva abaixo se deseja substituí-lo(s), incluí-lo(s) como extra ou excluí-lo(s) do relatório.`
      });
    }
  } else {
    // Fallback para documentos sem tabela explícita "MEMBROS"
    const memberSearchNorm = normalizeStr(memberSearchRaw);
    const maspTokensFound = new Set<string>();
    const maspRegex = /\b\d{1,3}\.?\d{3,4}[-.\s]?\d\b/g;
    let mMatch: RegExpExecArray | null;
    while ((mMatch = maspRegex.exec(memberSearchRaw)) !== null) {
      const digits = onlyDigits(mMatch[0]);
      if (digits.length >= 6 && digits.length <= 9) {
        maspTokensFound.add(digits);
      }
    }

    const mentionedUsers = new Map<string, User>();
    const matchedMasps = new Set<string>();

    for (const u of candidateUsers) {
      const uMasp = onlyDigits(u.masp || '');
      if (uMasp && (maspTokensFound.has(uMasp) || (uMasp.length === 8 && maspTokensFound.has(uMasp.slice(0, 7))))) {
        mentionedUsers.set(u.id, u);
        matchedMasps.add(uMasp);
        if (uMasp.length === 8) matchedMasps.add(uMasp.slice(0, 7));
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
      if (!matchedMasps.has(digits) && !/^20\d{4,}/.test(digits)) {
        const foundAnywhere =
          allUsers.find((u) => onlyDigits(u.masp || '') === digits) ||
          allUsers.find((u) => {
            const ud = onlyDigits(u.masp || '');
            return digits.length === 7 && ud.length === 8 && ud.startsWith(digits);
          });
        if (foundAnywhere) {
          mentionedUsers.set(foundAnywhere.id, foundAnywhere);
        }
      }
    }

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
          return (
            (uNorm && ln.includes(uNorm)) ||
            (uMasp && onlyDigits(l).includes(uMasp)) ||
            (uFirst.length >= 4 && ln.includes(uFirst))
          );
        });
        const lineNorm = normalizeStr(relevantLine || '');

        let status: RelatorioPlantaoIntegrante['status'] = 'PRESENTE';
        let observacao = '';

        const feriasCheck = detectFeriasInfoForUserInLines({
          user: u,
          lines: blockLines,
          allCandidateUsers: candidateUsers,
          dataPlantao,
          feriasList
        });

        if (feriasCheck.isFerias) {
          status = 'FERIAS';
          observacao = feriasCheck.observacao;
          teveAlteracaoEquipe = true;
        } else if (lineNorm) {
          if (/\b(afastad[oa]|licenca|atestado|baixad[oa])\b/.test(lineNorm)) {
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
          masp: formatMasp(u.masp || ''),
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
          divergentMembers.push({
            id: `div-${index}-free-${u.id}`,
            userId: u.id,
            name: u.name,
            masp: formatMasp(u.masp || ''),
            cargo: u.cargo || '',
            rawRowText: `${u.name} (${formatMasp(u.masp || '')})`,
            reason: 'FORA_DA_EQUIPE',
            resolution: 'PENDING',
            replacedMemberUserId: null
          });
        }
      }
      if (divergentMembers.length > 0) {
        avisos.push({
          campo: 'Divergência na Equipe',
          nivel: 'ERRO',
          mensagem: `${divergentMembers.length} policial(is) citado(s) no documento não pertence(m) à equipe "${equipeNome}". Resolva se deseja substituir, incluir como extra ou excluir.`
        });
      }
    } else {
      const orderedMentioned = Array.from(mentionedUsers.values()).sort((a, b) =>
        compareTeamUsersByHierarchyAndMasp(a, b)
      );
      integrantes = orderedMentioned.map((u) => ({
        userId: u.id,
        name: u.name,
        masp: formatMasp(u.masp || ''),
        cargo: u.cargo || '',
        ocupacaoEstrategica: u.ocupacaoEstrategica || null,
        isChefeOriginal: false,
        isSegundoChefeOriginal: false,
        isExtra: false,
        status: 'PRESENTE',
        observacao: ''
      }));
    }
  }

  if (integrantes.length === 0 && removedParentheticalMembers.length === 0) {
    avisos.push({
      campo: 'Integrantes',
      nivel: 'AVISO',
      mensagem:
        'Nenhum policial da unidade foi vinculado automaticamente a partir do documento. Revise e selecione a equipe/integrantes.'
    });
  }

  const chief = resolveActingChief(integrantes);

  // 5. Viaturas matching — prioriza a seção "VIATURA(S)" (antes da saudação da sinopse),
  //    converte placas antigas (AAA-1234 / AAA1234) para Mercosul (AAA-1C34) pela tabela 0->A..9->J,
  //    marca viaturas encontradas como empregadas = true e interpreta "Alteração: SIM(X) NÃO() <desc>"
  const salutationIdxInBlock = boundedBlockText.search(SALUTATION_START_RE);
  const preSinopseBlock =
    salutationIdxInBlock > 0 ? boundedBlockText.slice(0, salutationIdxInBlock) : boundedBlockText;
  const viaturaHeaderIdx = preSinopseBlock.search(/\bVIATURA(?:\(S\)|S)?\b\s*[:\-]?/i);
  const vtrSource = explicitFields?.viaturas
    ? explicitFields.viaturas
    : viaturaHeaderIdx >= 0
    ? preSinopseBlock.slice(viaturaHeaderIdx)
    : preSinopseBlock;

  const vtrLines = vtrSource.split(/\r?\n/);
  const plateOccurrences: Array<{
    rawPlate: string;
    mercosulPlate: string;
    mercosulClean: string;
    startIdx: number;
    endIdx: number;
  }> = [];
  const plateRegex = /\b([A-Z]{3}[-\s]?\d[A-Z0-9]\d{2})\b/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = plateRegex.exec(vtrSource)) !== null) {
    const merc = normalizePlateToMercosul(pMatch[1]);
    plateOccurrences.push({
      rawPlate: pMatch[1].toUpperCase(),
      mercosulPlate: merc,
      mercosulClean: merc.replace(/[^A-Z0-9]/g, ''),
      startIdx: pMatch.index,
      endIdx: pMatch.index + pMatch[0].length
    });
  }
  const foundMercosulPlates = new Set(plateOccurrences.map((o) => o.mercosulPlate));

  const matchedMercosulPlates = new Set<string>();
  const viaturas: RelatorioPlantaoViaturaItem[] = unitViaturas.map((v) => {
    const unitMercPlate = normalizePlateToMercosul(v.placa || '');
    const unitMercClean = unitMercPlate.replace(/[^A-Z0-9]/g, '');
    const descLabel = (v.descricao || '').trim() || v.placa;
    const descNorm = normalizeStr(descLabel);
    const perfil: 'Caracterizada' | 'Descaracterizada' =
      String(v.perfil || '').toUpperCase() === 'DESCARACTERIZADA'
        ? 'Descaracterizada'
        : 'Caracterizada';

    const occIndex = unitMercClean
      ? plateOccurrences.findIndex((o) => o.mercosulClean === unitMercClean)
      : -1;

    let empregada = false;
    if (occIndex >= 0 && unitMercPlate) {
      empregada = true;
      matchedMercosulPlates.add(unitMercPlate);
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
        if (unitMercClean) {
          const linePlates = l.match(/\b[A-Z]{3}[-\s]?\d[A-Z0-9]\d{2}\b/gi) || [];
          if (linePlates.some((lp) => normalizePlateToMercosul(lp).replace(/[^A-Z0-9]/g, '') === unitMercClean)) {
            return true;
          }
        }
        if (descNorm.length >= 4 && normalizeStr(l).includes(descNorm)) {
          return true;
        }
        return false;
      });

      if (matchedLine) {
        empregada = true;
        const parsedLineCb = parseViaturaAlteracaoFromSegment(matchedLine);
        if (parsedLineCb.recognized) {
          teveAlteracao = parsedLineCb.teveAlteracao;
          alteracaoDescricao = parsedLineCb.alteracaoDescricao;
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
            alteracaoDescricao = matchedLine.trim().slice(0, 200);
          }
        }
      }
    }

    return {
      viaturaId: v.id,
      placa: unitMercPlate || v.placa || '',
      descricao: descLabel,
      perfil,
      empregada,
      teveAlteracao,
      alteracaoDescricao
    };
  });

  const viaturasEmpregadasOuAlteracoes = viaturas.some((v) => v.empregada || v.teveAlteracao);

  for (const plate of foundMercosulPlates) {
    if (!matchedMercosulPlates.has(plate)) {
      avisos.push({
        campo: 'Viaturas',
        nivel: 'AVISO',
        mensagem: `A placa "${plate}" (convertida ao padrão Mercosul) mencionada na seção de viaturas não pertence às viaturas cadastradas desta unidade.`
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

  // 7. Synopsis (início na saudação "Senhor Inspetor / Coordenador / Delegado..." e fim em "é o que tem a relatar / Nada mais havendo a relatar / É o que temos a comunicar / Respeitosamente")
  const builtSinopse = buildPerTopicSinopsesIfDetected(sinopseSource, topicos);
  let { sinopseModo, sinopseGeral } = builtSinopse;
  const { sinopsesPorTopico } = builtSinopse;

  // Para relatório operacional, sinaliza/ajusta sinopse ao limite de 1000 caracteres do texto importado
  if (isOperacionalUnit && sinopseModo === 'UNICA' && sinopseGeral.length > 1000) {
    sinopseGeral = sinopseGeral.slice(0, 1000).trim();
    avisos.push({
      campo: 'Sinopse (Limite 1000 caracteres)',
      nivel: 'AVISO',
      mensagem:
        'O texto principal da sinopse excedeu 1000 caracteres e foi ajustado automaticamente. Revise ou edite na pré-visualização antes de salvar.'
    });
  }

  // Acrescenta na sinopse os integrantes retirados por observação entre parênteses na tabela MEMBROS
  if (removedParentheticalMembers.length > 0) {
    const parenBlock = removedParentheticalMembers.map((r) => r.sinopseLine).join('\n');
    if (sinopseModo === 'UNICA') {
      sinopseGeral = sinopseGeral.trim() ? `${sinopseGeral.trim()}\n\n${parenBlock}` : parenBlock;
    } else {
      const firstKey = Object.keys(sinopsesPorTopico)[0];
      if (firstKey) {
        sinopsesPorTopico[firstKey] = `${sinopsesPorTopico[firstKey]}\n\n${parenBlock}`.trim();
      } else {
        sinopseModo = 'UNICA';
        sinopseGeral = parenBlock;
      }
    }
  }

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

  // 8. Check duplicate shift already saved in DB (same day and time/turno)
  const dup = existingReports.find(
    (r) =>
      r.dataPlantao === dataPlantao &&
      (r.turno === turno || (r.horaInicio === horaInicio && r.horaFim === horaFim))
  );
  if (dup) {
    const dataBr = dataPlantao.split('-').reverse().join('/');
    const dupHorario = `${dup.horaInicio || horaInicio} às ${dup.horaFim || horaFim}`;
    avisos.push({
      campo: 'Duplicidade',
      nivel: 'ERRO',
      mensagem: `Já possui relatório para o dia ${dataBr} no horário ${dupHorario} (${dup.comunicacaoNumero}). Não é permitido inserir dois relatórios para o mesmo dia e hora — caso necessário, realize a alteração no relatório já existente.`
    });
  }

  return {
    tempId: `imp-${Date.now()}-${index}-${Math.floor(Math.random() * 10000)}`,
    selected: !dup,
    sourceLabel,
    rawExcerpt: blockText.slice(0, 600),
    importedNumeroSequencial: importedCom?.numeroSequencial ?? null,
    importedAno: importedCom?.ano ?? null,
    importedComunicacaoRaw: importedCom?.rawLine ?? null,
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
    viaturasEmpregadasOuAlteracoes,
    viaturas,
    topicos,
    sinopseModo,
    sinopseGeral,
    sinopsesPorTopico,
    imagensSinopse: [...imagensSinopse],
    avisosDuvidosos: avisos,
    alreadyExistsComunicacao: dup?.comunicacaoNumero || null,
    alreadyExistsReportId: dup?.id || null,
    scaleMismatch,
    divergentMembers,
    removedParentheticalMembers,
    missingTeamMembers
  };
}

/**
 * Detecta visualmente se uma imagem renderizada em canvas corresponde a um QR Code
 * (quadrada, porte pequeno/médio, quase puramente monocromática preto-e-branco com muitas transições de módulo).
 */
function isLikelyQrCodeCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): boolean {
  const w = canvas.width;
  const h = canvas.height;
  if (w < 40 || h < 40) return false;
  const maxDim = Math.max(w, h);
  if (maxDim > 560) return false;
  const aspectDiff = Math.abs(w - h) / maxDim;
  if (aspectDiff > 0.18) return false;

  try {
    const imgData = ctx.getImageData(0, 0, w, h).data;
    const stepX = Math.max(1, Math.floor(w / 64));
    const stepY = Math.max(1, Math.floor(h / 64));
    let total = 0;
    let lowSat = 0;
    let dark = 0;
    let light = 0;
    let transitions = 0;

    for (let y = 0; y < h; y += stepY) {
      let prevBin = -1;
      for (let x = 0; x < w; x += stepX) {
        const idx = (y * w + x) * 4;
        const r = imgData[idx];
        const g = imgData[idx + 1];
        const b = imgData[idx + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        total++;
        if (maxC - minC <= 28) lowSat++;
        if (lum < 85) {
          dark++;
          if (prevBin === 1) transitions++;
          prevBin = 0;
        } else if (lum > 175) {
          light++;
          if (prevBin === 0) transitions++;
          prevBin = 1;
        }
      }
    }

    if (total === 0) return false;
    const lowSatRatio = lowSat / total;
    const darkRatio = dark / total;
    const lightRatio = light / total;
    const binaryRatio = (dark + light) / total;

    return (
      lowSatRatio >= 0.9 &&
      binaryRatio >= 0.82 &&
      darkRatio >= 0.1 &&
      darkRatio <= 0.78 &&
      lightRatio >= 0.18 &&
      lightRatio <= 0.88 &&
      transitions >= 28
    );
  } catch {
    return false;
  }
}

/**
 * Extrai imagens embutidas estritamente DENTRO da sinopse do PDF (entre a saudação "Senhor..."
 * e o encerramento "Respeitosamente / É o que temos a relatar..."), descartando logo PCMG no topo,
 * selo "sei! assinatura eletrônica" e QR Code do SEI.
 */
async function extractPdfBodyImages(
  pdf: any,
  fileName: string,
  pageTexts: string[] = [],
  synopsisBounds?: {
    salutation?: { pageNum: number; y: number } | null;
    closing?: { pageNum: number; y: number } | null;
  }
): Promise<RelatorioPlantaoImagem[]> {
  if (typeof document === 'undefined') return [];
  const images: RelatorioPlantaoImagem[] = [];
  const seenKeys = new Set<string>();
  const OPS = (pdfjsLib as any).OPS || {};
  const paintXObj = OPS.paintImageXObject;
  const paintJpeg = OPS.paintJpegXObject;
  const opSave = OPS.save;
  const opRestore = OPS.restore;
  const opTransform = OPS.transform;

  const salAnchor = synopsisBounds?.salutation || null;
  const closeAnchor = synopsisBounds?.closing || null;

  const multiplyMatrix = (m1: number[], m2: number[]): number[] => [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
  ];

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages && images.length < MAX_RELATORIO_PLANTAO_IMAGES; pageNum++) {
      // Se sabemos exatamente em quais páginas começa e termina a sinopse, ignora páginas fora dela
      if (salAnchor && pageNum < salAnchor.pageNum) continue;
      if (closeAnchor && pageNum > closeAnchor.pageNum) continue;

      const page = await pdf.getPage(pageNum);
      const pageNorm = normalizeStr(pageTexts[pageNum - 1] || '');
      const pageHasSeiFooter = hasSeiFooterOrQrMarker(pageNorm);
      const opList = await page.getOperatorList();
      if (!opList || !Array.isArray(opList.fnArray)) continue;

      let ctm: number[] = [1, 0, 0, 1, 0, 0];
      const ctmStack: number[][] = [];
      let pageImgIdx = 0;

      for (let i = 0; i < opList.fnArray.length && images.length < MAX_RELATORIO_PLANTAO_IMAGES; i++) {
        const fn = opList.fnArray[i];
        if (fn === opSave) {
          ctmStack.push([...ctm]);
          continue;
        }
        if (fn === opRestore) {
          ctm = ctmStack.pop() || [1, 0, 0, 1, 0, 0];
          continue;
        }
        if (fn === opTransform && Array.isArray(opList.argsArray?.[i]) && opList.argsArray[i].length >= 6) {
          ctm = multiplyMatrix(ctm, opList.argsArray[i]);
          continue;
        }

        if (fn !== paintXObj && fn !== paintJpeg) continue;
        const imgName = opList.argsArray?.[i]?.[0];
        if (!imgName || typeof imgName !== 'string') continue;

        const key = `${pageNum}:${imgName}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        // Coordenada Y no espaço PDF (Y cresce de baixo para cima)
        const imgBottomY = Number(ctm[5] || 0);
        const imgHeightPdf = Math.abs(Number(ctm[3] || 0));
        const imgMidY = imgBottomY + imgHeightPdf / 2;

        // Na página da saudação, descarta imagens ACIMA da saudação (Y maior)
        if (salAnchor && pageNum === salAnchor.pageNum && imgMidY > salAnchor.y + 12) {
          pageImgIdx++;
          continue;
        }
        // Na página do encerramento, descarta imagens ABAIXO do encerramento (Y menor)
        if (closeAnchor && pageNum === closeAnchor.pageNum && imgMidY < closeAnchor.y - 12) {
          pageImgIdx++;
          continue;
        }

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

          // Se a página contém assinatura/autenticidade SEI: descarta QR Code quadrado e selo retangular "sei! assinatura eletrônica"
          if (pageHasSeiFooter) {
            const isSmallSquareQr =
              Math.max(width, height) <= 480 &&
              Math.abs(width - height) / Math.max(width, height) <= 0.25;
            const isSmallSeiBadge =
              width <= 480 && height <= 220 && width > height * 1.15;
            if (isSmallSquareQr || isSmallSeiBadge) {
              continue;
            }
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

          // Desconsidera qualquer imagem que apresente assinatura visual de QR Code (ex.: QR Code do SEI)
          if (isLikelyQrCodeCanvas(canvas, ctx)) {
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
    let salutationAnchor: { pageNum: number; y: number } | null = null;
    let closingAnchor: { pageNum: number; y: number } | null = null;
    const pdfClosingRe =
      /(?:nada\s+mais\s+havendo\s+a\s+(?:relatar|comunicar|tratar)|[ée]\s+o\s+que\s+(?:tem|temos|h[aá])\s+a\s+(?:comunicar|relatar|informar)|respeitosamente|documento\s+assinado\s+eletronicamente)/i;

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
        const lineText = items.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim();
        if (!salutationAnchor && SALUTATION_START_RE.test(lineText)) {
          salutationAnchor = { pageNum, y };
        }
        if (salutationAnchor && !closingAnchor && pdfClosingRe.test(lineText)) {
          closingAnchor = { pageNum, y };
        }
        return lineText;
      });
      pageTexts.push(pageLines.join('\n'));
    }

    const pdfImages = await extractPdfBodyImages(pdf, fileName, pageTexts, {
      salutation: salutationAnchor,
      closing: closingAnchor
    });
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
  feriasList?: UsuarioFerias[];
  afastamentosList?: UsuarioAfastamento[];
  unitEscalas?: PlantaoEscalaConfig[];
  isOperacionalUnit?: boolean;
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
    feriasList = [],
    afastamentosList = [],
    unitEscalas = [],
    isOperacionalUnit = false,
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
          feriasList,
          afastamentosList,
          unitEscalas,
          isOperacionalUnit,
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
    // Preserva os marcadores de título para dividir múltiplos plantões e extrair Comunicação nº + EQUIPE
    const baseForSplit = stripInstitutionalNoiseAndSeiFooter(text, { preserveMultiShiftHeaders: true });
    const blocks = baseForSplit ? splitMultiShiftText(baseForSplit) : [''];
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
          feriasList,
          afastamentosList,
          unitEscalas,
          isOperacionalUnit,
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
