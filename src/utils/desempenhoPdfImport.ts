import * as pdfjsLib from 'pdfjs-dist';
import {
  DesempenhoGrupoParticipante,
  DesempenhoMarcador,
  ResultadoAptoInapto
} from '../types';

export interface PdfTextItem {
  str: string;
  x: number;
  xEnd: number;
  xCenter: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface PdfPageExtract {
  pageNumber: number;
  width: number;
  height: number;
  items: PdfTextItem[];
}

export type RawExerciseValueType = 'NUMERICO' | 'TEMPO' | 'APTO_INAPTO' | 'ILEGIVEL' | 'VAZIO';

export interface RawPdfExerciseResult {
  exercicio: string;
  valorBruto: string;
  tipoValor: RawExerciseValueType;
  colunaOrigem: string;
  origemPontuacaoOuReferencia: boolean;
  observacao?: string;
}

export interface RawPdfOfficerRecord {
  policialNome: string;
  masp: string;
  pagina: number;
  bateriaOuUnidade?: string;
  resultados: RawPdfExerciseResult[];
}

export interface RawPdfExtractionOutput {
  records: RawPdfOfficerRecord[];
  pagesScanned: number;
  totalTextItems: number;
  recognizedColumns: string[];
}

export interface ExtractedMarkerValue {
  usuarioId: string;
  usuarioNome: string;
  marcadorId: string;
  marcadorNome: string;
  valorMarca?: string;
  tempoInput?: string;
  resultadoApto?: ResultadoAptoInapto;
  natacao50m?: ResultadoAptoInapto | null;
  flutuacao5m?: ResultadoAptoInapto | null;
  rawExtracted: string;
}

export interface PdfImportSummary {
  entries: ExtractedMarkerValue[];
  matchedUsersCount: number;
  matchedUserNames: string[];
  unmatchedGroupUsersCount: number;
  recognizedColumns: string[];
  pagesScanned: number;
  totalTextItems: number;
}

export type TestFamily =
  | 'BARRA_FIXA'
  | 'ABDOMINAL'
  | 'FLEXAO_BRACO'
  | 'COOPER'
  | 'CORRIDA_5KM'
  | 'NATACAO_50M'
  | 'FLUTUACAO_5M'
  | 'NATACAO'
  | 'GENERIC';

interface HeaderCluster {
  text: string;
  norm: string;
  minX: number;
  maxX: number;
  centerX: number;
  minTop: number;
  maxBottom: number;
  items: PdfTextItem[];
}

interface SubColumnDef {
  label: string;
  norm: string;
  xStart: number;
  xEnd: number;
  centerX: number;
}

interface TableColumnDef {
  role: 'N' | 'POLICIAL' | 'CARREIRA' | 'MASP' | 'TEST' | 'IGNORE';
  family?: TestFamily;
  rawHeader: string;
  normHeader: string;
  baseHeader: string;
  xStart: number;
  xEnd: number;
  centerX: number;
  subColumns: SubColumnDef[];
}

interface SubHeaderBand {
  top: number;
  bottom: number;
  items: PdfTextItem[];
}

interface TableLayout {
  columns: TableColumnDef[];
  policialCol: TableColumnDef;
  maspCol: TableColumnDef | null;
  testCols: TableColumnDef[];
  headerBottom: number;
  tableTitle?: string;
}

export function normalizeTextForMatch(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeQuotes(raw: string): string {
  return String(raw || '')
    // Convert two consecutive single quotes / primes to double quote first
    .replace(/''|’’|‘’|′′|´´/g, '"')
    // Convert typographic double quotes & double prime to straight double quote
    .replace(/[“”″„]/g, '"')
    // Convert typographic single quotes & prime to straight single quote
    .replace(/[‘’′´`]/g, "'");
}

export function stripHeaderSuffixes(norm: string): string {
  return norm
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+-\s+(?:CORE|CAP|CAT|COC|COE|TAF|MARCO|JULHO|NOVEMBRO).*$/i, '')
    .replace(/\s+-\s+.*$/, '')
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectTestFamily(rawText: string): TestFamily | null {
  const norm = normalizeTextForMatch(rawText);
  if (!norm) return null;
  const compact = norm.replace(/[^A-Z0-9]/g, '');

  // Never classify pontuação / classificação / identidade as a test family
  if (
    compact.includes('PONTUACAO') ||
    compact.includes('CLASSIFICACAO') ||
    compact === 'TOTAL' ||
    compact === 'POLICIAL' ||
    compact === 'CARREIRA' ||
    compact === 'MASP'
  ) {
    return null;
  }

  if (norm.includes('BARRA')) {
    return 'BARRA_FIXA';
  }
  if (norm.includes('ABDOMIN')) {
    return 'ABDOMINAL';
  }
  if (norm.includes('FLEXAO') || norm.includes('BRACO') || norm.includes('APOIO')) {
    return 'FLEXAO_BRACO';
  }
  if (norm.includes('COOPER') || (norm.includes('12') && norm.includes('DIST'))) {
    return 'COOPER';
  }
  if (
    norm.includes('CORRIDA') ||
    /\b5\s*KM\b/.test(norm) ||
    /\b5000\s*M/.test(norm)
  ) {
    return 'CORRIDA_5KM';
  }
  if (norm.includes('NATACAO') && norm.includes('FLUTUACAO')) {
    return 'NATACAO';
  }
  if (norm.includes('FLUTUACAO')) {
    return 'FLUTUACAO_5M';
  }
  if (norm.includes('NATACAO') || norm.includes('50 METROS') || /\b50\s*M\b/.test(norm)) {
    return 'NATACAO_50M';
  }

  return null;
}

function isNonTestIdentityHeader(norm: string): 'N' | 'POLICIAL' | 'CARREIRA' | 'MASP' | 'IGNORE' | null {
  const clean = norm.replace(/[^A-Z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
  const compact = clean.replace(/\s+/g, '');

  if (compact === 'N' || compact === 'NO' || compact === 'NUM' || compact === 'ORD' || compact === 'ITEM' || compact === 'QTD') {
    return 'N';
  }
  if (
    compact === 'POLICIAL' ||
    compact.includes('POLICIAL') ||
    compact === 'POLICIA' ||
    compact === 'SERVIDOR' ||
    compact === 'AVALIADO'
  ) {
    return 'POLICIAL';
  }
  if (compact === 'CARREIRA' || compact === 'CARGO') {
    return 'CARREIRA';
  }
  if (compact === 'MASP' || compact === 'MATRICULA') {
    return 'MASP';
  }
  if (
    compact.includes('PONTUACAO') ||
    compact.includes('PONTUAC') ||
    compact === 'TOTAL' ||
    compact.includes('CLASSIFICACAO') ||
    compact === 'SETOR' ||
    compact === 'COORDENACAO'
  ) {
    return 'IGNORE';
  }
  return null;
}

function isSubHeaderToken(norm: string): boolean {
  if (!norm) return false;
  const compact = norm.replace(/\s+/g, '');
  return (
    norm.includes('QUANTIDADE') ||
    norm.includes('REPETICOES') ||
    norm.includes('REPETICAO') ||
    compact === 'PONTUACAO' ||
    norm.includes('DISTANCIA') ||
    norm.includes('PERCORRIDA') ||
    norm.includes('50 METROS') ||
    norm.includes('LIVRES') ||
    (norm.includes('FLUTUACAO') && !norm.includes('TESTE')) ||
    /^5\s*KM$/.test(norm) ||
    norm === 'TEMPO'
  );
}

export function formatSecondsToMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseNumericToken(raw: string, allowThousandsDot = false): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (allowThousandsDot && /^\d{1,2}\.\d{3}$/.test(trimmed)) {
    return trimmed.replace('.', '');
  }
  const normalized = trimmed.replace(',', '.');
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return String(num);
}

export function extractParenthesizedContents(line: string): string[] {
  const results: string[] = [];
  const normLine = normalizeQuotes(line);
  const regex = /\(([^()]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(normLine)) !== null) {
    const inner = match[1].trim();
    if (inner) results.push(inner);
  }
  return results;
}

export function parseQuotedTimeToSeconds(inner: string): number | null {
  const clean = normalizeQuotes(inner).replace(/\s+/g, '');
  if (!clean) return null;

  // Format: 25'18" or 25'18'' or 25'18 or 25'
  const minSecMatch = clean.match(/^(\d{1,3})'(?:(\d{1,2})(?:"|''|′′)?)?$/);
  if (minSecMatch) {
    const mins = Number(minSecMatch[1]);
    const secs = minSecMatch[2] ? Number(minSecMatch[2]) : 0;
    if (Number.isFinite(mins) && Number.isFinite(secs) && secs < 60) {
      return mins * 60 + secs;
    }
  }

  // Format: 30" or 18" or 30''
  const secOnlyMatch = clean.match(/^(\d{1,4})(?:"|''|′′)$/);
  if (secOnlyMatch) {
    const secs = Number(secOnlyMatch[1]);
    if (Number.isFinite(secs)) return secs;
  }

  // Format: 25:18
  const colonMatch = clean.match(/^(\d{1,3}):(\d{1,2})$/);
  if (colonMatch) {
    const mins = Number(colonMatch[1]);
    const secs = Number(colonMatch[2]);
    if (Number.isFinite(mins) && Number.isFinite(secs) && secs < 60) {
      return mins * 60 + secs;
    }
  }

  return null;
}

function reconstructLinesFromItems(items: PdfTextItem[], yTolerance = 4.5): string[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => a.top - b.top || a.x - b.x);
  const groups: PdfTextItem[][] = [];

  for (const item of sorted) {
    const lastGroup = groups[groups.length - 1];
    if (!lastGroup) {
      groups.push([item]);
      continue;
    }
    const avgTop = lastGroup.reduce((s, x) => s + x.top, 0) / lastGroup.length;
    if (Math.abs(item.top - avgTop) <= yTolerance) {
      lastGroup.push(item);
    } else {
      groups.push([item]);
    }
  }

  return groups.map(group => {
    const ordered = [...group].sort((a, b) => a.x - b.x);
    let out = '';
    let prevEnd: number | null = null;
    for (const it of ordered) {
      const piece = it.str;
      if (!piece) continue;
      if (prevEnd !== null) {
        const gap = it.x - prevEnd;
        const noSpaceAfterPrev = /[(‘“"'-]$/.test(out);
        const noSpaceBeforeCurr = /^[)’”"',.:;]/.test(piece);
        if (gap > 1.8 && !noSpaceAfterPrev && !noSpaceBeforeCurr && !out.endsWith(' ') && !piece.startsWith(' ')) {
          out += ' ';
        }
      }
      out += piece;
      prevEnd = it.xEnd;
    }
    return out.replace(/\s+/g, ' ').trim();
  });
}

function joinWrappedNameLines(lines: string[]): string {
  if (lines.length === 0) return '';
  let result = lines[0].trim();
  for (let i = 1; i < lines.length; i++) {
    const next = lines[i].trim();
    if (!next) continue;
    // Heal broken word splits across narrow columns (e.g. "Alexandr" + "e Soares", "VASCONCELO" + "S")
    const startsWithBrokenLower = /^[a-zà-ÿ]{1,2}(?:\s|$)/.test(next) && !/^(?:de|da|do)\b/.test(next);
    const isSingleUpperSuffix =
      /^[A-ZÀ-Ÿ]$/.test(next) && next !== 'E' && /[A-ZÀ-Ÿ]{3,}$/.test(result);
    if (result.endsWith('-')) {
      result = `${result.slice(0, -1)}${next}`;
    } else if (startsWithBrokenLower || isSingleUpperSuffix) {
      result = `${result}${next}`;
    } else {
      result = `${result} ${next}`;
    }
  }
  return result.replace(/\s+/g, ' ').trim();
}

function splitMergedPdfItems(items: PdfTextItem[]): PdfTextItem[] {
  const out: PdfTextItem[] = [];
  for (const it of items) {
    const str = it.str;
    // Detect PDF text runs that accidentally concatenated adjacent table cells
    // e.g. ")57 ou mais (58) 10 pontos (X) 46 ou mais (46) 10 pontos (X)"
    const closeParenCount = (str.match(/\)/g) || []).length;
    if (closeParenCount >= 2 && str.length >= 12) {
      const totalLen = str.length;
      const parts: { text: string; startIdx: number; endIdx: number }[] = [];
      let cursor = 0;
      const regex = /[^()]*\([^()]*\)/g;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(str)) !== null) {
        let seg = m[0];
        let segStart = m.index;
        // Trim leading stray closing paren/spaces from previous cell
        const leadMatch = seg.match(/^[\s)]+/);
        if (leadMatch) {
          segStart += leadMatch[0].length;
          seg = seg.slice(leadMatch[0].length);
        }
        const trimmed = seg.trim();
        if (trimmed) {
          parts.push({
            text: trimmed,
            startIdx: segStart,
            endIdx: m.index + m[0].length
          });
        }
        cursor = m.index + m[0].length;
      }
      const tail = str.slice(cursor).replace(/^[\s)]+/, '').trim();
      if (tail) {
        parts.push({ text: tail, startIdx: cursor, endIdx: totalLen });
      }
      if (parts.length >= 2) {
        for (const p of parts) {
          const fracStart = p.startIdx / totalLen;
          const fracEnd = p.endIdx / totalLen;
          const subX = it.x + it.width * fracStart;
          const subXEnd = Math.max(subX + 1, it.x + it.width * fracEnd);
          out.push({
            ...it,
            str: p.text,
            x: subX,
            xEnd: subXEnd,
            xCenter: (subX + subXEnd) / 2,
            width: subXEnd - subX
          });
        }
        continue;
      }
    }
    out.push(it);
  }
  return out;
}

function joinWrappedMaspLines(lines: string[]): string {
  if (lines.length === 0) return '';
  let result = '';
  for (const line of lines) {
    const clean = line.trim();
    if (!clean) continue;
    if (!result) {
      result = clean;
    } else if (result.endsWith('-') || clean.startsWith('-') || /^\d$/.test(clean)) {
      result += clean;
    } else {
      result += ` ${clean}`;
    }
  }
  return result.trim();
}

function clusterItemsHorizontally(items: PdfTextItem[], gapTolerance = 3.5): HeaderCluster[] {
  if (items.length === 0) return [];
  const byWidth = [...items].sort((a, b) => b.width - a.width || a.x - b.x);
  const clusters: { minX: number; maxX: number; items: PdfTextItem[] }[] = [];

  for (const item of byWidth) {
    let matched: { minX: number; maxX: number; items: PdfTextItem[] } | null = null;
    for (const c of clusters) {
      const overlaps = item.x <= c.maxX + gapTolerance && item.xEnd >= c.minX - gapTolerance;
      const centerInside = item.xCenter >= c.minX - gapTolerance && item.xCenter <= c.maxX + gapTolerance;
      if (overlaps || centerInside) {
        matched = c;
        break;
      }
    }
    if (matched) {
      matched.items.push(item);
      matched.minX = Math.min(matched.minX, item.x);
      matched.maxX = Math.max(matched.maxX, item.xEnd);
    } else {
      clusters.push({ minX: item.x, maxX: item.xEnd, items: [item] });
    }
  }

  clusters.sort((a, b) => a.minX - b.minX);
  const merged: typeof clusters = [];
  for (const c of clusters) {
    const prev = merged[merged.length - 1];
    if (prev && c.minX <= prev.maxX + gapTolerance) {
      prev.items.push(...c.items);
      prev.minX = Math.min(prev.minX, c.minX);
      prev.maxX = Math.max(prev.maxX, c.maxX);
    } else {
      merged.push(c);
    }
  }

  return merged.map(c => {
    const lines = reconstructLinesFromItems(c.items, 4.5);
    const text = lines.join(' ').replace(/\s+/g, ' ').trim();
    const minTop = Math.min(...c.items.map(i => i.top));
    const maxBottom = Math.max(...c.items.map(i => i.bottom));
    return {
      text,
      norm: normalizeTextForMatch(text),
      minX: c.minX,
      maxX: c.maxX,
      centerX: (c.minX + c.maxX) / 2,
      minTop,
      maxBottom,
      items: c.items
    };
  });
}

function findVerticalGutterSplit(
  dataItems: PdfTextItem[],
  leftAnchorX: number,
  rightAnchorX: number,
  fallbackX: number
): number {
  if (rightAnchorX <= leftAnchorX + 2) return fallbackX;
  const minSearch = Math.floor(leftAnchorX);
  const maxSearch = Math.ceil(rightAnchorX);
  const span = maxSearch - minSearch;
  if (span <= 2 || span > 2000) return fallbackX;

  const relevant = dataItems.filter(it => it.xEnd >= minSearch && it.x <= maxSearch);
  if (relevant.length === 0) return fallbackX;

  const counts = new Uint16Array(span + 1);
  for (const it of relevant) {
    const s = Math.max(0, Math.floor(it.x) - minSearch);
    const e = Math.min(span, Math.ceil(it.xEnd) - minSearch);
    for (let i = s; i <= e; i++) {
      counts[i] += 1;
    }
  }

  let minCount = Infinity;
  for (let i = 0; i <= span; i++) {
    if (counts[i] < minCount) minCount = counts[i];
  }

  let bestMid = fallbackX;
  let bestScore = -Infinity;
  let i = 0;
  while (i <= span) {
    if (counts[i] !== minCount) {
      i++;
      continue;
    }
    const runStart = i;
    while (i <= span && counts[i] === minCount) i++;
    const runEnd = i - 1;
    const runWidth = runEnd - runStart + 1;
    const runMid = minSearch + (runStart + runEnd) / 2;
    const distFromFallback = Math.abs(runMid - fallbackX);
    const score = runWidth * 2 - distFromFallback * 0.35;
    if (score > bestScore) {
      bestScore = score;
      bestMid = runMid;
    }
  }

  return bestMid;
}

function findSubHeaderBands(items: PdfTextItem[], minTop: number, maxBottom: number): SubHeaderBand[] {
  const candidates = items.filter(it => it.top >= minTop && it.top <= maxBottom);
  if (candidates.length === 0) return [];

  const sorted = [...candidates].sort((a, b) => a.top - b.top || a.x - b.x);
  const lines: { top: number; bottom: number; items: PdfTextItem[]; textNorm: string }[] = [];

  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(it.top - last.top) <= 4.5) {
      last.items.push(it);
      last.bottom = Math.max(last.bottom, it.bottom);
    } else {
      lines.push({ top: it.top, bottom: it.bottom, items: [it], textNorm: '' });
    }
  }

  for (const line of lines) {
    line.textNorm = normalizeTextForMatch(reconstructLinesFromItems(line.items).join(' '));
  }

  const subHeaderLines = lines.filter(line => {
    const multiCount = (
      line.textNorm.match(
        /PONTUACAO|QUANTIDADE|REPETICOES|DISTANCIA|PERCORRIDA|50 METROS|LIVRES|FLUTUACAO|5 KM/g
      ) || []
    ).length;
    return multiCount >= 2 || (line.textNorm.includes('QUANTIDADE') && line.textNorm.includes('PONTUACAO'));
  });

  const bands: SubHeaderBand[] = [];
  for (const line of subHeaderLines) {
    const prev = bands[bands.length - 1];
    if (prev && line.top - prev.bottom <= 15) {
      prev.items.push(...line.items);
      prev.bottom = Math.max(prev.bottom, line.bottom);
    } else {
      bands.push({
        top: line.top,
        bottom: line.bottom,
        items: [...line.items]
      });
    }
  }

  return bands;
}

function detectPageTitleBanner(page: PdfPageExtract, maxY: number): string {
  const bannerItems = page.items.filter(it => it.top < maxY - 12);
  if (bannerItems.length === 0) return '';
  const lines = reconstructLinesFromItems(bannerItems, 5);
  return lines.slice(-3).join(' • ');
}

function isRankingOrReferencePage(page: PdfPageExtract): boolean {
  const fullText = normalizeTextForMatch(reconstructLinesFromItems(page.items, 5).join(' '));
  if (fullText.includes('CLASSIFICACAO POR PONTUACAO TOTAL')) {
    return true;
  }
  if (fullText.includes('INDICES E PONTUACOES') && !fullText.includes('MASP')) {
    return true;
  }
  return false;
}

function isPageTitleBannerItem(item: PdfTextItem): boolean {
  const norm = normalizeTextForMatch(item.str);
  if (!norm) return true;
  if (
    norm.includes('TESTE DE APTIDAO') ||
    norm.includes('COORDENADORIA') ||
    norm.includes('COORDENACAO') ||
    norm.includes('SEGUNDA-FEIRA') ||
    norm.includes('TERCA-FEIRA') ||
    norm.includes('QUARTA-FEIRA') ||
    norm.includes('QUINTA-FEIRA') ||
    norm.includes('SEXTA-FEIRA') ||
    norm.includes('SABADO') ||
    norm.includes('DOMINGO') ||
    /^TAF\s*[-–]/.test(norm) ||
    norm.includes('RELATORIO')
  ) {
    return true;
  }
  // A single wide text span (>125pt) spanning multiple columns is a title banner, not a single column header
  if (item.width > 125 && !norm.startsWith('TESTE')) {
    return true;
  }
  return false;
}

function buildTableLayoutFromAnchor(
  page: PdfPageExtract,
  headerAnchor: PdfTextItem,
  regionBottom: number
): TableLayout | null {
  const nearbySubBands = findSubHeaderBands(page.items, headerAnchor.top + 6, regionBottom);
  const firstSubBand = nearbySubBands[0] || null;

  const headerMinTop = Math.max(0, headerAnchor.top - 16);
  const headerMaxTop = firstSubBand
    ? Math.min(headerAnchor.bottom + 22, firstSubBand.top - 2)
    : headerAnchor.bottom + 22;

  const headerItems = page.items.filter(
    it =>
      it.top >= headerMinTop &&
      it.top <= headerMaxTop &&
      !isPageTitleBannerItem(it) &&
      !isSubHeaderToken(normalizeTextForMatch(it.str))
  );

  const rawClusters = clusterItemsHorizontally(headerItems, 3.0);
  if (rawClusters.length < 3) return null;

  const headerBottom = Math.max(...rawClusters.map(c => c.maxBottom));
  const dataItems = page.items.filter(
    it => it.top > headerBottom + 2 && it.top <= regionBottom
  );

  const cols: TableColumnDef[] = rawClusters.map((c, idx) => {
    const prev = idx > 0 ? rawClusters[idx - 1] : null;
    const next = idx < rawClusters.length - 1 ? rawClusters[idx + 1] : null;
    const coarseLeft = prev ? (prev.maxX + c.minX) / 2 : 0;
    const coarseRight = next ? (c.maxX + next.minX) / 2 : page.width;
    const identityRole = isNonTestIdentityHeader(c.norm);
    const family = identityRole ? undefined : detectTestFamily(c.norm) || 'GENERIC';
    return {
      role: identityRole || 'TEST',
      family,
      rawHeader: c.text,
      normHeader: c.norm,
      baseHeader: stripHeaderSuffixes(c.norm),
      xStart: coarseLeft,
      xEnd: coarseRight,
      centerX: c.centerX,
      subColumns: []
    };
  });

  const policialCol = cols.find(c => c.role === 'POLICIAL');
  if (!policialCol) return null;
  const maspCol = cols.find(c => c.role === 'MASP') || null;
  const testCols = cols.filter(c => c.role === 'TEST' && c.family && c.family !== 'GENERIC');
  if (testCols.length === 0) return null;

  if (firstSubBand) {
    const subClusters = clusterItemsHorizontally(firstSubBand.items, 2.5);
    const assignedSubs = new Map<TableColumnDef, HeaderCluster[]>();
    for (const tc of testCols) assignedSubs.set(tc, []);

    const minTestX = maspCol ? maspCol.xEnd : policialCol.xEnd;
    for (const sc of subClusters) {
      if (sc.centerX < minTestX) continue;
      let bestCol: TableColumnDef | null = null;
      let bestDist = Infinity;
      for (const tc of testCols) {
        const dist = Math.abs(sc.centerX - tc.centerX);
        if (dist < bestDist) {
          bestDist = dist;
          bestCol = tc;
        }
      }
      if (bestCol) {
        assignedSubs.get(bestCol)!.push(sc);
      }
    }

    for (let i = 0; i < cols.length - 1; i++) {
      const leftCol = cols[i];
      const rightCol = cols[i + 1];
      const leftSubs = (assignedSubs.get(leftCol) || []).sort((a, b) => a.centerX - b.centerX);
      const rightSubs = (assignedSubs.get(rightCol) || []).sort((a, b) => a.centerX - b.centerX);
      const leftAnchor = leftSubs.length > 0 ? leftSubs[leftSubs.length - 1].maxX : leftCol.centerX;
      const rightAnchor = rightSubs.length > 0 ? rightSubs[0].minX : rightCol.centerX;
      const fallback = (leftAnchor + rightAnchor) / 2;
      const splitX = findVerticalGutterSplit(
        dataItems,
        Math.min(leftAnchor, rightAnchor - 2),
        Math.max(rightAnchor, leftAnchor + 2),
        fallback
      );
      leftCol.xEnd = splitX;
      rightCol.xStart = splitX;
    }

    for (const tc of testCols) {
      const subs = (assignedSubs.get(tc) || []).sort((a, b) => a.centerX - b.centerX);
      if (subs.length === 2) {
        const fallback = (subs[0].maxX + subs[1].minX) / 2;
        const subSplit = findVerticalGutterSplit(
          dataItems,
          subs[0].centerX,
          subs[1].centerX,
          fallback
        );
        tc.subColumns = [
          {
            label: subs[0].text,
            norm: subs[0].norm,
            xStart: tc.xStart,
            xEnd: subSplit,
            centerX: subs[0].centerX
          },
          {
            label: subs[1].text,
            norm: subs[1].norm,
            xStart: subSplit,
            xEnd: tc.xEnd,
            centerX: subs[1].centerX
          }
        ];
      } else if (subs.length > 2) {
        tc.subColumns = subs.map((sc, sIdx) => {
          const sLeft =
            sIdx === 0
              ? tc.xStart
              : findVerticalGutterSplit(
                  dataItems,
                  subs[sIdx - 1].centerX,
                  sc.centerX,
                  (subs[sIdx - 1].maxX + sc.minX) / 2
                );
          const sRight =
            sIdx === subs.length - 1
              ? tc.xEnd
              : findVerticalGutterSplit(
                  dataItems,
                  sc.centerX,
                  subs[sIdx + 1].centerX,
                  (sc.maxX + subs[sIdx + 1].minX) / 2
                );
          return {
            label: sc.text,
            norm: sc.norm,
            xStart: sLeft,
            xEnd: sRight,
            centerX: sc.centerX
          };
        });
      } else {
        const mid = (tc.xStart + tc.xEnd) / 2;
        tc.subColumns = [
          { label: 'Coluna 1', norm: 'COLUNA 1', xStart: tc.xStart, xEnd: mid, centerX: (tc.xStart + mid) / 2 },
          { label: 'Coluna 2', norm: 'COLUNA 2', xStart: mid, xEnd: tc.xEnd, centerX: (mid + tc.xEnd) / 2 }
        ];
      }

      // If a "TESTE DE NATAÇÃO" column contains sub-columns for both 50m and Flutuação 5',
      // promote its family to NATACAO so both sub-tests are extracted separately.
      if (
        tc.family === 'NATACAO_50M' &&
        tc.subColumns.some(sc => sc.norm.includes('FLUTUACAO'))
      ) {
        tc.family = 'NATACAO';
      }
    }
  } else {
    for (let i = 0; i < cols.length - 1; i++) {
      const splitX = findVerticalGutterSplit(
        dataItems,
        cols[i].centerX,
        cols[i + 1].centerX,
        (cols[i].xEnd + cols[i + 1].xStart) / 2
      );
      cols[i].xEnd = splitX;
      cols[i + 1].xStart = splitX;
    }
    for (const tc of testCols) {
      const mid = (tc.xStart + tc.xEnd) / 2;
      tc.subColumns = [
        { label: 'Coluna 1', norm: 'COLUNA 1', xStart: tc.xStart, xEnd: mid, centerX: (tc.xStart + mid) / 2 },
        { label: 'Coluna 2', norm: 'COLUNA 2', xStart: mid, xEnd: tc.xEnd, centerX: (mid + tc.xEnd) / 2 }
      ];
    }
  }

  return {
    columns: cols,
    policialCol,
    maspCol,
    testCols,
    headerBottom,
    tableTitle: detectPageTitleBanner(page, headerMinTop + 10)
  };
}

function getItemsInBox(
  items: PdfTextItem[],
  xStart: number,
  xEnd: number,
  yTop: number,
  yBottom: number
): PdfTextItem[] {
  return items.filter(
    it =>
      it.xCenter >= xStart &&
      it.xCenter <= xEnd &&
      it.top >= yTop &&
      it.top <= yBottom
  );
}

function extractAptoInaptoFromLines(lines: string[]): ResultadoAptoInapto | null {
  for (const rawLine of lines) {
    const line = normalizeQuotes(rawLine);
    if (/\binapto\b[^()]*\(\s*x\s*\)/i.test(line) || /\(\s*x\s*\)[^()]*\binapto\b/i.test(line)) {
      return 'INAPTO';
    }
    if (
      !/\binapto\b/i.test(line) &&
      (/\bapto\b[^()]*\(\s*x\s*\)/i.test(line) || /\(\s*x\s*\)[^()]*\bapto\b/i.test(line))
    ) {
      return 'APTO';
    }
  }
  const joined = normalizeQuotes(lines.join(' '));
  if (/\binapto\s*\(\s*x\s*\)/i.test(joined)) return 'INAPTO';
  if (/(?:^|[^a-zA-Z])apto\s*\(\s*x\s*\)/i.test(joined)) return 'APTO';
  return null;
}

function pickSubColumn(
  col: TableColumnDef,
  matcher: (norm: string) => boolean,
  fallbackIndex: number
): SubColumnDef | null {
  const found = col.subColumns.find(sc => matcher(sc.norm));
  if (found) return found;
  return col.subColumns[fallbackIndex] || col.subColumns[0] || null;
}

function canonicalExerciseLabel(family: TestFamily, rawHeader: string): string {
  switch (family) {
    case 'BARRA_FIXA':
      return 'TESTE BARRA FIXA';
    case 'ABDOMINAL':
      return 'TESTE ABDOMINAL';
    case 'FLEXAO_BRACO':
      return 'TESTE FLEXÃO DE BRAÇO';
    case 'COOPER':
      return 'TESTE DE COOPER';
    case 'CORRIDA_5KM':
      return 'TESTE CORRIDA (5km)';
    case 'NATACAO_50M':
      return 'Natação 50 metros';
    case 'FLUTUACAO_5M':
      return 'Flutuação 5 minutos';
    case 'NATACAO':
      return 'TESTE DE NATAÇÃO';
    default:
      return rawHeader;
  }
}

function extractRawExercisesForColumn(
  col: TableColumnDef,
  items: PdfTextItem[],
  dataTop: number,
  dataBottom: number
): RawPdfExerciseResult[] {
  const family = col.family || 'GENERIC';

  if (family === 'NATACAO') {
    const sub50 = pickSubColumn(
      col,
      n => n.includes('50') || n.includes('METROS') || n.includes('LIVRE'),
      0
    );
    const subFlut = pickSubColumn(col, n => n.includes('FLUTUACAO'), 1);
    const lines50 = sub50
      ? reconstructLinesFromItems(getItemsInBox(items, sub50.xStart, sub50.xEnd, dataTop, dataBottom))
      : [];
    const linesFlut = subFlut
      ? reconstructLinesFromItems(getItemsInBox(items, subFlut.xStart, subFlut.xEnd, dataTop, dataBottom))
      : [];

    const res50 = extractAptoInaptoFromLines(lines50);
    const resFlut = extractAptoInaptoFromLines(linesFlut);
    const out: RawPdfExerciseResult[] = [];
    if (res50) {
      out.push({
        exercicio: 'Natação 50 metros',
        valorBruto: res50,
        tipoValor: 'APTO_INAPTO',
        colunaOrigem: `${col.rawHeader} — 50 metros Livres`,
        origemPontuacaoOuReferencia: false
      });
    }
    if (resFlut) {
      out.push({
        exercicio: 'Flutuação 5 minutos',
        valorBruto: resFlut,
        tipoValor: 'APTO_INAPTO',
        colunaOrigem: `${col.rawHeader} — Flutuação 5'`,
        origemPontuacaoOuReferencia: false
      });
    }
    return out;
  }

  if (family === 'NATACAO_50M' || family === 'FLUTUACAO_5M') {
    const lines = reconstructLinesFromItems(getItemsInBox(items, col.xStart, col.xEnd, dataTop, dataBottom));
    const res = extractAptoInaptoFromLines(lines);
    if (!res) return [];
    return [
      {
        exercicio: canonicalExerciseLabel(family, col.rawHeader),
        valorBruto: res,
        tipoValor: 'APTO_INAPTO',
        colunaOrigem: col.rawHeader,
        origemPontuacaoOuReferencia: false
      }
    ];
  }

  // For repetition exercises (Barra Fixa, Abdominal, Flexão de Braço):
  // Restrict strictly to the left "Quantidade de repetições" sub-column so "Pontuação (X)" is never scanned!
  let scanXStart = col.xStart;
  let scanXEnd = col.xEnd;
  if (family === 'BARRA_FIXA' || family === 'ABDOMINAL' || family === 'FLEXAO_BRACO') {
    const repSub = pickSubColumn(
      col,
      n => n.includes('QUANTIDADE') || n.includes('REPETIC'),
      0
    );
    if (repSub && !repSub.norm.includes('PONTUACAO')) {
      scanXStart = repSub.xStart;
      scanXEnd = repSub.xEnd;
    }
  }

  const lines = reconstructLinesFromItems(
    getItemsInBox(items, scanXStart, scanXEnd, dataTop, dataBottom)
  );

  // Extract ONLY non-empty, non-X parenthesized values
  const foundInner: string[] = [];
  for (const line of lines) {
    for (const inner of extractParenthesizedContents(line)) {
      if (!inner) continue;
      if (/^x$/i.test(inner)) continue;
      if (/ponto|pt|pts|eliminado|minimo/i.test(inner)) continue;
      foundInner.push(inner);
    }
  }

  if (foundInner.length === 0) {
    return [];
  }

  for (const inner of foundInner) {
    if (family === 'CORRIDA_5KM') {
      const secs = parseQuotedTimeToSeconds(inner);
      if (secs !== null) {
        return [
          {
            exercicio: canonicalExerciseLabel(family, col.rawHeader),
            valorBruto: formatSecondsToMMSS(secs),
            tipoValor: 'TEMPO',
            colunaOrigem: col.rawHeader,
            origemPontuacaoOuReferencia: false
          }
        ];
      }
    }

    if (family === 'BARRA_FIXA' && (inner.includes('"') || inner.includes("'") || inner.includes(':'))) {
      const secs = parseQuotedTimeToSeconds(inner);
      if (secs !== null) {
        return [
          {
            exercicio: canonicalExerciseLabel(family, col.rawHeader),
            valorBruto: formatSecondsToMMSS(secs),
            tipoValor: 'TEMPO',
            colunaOrigem: col.rawHeader,
            origemPontuacaoOuReferencia: false,
            observacao: `Sustentação livre (${inner})`
          }
        ];
      }
    }

    if (inner.includes('"') || inner.includes("'") || inner.includes(':')) {
      const secs = parseQuotedTimeToSeconds(inner);
      if (secs !== null) {
        return [
          {
            exercicio: canonicalExerciseLabel(family, col.rawHeader),
            valorBruto: formatSecondsToMMSS(secs),
            tipoValor: 'TEMPO',
            colunaOrigem: col.rawHeader,
            origemPontuacaoOuReferencia: false
          }
        ];
      }
    }

    const allowThousands = family === 'COOPER' || family === 'CORRIDA_5KM';
    const num = parseNumericToken(inner, allowThousands);
    if (num !== null) {
      return [
        {
          exercicio: canonicalExerciseLabel(family, col.rawHeader),
          valorBruto: num,
          tipoValor: 'NUMERICO',
          colunaOrigem: col.rawHeader,
          origemPontuacaoOuReferencia: false
        }
      ];
    }
  }

  // Something was inside parentheses, but couldn't be parsed as number or time -> flag as ILEGIVEL
  return [
    {
      exercicio: canonicalExerciseLabel(family, col.rawHeader),
      valorBruto: foundInner[0],
      tipoValor: 'ILEGIVEL',
      colunaOrigem: col.rawHeader,
      origemPontuacaoOuReferencia: false,
      observacao: `Valor entre parênteses não reconhecido: "${foundInner[0]}"`
    }
  ];
}

function segmentParticipantBandsWithoutSubHeaders(
  items: PdfTextItem[],
  layout: TableLayout,
  regionTop: number,
  regionBottom: number
): { nameTop: number; nameBottom: number; dataTop: number; dataBottom: number }[] {
  const polItems = getItemsInBox(
    items,
    layout.policialCol.xStart,
    layout.policialCol.xEnd,
    regionTop,
    regionBottom
  ).sort((a, b) => a.top - b.top);

  if (polItems.length === 0) return [];

  const nameBlocks: { top: number; bottom: number; items: PdfTextItem[] }[] = [];
  for (const it of polItems) {
    const prev = nameBlocks[nameBlocks.length - 1];
    if (prev && it.top - prev.bottom <= 14) {
      prev.items.push(it);
      prev.bottom = Math.max(prev.bottom, it.bottom);
    } else {
      nameBlocks.push({ top: it.top, bottom: it.bottom, items: [it] });
    }
  }

  return nameBlocks.map((blk, idx) => {
    const prevBlk = idx > 0 ? nameBlocks[idx - 1] : null;
    const nextBlk = idx < nameBlocks.length - 1 ? nameBlocks[idx + 1] : null;
    const bandTop = prevBlk ? (prevBlk.bottom + blk.top) / 2 : regionTop;
    const bandBottom = nextBlk ? (blk.bottom + nextBlk.top) / 2 : regionBottom;
    return {
      nameTop: bandTop,
      nameBottom: bandBottom,
      dataTop: bandTop,
      dataBottom: bandBottom
    };
  });
}

function findHeaderAnchorsOnPage(page: PdfPageExtract): PdfTextItem[] {
  // Primary: MASP header anchor (never wraps across lines in PCMG TAF sheets, and never appears on reference/ranking pages)
  const maspAnchors = page.items
    .filter(it => {
      const n = normalizeTextForMatch(it.str);
      return n === 'MASP' || n === 'MATRICULA';
    })
    .sort((a, b) => a.top - b.top);

  if (maspAnchors.length > 0) {
    return maspAnchors;
  }

  // Fallback: POLICIAL / POLICIA / POLICI / SERVIDOR anchor (handles line-wrapped headers)
  const polAnchors = page.items
    .filter(it => {
      const n = normalizeTextForMatch(it.str);
      return n === 'POLICIAL' || n === 'POLICIA' || n === 'POLICI' || n === 'SERVIDOR';
    })
    .sort((a, b) => a.top - b.top);

  // Deduplicate anchors within 20pt vertically
  const deduped: PdfTextItem[] = [];
  for (const a of polAnchors) {
    if (!deduped.some(d => Math.abs(d.top - a.top) <= 20)) {
      deduped.push(a);
    }
  }
  return deduped;
}

export function extractRawTafRecordsFromPages(pages: PdfPageExtract[]): RawPdfExtractionOutput {
  const records: RawPdfOfficerRecord[] = [];
  const recognizedColumnsSet = new Set<string>();
  let totalTextItems = 0;
  let carryOverLayout: TableLayout | null = null;

  for (const rawPage of pages) {
    const page: PdfPageExtract = {
      ...rawPage,
      items: splitMergedPdfItems(rawPage.items)
    };
    totalTextItems += page.items.length;
    if (page.items.length === 0) continue;

    if (isRankingOrReferencePage(page)) {
      carryOverLayout = null;
      continue;
    }

    const anchors = findHeaderAnchorsOnPage(page);
    const regions: { layout: TableLayout; regionTop: number; regionBottom: number }[] = [];

    if (anchors.length > 0) {
      for (let idx = 0; idx < anchors.length; idx++) {
        const anchor = anchors[idx];
        const nextAnchor = anchors[idx + 1];
        const regionBottom = nextAnchor ? nextAnchor.top - 20 : page.height;
        const layout = buildTableLayoutFromAnchor(page, anchor, regionBottom);
        if (layout) {
          regions.push({
            layout,
            regionTop: layout.headerBottom + 1,
            regionBottom
          });
          carryOverLayout = layout;
        }
      }
    } else if (carryOverLayout) {
      regions.push({
        layout: carryOverLayout,
        regionTop: 0,
        regionBottom: page.height
      });
    }

    for (const region of regions) {
      const { layout, regionTop, regionBottom } = region;

      for (const tc of layout.testCols) {
        recognizedColumnsSet.add(tc.rawHeader);
      }

      const subBands = findSubHeaderBands(page.items, regionTop, regionBottom);

      let participantBands: {
        nameTop: number;
        nameBottom: number;
        dataTop: number;
        dataBottom: number;
      }[] = [];

      if (subBands.length >= 2) {
        participantBands = subBands.map((band, bIdx) => {
          const nextBand = subBands[bIdx + 1];
          const bandEnd = nextBand ? nextBand.top - 1 : regionBottom;
          return {
            nameTop: band.top - 2,
            nameBottom: bandEnd,
            dataTop: band.bottom + 0.5,
            dataBottom: bandEnd
          };
        });
      } else if (subBands.length === 1) {
        const sub = subBands[0];
        const segmented = segmentParticipantBandsWithoutSubHeaders(
          page.items,
          layout,
          sub.top - 2,
          regionBottom
        );
        if (segmented.length <= 1) {
          participantBands = [
            {
              nameTop: sub.top - 2,
              nameBottom: regionBottom,
              dataTop: sub.bottom + 0.5,
              dataBottom: regionBottom
            }
          ];
        } else {
          participantBands = segmented.map((b, idx) => ({
            ...b,
            dataTop: idx === 0 ? Math.max(b.dataTop, sub.bottom + 0.5) : b.dataTop
          }));
        }
      } else {
        participantBands = segmentParticipantBandsWithoutSubHeaders(
          page.items,
          layout,
          regionTop,
          regionBottom
        );
      }

      for (const band of participantBands) {
        // Clip bottom of last band above footer captions like "1ª BATERIA (SEGUNDA-FEIRA - 11h40) - CAP"
        const footerCandidate = page.items.find(
          it =>
            it.top > band.dataTop + 20 &&
            it.top <= band.dataBottom &&
            /\bBATERIA\b/i.test(normalizeTextForMatch(it.str))
        );
        const effectiveBottom = footerCandidate ? footerCandidate.top - 2 : band.dataBottom;

        const polItemsFiltered = getItemsInBox(
          page.items,
          layout.policialCol.xStart,
          layout.policialCol.xEnd,
          band.nameTop,
          effectiveBottom
        ).filter(it => !/^\d{1,3}$/.test(it.str.trim()));
        const polLines = reconstructLinesFromItems(polItemsFiltered);
        const policialNome = joinWrappedNameLines(polLines);

        const maspLines = layout.maspCol
          ? reconstructLinesFromItems(
              getItemsInBox(
                page.items,
                layout.maspCol.xStart,
                layout.maspCol.xEnd,
                band.nameTop,
                effectiveBottom
              )
            )
          : [];
        const masp = joinWrappedMaspLines(maspLines);

        if (!policialNome && !masp) continue;

        const resultados: RawPdfExerciseResult[] = [];
        for (const col of layout.testCols) {
          const extracted = extractRawExercisesForColumn(
            col,
            page.items,
            band.dataTop,
            effectiveBottom
          );
          resultados.push(...extracted);
        }

        if (resultados.length === 0) continue;

        records.push({
          policialNome,
          masp,
          pagina: page.pageNumber,
          bateriaOuUnidade: layout.tableTitle || undefined,
          resultados
        });
      }
    }
  }

  return {
    records,
    pagesScanned: pages.length,
    totalTextItems,
    recognizedColumns: Array.from(recognizedColumnsSet)
  };
}

export async function extractRawTafPdfFromBuffer(
  data: ArrayBuffer | Uint8Array,
  workerSrc?: string
): Promise<RawPdfExtractionOutput> {
  if (workerSrc && pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
  }

  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const loadingTask = pdfjsLib.getDocument({
    data: bytes,
    useSystemFonts: true
  });
  const pdf = await loadingTask.promise;

  try {
    const pages: PdfPageExtract[] = [];
    for (let pNum = 1; pNum <= pdf.numPages; pNum++) {
      const page = await pdf.getPage(pNum);
      const viewport = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent();
      const items: PdfTextItem[] = [];

      for (const rawItem of textContent.items as any[]) {
        const str = typeof rawItem?.str === 'string' ? rawItem.str : '';
        if (!str.trim()) continue;
        const tx = Array.isArray(rawItem.transform) ? rawItem.transform : [1, 0, 0, 1, 0, 0];
        const x = Number(tx[4] || 0);
        const yPdf = Number(tx[5] || 0);
        const width = Math.max(1, Number(rawItem.width || 0));
        const height = Math.max(6, Number(rawItem.height || Math.abs(tx[3]) || 10));
        const top = viewport.height - yPdf - height;
        const bottom = top + height;
        items.push({
          str,
          x,
          xEnd: x + width,
          xCenter: x + width / 2,
          top,
          bottom,
          width,
          height
        });
      }

      pages.push({
        pageNumber: pNum,
        width: viewport.width,
        height: viewport.height,
        items
      });
    }

    return extractRawTafRecordsFromPages(pages);
  } finally {
    try {
      if (typeof (pdf as any)?.cleanup === 'function') {
        await (pdf as any).cleanup();
      }
      if (typeof loadingTask?.destroy === 'function') {
        await loadingTask.destroy();
      }
    } catch {
      // Ignore cleanup errors on already-disposed PDF instances
    }
  }
}

// Legacy compatibility wrapper preserved so no external reference breaks
export async function extractTafPdfFromBuffer(
  data: ArrayBuffer | Uint8Array,
  participantes: DesempenhoGrupoParticipante[],
  marcadores: DesempenhoMarcador[],
  workerSrc?: string
): Promise<PdfImportSummary> {
  const raw = await extractRawTafPdfFromBuffer(data, workerSrc);
  const entries: ExtractedMarkerValue[] = [];
  const matchedUserIds = new Set<string>();
  const matchedUserNames: string[] = [];

  for (const rec of raw.records) {
    const recMasp = rec.masp.replace(/\D/g, '');
    const recNameNorm = normalizeTextForMatch(rec.policialNome);
    const matched = participantes.find(p => {
      const pMasp = String(p.usuarioMasp || '').replace(/\D/g, '');
      if (recMasp.length >= 5 && pMasp === recMasp) return true;
      return normalizeTextForMatch(p.usuarioNome) === recNameNorm;
    });
    if (!matched) continue;
    for (const r of rec.resultados) {
      const rFam = detectTestFamily(r.exercicio);
      const marker = marcadores.find(m => detectTestFamily(m.nome) === rFam);
      if (!marker) continue;
      entries.push({
        usuarioId: matched.usuarioId,
        usuarioNome: matched.usuarioNome,
        marcadorId: marker.id,
        marcadorNome: marker.nome,
        valorMarca: r.tipoValor === 'NUMERICO' ? r.valorBruto : undefined,
        tempoInput: r.tipoValor === 'TEMPO' ? r.valorBruto : undefined,
        resultadoApto:
          r.tipoValor === 'APTO_INAPTO' && (r.valorBruto === 'APTO' || r.valorBruto === 'INAPTO')
            ? r.valorBruto
            : undefined,
        rawExtracted: r.valorBruto
      });
      if (!matchedUserIds.has(matched.usuarioId)) {
        matchedUserIds.add(matched.usuarioId);
        matchedUserNames.push(matched.usuarioNome);
      }
    }
  }

  return {
    entries,
    matchedUsersCount: matchedUserIds.size,
    matchedUserNames,
    unmatchedGroupUsersCount: Math.max(0, participantes.length - matchedUserIds.size),
    recognizedColumns: raw.recognizedColumns,
    pagesScanned: raw.pagesScanned,
    totalTextItems: raw.totalTextItems
  };
}
