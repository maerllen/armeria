import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  EquipeUnidade,
  RelatorioPlantaoChefeMotivo,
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
  warnings: string[];
  fileName: string;
}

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

  // "19 de dezembro de 2026"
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

    // 1. Direct normalized inclusion
    if (norm.includes(tNorm)) {
      matched.push(topic);
      continue;
    }

    // 2. Significant token match (all meaningful words >= 4 chars present)
    const stopWords = new Set(['para', 'com', 'sem', 'dos', 'das', 'nos', 'nas', 'por', 'uma', 'uns', 'pelo', 'pela', 'sobre']);
    const tokens = tNorm
      .split(/[^a-z0-9]+/)
      .filter((tok) => tok.length >= 4 && !stopWords.has(tok));
    if (tokens.length >= 2 && tokens.every((tok) => norm.includes(tok))) {
      matched.push(topic);
      continue;
    }

    // 3. Domain synonyms
    const syn = TOPIC_SYNONYMS.find((s) => tNorm.includes(s.targetNormSubstr));
    if (syn && syn.keywords.some((kw) => norm.includes(kw))) {
      matched.push(topic);
    }
  }

  return Array.from(new Set(matched));
}

function buildPerTopicSinopsesIfDetected(
  text: string,
  matchedTopics: string[]
): {
  sinopseModo: RelatorioPlantaoSinopseModo;
  sinopseGeral: string;
  sinopsesPorTopico: Record<string, string>;
} {
  const lines = text.split(/\r?\n/);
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

  // Only switch to POR_TOPICO if at least 2 distinct matched topics appear as structured headings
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
      const combined = bodyLines.join('\n').trim();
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

  // Otherwise extract Sinopse section if labeled, or clean full text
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
    sinopseGeral = body;
  } else {
    sinopseGeral = text.trim();
  }

  return {
    sinopseModo: 'UNICA',
    sinopseGeral: sinopseGeral.slice(0, 20000),
    sinopsesPorTopico: {}
  };
}

function splitMultiShiftText(rawText: string): string[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  // Look for repeated shift block markers
  const lines = cleaned.split('\n');
  const splitIndices: number[] = [];

  const headerRegex =
    /^(?:comunicacao\s+pcmg|relatorio\s+de\s+plantao|plantao\s+(?:do\s+dia|dia|de)|data\s*(?:do\s+plantao)?\s*[:\-]\s*\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}|={4,}|-{6,})/i;

  for (let i = 0; i < lines.length; i++) {
    const norm = normalizeStr(lines[i]);
    if (!norm) continue;
    if (headerRegex.test(norm)) {
      // Avoid splitting two adjacent header lines (e.g. "Comunicação PCMG..." followed immediately by "DATA: 19/12/2026")
      const prevIdx = splitIndices[splitIndices.length - 1];
      if (prevIdx !== undefined && i - prevIdx <= 3) {
        continue;
      }
      // Verify the upcoming slice actually has some substance or date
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
    blockText,
    sourceLabel,
    index,
    unitEquipes,
    unitUsers,
    allUsers,
    unitViaturas,
    availableTopics,
    existingReports,
    extraWarnings = [],
    explicitFields
  } = params;

  const avisos: RelatorioPlantaoImportWarning[] = [];
  for (const w of extraWarnings) {
    avisos.push({ campo: 'Documento', nivel: 'AVISO', mensagem: w });
  }

  // 1. Date
  const dateSource = explicitFields?.dataPlantao || blockText;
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

  // Try explicit "Equipe: X" label first
  const explicitTeamLabelMatch = (explicitFields?.equipe || blockText).match(
    /(?:equipe(?:\s+de\s+plant[aã]o)?|plant[aã]o\s+da\s+equipe)\s*[:\-]\s*([^\n,;]{2,80})/i
  );
  const extractedTeamHint = explicitFields?.equipe?.trim() || explicitTeamLabelMatch?.[1]?.trim() || '';

  // Match against registered unit teams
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

  // 4. Officers / Integrantes matching
  const allUsersMap = new Map<string, User>();
  for (const u of allUsers) allUsersMap.set(u.id, u);
  for (const u of unitUsers) allUsersMap.set(u.id, u);

  const memberSearchRaw = explicitFields?.integrantes || blockText;
  const memberSearchNorm = normalizeStr(memberSearchRaw);
  const blockLines = memberSearchRaw.split(/\r?\n/);

  // Detect MASP numbers in text (6 to 8 digits, optionally with hyphen or dots)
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
    // Check first + last name combination if both >= 3 chars
    const parts = uNameNorm.split(' ').filter((p) => p.length >= 3);
    if (parts.length >= 2) {
      const firstLast = `${parts[0]} ${parts[parts.length - 1]}`;
      if (memberSearchNorm.includes(firstLast)) {
        mentionedUsers.set(u.id, u);
      }
    }
  }

  // Flag unmatched MASPs (probable officer not linked or typo)
  for (const digits of maspTokensFound) {
    if (!matchedMasps.has(digits)) {
      // Check if it looks like a date/REDS/year rather than MASP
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

    // Add extra mentioned officers not in the base team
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

  // 5. Viaturas matching
  const vtrSource = explicitFields?.viaturas || blockText;
  const vtrLines = vtrSource.split(/\r?\n/);
  const foundPlatesInText = new Set<string>();
  const plateRegex = /\b([A-Z]{3}[-\s]?\d[A-Z0-9]\d{2})\b/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = plateRegex.exec(vtrSource)) !== null) {
    foundPlatesInText.add(pMatch[1].replace(/[-\s]/g, '').toUpperCase());
  }

  const matchedPlates = new Set<string>();
  const viaturas: RelatorioPlantaoViaturaItem[] = unitViaturas.map((v) => {
    const plateClean = String(v.placa || '').replace(/[-\s]/g, '').toUpperCase();
    const descLabel = (v.descricao || '').trim() || v.placa;
    const descNorm = normalizeStr(descLabel);

    const matchedLine = vtrLines.find((l) => {
      const lPlate = l.replace(/[-\s]/g, '').toUpperCase();
      if (plateClean && lPlate.includes(plateClean)) return true;
      if (descNorm.length >= 4 && normalizeStr(l).includes(descNorm)) {
        return true;
      }
      return false;
    });

    if (plateClean && foundPlatesInText.has(plateClean)) {
      matchedPlates.add(plateClean);
    }

    let teveAlteracao = false;
    let alteracaoDescricao = '';
    if (matchedLine) {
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
        // Mentioned with extra text that didn't explicitly say "sem alterações" -> flag for review
        avisos.push({
          campo: `Viatura ${v.placa}`,
          nivel: 'AVISO',
          mensagem: `A viatura ${v.placa} foi citada no texto ("${matchedLine.trim().slice(0, 90)}"). Confirme se houve alteração ou se está sem alterações.`
        });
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
      // Ignore common acronyms like "PCMG" / "REDS" if somehow matched (regex requires digits so safe)
      avisos.push({
        campo: 'Viaturas',
        nivel: 'AVISO',
        mensagem: `A placa "${plate}" mencionada no documento não pertence às viaturas cadastradas desta unidade (pode ser veículo de ocorrência ou placa não cadastrada).`
      });
    }
  }

  // 6. Topics matching
  const topicSource = [explicitFields?.topicos, explicitFields?.sinopse, blockText].filter(Boolean).join('\n');
  const topicos = matchTopicsInText(topicSource, availableTopics);
  if (topicos.length === 0) {
    avisos.push({
      campo: 'Tópicos',
      nivel: 'AVISO',
      mensagem:
        'Nenhum tópico de atendimento foi identificado automaticamente. Selecione os tópicos correspondentes, se aplicável.'
    });
  }

  // 7. Synopsis
  const sinopseSource = explicitFields?.sinopse || blockText;
  const { sinopseModo, sinopseGeral, sinopsesPorTopico } = buildPerTopicSinopsesIfDetected(
    sinopseSource,
    topicos
  );
  const totalSinopseLen =
    sinopseModo === 'UNICA'
      ? sinopseGeral.trim().length
      : Object.values(sinopsesPorTopico).join('').trim().length;
  if (totalSinopseLen < 15) {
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
    avisosDuvidosos: avisos,
    alreadyExistsComunicacao: dup?.comunicacaoNumero || null
  };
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

      // Detect if row 0 looks like a multi-shift table header (has date + equipe/sinopse/turno/ocorrencia)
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
        // Treat sheet as free-form vertical document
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

    const fullText = pageTexts.join('\n').trim();
    if (!fullText) {
      throw new Error(
        'O PDF não possui camada de texto selecionável (pode ser imagem digitalizada). Copie o texto e utilize "Transcrever Documento".'
      );
    }

    return { text: fullText, warnings, fileName };
  }

  // 3. Word (.docx / .doc) or .txt -> authenticated server extraction via mammoth
  if (lower.endsWith('.docx') || lower.endsWith('.doc') || lower.endsWith('.txt')) {
    const ab = await file.arrayBuffer();
    const base64Data = arrayBufferToBase64(ab);
    const res = await storage.extractRelatorioPlantaoWordDocument({
      unitId,
      fileName,
      base64Data
    });
    if (!res.success || !res.text) {
      throw new Error(res.error || 'Não foi possível extrair o conteúdo do documento.');
    }
    return {
      text: res.text,
      warnings: res.warnings || [],
      fileName
    };
  }

  throw new Error('Formato não suportado. Selecione um arquivo Word (.docx, .doc), Excel (.xlsx, .xls, .csv) ou PDF (.pdf).');
}

export function parseRelatorioPlantaoContent(params: {
  text?: string;
  tabularRows?: Array<Record<string, string>>;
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

  // 2. Parse free text blocks (Word, PDF, non-tabular Excel, or Pasted Transcription)
  if (text.trim()) {
    const blocks = splitMultiShiftText(text);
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
