import {
  DesempenhoGrupoParticipante,
  DesempenhoMarcador,
  DesempenhoResultado,
  ResultadoAptoInapto
} from '../types';
import { isAptoInaptoMarker } from './desempenhoScoring';
import {
  detectTestFamily,
  formatSecondsToMMSS,
  normalizeQuotes,
  normalizeTextForMatch,
  parseNumericToken,
  parseQuotedTimeToSeconds,
  RawExerciseValueType,
  RawPdfExerciseResult,
  RawPdfOfficerRecord,
  stripHeaderSuffixes,
  TestFamily
} from './desempenhoPdfImport';

export type TafMatchStatus =
  | 'CORRESPONDENCIA_CONFIRMADA'
  | 'CORRESPONDENCIA_APROXIMADA'
  | 'NECESSITA_CONFERENCIA'
  | 'RESULTADO_ILEGIVEL'
  | 'INDICE_NAO_LOCALIZADO'
  | 'REGISTRO_JA_EXISTENTE'
  | 'SEM_DADO_PDF';

export type TafImportRowStatus =
  | 'PRONTO_IMPORTAR'
  | 'SUBSTITUICAO_AUTORIZADA'
  | 'IGNORADO_JA_EXISTE'
  | 'BLOQUEADO_CONFERENCIA'
  | 'SEM_DADO'
  | 'DESMARCADO'
  | 'SALVO';

export interface TafExistingRecordSummary {
  hasSavedRecord: boolean;
  displayValue: string;
  valorMarca?: number | null;
  tempoSegundos?: number | null;
  notaObtida?: number | null;
  aprovado?: boolean;
  ausente?: boolean;
}

export interface TafPreviewRow {
  rowId: string;
  isGroupRow: boolean;
  // Dados vindos do PDF
  pdfNome: string;
  pdfMasp: string;
  pdfPagina: number | null;
  pdfExercicio: string;
  pdfColunaOrigem: string;
  pdfValorBruto: string;
  pdfTipoValor: RawExerciseValueType | 'NONE';
  pdfOrigemPontuacaoOuReferencia: boolean;
  pdfObservacao?: string;
  // Associações no sistema (editáveis pelo usuário)
  usuarioId: string | null;
  usuarioNome: string;
  usuarioMasp: string;
  marcadorId: string | null;
  marcadorNome: string;
  // Valor normalizado que será gravado (editável pelo usuário)
  valorEditado: string;
  valorMarca?: string;
  tempoInput?: string;
  resultadoApto?: ResultadoAptoInapto;
  natacao50m?: ResultadoAptoInapto | null;
  flutuacao5m?: ResultadoAptoInapto | null;
  // Diagnóstico de correspondência
  officerMatchKind:
    | 'MASP_EXATO'
    | 'NOME_EXATO'
    | 'SIMILARIDADE'
    | 'MULTIPLOS_USUARIOS'
    | 'CONFLITO_MASP_NOME'
    | 'NAO_LOCALIZADO'
    | 'GRUPO_BASE';
  officerSimilarity: number;
  markerMatchKind: 'SEMANTICO_EXATO' | 'SEMANTICO_APROXIMADO' | 'NAO_LOCALIZADO' | 'GRUPO_BASE';
  manualOverride: boolean;
  alertReasons: string[];
  existingRecord: TafExistingRecordSummary | null;
  // Status e seleção
  matchStatus: TafMatchStatus;
  importStatus: TafImportRowStatus;
  selected: boolean;
  allowOverwrite: boolean;
  saved?: boolean;
}

export interface TafPreviewBuildResult {
  groupRows: TafPreviewRow[];
  outsideGroupRows: TafPreviewRow[];
  stats: {
    totalGroupRows: number;
    confirmados: number;
    aproximados: number;
    conferencia: number;
    ilegiveis: number;
    indiceNaoLocalizado: number;
    jaExistentes: number;
    semDadoPdf: number;
    outsideGroupOfficers: number;
  };
}

const NAME_STOP_WORDS = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS', 'E']);
const HONORIFIC_PREFIXES = new Set(['DR', 'DRA', 'DEL', 'INV', 'ESC', 'PER', 'AG', 'SUB', 'CAP', 'MAJ', 'TEN']);

function cleanNameForCompare(raw: string): string {
  const norm = normalizeTextForMatch(raw)
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return '';
  const tokens = norm.split(' ');
  while (tokens.length > 2 && HONORIFIC_PREFIXES.has(tokens[0])) {
    tokens.shift();
  }
  return tokens.join(' ');
}

function getSignificantTokens(cleanName: string): string[] {
  return cleanName
    .split(' ')
    .filter(t => t.length > 1 && !NAME_STOP_WORDS.has(t));
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function stringSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return Math.max(0, 1 - levenshteinDistance(a, b) / maxLen);
}

export function computeNameSimilarity(pdfName: string, systemName: string): number {
  const cleanA = cleanNameForCompare(pdfName);
  const cleanB = cleanNameForCompare(systemName);
  if (!cleanA || !cleanB) return 0;
  if (cleanA === cleanB) return 1;

  // Compact comparison (heals broken line wraps like "ALEXANDR E SOARES" vs "ALEXANDRE SOARES")
  const compactA = cleanA.replace(/\s+/g, '');
  const compactB = cleanB.replace(/\s+/g, '');
  if (compactA === compactB) return 0.99;
  const compactSim = stringSimilarity(compactA, compactB);

  const tokensA = getSignificantTokens(cleanA);
  const tokensB = getSignificantTokens(cleanB);
  if (tokensA.length === 0 || tokensB.length === 0) return compactSim;

  // Fuzzy token alignment (handles minor spelling differences like VLADMIR/VLADIMIR, BERNADES/BERNARDES)
  let matchedA = 0;
  for (const ta of tokensA) {
    let best = 0;
    for (const tb of tokensB) {
      if (ta === tb) {
        best = 1;
        break;
      }
      // Initial abbreviation match (e.g. "P" vs "PEREIRA")
      if (ta.length === 1 && tb.startsWith(ta)) {
        best = Math.max(best, 0.7);
      } else {
        const s = stringSimilarity(ta, tb);
        if (s >= 0.78) best = Math.max(best, s);
      }
    }
    matchedA += best;
  }

  let matchedB = 0;
  for (const tb of tokensB) {
    let best = 0;
    for (const ta of tokensA) {
      if (ta === tb) {
        best = 1;
        break;
      }
      if (tb.length === 1 && ta.startsWith(tb)) {
        best = Math.max(best, 0.7);
      } else {
        const s = stringSimilarity(ta, tb);
        if (s >= 0.78) best = Math.max(best, s);
      }
    }
    matchedB += best;
  }

  const tokenF1 =
    (2 * (matchedA / tokensA.length) * (matchedB / tokensB.length)) /
    Math.max(1e-6, matchedA / tokensA.length + matchedB / tokensB.length);

  const firstSim = stringSimilarity(tokensA[0], tokensB[0]);
  const lastSim = stringSimilarity(tokensA[tokensA.length - 1], tokensB[tokensB.length - 1]);
  const anchorBonus = firstSim >= 0.8 && lastSim >= 0.8 ? 0.04 : 0;

  return Math.min(0.99, Math.max(compactSim * 0.96, tokenF1 * 0.85 + compactSim * 0.15 + anchorBonus));
}

function normalizeMaspDigits(raw?: string | null): string {
  return String(raw || '').replace(/\D/g, '');
}

interface OfficerMatchResolution {
  participant: DesempenhoGrupoParticipante | null;
  kind: TafPreviewRow['officerMatchKind'];
  similarity: number;
  reasons: string[];
}

function resolveOfficerForGroup(
  pdfNome: string,
  pdfMasp: string,
  participantes: DesempenhoGrupoParticipante[]
): OfficerMatchResolution {
  const pdfMaspDigits = normalizeMaspDigits(pdfMasp);
  const cleanPdfName = cleanNameForCompare(pdfNome);

  // Score all participants by name similarity
  const scoredByName = participantes
    .map(p => ({
      participant: p,
      cleanName: cleanNameForCompare(p.usuarioNome),
      maspDigits: normalizeMaspDigits(p.usuarioMasp),
      sim: computeNameSimilarity(pdfNome, p.usuarioNome)
    }))
    .sort((a, b) => b.sim - a.sim);

  // Priority 1: Exact MASP match (at least 5 digits)
  if (pdfMaspDigits.length >= 5) {
    const maspMatches = scoredByName.filter(
      s => s.maspDigits.length >= 5 && s.maspDigits === pdfMaspDigits
    );
    if (maspMatches.length === 1) {
      const m = maspMatches[0];
      const topName = scoredByName[0];
      // Conflict check: MASP matches one person, but name strongly disagrees or matches someone else!
      if (cleanPdfName) {
        const anotherNameStronglyMatches =
          topName &&
          topName.participant.usuarioId !== m.participant.usuarioId &&
          topName.sim >= 0.82 &&
          m.sim < 0.65;
        const nameStronglyDisagrees = m.sim < 0.45;
        if (anotherNameStronglyMatches || nameStronglyDisagrees) {
          return {
            participant: m.participant,
            kind: 'CONFLITO_MASP_NOME',
            similarity: m.sim,
            reasons: [
              `Conflito entre MASP (${pdfMasp}) e nome no PDF ("${pdfNome}") vs cadastro ("${m.participant.usuarioNome}").`
            ]
          };
        }
      }
      return {
        participant: m.participant,
        kind: 'MASP_EXATO',
        similarity: Math.max(m.sim, 1),
        reasons: []
      };
    }
    if (maspMatches.length > 1) {
      return {
        participant: maspMatches[0].participant,
        kind: 'MULTIPLOS_USUARIOS',
        similarity: maspMatches[0].sim,
        reasons: [`Mais de um participante no grupo possui o MASP ${pdfMasp}.`]
      };
    }
  }

  // Priority 2: Exact normalized full name match
  if (cleanPdfName) {
    const exactNameMatches = scoredByName.filter(s => s.cleanName === cleanPdfName);
    if (exactNameMatches.length === 1) {
      const m = exactNameMatches[0];
      // Check MASP conflict if both have MASPs with >= 5 digits
      if (pdfMaspDigits.length >= 5 && m.maspDigits.length >= 5 && pdfMaspDigits !== m.maspDigits) {
        return {
          participant: m.participant,
          kind: 'CONFLITO_MASP_NOME',
          similarity: 1,
          reasons: [
            `Nome idêntico, mas MASP diverge: PDF (${pdfMasp}) vs Cadastro (${m.participant.usuarioMasp}).`
          ]
        };
      }
      return {
        participant: m.participant,
        kind: 'NOME_EXATO',
        similarity: 1,
        reasons: []
      };
    }
    if (exactNameMatches.length > 1) {
      return {
        participant: exactNameMatches[0].participant,
        kind: 'MULTIPLOS_USUARIOS',
        similarity: 1,
        reasons: [`Existem ${exactNameMatches.length} participantes com nome idêntico a "${pdfNome}".`]
      };
    }
  }

  // Priority 3: Fuzzy textual similarity
  const top = scoredByName[0];
  const second = scoredByName[1];
  if (top && top.sim >= 0.58) {
    // Check MASP conflict if both have MASPs
    if (pdfMaspDigits.length >= 5 && top.maspDigits.length >= 5 && pdfMaspDigits !== top.maspDigits) {
      if (top.sim >= 0.72) {
        return {
          participant: top.participant,
          kind: 'CONFLITO_MASP_NOME',
          similarity: top.sim,
          reasons: [
            `Nome semelhante a "${top.participant.usuarioNome}", mas o MASP diverge: PDF (${pdfMasp}) vs Cadastro (${top.participant.usuarioMasp}).`
          ]
        };
      }
      // Likely a different officer outside the group who happens to share a surname
      return { participant: null, kind: 'NAO_LOCALIZADO', similarity: top.sim, reasons: [] };
    }

    // Multiple ambiguous similar candidates
    if (second && second.sim >= 0.62 && top.sim - second.sim < 0.12) {
      return {
        participant: top.participant,
        kind: 'MULTIPLOS_USUARIOS',
        similarity: top.sim,
        reasons: [
          `Múltiplos policiais com nomes semelhantes no grupo: "${top.participant.usuarioNome}" e "${second.participant.usuarioNome}".`
        ]
      };
    }

    if (top.sim >= 0.84) {
      return {
        participant: top.participant,
        kind: 'SIMILARIDADE',
        similarity: top.sim,
        reasons: [
          `Correspondência textual aproximada (${Math.round(top.sim * 100)}%) entre "${pdfNome}" e "${top.participant.usuarioNome}".`
        ]
      };
    }

    if (top.sim >= 0.72) {
      return {
        participant: top.participant,
        kind: 'MULTIPLOS_USUARIOS',
        similarity: top.sim,
        reasons: [
          `Similaridade moderada (${Math.round(top.sim * 100)}%) com "${top.participant.usuarioNome}" — confirme manualmente antes de importar.`
        ]
      };
    }
  }

  return {
    participant: null,
    kind: 'NAO_LOCALIZADO',
    similarity: top?.sim || 0,
    reasons: []
  };
}

interface MarkerMatchResolution {
  marker: DesempenhoMarcador | null;
  kind: TafPreviewRow['markerMatchKind'];
  natacaoRole?: '50M' | 'FLUTUACAO' | 'COMBINADO';
}

export function resolveMarkerSemantically(
  exercicio: string,
  colunaOrigem: string,
  groupMarcadores: DesempenhoMarcador[]
): MarkerMatchResolution {
  const combinedSource = `${exercicio} ${colunaOrigem}`.trim();
  const pdfFamily = detectTestFamily(exercicio) || detectTestFamily(combinedSource);
  const pdfBase = stripHeaderSuffixes(normalizeTextForMatch(exercicio));

  // Precompute families for group markers
  const markerMeta = groupMarcadores.map(m => {
    const norm = normalizeTextForMatch(m.nome);
    const base = stripHeaderSuffixes(norm);
    const family = detectTestFamily(m.nome);
    return { marker: m, norm, base, family };
  });

  if (pdfFamily === 'NATACAO_50M') {
    // 1. Prefer dedicated Natação (50m) marker
    const dedicated = markerMeta.find(
      mm => mm.family === 'NATACAO_50M' || (mm.norm.includes('NATACAO') && !mm.norm.includes('FLUTUACAO'))
    );
    if (dedicated) return { marker: dedicated.marker, kind: 'SEMANTICO_EXATO', natacaoRole: '50M' };
    // 2. Fallback to combined Natação + Flutuação marker
    const combined = markerMeta.find(mm => mm.family === 'NATACAO' || mm.norm.includes('NATACAO'));
    if (combined) return { marker: combined.marker, kind: 'SEMANTICO_EXATO', natacaoRole: 'COMBINADO' };
    return { marker: null, kind: 'NAO_LOCALIZADO' };
  }

  if (pdfFamily === 'FLUTUACAO_5M') {
    // 1. Prefer dedicated Flutuação marker
    const dedicated = markerMeta.find(
      mm => mm.family === 'FLUTUACAO_5M' || (mm.norm.includes('FLUTUACAO') && !mm.norm.includes('NATACAO'))
    );
    if (dedicated) return { marker: dedicated.marker, kind: 'SEMANTICO_EXATO', natacaoRole: 'FLUTUACAO' };
    // 2. Fallback to combined Natação + Flutuação marker
    const combined = markerMeta.find(mm => mm.family === 'NATACAO' || mm.norm.includes('NATACAO'));
    if (combined) return { marker: combined.marker, kind: 'SEMANTICO_EXATO', natacaoRole: 'COMBINADO' };
    return { marker: null, kind: 'NAO_LOCALIZADO' };
  }

  if (pdfFamily === 'NATACAO') {
    const combined = markerMeta.find(
      mm => mm.family === 'NATACAO' || mm.family === 'NATACAO_50M' || mm.norm.includes('NATACAO')
    );
    if (combined) return { marker: combined.marker, kind: 'SEMANTICO_EXATO', natacaoRole: 'COMBINADO' };
    return { marker: null, kind: 'NAO_LOCALIZADO' };
  }

  if (pdfFamily === 'COOPER') {
    const exactCooper = markerMeta.find(mm => mm.family === 'COOPER' || mm.norm.includes('COOPER'));
    if (exactCooper) return { marker: exactCooper.marker, kind: 'SEMANTICO_EXATO' };
    // Only match a generic Corrida marker if it measures distance (NOT 5km time!)
    const distCorrida = markerMeta.find(
      mm =>
        mm.norm.includes('CORRIDA') &&
        !mm.norm.includes('5 KM') &&
        !mm.norm.includes('5KM') &&
        (mm.marker.tipoMarca === 'Distância' ||
          normalizeTextForMatch(mm.marker.unidadeMedida || '').includes('METRO'))
    );
    if (distCorrida) return { marker: distCorrida.marker, kind: 'SEMANTICO_APROXIMADO' };
    return { marker: null, kind: 'NAO_LOCALIZADO' };
  }

  if (pdfFamily === 'CORRIDA_5KM') {
    const exactCorrida = markerMeta.find(
      mm => mm.family === 'CORRIDA_5KM' || /\b5\s*KM\b/.test(mm.norm)
    );
    if (exactCorrida) return { marker: exactCorrida.marker, kind: 'SEMANTICO_EXATO' };
    const timeCorrida = markerMeta.find(
      mm =>
        mm.norm.includes('CORRIDA') &&
        !mm.norm.includes('COOPER') &&
        (mm.marker.usaTempo || mm.marker.fatorDistribuicao === 'TEMPO')
    );
    if (timeCorrida) return { marker: timeCorrida.marker, kind: 'SEMANTICO_APROXIMADO' };
    return { marker: null, kind: 'NAO_LOCALIZADO' };
  }

  if (pdfFamily && pdfFamily !== 'GENERIC') {
    const exactFamily = markerMeta.find(mm => mm.family === pdfFamily);
    if (exactFamily) return { marker: exactFamily.marker, kind: 'SEMANTICO_EXATO' };
  }

  // Exact stripped base name match (ignores - CORE, - CAT, (20 REP - 60''))
  if (pdfBase.length >= 4) {
    const exactBase = markerMeta.find(
      mm =>
        mm.base.length >= 4 &&
        (mm.base === pdfBase || mm.base.includes(pdfBase) || pdfBase.includes(mm.base))
    );
    if (exactBase) return { marker: exactBase.marker, kind: 'SEMANTICO_EXATO' };

    // Semantic string similarity on stripped exercise names (strict >= 0.78 threshold, never guesses blindly)
    let bestMarker: DesempenhoMarcador | null = null;
    let bestSim = 0;
    for (const mm of markerMeta) {
      if (mm.base.length < 4) continue;
      // Never cross-match two known different families!
      if (pdfFamily && mm.family && pdfFamily !== mm.family) continue;
      const sim = stringSimilarity(pdfBase, mm.base);
      if (sim > bestSim) {
        bestSim = sim;
        bestMarker = mm.marker;
      }
    }
    if (bestMarker && bestSim >= 0.78) {
      return { marker: bestMarker, kind: 'SEMANTICO_APROXIMADO' };
    }
  }

  return { marker: null, kind: 'NAO_LOCALIZADO' };
}

function summarizeExistingResult(
  existing: DesempenhoResultado | undefined,
  marker: DesempenhoMarcador
): TafExistingRecordSummary | null {
  if (!existing) return null;
  if (existing.ausente) {
    return {
      hasSavedRecord: true,
      displayValue: 'Ausente',
      ausente: true
    };
  }
  const hasAny =
    existing.valorMarca != null ||
    existing.tempoSegundos != null ||
    existing.notaObtida != null;
  if (!hasAny) return null;

  const parts: string[] = [];
  if (isAptoInaptoMarker(marker)) {
    parts.push(existing.aprovado ? 'APTO' : 'INAPTO');
  } else {
    if (existing.valorMarca != null) {
      parts.push(
        marker.unidadeMedida
          ? `${existing.valorMarca} ${marker.unidadeMedida}`
          : String(existing.valorMarca)
      );
    }
    if (existing.tempoSegundos != null) {
      parts.push(formatSecondsToMMSS(existing.tempoSegundos));
    }
    if (parts.length === 0 && existing.notaObtida != null) {
      parts.push(`Nota ${existing.notaObtida}`);
    }
  }

  return {
    hasSavedRecord: true,
    displayValue: parts.join(' • '),
    valorMarca: existing.valorMarca,
    tempoSegundos: existing.tempoSegundos,
    notaObtida: existing.notaObtida,
    aprovado: existing.aprovado,
    ausente: existing.ausente
  };
}

export function parseEditedResultValue(
  rawInput: string,
  marker: DesempenhoMarcador | null,
  hintType?: RawExerciseValueType | 'NONE'
): {
  valid: boolean;
  valorMarca?: string;
  tempoInput?: string;
  resultadoApto?: ResultadoAptoInapto;
  displayNormalized: string;
  reason?: string;
} {
  const clean = normalizeQuotes(String(rawInput || '')).trim();
  if (!clean) {
    return { valid: false, displayNormalized: '', reason: 'Valor vazio.' };
  }
  if (/^x$/i.test(clean)) {
    return {
      valid: false,
      displayNormalized: clean,
      reason: 'Marcação "X" não é um valor numérico individual.'
    };
  }

  const upper = normalizeTextForMatch(clean);
  if (upper === 'APTO' || upper === 'INAPTO') {
    return {
      valid: true,
      resultadoApto: upper as ResultadoAptoInapto,
      displayNormalized: upper
    };
  }

  const markerIsApto = marker ? isAptoInaptoMarker(marker) : false;
  if (markerIsApto && hintType === 'APTO_INAPTO') {
    return {
      valid: false,
      displayNormalized: clean,
      reason: 'Informe APTO ou INAPTO para este índice.'
    };
  }

  // Time format (e.g. 25'43'', 30'', 25:43, 00:30)
  if (clean.includes("'") || clean.includes('"') || clean.includes(':')) {
    const secs = parseQuotedTimeToSeconds(clean);
    if (secs !== null) {
      const mmss = formatSecondsToMMSS(secs);
      return {
        valid: true,
        tempoInput: mmss,
        displayNormalized: mmss
      };
    }
    return {
      valid: false,
      displayNormalized: clean,
      reason: `Formato de tempo ilegível: "${clean}". Use mm:ss (ex.: 25:43).`
    };
  }

  const isCooperOrDistance =
    marker?.tipoMarca === 'Distância' ||
    (marker ? detectTestFamily(marker.nome) === 'COOPER' : false);
  const num = parseNumericToken(clean, isCooperOrDistance || true);
  if (num !== null) {
    return {
      valid: true,
      valorMarca: num,
      displayNormalized: num
    };
  }

  return {
    valid: false,
    displayNormalized: clean,
    reason: `Valor ilegível: "${clean}".`
  };
}

export function recomputePreviewRowState(
  row: TafPreviewRow,
  participantes: DesempenhoGrupoParticipante[],
  groupMarcadores: DesempenhoMarcador[],
  existingResultados: DesempenhoResultado[]
): TafPreviewRow {
  const next = { ...row };
  const participant = next.usuarioId
    ? participantes.find(p => p.usuarioId === next.usuarioId) || null
    : null;
  const marker = next.marcadorId
    ? groupMarcadores.find(m => m.id === next.marcadorId) || null
    : null;

  next.usuarioNome = participant?.usuarioNome || '';
  next.usuarioMasp = participant?.usuarioMasp || '';
  next.marcadorNome = marker?.nome || '';

  const existing =
    participant && marker
      ? existingResultados.find(
          r => r.usuarioId === participant.usuarioId && r.marcadorId === marker.id
        )
      : undefined;
  next.existingRecord = marker ? summarizeExistingResult(existing, marker) : null;

  const isEmptyNoPdf =
    next.pdfTipoValor === 'NONE' && !next.valorEditado.trim();

  if (isEmptyNoPdf) {
    next.matchStatus = 'SEM_DADO_PDF';
    next.importStatus = 'SEM_DADO';
    next.selected = false;
    next.valorMarca = undefined;
    next.tempoInput = undefined;
    next.resultadoApto = undefined;
    return next;
  }

  const parsed = parseEditedResultValue(next.valorEditado, marker, next.pdfTipoValor);
  next.valorMarca = parsed.valorMarca;
  next.tempoInput = parsed.tempoInput;
  next.resultadoApto = parsed.resultadoApto;

  // Determine matchStatus with strict safety rules
  if (next.pdfOrigemPontuacaoOuReferencia && !next.manualOverride) {
    next.matchStatus = 'NECESSITA_CONFERENCIA';
  } else if (!participant) {
    next.matchStatus = 'NECESSITA_CONFERENCIA';
  } else if (
    !next.manualOverride &&
    (next.officerMatchKind === 'CONFLITO_MASP_NOME' ||
      next.officerMatchKind === 'MULTIPLOS_USUARIOS')
  ) {
    next.matchStatus = 'NECESSITA_CONFERENCIA';
  } else if (!marker) {
    next.matchStatus = 'INDICE_NAO_LOCALIZADO';
  } else if (!parsed.valid || (next.pdfTipoValor === 'ILEGIVEL' && !next.manualOverride)) {
    next.matchStatus = 'RESULTADO_ILEGIVEL';
  } else if (next.existingRecord?.hasSavedRecord) {
    next.matchStatus = 'REGISTRO_JA_EXISTENTE';
  } else if (
    !next.manualOverride &&
    (next.officerMatchKind === 'SIMILARIDADE' || next.markerMatchKind === 'SEMANTICO_APROXIMADO')
  ) {
    next.matchStatus = 'CORRESPONDENCIA_APROXIMADA';
  } else {
    next.matchStatus = 'CORRESPONDENCIA_CONFIRMADA';
  }

  // Determine importStatus
  if (next.saved) {
    next.importStatus = 'SALVO';
  } else if (
    next.matchStatus === 'NECESSITA_CONFERENCIA' ||
    next.matchStatus === 'RESULTADO_ILEGIVEL' ||
    next.matchStatus === 'INDICE_NAO_LOCALIZADO'
  ) {
    next.selected = false;
    next.importStatus = 'BLOQUEADO_CONFERENCIA';
  } else if (next.matchStatus === 'REGISTRO_JA_EXISTENTE') {
    if (next.allowOverwrite && next.selected) {
      next.importStatus = 'SUBSTITUICAO_AUTORIZADA';
    } else {
      next.selected = false;
      next.importStatus = 'IGNORADO_JA_EXISTE';
    }
  } else if (next.selected) {
    next.importStatus = 'PRONTO_IMPORTAR';
  } else {
    next.importStatus = 'DESMARCADO';
  }

  return next;
}

export function buildTafImportPreview(
  rawRecords: RawPdfOfficerRecord[],
  participantes: DesempenhoGrupoParticipante[],
  groupMarcadores: DesempenhoMarcador[],
  existingResultados: DesempenhoResultado[]
): TafPreviewBuildResult {
  const groupRows: TafPreviewRow[] = [];
  const outsideGroupRows: TafPreviewRow[] = [];
  const outsideOfficerKeys = new Set<string>();
  const coveredGroupCells = new Map<string, TafPreviewRow>();
  let seq = 1;

  for (const rec of rawRecords) {
    const officerRes = resolveOfficerForGroup(rec.policialNome, rec.masp, participantes);

    if (!officerRes.participant) {
      outsideOfficerKeys.add(`${normalizeTextForMatch(rec.policialNome)}|${normalizeMaspDigits(rec.masp)}`);
      for (const ex of rec.resultados) {
        const markerRes = resolveMarkerSemantically(ex.exercicio, ex.colunaOrigem, groupMarcadores);
        const parsed = parseEditedResultValue(ex.valorBruto, markerRes.marker, ex.tipoValor);
        outsideGroupRows.push({
          rowId: `out_${seq++}`,
          isGroupRow: false,
          pdfNome: rec.policialNome || '—',
          pdfMasp: rec.masp || '',
          pdfPagina: rec.pagina || null,
          pdfExercicio: ex.exercicio,
          pdfColunaOrigem: ex.colunaOrigem || ex.exercicio,
          pdfValorBruto: ex.valorBruto,
          pdfTipoValor: ex.tipoValor,
          pdfOrigemPontuacaoOuReferencia: Boolean(ex.origemPontuacaoOuReferencia),
          pdfObservacao: ex.observacao,
          usuarioId: null,
          usuarioNome: '',
          usuarioMasp: '',
          marcadorId: markerRes.marker?.id || null,
          marcadorNome: markerRes.marker?.nome || '',
          valorEditado: parsed.valid ? parsed.displayNormalized : ex.valorBruto,
          valorMarca: parsed.valorMarca,
          tempoInput: parsed.tempoInput,
          resultadoApto: parsed.resultadoApto,
          officerMatchKind: 'NAO_LOCALIZADO',
          officerSimilarity: officerRes.similarity,
          markerMatchKind: markerRes.kind,
          manualOverride: false,
          alertReasons: ['Policial encontrado no PDF, mas não faz parte dos participantes deste grupo.'],
          existingRecord: null,
          matchStatus: 'NECESSITA_CONFERENCIA',
          importStatus: 'BLOQUEADO_CONFERENCIA',
          selected: false,
          allowOverwrite: false
        });
      }
      continue;
    }

    // Group any combined Natação 50m + Flutuação 5m exercises if the group uses a single combined Natação marker
    const pendingCombinedNatacao = new Map<
      string,
      {
        marker: DesempenhoMarcador;
        res50?: ResultadoAptoInapto;
        resFlut?: ResultadoAptoInapto;
        exList: RawPdfExerciseResult[];
      }
    >();

    for (const ex of rec.resultados) {
      if (ex.tipoValor === 'VAZIO' && !ex.valorBruto.trim()) continue;

      const markerRes = resolveMarkerSemantically(ex.exercicio, ex.colunaOrigem, groupMarcadores);

      // Handle combined Natação marker merging (50m + Flutuação 5' in one marker)
      if (markerRes.marker && markerRes.natacaoRole === 'COMBINADO') {
        const cur = pendingCombinedNatacao.get(markerRes.marker.id) || {
          marker: markerRes.marker,
          exList: []
        };
        const exFam = detectTestFamily(ex.exercicio);
        const valUp = normalizeTextForMatch(ex.valorBruto);
        const aptoVal: ResultadoAptoInapto | undefined =
          valUp === 'APTO' || valUp === 'INAPTO' ? (valUp as ResultadoAptoInapto) : undefined;
        if (exFam === 'NATACAO_50M' && aptoVal) cur.res50 = aptoVal;
        else if (exFam === 'FLUTUACAO_5M' && aptoVal) cur.resFlut = aptoVal;
        cur.exList.push(ex);
        pendingCombinedNatacao.set(markerRes.marker.id, cur);
        continue;
      }

      const reasons: string[] = [...officerRes.reasons];
      if (ex.origemPontuacaoOuReferencia) {
        reasons.push('Valor sinalizado como possível pontuação/referência da tabela.');
      }
      if (ex.tipoValor === 'ILEGIVEL') {
        reasons.push(ex.observacao || 'Resultado ilegível no PDF.');
      }
      if (!markerRes.marker) {
        reasons.push(`Nenhum índice compatível no grupo para "${ex.exercicio}".`);
      }

      const parsed = parseEditedResultValue(ex.valorBruto, markerRes.marker, ex.tipoValor);
      if (!parsed.valid && parsed.reason) {
        reasons.push(parsed.reason);
      }

      const cellKey = markerRes.marker
        ? `${officerRes.participant.usuarioId}__${markerRes.marker.id}`
        : null;

      // Avoid duplicating identical (participant, marker) rows if PDF repeated the same officer
      if (cellKey && coveredGroupCells.has(cellKey)) {
        const prevRow = coveredGroupCells.get(cellKey)!;
        if (prevRow.valorEditado !== (parsed.valid ? parsed.displayNormalized : ex.valorBruto)) {
          prevRow.alertReasons.push(
            `Valor duplicado no PDF (pág. ${rec.pagina}): "${ex.valorBruto}" — confira qual é o correto.`
          );
          prevRow.matchStatus = 'NECESSITA_CONFERENCIA';
          prevRow.importStatus = 'BLOQUEADO_CONFERENCIA';
          prevRow.selected = false;
        }
        continue;
      }

      const baseRow: TafPreviewRow = {
        rowId: `grp_${seq++}`,
        isGroupRow: true,
        pdfNome: rec.policialNome || '—',
        pdfMasp: rec.masp || '',
        pdfPagina: rec.pagina || null,
        pdfExercicio: ex.exercicio,
        pdfColunaOrigem: ex.colunaOrigem || ex.exercicio,
        pdfValorBruto: ex.valorBruto,
        pdfTipoValor: ex.tipoValor,
        pdfOrigemPontuacaoOuReferencia: Boolean(ex.origemPontuacaoOuReferencia),
        pdfObservacao: ex.observacao,
        usuarioId: officerRes.participant.usuarioId,
        usuarioNome: officerRes.participant.usuarioNome,
        usuarioMasp: officerRes.participant.usuarioMasp || '',
        marcadorId: markerRes.marker?.id || null,
        marcadorNome: markerRes.marker?.nome || '',
        valorEditado: parsed.valid ? parsed.displayNormalized : ex.valorBruto,
        valorMarca: parsed.valorMarca,
        tempoInput: parsed.tempoInput,
        resultadoApto: parsed.resultadoApto,
        officerMatchKind: officerRes.kind,
        officerSimilarity: officerRes.similarity,
        markerMatchKind: markerRes.kind,
        manualOverride: false,
        alertReasons: reasons,
        existingRecord: null,
        matchStatus: 'CORRESPONDENCIA_CONFIRMADA',
        importStatus: 'PRONTO_IMPORTAR',
        selected: true,
        allowOverwrite: false
      };

      const computed = recomputePreviewRowState(
        baseRow,
        participantes,
        groupMarcadores,
        existingResultados
      );
      // Auto-select confirmed matches only; approximate matches require quick visual review (still selectable with 1 click or auto-selected? Keep confirmed checked, approximate unchecked OR clearly checked? Let's keep confirmed checked and approximate checked ONLY if high similarity >= 0.88 without conflicts, else unchecked for safety)
      if (computed.matchStatus === 'CORRESPONDENCIA_APROXIMADA') {
        computed.selected = computed.officerSimilarity >= 0.9 && computed.markerMatchKind === 'SEMANTICO_EXATO';
        computed.importStatus = computed.selected ? 'PRONTO_IMPORTAR' : 'DESMARCADO';
      }

      groupRows.push(computed);
      if (cellKey) coveredGroupCells.set(cellKey, computed);
    }

    // Flush any combined Natação rows
    for (const [mId, nat] of pendingCombinedNatacao.entries()) {
      const combinedApto: ResultadoAptoInapto =
        nat.res50 === 'INAPTO' || nat.resFlut === 'INAPTO' ? 'INAPTO' : 'APTO';
      const parts: string[] = [];
      if (nat.res50) parts.push(`50m: ${nat.res50}`);
      if (nat.resFlut) parts.push(`Flutuação: ${nat.resFlut}`);
      const cellKey = `${officerRes.participant.usuarioId}__${mId}`;
      if (coveredGroupCells.has(cellKey)) continue;

      const baseRow: TafPreviewRow = {
        rowId: `grp_${seq++}`,
        isGroupRow: true,
        pdfNome: rec.policialNome || '—',
        pdfMasp: rec.masp || '',
        pdfPagina: rec.pagina || null,
        pdfExercicio: nat.exList.map(e => e.exercicio).join(' + '),
        pdfColunaOrigem: nat.exList[0]?.colunaOrigem || 'TESTE DE NATAÇÃO',
        pdfValorBruto: parts.join(' • ') || combinedApto,
        pdfTipoValor: 'APTO_INAPTO',
        pdfOrigemPontuacaoOuReferencia: false,
        usuarioId: officerRes.participant.usuarioId,
        usuarioNome: officerRes.participant.usuarioNome,
        usuarioMasp: officerRes.participant.usuarioMasp || '',
        marcadorId: nat.marker.id,
        marcadorNome: nat.marker.nome,
        valorEditado: combinedApto,
        resultadoApto: combinedApto,
        natacao50m: nat.res50 ?? null,
        flutuacao5m: nat.resFlut ?? null,
        officerMatchKind: officerRes.kind,
        officerSimilarity: officerRes.similarity,
        markerMatchKind: 'SEMANTICO_EXATO',
        manualOverride: false,
        alertReasons: [...officerRes.reasons],
        existingRecord: null,
        matchStatus: 'CORRESPONDENCIA_CONFIRMADA',
        importStatus: 'PRONTO_IMPORTAR',
        selected: true,
        allowOverwrite: false
      };
      const computed = recomputePreviewRowState(
        baseRow,
        participantes,
        groupMarcadores,
        existingResultados
      );
      groupRows.push(computed);
      coveredGroupCells.set(cellKey, computed);
    }
  }

  // FULL GROUP COVERAGE: Ensure EVERY (participant, groupMarker) pair appears in the preview,
  // even if the PDF had NO result for that index!
  for (const p of participantes) {
    // Check if this participant was seen anywhere in the PDF to display their PDF name/MASP context
    const seenRowForUser = groupRows.find(r => r.usuarioId === p.usuarioId && r.pdfPagina !== null);
    for (const m of groupMarcadores) {
      const cellKey = `${p.usuarioId}__${m.id}`;
      if (coveredGroupCells.has(cellKey)) continue;

      const existing = existingResultados.find(
        r => r.usuarioId === p.usuarioId && r.marcadorId === m.id
      );
      const existingSummary = summarizeExistingResult(existing, m);

      const missingRow: TafPreviewRow = {
        rowId: `grp_${seq++}`,
        isGroupRow: true,
        pdfNome: seenRowForUser ? seenRowForUser.pdfNome : 'Não encontrado no PDF',
        pdfMasp: seenRowForUser ? seenRowForUser.pdfMasp : '',
        pdfPagina: seenRowForUser ? seenRowForUser.pdfPagina : null,
        pdfExercicio: '— (Sem resultado no PDF)',
        pdfColunaOrigem: '',
        pdfValorBruto: '',
        pdfTipoValor: 'NONE',
        pdfOrigemPontuacaoOuReferencia: false,
        usuarioId: p.usuarioId,
        usuarioNome: p.usuarioNome,
        usuarioMasp: p.usuarioMasp || '',
        marcadorId: m.id,
        marcadorNome: m.nome,
        valorEditado: '',
        officerMatchKind: 'GRUPO_BASE',
        officerSimilarity: 1,
        markerMatchKind: 'GRUPO_BASE',
        manualOverride: false,
        alertReasons: seenRowForUser
          ? [`O índice "${m.nome}" não teve resultado preenchido no PDF para este policial.`]
          : ['Policial do grupo não foi localizado no PDF enviado.'],
        existingRecord: existingSummary,
        matchStatus: 'SEM_DADO_PDF',
        importStatus: 'SEM_DADO',
        selected: false,
        allowOverwrite: false
      };
      groupRows.push(missingRow);
      coveredGroupCells.set(cellKey, missingRow);
    }
  }

  // Order groupRows cleanly: participant order in group, then marker order in group (unmatched-marker rows at end of that participant)
  const participantOrder = new Map(participantes.map((p, idx) => [p.usuarioId, idx]));
  const markerOrder = new Map(groupMarcadores.map((m, idx) => [m.id, idx]));

  groupRows.sort((a, b) => {
    const pa = a.usuarioId != null ? (participantOrder.get(a.usuarioId) ?? 9999) : 9999;
    const pb = b.usuarioId != null ? (participantOrder.get(b.usuarioId) ?? 9999) : 9999;
    if (pa !== pb) return pa - pb;
    const ma = a.marcadorId != null ? (markerOrder.get(a.marcadorId) ?? 9999) : 9998;
    const mb = b.marcadorId != null ? (markerOrder.get(b.marcadorId) ?? 9999) : 9998;
    return ma - mb;
  });

  const stats = {
    totalGroupRows: groupRows.length,
    confirmados: groupRows.filter(r => r.matchStatus === 'CORRESPONDENCIA_CONFIRMADA').length,
    aproximados: groupRows.filter(r => r.matchStatus === 'CORRESPONDENCIA_APROXIMADA').length,
    conferencia: groupRows.filter(r => r.matchStatus === 'NECESSITA_CONFERENCIA').length,
    ilegiveis: groupRows.filter(r => r.matchStatus === 'RESULTADO_ILEGIVEL').length,
    indiceNaoLocalizado: groupRows.filter(r => r.matchStatus === 'INDICE_NAO_LOCALIZADO').length,
    jaExistentes: groupRows.filter(r => r.matchStatus === 'REGISTRO_JA_EXISTENTE').length,
    semDadoPdf: groupRows.filter(r => r.matchStatus === 'SEM_DADO_PDF').length,
    outsideGroupOfficers: outsideOfficerKeys.size
  };

  return { groupRows, outsideGroupRows, stats };
}
