import {
  EquipeSubequipe,
  EquipeUnidade,
  PlantaoBinomio,
  PlantaoEscalaConfig,
  PlantaoEscalaModoExibicao,
  PlantaoGrupoLivre,
  PlantaoRemanejamentoFerias,
  User,
  UsuarioAfastamento,
  UsuarioFerias,
  compareTeamUsersByHierarchyAndMasp,
  getEquipeCitationName
} from '../types';
import {
  HolidayLocationContext,
  getBankHolidaysForLocation
} from './feriadosBancarios';
import {
  PlantaoWeatherDataset,
  getShiftWeatherCondition,
  renderWeatherConditionSvgHtml
} from './plantaoWeather';
import {
  isMobilePrintEnvironment,
  openMobileDesktopPrintExperience,
  printDesktopHtmlViaIframe
} from './plantaoMobilePrint';
export type { HolidayLocationContext };

export interface PlantaoCompetitorMember {
  userId: string;
  name: string;
  scaleDisplayName?: string;
  masp?: string;
  cargo?: string;
  isChefe?: boolean;
  isSegundoChefe?: boolean;
  isExterno?: boolean;
  originUnitName?: string;
}

export interface PlantaoCompetitor {
  id: string;
  tipo: 'EQUIPE' | 'SUBEQUIPE' | 'USUARIO';
  nome: string;
  abreviacao: string;
  colorIndex: number;
  chefeNome?: string;
  segundoChefeNome?: string;
  isSubstitute?: boolean;
  isBinomio?: boolean;
  membros: PlantaoCompetitorMember[];
}

export interface PlantaoShiftSlotInfo {
  competitor: PlantaoCompetitor | null;
  replacedCompetitor?: PlantaoCompetitor | null;
  statusNote?: string;
  isSubstitution?: boolean;
  isVacationVacant?: boolean;
  isAfastadoVacant?: boolean;
  hiddenAfastado?: boolean;
  vacationMemberNames: string[];
  afastadoVisibleMemberNames: string[];
  fridayShiftReturnNames: string[];
}

export interface PlantaoCalendarDay {
  dateStr: string; // YYYY-MM-DD
  dayOfMonth: number;
  dayOfWeek: number; // 0 (Dom) .. 6 (Sab)
  isCurrentMonth: boolean;
  isBeforeStart: boolean;
  dayOffset: number;
  diurno: PlantaoCompetitor | null;
  noturno: PlantaoCompetitor | null;
  diurnoInfo: PlantaoShiftSlotInfo;
  noturnoInfo: PlantaoShiftSlotInfo;
  holidayName?: string | null;
  isWeekendOrHoliday?: boolean;
}

export interface PlantaoCompetitorMonthlyStats {
  competitorId: string;
  diurnos: number;
  noturnos: number;
  totalPlantoes: number;
  totalHoras: number;
  horasNoturnasMinutos: number;
  horasNoturnas: number;
  datasDiurno: number[];
  datasNoturno: number[];
  substituicoesAssumidas: number;
}

export interface PlantaoMonthOfficialStatus {
  status: 'ANTERIOR' | 'OFICIAL' | 'OFICIAL_PROXIMO_MES' | 'PREVISAO';
  isOfficial: boolean;
  badgeLabel: string;
  titleLabel: string;
  notice: string;
}

export interface PlantaoEligibleDonorOption {
  userId: string;
  userName: string;
  masp?: string;
  maspNumeric: number;
  donorCompetitorId: string;
  donorCompetitorLabel: string;
  donorActiveCount: number;
  isDesignatedCover?: boolean;
}

export interface PlantaoActiveVacationTransfer {
  id: string;
  feriasId: string;
  vacationUserId: string;
  vacationUserName: string;
  targetCompetitorId: string;
  targetCompetitorLabel: string;
  donorUserId: string;
  donorUserName: string;
  donorMasp?: string;
  donorCompetitorId: string;
  donorCompetitorLabel: string;
  dataInicio: string;
  dataRetorno: string; // Data efetiva de retorno (YYYY-MM-DD)
  origem: 'AUTO_DESIGNADO' | 'SUGERIDO_ACEITO' | 'MANUAL';
  retornoConfirmado?: boolean;
  isEndedInPeriod?: boolean;
  motivo?: string;
}

export interface PlantaoVacationRebalancingSuggestion {
  feriasId: string;
  vacationUserId: string;
  vacationUserName: string;
  vacationUserMasp?: string;
  targetCompetitorId: string;
  targetCompetitorLabel: string;
  targetActiveCount: number;
  dataInicio: string;
  dataRetorno: string;
  suggestedDonor: PlantaoEligibleDonorOption;
  eligibleDonors: PlantaoEligibleDonorOption[];
  reason: string;
  designatedCoverUnavailableReason?: string;
}

export interface PlantaoVacationReturnSuggestion {
  transferId: string;
  feriasId: string;
  donorUserId: string;
  donorUserName: string;
  donorCompetitorId: string;
  donorCompetitorLabel: string;
  targetCompetitorId: string;
  targetCompetitorLabel: string;
  vacationUserName: string;
  dataInicio: string;
  dataRetorno: string;
  origem: 'AUTO_DESIGNADO' | 'SUGERIDO_ACEITO' | 'MANUAL';
  alreadyEnded: boolean;
}

export interface PlantaoMandatoryVacancy {
  id: string;
  feriasId: string;
  vacationUserId: string;
  vacationUserName: string;
  vacationUserMasp?: string;
  targetCompetitorId: string;
  targetCompetitorLabel: string;
  dataInicio: string;
  dataRetorno: string;
  wasReverted: boolean;
  previousDonorUserId?: string;
  previousDonorName?: string;
  vacantDatesInMonth: string[];
  eligibleSubstitutes: PlantaoEligibleDonorOption[];
}

export interface PlantaoVacationRebalancingPlan {
  activeTransfers: PlantaoActiveVacationTransfer[];
  pendingSuggestions: PlantaoVacationRebalancingSuggestion[];
  returnSuggestions: PlantaoVacationReturnSuggestion[];
  mandatoryVacancies: PlantaoMandatoryVacancy[];
}

export interface PlantaoMonthScheduleResult {
  year: number;
  month: number; // 1..12
  monthLabel: string;
  cycleLengthDays: number;
  longRestHours: number;
  hasVacantSlots: boolean;
  officialStatus: PlantaoMonthOfficialStatus;
  weeks: PlantaoCalendarDay[][];
  daysInMonth: PlantaoCalendarDay[];
  statsByCompetitorId: Map<string, PlantaoCompetitorMonthlyStats>;
  substituteCompetitor: PlantaoCompetitor | null;
  fridayToSaturdayNotes: Array<{
    userId: string;
    userName: string;
    originalReturnDate: string;
    effectiveSaturdayDate: string;
  }>;
  rebalancingPlan?: PlantaoVacationRebalancingPlan;
}

export const PLANTAO_SHIFT_PERIOD_THEME = {
  D: {
    // Amarelo padronizado para o plantão Diurno
    bgClass: 'bg-amber-500/20',
    borderClass: 'border-amber-500/60',
    textClass: 'text-amber-200',
    swatchClass: 'bg-amber-500/35 border-amber-500/75',
    printBg: '#fef3c7',
    printBorder: '#d97706',
    printText: '#92400e'
  },
  N: {
    // Verde padronizado para o plantão Noturno
    bgClass: 'bg-emerald-500/20',
    borderClass: 'border-emerald-500/60',
    textClass: 'text-emerald-200',
    swatchClass: 'bg-emerald-500/35 border-emerald-500/75',
    printBg: '#d1fae5',
    printBorder: '#059669',
    printText: '#065f46'
  }
} as const;

export const PLANTAO_NEUTRAL_COMPETITOR_STYLE = {
  chipClass: 'bg-slate-950/75 border-slate-700 text-slate-100',
  badgeClass: 'bg-slate-800 border border-slate-600/80 text-slate-100',
  printBg: '#f1f5f9',
  printBorder: '#94a3b8',
  printText: '#0f172a'
} as const;

export const PLANTAO_COLOR_PALETTE = [
  {
    name: 'amber',
    bgClass: 'bg-amber-500/20',
    borderClass: 'border-amber-500/50',
    textClass: 'text-amber-200',
    badgeClass: 'bg-amber-500 text-slate-950',
    printBg: '#fef3c7',
    printBorder: '#d97706',
    printText: '#92400e'
  },
  {
    name: 'cyan',
    bgClass: 'bg-cyan-500/20',
    borderClass: 'border-cyan-500/50',
    textClass: 'text-cyan-200',
    badgeClass: 'bg-cyan-500 text-slate-950',
    printBg: '#cffafe',
    printBorder: '#0891b2',
    printText: '#155e75'
  },
  {
    name: 'emerald',
    bgClass: 'bg-emerald-500/20',
    borderClass: 'border-emerald-500/50',
    textClass: 'text-emerald-200',
    badgeClass: 'bg-emerald-500 text-slate-950',
    printBg: '#d1fae5',
    printBorder: '#059669',
    printText: '#065f46'
  },
  {
    name: 'blue',
    bgClass: 'bg-blue-500/20',
    borderClass: 'border-blue-500/60',
    textClass: 'text-blue-200',
    badgeClass: 'bg-blue-600 text-white',
    printBg: '#dbeafe',
    printBorder: '#2563eb',
    printText: '#1e3a8a'
  },
  {
    name: 'rose',
    bgClass: 'bg-rose-500/20',
    borderClass: 'border-rose-500/50',
    textClass: 'text-rose-200',
    badgeClass: 'bg-rose-500 text-white',
    printBg: '#ffe4e6',
    printBorder: '#e11d48',
    printText: '#9f1239'
  },
  {
    name: 'sky',
    bgClass: 'bg-sky-500/20',
    borderClass: 'border-sky-500/50',
    textClass: 'text-sky-200',
    badgeClass: 'bg-sky-500 text-slate-950',
    printBg: '#e0f2fe',
    printBorder: '#0284c7',
    printText: '#075985'
  },
  {
    name: 'orange',
    bgClass: 'bg-orange-500/20',
    borderClass: 'border-orange-500/50',
    textClass: 'text-orange-200',
    badgeClass: 'bg-orange-500 text-slate-950',
    printBg: '#ffedd5',
    printBorder: '#ea580c',
    printText: '#9a3412'
  },
  {
    name: 'teal',
    bgClass: 'bg-teal-500/20',
    borderClass: 'border-teal-500/50',
    textClass: 'text-teal-200',
    badgeClass: 'bg-teal-500 text-slate-950',
    printBg: '#ccfbf1',
    printBorder: '#0d9488',
    printText: '#115e59'
  }
];

const PT_MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
];

const PT_NAME_CONNECTORS = new Set(['de', 'da', 'do', 'dos', 'das', 'e', 'del', 'di']);

const normalizeCompare = (val: string): string =>
  String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

const capitalizeWord = (word: string): string => {
  const clean = String(word || '').trim();
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
};

export function formatDateStr(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatDateBr(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) return dateStr || '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function parseDateUtcMs(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y, mo - 1, d);
}

export function addDaysDateStr(dateStr: string, deltaDays: number): string {
  const ms = parseDateUtcMs(dateStr);
  if (ms === null) return dateStr;
  const dt = new Date(ms + deltaDays * 86400000);
  return formatDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function getDayOfWeekUtc(dateStr: string): number {
  const ms = parseDateUtcMs(dateStr);
  if (ms === null) return -1;
  return new Date(ms).getUTCDay();
}

export function diffDaysDateStr(dateStrA: string, dateStrB: string): number {
  const msA = parseDateUtcMs(dateStrA);
  const msB = parseDateUtcMs(dateStrB);
  if (msA === null || msB === null) return 0;
  return Math.round((msA - msB) / 86400000);
}

// ============================================================================
// FERIADOS BANCÁRIOS (NACIONAIS / ESTADUAIS / MUNICIPAIS) E DIAS ÚTEIS
// ============================================================================
export function getBrazilianHolidaysForYear(
  year: number,
  location?: HolidayLocationContext
): Map<string, string> {
  return getBankHolidaysForLocation(year, location);
}

export function getHolidayName(
  dateStr: string,
  location?: HolidayLocationContext
): string | null {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(String(dateStr || '').trim());
  if (!m) return null;
  const map = getBankHolidaysForLocation(Number(m[1]), location);
  return map.get(dateStr) || null;
}

/**
 * Formata o nome do feriado limitando em até 13 caracteres (com "..." quando exceder).
 */
export function formatHolidayShortName(holidayName?: string | null, maxChars = 13): string {
  const clean = String(holidayName || '').trim();
  if (!clean) return '';
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars).trimEnd()}...`;
}

/**
 * Retorna o rótulo padrão de feriado: "FERIADO (Nome...)" limitado a 13 caracteres no nome.
 */
export function formatHolidayBadgeLabel(holidayName?: string | null, maxChars = 13): string {
  const shortName = formatHolidayShortName(holidayName, maxChars);
  return shortName ? `FERIADO (${shortName})` : 'FERIADO';
}

// ============================================================================
// CÁLCULO DE FASE LUNAR (HEMISFÉRIO SUL / BRASIL)
// ============================================================================
export interface LunarPhaseInfo {
  /** Fração do ciclo sinódico [0..1): 0 = Lua Nova, 0.25 = Quarto Crescente, 0.5 = Lua Cheia, 0.75 = Quarto Minguante */
  phaseFraction: number;
  /** Porcentagem de iluminação [0..100] */
  illuminationPct: number;
  /** Nome em português da fase lunar */
  label: string;
  /** Idade da lua em dias [0..29.53) */
  ageDays: number;
  /** Caminho SVG da face iluminada (orientado para o Hemisfério Sul em viewBox 0 0 24 24, centro 12,12, r=9) */
  litPathD: string | null;
  /** true quando Lua Cheia (disco totalmente iluminado) */
  isFull: boolean;
  /** true quando Lua Nova (disco sem iluminação) */
  isNew: boolean;
}

const SYNODIC_MONTH_DAYS = 29.530588853;
const KNOWN_NEW_MOON_UTC_MS = Date.UTC(2000, 0, 6, 18, 14, 0);

export function getLunarPhaseInfo(dateStr?: string | null): LunarPhaseInfo {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  // Avalia no início da noite no horário de Brasília (~20:00 BRT = 23:00 UTC)
  const targetUtcMs = m
    ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 0, 0)
    : Date.now();

  const diffDays = (targetUtcMs - KNOWN_NEW_MOON_UTC_MS) / 86400000;
  const ageDays = ((diffDays % SYNODIC_MONTH_DAYS) + SYNODIC_MONTH_DAYS) % SYNODIC_MONTH_DAYS;
  const phaseFraction = ageDays / SYNODIC_MONTH_DAYS;
  const illumination = (1 - Math.cos(2 * Math.PI * phaseFraction)) / 2;
  const illuminationPct = Math.round(illumination * 100);

  let label = 'Lua Nova';
  if (phaseFraction < 0.0625 || phaseFraction >= 0.9375) {
    label = 'Lua Nova';
  } else if (phaseFraction < 0.1875) {
    label = 'Lua Crescente';
  } else if (phaseFraction < 0.3125) {
    label = 'Quarto Crescente';
  } else if (phaseFraction < 0.4375) {
    label = 'Crescente Gibosa';
  } else if (phaseFraction < 0.5625) {
    label = 'Lua Cheia';
  } else if (phaseFraction < 0.6875) {
    label = 'Minguante Gibosa';
  } else if (phaseFraction < 0.8125) {
    label = 'Quarto Minguante';
  } else {
    label = 'Lua Minguante';
  }

  const r = 9;
  const isNew = illumination <= 0.03;
  const isFull = illumination >= 0.97;
  let litPathD: string | null = null;

  if (!isNew && !isFull) {
    const rx = Math.abs(Math.cos(2 * Math.PI * phaseFraction)) * r;
    const rxStr = rx.toFixed(2);
    if (phaseFraction < 0.5) {
      // Hemisfério Sul: Lua Crescente iluminada à ESQUERDA (forma de "C")
      const outerArc = `M 12 3 A ${r} ${r} 0 0 0 12 21`;
      if (rx < 0.15) {
        litPathD = `${outerArc} L 12 3 Z`;
      } else {
        const innerSweep = phaseFraction < 0.25 ? 1 : 0;
        litPathD = `${outerArc} A ${rxStr} ${r} 0 0 ${innerSweep} 12 3 Z`;
      }
    } else {
      // Hemisfério Sul: Lua Minguante iluminada à DIREITA (forma de "D")
      const outerArc = `M 12 3 A ${r} ${r} 0 0 1 12 21`;
      if (rx < 0.15) {
        litPathD = `${outerArc} L 12 3 Z`;
      } else {
        const innerSweep = phaseFraction < 0.75 ? 1 : 0;
        litPathD = `${outerArc} A ${rxStr} ${r} 0 0 ${innerSweep} 12 3 Z`;
      }
    }
  }

  return {
    phaseFraction,
    illuminationPct,
    label,
    ageDays,
    litPathD,
    isFull,
    isNew
  };
}

/**
 * Gera SVG inline da fase lunar de uma data para uso na impressão HTML da escala.
 */
export function renderLunarPhaseSvgHtml(
  dateStr?: string | null,
  color = '#059669',
  size = 11
): string {
  const info = getLunarPhaseInfo(dateStr);
  const titleText = escapeHtml(`${info.label} (${info.illuminationPct}%)`);
  const litEl = info.isFull
    ? `<circle cx="12" cy="12" r="9" fill="${color}"/>`
    : info.litPathD
    ? `<path d="${info.litPathD}" fill="${color}"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="shift-icon" viewBox="0 0 24 24" width="${size}" height="${size}" aria-label="${titleText}"><title>${titleText}</title><circle cx="12" cy="12" r="9" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-width="1.9"/>${litEl}</svg>`;
}

// ============================================================================
// CÁLCULO DE HORAS NOTURNAS (22:00 ÀS 05:00)
// ============================================================================
const parseHHMMToMinutes = (hhmm?: string | null, fallbackMinutes = 0): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return fallbackMinutes;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return fallbackMinutes;
  }
  return h * 60 + min;
};

/**
 * Calcula a quantidade de minutos de um plantão [startHHMM, endHHMM] compreendidos
 * na faixa de adicional noturno das 22:00 às 05:00 da manhã.
 */
export function computeNightWindowMinutes(
  startHHMM?: string | null,
  endHHMM?: string | null,
  fallbackStartMinutes = 19 * 60,
  fallbackEndMinutes = 7 * 60
): number {
  const startMin = parseHHMMToMinutes(startHHMM, fallbackStartMinutes);
  let endMin = parseHHMMToMinutes(endHHMM, fallbackEndMinutes);
  if (endMin <= startMin) {
    endMin += 24 * 60;
  }
  const overlap = (a1: number, a2: number, b1: number, b2: number): number =>
    Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));

  // Janelas noturnas: 00:00–05:00 (0..300) e 22:00–05:00 do dia seguinte (1320..1740)
  return (
    overlap(startMin, endMin, 0, 5 * 60) +
    overlap(startMin, endMin, 22 * 60, 29 * 60) +
    overlap(startMin, endMin, 46 * 60, 53 * 60)
  );
}

/**
 * Formata um total de minutos noturnos como "49h" ou "49h30".
 */
export function formatNightHoursFromMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes || 0));
  const hrs = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h${String(rem).padStart(2, '0')}`;
}

export function isBusinessDay(
  dateStr: string,
  location?: HolidayLocationContext
): boolean {
  const dow = getDayOfWeekUtc(dateStr);
  if (dow < 0 || dow === 0 || dow === 6) return false;
  return !getHolidayName(dateStr, location);
}

export function getNextBusinessDay(
  dateStr: string,
  location?: HolidayLocationContext
): string {
  let cursor = dateStr;
  for (let i = 0; i < 15; i++) {
    if (isBusinessDay(cursor, location)) return cursor;
    cursor = addDaysDateStr(cursor, 1);
  }
  return cursor;
}

/**
 * Conta dias úteis estritamente no período [dataInicio, dataRetorno) (saída inclusiva, retorno exclusivo),
 * desconsiderando sábados, domingos e feriados bancários (nacionais, estaduais e municipais).
 */
export function countBusinessDaysBetween(
  dataInicio: string,
  dataRetorno: string,
  location?: HolidayLocationContext
): number {
  const diff = diffDaysDateStr(dataRetorno, dataInicio);
  if (diff <= 0) return 0;
  let count = 0;
  for (let i = 0; i < diff; i++) {
    const cur = addDaysDateStr(dataInicio, i);
    if (isBusinessDay(cur, location)) count += 1;
  }
  return count;
}

/**
 * Calcula a data de retorno obrigatória (próximo dia útil) a partir da saída e da quantidade de dias úteis (Férias Regulamentares).
 */
export function calculateReturnDateFromBusinessDays(
  dataInicio: string,
  diasUteis: number,
  location?: HolidayLocationContext
): string {
  if (!parseDateUtcMs(dataInicio) || diasUteis <= 0) return dataInicio;
  let counted = 0;
  let cursor = dataInicio;
  let guard = 0;
  while (counted < diasUteis && guard < 120) {
    if (isBusinessDay(cursor, location)) counted += 1;
    cursor = addDaysDateStr(cursor, 1);
    guard += 1;
  }
  return getNextBusinessDay(cursor, location);
}

/**
 * Calcula a data de retorno obrigatória para Férias-Prêmio (15 ou 30 dias corridos -> próximo dia útil após o último dia corrido).
 */
export function calculateFeriasPremioReturnDate(
  dataInicio: string,
  diasCorridos: number,
  location?: HolidayLocationContext
): {
  ultimoDiaFerias: string;
  dataRetorno: string;
} {
  const dur = Math.max(1, Math.min(30, Math.floor(diasCorridos || 30)));
  const ultimoDiaFerias = addDaysDateStr(dataInicio, dur - 1);
  const dayAfter = addDaysDateStr(dataInicio, dur);
  const dataRetorno = getNextBusinessDay(dayAfter, location);
  return { ultimoDiaFerias, dataRetorno };
}

export interface FeriasTeamConflictResult {
  hasConflict: boolean;
  equipeNames: string[];
  conflictingEntries: Array<{
    userId: string;
    userName: string;
    masp: string;
    equipeNome: string;
    feriasId: string;
    tipo: 'REGULAMENTAR' | 'PREMIO';
    dataInicio: string;
    dataRetorno: string;
  }>;
  suggestedChangeUser: {
    userId: string;
    userName: string;
    masp: string;
  } | null;
  message: string;
}

function parseMaspNumber(masp?: string | null): number {
  const digits = String(masp || '').replace(/\D/g, '');
  if (!digits) return Number.MAX_SAFE_INTEGER;
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : Number.MAX_SAFE_INTEGER;
}

/**
 * Detecta se mais de um integrante da mesma equipe tira férias (Regulamentares ou Prêmio)
 * em período sobreposto e sugere a alteração do usuário com menor MASP.
 */
export function detectFeriasTeamConflicts(params: {
  targetUser: { id: string; name: string; masp?: string };
  equipes: EquipeUnidade[];
  feriasList: UsuarioFerias[];
  allUsersById: Map<string, User>;
  candidateStart: string;
  candidateReturn: string;
  excludeFeriasId?: string;
}): FeriasTeamConflictResult {
  const {
    targetUser,
    equipes,
    feriasList,
    allUsersById,
    candidateStart,
    candidateReturn,
    excludeFeriasId
  } = params;

  const empty: FeriasTeamConflictResult = {
    hasConflict: false,
    equipeNames: [],
    conflictingEntries: [],
    suggestedChangeUser: null,
    message: ''
  };

  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidateStart) || !/^\d{4}-\d{2}-\d{2}$/.test(candidateReturn)) {
    return empty;
  }
  if (candidateReturn <= candidateStart) return empty;

  const userTeams = (equipes || []).filter((eq) =>
    (eq.membros || []).some((m) => String(m.userId) === String(targetUser.id))
  );
  if (userTeams.length === 0) return empty;

  const teamByMemberId = new Map<string, string>();
  const matchedTeamNames = new Set<string>();
  for (const eq of userTeams) {
    const eqCitation = getEquipeCitationName(eq);
    matchedTeamNames.add(eqCitation);
    for (const m of eq.membros || []) {
      if (String(m.userId) !== String(targetUser.id) && !teamByMemberId.has(String(m.userId))) {
        teamByMemberId.set(String(m.userId), eqCitation);
      }
    }
  }

  if (teamByMemberId.size === 0) return empty;

  const conflictingEntries: FeriasTeamConflictResult['conflictingEntries'] = [];
  for (const f of feriasList || []) {
    if (excludeFeriasId && f.id === excludeFeriasId) continue;
    const eqName = teamByMemberId.get(String(f.userId));
    if (!eqName) continue;
    if (f.dataInicio < candidateReturn && f.dataRetorno > candidateStart) {
      const usr = allUsersById.get(String(f.userId));
      conflictingEntries.push({
        userId: String(f.userId),
        userName: usr?.name || f.userName || 'Policial',
        masp: usr?.masp || '',
        equipeNome: eqName,
        feriasId: f.id,
        tipo: f.tipo === 'PREMIO' ? 'PREMIO' : 'REGULAMENTAR',
        dataInicio: f.dataInicio,
        dataRetorno: f.dataRetorno
      });
    }
  }

  if (conflictingEntries.length === 0) return empty;

  // Considera todos os envolvidos (o usuário alvo + colegas conflitantes) para sugerir quem tem o MENOR MASP
  const participants = new Map<string, { userId: string; userName: string; masp: string; maspNum: number }>();
  participants.set(String(targetUser.id), {
    userId: String(targetUser.id),
    userName: targetUser.name,
    masp: targetUser.masp || '',
    maspNum: parseMaspNumber(targetUser.masp)
  });
  for (const c of conflictingEntries) {
    if (!participants.has(c.userId)) {
      participants.set(c.userId, {
        userId: c.userId,
        userName: c.userName,
        masp: c.masp,
        maspNum: parseMaspNumber(c.masp)
      });
    }
  }

  const sortedByLowestMasp = Array.from(participants.values()).sort((a, b) => a.maspNum - b.maspNum);
  const lowest = sortedByLowestMasp[0] || null;
  const equipeNames = Array.from(new Set(conflictingEntries.map((c) => c.equipeNome)));
  const peersSummary = conflictingEntries
    .map(
      (c) =>
        `${c.userName}${c.masp ? ` (MASP ${c.masp})` : ''} [${formatDateBr(c.dataInicio)} a ${formatDateBr(c.dataRetorno)}]`
    )
    .join('; ');

  const message =
    `Atenção: conflito de férias na equipe ${equipeNames.join(', ')} com ${peersSummary}. ` +
    (lowest
      ? `Sugestão: alterar o período de ${lowest.userName}${lowest.masp ? ` (menor MASP: ${lowest.masp})` : ' (menor MASP)'}.`
      : '');

  return {
    hasConflict: true,
    equipeNames,
    conflictingEntries,
    suggestedChangeUser: lowest
      ? { userId: lowest.userId, userName: lowest.userName, masp: lowest.masp }
      : null,
    message
  };
}

export interface RegulamentarPackageRule {
  allowed: number[];
  isComplete: boolean;
  requiredNext: number | null;
  statusLabel: string;
}

/**
 * Regras oficiais de parcelamento de Férias Regulamentares (25 dias úteis/ano):
 * - 0 usados -> pode escolher 10, 15 ou 25 dias úteis
 * - 10 usados -> deve escolher obrigatoriamente 15 dias úteis
 * - 15 usados -> deve escolher obrigatoriamente 10 dias úteis
 * - 25 usados -> pedido completo no ano
 */
export function getAllowedRegulamentarPackages(usedBusinessDays: number): RegulamentarPackageRule {
  const used = Math.max(0, Math.floor(Number(usedBusinessDays) || 0));
  const remaining = Math.max(0, 25 - used);

  if (used >= 25 || remaining <= 0) {
    return {
      allowed: [],
      isComplete: true,
      requiredNext: null,
      statusLabel: 'Pedido completo (25/25 dias úteis preenchidos no ano)'
    };
  }
  if (used === 0) {
    return {
      allowed: [10, 15, 25],
      isComplete: false,
      requiredNext: null,
      statusLabel: 'Escolha 25 dias úteis ou divida em 10 + 15 dias úteis'
    };
  }
  if (used === 10) {
    return {
      allowed: [15],
      isComplete: false,
      requiredNext: 15,
      statusLabel: 'Você já utilizou 10 dias úteis — o próximo período deve ser obrigatoriamente de 15 dias úteis'
    };
  }
  if (used === 15) {
    return {
      allowed: [10],
      isComplete: false,
      requiredNext: 10,
      statusLabel: 'Você já utilizou 15 dias úteis — o próximo período deve ser obrigatoriamente de 10 dias úteis'
    };
  }
  return {
    allowed: [remaining],
    isComplete: false,
    requiredNext: remaining,
    statusLabel: `Restam ${remaining} dia(s) útil(eis) para completar os 25 dias úteis do ano`
  };
}

export function validateRegulamentarPackageDays(
  usedBusinessDays: number,
  requestedBusinessDays: number,
  anoReferencia: number
): { valid: boolean; error?: string } {
  const used = Math.max(0, Math.floor(Number(usedBusinessDays) || 0));
  const req = Math.floor(Number(requestedBusinessDays) || 0);
  const remaining = Math.max(0, 25 - used);

  if (used >= 25 || remaining <= 0) {
    return {
      valid: false,
      error: `Pedido completo para ${anoReferencia}: os 25 dias úteis de Férias Regulamentares já foram preenchidos.`
    };
  }
  if (req <= 0) {
    return { valid: false, error: 'O período selecionado deve conter ao menos 1 dia útil.' };
  }
  if (used === 0) {
    if (req !== 10 && req !== 15 && req !== 25) {
      return {
        valid: false,
        error: 'O pedido de Férias Regulamentares deve ser de 10, 15 ou 25 dias úteis.'
      };
    }
    return { valid: true };
  }
  if (used === 10 && req !== 15) {
    return {
      valid: false,
      error: `Como já há 10 dias úteis lançados em ${anoReferencia}, não é permitido selecionar ${req} dias. O próximo período deve ser obrigatoriamente de 15 dias úteis para completar 25 dias.`
    };
  }
  if (used === 15 && req !== 10) {
    return {
      valid: false,
      error: `Como já há 15 dias úteis lançados em ${anoReferencia}, não é permitido selecionar ${req} dias. O próximo período deve ser obrigatoriamente de 10 dias úteis para completar 25 dias.`
    };
  }
  if (used + req > 25) {
    return {
      valid: false,
      error: `Limite anual de 25 dias úteis excedido para ${anoReferencia}. Já utilizados: ${used}; saldo restante: ${remaining} dia(s).`
    };
  }
  return { valid: true };
}

export interface SuggestedVacationOption {
  dataInicio: string;
  dataRetorno: string;
  diasCount: number;
}

/**
 * Sugere datas de saída livres (sem conflito na equipe e sem sobreposição com períodos do próprio servidor)
 * para um período de férias regulamentares (dias úteis) ou férias-prêmio (dias corridos).
 */
export function findSuggestedGreenVacationStarts(params: {
  targetUser: { id: string; name: string; masp?: string };
  tipo: 'REGULAMENTAR' | 'PREMIO';
  durationDays: number;
  anoReferencia: number;
  preferredStartDate?: string;
  ownFeriasList: UsuarioFerias[];
  unitEquipes: EquipeUnidade[];
  unitFeriasList: UsuarioFerias[];
  allUsersById: Map<string, User>;
  location?: HolidayLocationContext;
  excludeFeriasId?: string;
  maxSuggestions?: number;
}): SuggestedVacationOption[] {
  const {
    targetUser,
    tipo,
    durationDays,
    anoReferencia,
    preferredStartDate,
    ownFeriasList,
    unitEquipes,
    unitFeriasList,
    allUsersById,
    location,
    excludeFeriasId,
    maxSuggestions = 4
  } = params;

  if (!durationDays || durationDays <= 0) return [];

  const yearStart = `${anoReferencia}-01-01`;
  const yearEnd = `${anoReferencia}-12-31`;
  const todayNow = new Date();
  const todayIso = `${todayNow.getFullYear()}-${String(todayNow.getMonth() + 1).padStart(2, '0')}-${String(todayNow.getDate()).padStart(2, '0')}`;

  let anchor =
    preferredStartDate && /^\d{4}-\d{2}-\d{2}$/.test(preferredStartDate) && preferredStartDate.startsWith(`${anoReferencia}-`)
      ? preferredStartDate
      : todayIso.startsWith(`${anoReferencia}-`)
      ? todayIso
      : yearStart;

  if (anchor < yearStart) anchor = yearStart;

  const ownOthers = (ownFeriasList || []).filter((f) => f.id !== excludeFeriasId);

  const checkDateFree = (candidateStart: string): SuggestedVacationOption | null => {
    if (tipo === 'REGULAMENTAR' && !isBusinessDay(candidateStart, location)) return null;
    const candidateReturn =
      tipo === 'PREMIO'
        ? calculateFeriasPremioReturnDate(candidateStart, durationDays, location).dataRetorno
        : calculateReturnDateFromBusinessDays(candidateStart, durationDays, location);
    if (!candidateReturn || candidateReturn <= candidateStart) return null;

    // Sem sobreposição com férias do próprio usuário
    for (const own of ownOthers) {
      if (own.dataInicio < candidateReturn && own.dataRetorno > candidateStart) {
        return null;
      }
    }

    // Sem conflito com colegas da equipe
    const conflict = detectFeriasTeamConflicts({
      targetUser,
      equipes: unitEquipes,
      feriasList: unitFeriasList,
      allUsersById,
      candidateStart,
      candidateReturn,
      excludeFeriasId
    });
    if (conflict.hasConflict) return null;

    return {
      dataInicio: candidateStart,
      dataRetorno: candidateReturn,
      diasCount: durationDays
    };
  };

  const results: SuggestedVacationOption[] = [];
  let cursor = anchor;
  let lastAcceptedReturn = '';

  // Busca para frente a partir da data de referência (até o fim do ano)
  let guard = 0;
  while (cursor <= yearEnd && results.length < maxSuggestions && guard < 370) {
    if (!lastAcceptedReturn || cursor >= lastAcceptedReturn) {
      const ok = checkDateFree(cursor);
      if (ok) {
        results.push(ok);
        // Pula para depois do retorno ou ao menos 14 dias à frente para oferecer opções bem distribuídas
        const minJump = addDaysDateStr(cursor, 14);
        lastAcceptedReturn = ok.dataRetorno > minJump ? ok.dataRetorno : minJump;
      }
    }
    cursor = addDaysDateStr(cursor, 1);
    guard += 1;
  }

  // Se encontrou poucas opções para frente, busca também antes de anchor dentro do mesmo ano
  if (results.length < maxSuggestions && anchor > yearStart) {
    cursor = yearStart;
    lastAcceptedReturn = '';
    guard = 0;
    while (cursor < anchor && results.length < maxSuggestions && guard < 370) {
      if (!lastAcceptedReturn || cursor >= lastAcceptedReturn) {
        const ok = checkDateFree(cursor);
        if (ok && !results.some((r) => r.dataInicio === ok.dataInicio)) {
          results.push(ok);
          const minJump = addDaysDateStr(cursor, 14);
          lastAcceptedReturn = ok.dataRetorno > minJump ? ok.dataRetorno : minJump;
        }
      }
      cursor = addDaysDateStr(cursor, 1);
      guard += 1;
    }
  }

  return results;
}

/**
 * Determina o status oficial vs. previsão de um mês/ano da escala:
 * - Mês anterior: Histórico / Oficial
 * - Mês vigente: Escala Oficial
 * - Mês imediatamente seguinte após o dia 5 do mês atual: Escala Oficial
 * - Demais meses futuros (ou mês seguinte até dia 5): Mera Previsão
 */
export function getPlantaoMonthOfficialStatus(
  viewYear: number,
  viewMonth: number,
  referenceNow: Date = new Date()
): PlantaoMonthOfficialStatus {
  const nowYear = referenceNow.getFullYear();
  const nowMonth = referenceNow.getMonth() + 1;
  const nowDay = referenceNow.getDate();
  const monthDiff = (viewYear - nowYear) * 12 + (viewMonth - nowMonth);

  if (monthDiff < 0) {
    return {
      status: 'ANTERIOR',
      isOfficial: true,
      badgeLabel: 'ESCALA ANTERIOR',
      titleLabel: 'Escala Anterior (Histórico Oficial)',
      notice: 'Escala de mês anterior exibida para consulta histórica.'
    };
  }
  if (monthDiff === 0) {
    return {
      status: 'OFICIAL',
      isOfficial: true,
      badgeLabel: 'ESCALA OFICIAL',
      titleLabel: 'Escala Oficial — Mês Vigente',
      notice: 'Esta é a escala oficial do mês vigente.'
    };
  }
  if (monthDiff === 1 && nowDay > 5) {
    return {
      status: 'OFICIAL_PROXIMO_MES',
      isOfficial: true,
      badgeLabel: 'ESCALA OFICIAL',
      titleLabel: 'Escala Oficial — Mês Seguinte (liberada após o dia 5)',
      notice: 'Escala do mês seguinte emitida após o dia 5 do mês anterior, considerada escala oficial.'
    };
  }
  return {
    status: 'PREVISAO',
    isOfficial: false,
    badgeLabel: 'PREVISÃO DE ESCALA',
    titleLabel: 'Previsão de Escala (Sujeita a Alterações)',
    notice:
      monthDiff === 1
        ? 'AVISO: Escala do mês seguinte gerada antes do dia 6 do mês atual. Trata-se de MERA PREVISÃO com base nas equipes e férias atuais (passa a ser oficial após o dia 5).'
        : 'AVISO: Período futuro — esta escala trata-se de MERA PREVISÃO calculada com os usuários, equipes, férias e afastamentos atuais, sujeita a alterações.'
  };
}

/**
 * Sugere uma abreviação curta para uma equipe quando o usuário ainda não digitou uma.
 */
export function suggestEquipeAbreviacao(nome: string): string {
  const clean = String(nome || '').trim();
  if (!clean) return '';
  const tokens = clean
    .split(/\s+/)
    .map((t) => t.replace(/[^A-Za-zÀ-ÿ0-9]/g, ''))
    .filter(Boolean);
  if (tokens.length === 0) return '';
  const firstNorm = normalizeCompare(tokens[0]);
  if (
    tokens.length >= 2 &&
    (firstNorm === 'equipe' || firstNorm === 'plantao' || firstNorm === 'turma' || firstNorm === 'grupo' || firstNorm === 'subequipe')
  ) {
    const second = tokens[1];
    if (second.length <= 4) return second.toUpperCase();
    return second.slice(0, 1).toUpperCase();
  }
  if (tokens[0].length <= 4) return tokens[0].toUpperCase();
  return tokens
    .slice(0, 3)
    .map((t) => t.charAt(0).toUpperCase())
    .join('');
}

/**
 * Formata nomes para escala individual:
 * - Exibe apenas o primeiro nome.
 * - Se houver nomes repetidos: abrevia o segundo nome ("Bruno R.", "Bruno T.").
 * - Se ainda houver colisão na 1ª letra: adiciona a segunda letra ("Bruno Te", "Bruno Ta"), escalando até ficarem únicos.
 */
export function formatDisambiguatedFirstNames(
  users: Array<{ id: string; name: string }>
): Map<string, string> {
  const result = new Map<string, string>();

  type ParsedUser = {
    id: string;
    firstDisplay: string;
    firstKey: string;
    secondaryTokens: string[];
  };

  const parsed: ParsedUser[] = users.map((u) => {
    const rawTokens = String(u.name || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const firstRaw = rawTokens[0] || 'Policial';
    const rest = rawTokens.slice(1);
    const meaningfulRest = rest.filter((t) => !PT_NAME_CONNECTORS.has(normalizeCompare(t)));
    const secondaryTokens = meaningfulRest.length > 0 ? meaningfulRest : rest;
    return {
      id: u.id,
      firstDisplay: capitalizeWord(firstRaw),
      firstKey: normalizeCompare(firstRaw),
      secondaryTokens
    };
  });

  const groups = new Map<string, ParsedUser[]>();
  for (const p of parsed) {
    const list = groups.get(p.firstKey) || [];
    list.push(p);
    groups.set(p.firstKey, list);
  }

  for (const group of groups.values()) {
    if (group.length === 1) {
      result.set(group[0].id, group[0].firstDisplay);
      continue;
    }

    const prefixLengths = new Map<string, number>();
    for (const p of group) prefixLengths.set(p.id, 1);

    const buildLabel = (p: ParsedUser, len: number): string => {
      const surname = p.secondaryTokens[0] || '';
      if (!surname) return p.firstDisplay;
      const safeLen = Math.min(len, surname.length);
      const slice = surname.slice(0, safeLen);
      const formattedSlice =
        safeLen === 1
          ? `${slice.toUpperCase()}.`
          : slice.charAt(0).toUpperCase() + slice.slice(1).toLowerCase();
      return `${p.firstDisplay} ${formattedSlice}`;
    };

    const maxSurnameLen = Math.max(1, ...group.map((p) => (p.secondaryTokens[0] || '').length));

    for (let iteration = 0; iteration <= maxSurnameLen + 2; iteration++) {
      const byLabelKey = new Map<string, ParsedUser[]>();
      for (const p of group) {
        const lbl = buildLabel(p, prefixLengths.get(p.id) || 1);
        const key = normalizeCompare(lbl);
        const bucket = byLabelKey.get(key) || [];
        bucket.push(p);
        byLabelKey.set(key, bucket);
      }

      let anyEscalated = false;
      for (const bucket of byLabelKey.values()) {
        if (bucket.length <= 1) continue;
        for (const p of bucket) {
          const curLen = prefixLengths.get(p.id) || 1;
          const maxLen = (p.secondaryTokens[0] || '').length;
          if (curLen < maxLen) {
            prefixLengths.set(p.id, curLen + 1);
            anyEscalated = true;
          }
        }
      }
      if (!anyEscalated) break;
    }

    const finalBuckets = new Map<string, ParsedUser[]>();
    for (const p of group) {
      const lbl = buildLabel(p, prefixLengths.get(p.id) || 1);
      const key = normalizeCompare(lbl);
      const bucket = finalBuckets.get(key) || [];
      bucket.push(p);
      finalBuckets.set(key, bucket);
    }

    for (const bucket of finalBuckets.values()) {
      if (bucket.length === 1) {
        const p = bucket[0];
        result.set(p.id, buildLabel(p, prefixLengths.get(p.id) || 1));
      } else {
        bucket.forEach((p, idx) => {
          const base = buildLabel(p, prefixLengths.get(p.id) || 1);
          const third = p.secondaryTokens[1];
          if (third) {
            result.set(p.id, `${base} ${third.charAt(0).toUpperCase()}.`);
          } else {
            result.set(p.id, `${base} (${idx + 1})`);
          }
        });
      }
    }
  }

  return result;
}

export const PHONETIC_ALPHABET = [
  'Alfa',
  'Bravo',
  'Charlie',
  'Delta',
  'Echo',
  'Foxtrot',
  'Golf',
  'Hotel',
  'India',
  'Juliett',
  'Kilo',
  'Lima',
  'Mike',
  'November',
  'Oscar',
  'Papa',
  'Quebec',
  'Romeo',
  'Sierra',
  'Tango',
  'Uniform',
  'Victor',
  'Whiskey',
  'X-ray',
  'Yankee',
  'Zulu'
] as const;

export function getPhoneticTeamName(index: number): string {
  const safeIdx = Math.max(0, Math.floor(index));
  const base = PHONETIC_ALPHABET[safeIdx % PHONETIC_ALPHABET.length];
  const cycle = Math.floor(safeIdx / PHONETIC_ALPHABET.length);
  return cycle === 0 ? base : `${base} ${cycle + 1}`;
}

/**
 * Extrai as palavras selecionáveis de um nome completo (ignorando conectores como "de", "da", "do", "dos", "das", "e").
 * Ex: "Maerllen Cezar de Carvalho Lima" -> ["Maerllen", "Cezar", "Carvalho", "Lima"]
 */
export function extractSelectableNameTokens(fullName: string): string[] {
  const rawTokens = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const result: string[] = [];
  const seen = new Set<string>();
  for (const tok of rawTokens) {
    const norm = normalizeCompare(tok);
    if (!norm || PT_NAME_CONNECTORS.has(norm)) continue;
    if (seen.has(norm)) continue;
    seen.add(norm);
    result.push(capitalizeWord(tok));
  }
  return result;
}

/**
 * Verifica se o nome escolhido para a escala difere do primeiro nome do policial.
 */
export function isCustomScaleDisplayName(fullName: string, chosenScaleName?: string | null): boolean {
  const chosen = String(chosenScaleName || '').trim();
  if (!chosen) return false;
  const firstRaw = String(fullName || '').trim().split(/\s+/).filter(Boolean)[0] || '';
  if (!firstRaw) return false;
  return normalizeCompare(chosen) !== normalizeCompare(firstRaw);
}

/**
 * Divide o nome completo em segmentos indicando qual palavra corresponde ao nome escolhido na escala
 * (quando diferente do primeiro nome) para ser exibido em negrito em documentos e tabelas.
 * Ex: ("Maerllen Cezar de Carvalho Lima", "Carvalho") ->
 *   [{ text: "Maerllen Cezar de ", bold: false }, { text: "Carvalho", bold: true }, { text: " Lima", bold: false }]
 */
export function splitFullNameForBoldScaleName(
  fullName: string,
  chosenScaleName?: string | null
): Array<{ text: string; bold: boolean }> {
  const raw = String(fullName || '');
  if (!raw || !isCustomScaleDisplayName(raw, chosenScaleName)) {
    return [{ text: raw, bold: false }];
  }
  const targetNorm = normalizeCompare(String(chosenScaleName || '').trim());
  if (!targetNorm) return [{ text: raw, bold: false }];

  const parts = raw.split(/(\s+)/);
  let matched = false;
  const segments: Array<{ text: string; bold: boolean }> = [];
  for (const part of parts) {
    if (!part) continue;
    if (!matched && !/^\s+$/.test(part) && normalizeCompare(part) === targetNorm) {
      segments.push({ text: part, bold: true });
      matched = true;
    } else {
      const prev = segments[segments.length - 1];
      if (prev && !prev.bold) {
        prev.text += part;
      } else {
        segments.push({ text: part, bold: false });
      }
    }
  }
  return segments.length > 0 ? segments : [{ text: raw, bold: false }];
}

/**
 * Formata o nome completo em HTML seguro com a palavra escolhida na escala destacada em <strong>.
 */
export function formatFullNameWithBoldScaleNameHtml(
  fullName: string,
  chosenScaleName?: string | null
): string {
  const segments = splitFullNameForBoldScaleName(fullName, chosenScaleName);
  return segments
    .map((seg) => (seg.bold ? `<strong>${escapeHtml(seg.text)}</strong>` : escapeHtml(seg.text)))
    .join('');
}

const posMod = (n: number, m: number): number => ((n % m) + m) % m;

/**
 * Constrói a lista de competidores titulares e (quando aplicável em equipe de 6 usuários) o 6º usuário substituto.
 */
export function buildPlantaoCompetitorsWithSubstitute(params: {
  tipoEscala: 'ESCALA_EQUIPES' | 'ESCALA_INDIVIDUAL';
  equipes: EquipeUnidade[];
  equipeUnicaId?: string | null;
  substitutoUserId?: string | null;
  binomios?: PlantaoBinomio[];
  gruposLivres?: PlantaoGrupoLivre[];
  modoExibicao?: PlantaoEscalaModoExibicao;
  nomesEscalaPorUsuario?: Record<string, string>;
  isPatrimonial?: boolean;
  allUsersById: Map<string, User>;
  ordemCompetidores?: string[];
}): {
  competitors: PlantaoCompetitor[];
  substituteCompetitor: PlantaoCompetitor | null;
  allIndividualCandidates: PlantaoCompetitorMember[];
} {
  const {
    tipoEscala,
    equipes,
    equipeUnicaId,
    substitutoUserId,
    binomios,
    gruposLivres,
    modoExibicao = 'USUARIOS',
    nomesEscalaPorUsuario,
    isPatrimonial,
    allUsersById,
    ordemCompetidores
  } = params;
  let raw: PlantaoCompetitor[] = [];
  let substituteCompetitor: PlantaoCompetitor | null = null;
  let allIndividualCandidates: PlantaoCompetitorMember[] = [];

  if (tipoEscala === 'ESCALA_EQUIPES') {
    const eligible = equipes.filter(
      (eq) => Boolean(eq.concorreEscala) && (eq.escalaTipo || 'ESCALA_EQUIPES') === 'ESCALA_EQUIPES'
    );
    raw = eligible.map((eq, idx) => {
      const abrev = (eq.abreviacao || '').trim() || suggestEquipeAbreviacao(eq.nome) || eq.nome.slice(0, 3).toUpperCase();
      const membros: PlantaoCompetitorMember[] = (eq.membros || [])
        .map((m) => {
          const u = allUsersById.get(m.userId);
          return {
            userId: m.userId,
            name: m.userName || u?.name || 'Policial',
            masp: m.userMasp || u?.masp || '',
            cargo: m.userCargo || u?.cargo || '',
            isChefe: Boolean(eq.chefeEquipeId && eq.chefeEquipeId === m.userId),
            isSegundoChefe: Boolean(eq.segundoChefeEquipeId && eq.segundoChefeEquipeId === m.userId),
            isExterno: Boolean(m.isExterno),
            originUnitName: m.userOriginUnitName
          };
        })
        .sort((a, b) => {
          const ua = allUsersById.get(a.userId);
          const ub = allUsersById.get(b.userId);
          return compareTeamUsersByHierarchyAndMasp(
            {
              id: a.userId,
              name: a.name,
              masp: a.masp || '',
              ocupacaoEstrategica: ua?.ocupacaoEstrategica
            },
            {
              id: b.userId,
              name: b.name,
              masp: b.masp || '',
              ocupacaoEstrategica: ub?.ocupacaoEstrategica
            },
            { equipe: eq }
          );
        });
      return {
        id: eq.id,
        tipo: 'EQUIPE',
        nome: getEquipeCitationName(eq),
        abreviacao: abrev,
        colorIndex: idx % PLANTAO_COLOR_PALETTE.length,
        chefeNome: eq.chefeEquipeNome || undefined,
        segundoChefeNome: eq.segundoChefeEquipeNome || undefined,
        membros
      };
    });
  } else {
    const targetEq = equipes.find((eq) => eq.id === equipeUnicaId);
    if (!targetEq) return { competitors: [], substituteCompetitor: null, allIndividualCandidates: [] };

    const membersMap = new Map<string, PlantaoCompetitorMember>();
    for (const m of targetEq.membros || []) {
      const u = allUsersById.get(m.userId);
      const customScaleToken = nomesEscalaPorUsuario?.[m.userId]
        ? String(nomesEscalaPorUsuario[m.userId]).trim()
        : undefined;
      membersMap.set(m.userId, {
        userId: m.userId,
        name: m.userName || u?.name || 'Policial',
        scaleDisplayName: customScaleToken || undefined,
        masp: m.userMasp || u?.masp || '',
        cargo: m.userCargo || u?.cargo || '',
        isChefe: Boolean(targetEq.chefeEquipeId && targetEq.chefeEquipeId === m.userId),
        isSegundoChefe: Boolean(targetEq.segundoChefeEquipeId && targetEq.segundoChefeEquipeId === m.userId),
        isExterno: Boolean(m.isExterno),
        originUnitName: m.userOriginUnitName
      });
    }

    const sortTargetMembers = (a: PlantaoCompetitorMember, b: PlantaoCompetitorMember) => {
      const ua = allUsersById.get(a.userId);
      const ub = allUsersById.get(b.userId);
      return compareTeamUsersByHierarchyAndMasp(
        {
          id: a.userId,
          name: a.name,
          masp: a.masp || '',
          ocupacaoEstrategica: ua?.ocupacaoEstrategica
        },
        {
          id: b.userId,
          name: b.name,
          masp: b.masp || '',
          ocupacaoEstrategica: ub?.ocupacaoEstrategica
        },
        { equipe: targetEq }
      );
    };

    const validSubequipes: EquipeSubequipe[] = (targetEq.subequipes || []).filter(
      (sub) => sub && sub.id && (sub.membroUserIds || []).length > 0
    );

    const memberList = Array.from(membersMap.values()).sort(sortTargetMembers);
    allIndividualCandidates = memberList;

    // Resolve nomes curtos: parte do primeiro nome desambiguado e aplica escolhas customizadas (ex: "Carvalho")
    const baseShortNames = formatDisambiguatedFirstNames(
      memberList.map((m) => ({ id: m.userId, name: m.name }))
    );
    const shortNames = new Map<string, string>(baseShortNames);
    for (const m of memberList) {
      if (m.scaleDisplayName) {
        shortNames.set(m.userId, capitalizeWord(m.scaleDisplayName));
      }
    }

    // Normaliza grupos livres (1, 2, 3+ usuários) ou faz fallback para binômios antigos (2 usuários)
    const rawGruposInput: PlantaoGrupoLivre[] =
      Array.isArray(gruposLivres) && gruposLivres.length > 0
        ? gruposLivres
        : Array.isArray(binomios) && binomios.length > 0
          ? binomios.map((b) => ({ id: b.id, userIds: [...b.userIds] }))
          : [];

    const assignedInGroups = new Set<string>();
    const validCustomGroups: Array<{ id: string; nome?: string; members: PlantaoCompetitorMember[] }> = [];
    for (let idx = 0; idx < rawGruposInput.length; idx++) {
      const g = rawGruposInput[idx];
      const uIds = Array.isArray(g?.userIds) ? g.userIds : [];
      const groupMembers: PlantaoCompetitorMember[] = [];
      for (const uid of uIds) {
        if (!uid || assignedInGroups.has(uid)) continue;
        const mem = membersMap.get(uid);
        if (!mem) continue;
        assignedInGroups.add(uid);
        groupMembers.push(mem);
      }
      if (groupMembers.length === 0) continue;
      groupMembers.sort(sortTargetMembers);
      validCustomGroups.push({
        id: g.id || `grp-${idx + 1}-${groupMembers[0].userId}`,
        nome: g.nome ? String(g.nome).trim() : undefined,
        members: groupMembers
      });
    }

    if (validSubequipes.length > 0) {
      raw = validSubequipes.map((sub, idx) => {
        const subMembers = (sub.membroUserIds || [])
          .map((uid) => membersMap.get(uid))
          .filter((m): m is PlantaoCompetitorMember => Boolean(m))
          .sort(sortTargetMembers);
        const abrev = (sub.abreviacao || '').trim() || suggestEquipeAbreviacao(sub.nome) || `S${idx + 1}`;
        return {
          id: sub.id,
          tipo: 'SUBEQUIPE',
          nome: sub.nome || `Subequipe ${idx + 1}`,
          abreviacao: abrev,
          colorIndex: idx % PLANTAO_COLOR_PALETTE.length,
          membros: subMembers
        };
      });
    } else if (modoExibicao === 'EQUIPES' && validCustomGroups.length > 0) {
      // Modo Nome de Equipe (Alfa, Bravo, Charlie...): cada equipe pode ter 1, 2, 3 ou mais usuários
      raw = validCustomGroups.map((vg, idx) => {
        const teamLabel = vg.nome || getPhoneticTeamName(idx);
        return {
          id: vg.id,
          tipo: 'SUBEQUIPE',
          isBinomio: true,
          nome: teamLabel,
          abreviacao: teamLabel,
          colorIndex: idx % PLANTAO_COLOR_PALETTE.length,
          membros: vg.members
        };
      });
    } else {
      // Modo Nome dos Usuários: suporta mistura livre de solos (1), duplas (2), trios (3+)
      const multiGroups = validCustomGroups.filter((vg) => vg.members.length >= 2);
      const multiGroupedUserIds = new Set<string>();
      for (const mg of multiGroups) {
        for (const mem of mg.members) multiGroupedUserIds.add(mem.userId);
      }

      if (multiGroups.length > 0) {
        const groupComps: PlantaoCompetitor[] = multiGroups.map((vg, idx) => {
          const abrev = vg.members
            .map((m) => shortNames.get(m.userId) || m.name.split(/\s+/)[0] || m.name)
            .join('/');
          return {
            id: vg.id,
            tipo: 'SUBEQUIPE',
            isBinomio: true,
            nome: vg.members.map((m) => m.name).join(' / '),
            abreviacao: abrev,
            colorIndex: idx % PLANTAO_COLOR_PALETTE.length,
            membros: vg.members
          };
        });

        const soloComps: PlantaoCompetitor[] = memberList
          .filter((m) => !multiGroupedUserIds.has(m.userId))
          .map((m, idx) => ({
            id: m.userId,
            tipo: 'USUARIO',
            nome: m.name,
            abreviacao: shortNames.get(m.userId) || m.name.split(/\s+/)[0] || m.name,
            colorIndex: (groupComps.length + idx) % PLANTAO_COLOR_PALETTE.length,
            membros: [m]
          }));

        raw = [...groupComps, ...soloComps];
      } else {
        // Todos concorrendo individualmente (em unidades não patrimoniais mantém regra especial de 6 usuários -> 5 titulares + 6º substituto;
        // em Plantão Patrimonial a quantidade é livre e não existe lógica de 6º substituto)
        let effectiveSubId: string | null = null;
        if (!isPatrimonial && memberList.length === 6) {
          const candidateSub = substitutoUserId || targetEq.substitutoUserId || '';
          if (candidateSub && memberList.some((m) => m.userId === candidateSub)) {
            effectiveSubId = candidateSub;
          } else {
            effectiveSubId = memberList[memberList.length - 1].userId;
          }
        }

        const titulares = effectiveSubId
          ? memberList.filter((m) => m.userId !== effectiveSubId)
          : memberList;

        raw = titulares.map((m, idx) => ({
          id: m.userId,
          tipo: 'USUARIO',
          nome: m.name,
          abreviacao: shortNames.get(m.userId) || m.name.split(/\s+/)[0] || m.name,
          colorIndex: idx % PLANTAO_COLOR_PALETTE.length,
          membros: [m]
        }));

        if (effectiveSubId) {
          const subMember = memberList.find((m) => m.userId === effectiveSubId);
          if (subMember) {
            substituteCompetitor = {
              id: subMember.userId,
              tipo: 'USUARIO',
              nome: subMember.name,
              abreviacao: shortNames.get(subMember.userId) || subMember.name.split(/\s+/)[0] || subMember.name,
              colorIndex: 5, // sky highlight for 6th substitute
              isSubstitute: true,
              membros: [subMember]
            };
          }
        }
      }
    }
  }

  if (ordemCompetidores && ordemCompetidores.length > 0) {
    const orderIndex = new Map<string, number>();
    ordemCompetidores.forEach((id, i) => orderIndex.set(id, i));
    raw.sort((a, b) => {
      const ia = orderIndex.has(a.id) ? orderIndex.get(a.id)! : 9999;
      const ib = orderIndex.has(b.id) ? orderIndex.get(b.id)! : 9999;
      if (ia !== ib) return ia - ib;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }

  const colored = raw.map((c, idx) => ({
    ...c,
    colorIndex: idx % PLANTAO_COLOR_PALETTE.length
  }));

  return { competitors: colored, substituteCompetitor, allIndividualCandidates };
}

export function buildPlantaoCompetitors(params: {
  tipoEscala: 'ESCALA_EQUIPES' | 'ESCALA_INDIVIDUAL';
  equipes: EquipeUnidade[];
  equipeUnicaId?: string | null;
  substitutoUserId?: string | null;
  allUsersById: Map<string, User>;
  ordemCompetidores?: string[];
}): PlantaoCompetitor[] {
  return buildPlantaoCompetitorsWithSubstitute(params).competitors;
}

/**
 * Verifica se um usuário tem férias ativas em uma data específica,
 * aplicando a regra de plantão:
 * "Em caso de plantões, o retorno dando na sexta-feira, e a equipe natural do usuário estar de plantão no sábado, o usuário deve retornar sábado."
 */
export function getUserVacationOnDate(params: {
  userId: string;
  dateStr: string;
  feriasList: UsuarioFerias[];
  isNaturalTeamOnDutyOnDate: (dateStr: string) => boolean;
}): {
  onVacation: boolean;
  ferias?: UsuarioFerias;
  effectiveReturnDate?: string;
  shiftedFridayToSaturday?: boolean;
  isReturningOnSaturdayShift?: boolean;
} {
  const { userId, dateStr, feriasList, isNaturalTeamOnDutyOnDate } = params;
  for (const f of feriasList) {
    if (f.userId !== userId || !f.dataInicio || !f.dataRetorno) continue;
    let effectiveReturn = f.dataRetorno;
    let shifted = false;

    // Regra sexta -> sábado
    if (getDayOfWeekUtc(f.dataRetorno) === 5) {
      const saturdayStr = addDaysDateStr(f.dataRetorno, 1);
      if (isNaturalTeamOnDutyOnDate(saturdayStr)) {
        effectiveReturn = saturdayStr;
        shifted = true;
      }
    }

    if (dateStr >= f.dataInicio && dateStr < effectiveReturn) {
      return {
        onVacation: true,
        ferias: f,
        effectiveReturnDate: effectiveReturn,
        shiftedFridayToSaturday: shifted
      };
    }

    if (shifted && dateStr === effectiveReturn) {
      return {
        onVacation: false,
        ferias: f,
        effectiveReturnDate: effectiveReturn,
        shiftedFridayToSaturday: true,
        isReturningOnSaturdayShift: true
      };
    }
  }
  return { onVacation: false };
}

export function getUserAfastamentoOnDate(
  userId: string,
  dateStr: string,
  afastamentosList: UsuarioAfastamento[]
): UsuarioAfastamento | null {
  for (const a of afastamentosList) {
    if (!a.ativo || a.userId !== userId || !a.dataInicio) continue;
    if (dateStr >= a.dataInicio && (!a.dataFim || dateStr <= a.dataFim)) {
      return a;
    }
  }
  return null;
}

export function getUserMonthlyStatuses(params: {
  userId: string;
  year: number;
  month: number;
  feriasList: UsuarioFerias[];
  afastamentosList: UsuarioAfastamento[];
}): {
  feriasInMonth: UsuarioFerias[];
  afastamentosInMonth: UsuarioAfastamento[];
  shouldHideFromScale: boolean;
} {
  const { userId, year, month, feriasList, afastamentosList } = params;
  const daysTotal = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthStart = formatDateStr(year, month, 1);
  const monthEnd = formatDateStr(year, month, daysTotal);

  const feriasInMonth = feriasList.filter(
    (f) => f.userId === userId && f.dataInicio <= monthEnd && f.dataRetorno > monthStart
  );
  const afastamentosInMonth = afastamentosList.filter(
    (a) => a.ativo && a.userId === userId && a.dataInicio <= monthEnd && (!a.dataFim || a.dataFim >= monthStart)
  );
  // Hide from scale if there is an active afastamento in the month with exibirNaEscala === false
  const shouldHideFromScale = afastamentosInMonth.some((a) => !a.exibirNaEscala);

  return { feriasInMonth, afastamentosInMonth, shouldHideFromScale };
}

function parseMaspNumericValue(masp?: string): number {
  const digits = String(masp || '').replace(/\D/g, '');
  if (!digits) return 0;
  const n = Number(digits);
  return Number.isFinite(n) ? n : 0;
}

function windowsOverlap(aStart: string, aEndExcl: string, bStart: string, bEndExcl: string): boolean {
  return aStart < bEndExcl && bStart < aEndExcl;
}

/**
 * Calcula o plano inteligente de remanejamento de férias para escalas com montagem livre
 * (solos, duplas, trios ou grupos maiores), garantindo:
 * 1) Equilíbrio sem gerar plantões extras: só remaneja quando existe outra equipe/dia D com
 *    ativos(D) >= ativos(alvo) + 2 (ex.: solo->0 precisa de dupla/trio>=2; dupla->1 precisa de trio>=3).
 * 2) Priorização por maior quantidade de integrantes ativos no dia/equipe e, dentro destes, MAIOR MASP.
 * 3) Suporte a responsável automático por substituir férias (editável a qualquer momento); caso o responsável
 *    esteja em férias/indisponível ou em equipe sem excedente, sugere o maior MASP da maior dupla/trio.
 * 4) Sugestão de retorno à escala original ao término do período de férias.
 */
export function computePlantaoVacationRebalancingPlan(params: {
  year: number;
  month: number; // 1..12
  startDate: string;
  startCompetitorId: string;
  competitors: PlantaoCompetitor[];
  feriasList?: UsuarioFerias[];
  afastamentosList?: UsuarioAfastamento[];
  remanejamentosFerias?: PlantaoRemanejamentoFerias[];
  designatedVacationCoverUserId?: string | null;
  isPatrimonial?: boolean;
  referenceNow?: Date;
}): PlantaoVacationRebalancingPlan {
  const {
    year,
    month,
    startDate,
    startCompetitorId,
    competitors,
    feriasList = [],
    afastamentosList = [],
    remanejamentosFerias = [],
    designatedVacationCoverUserId = null,
    isPatrimonial = false,
    referenceNow = new Date()
  } = params;

  if (!competitors || competitors.length < 2) {
    return { activeTransfers: [], pendingSuggestions: [], returnSuggestions: [], mandatoryVacancies: [] };
  }

  const count = competitors.length;
  const cycleLengthDays = count > 5 ? count : 5;
  let rotated: PlantaoCompetitor[] = [...competitors];
  const startIdx = competitors.findIndex((c) => c.id === startCompetitorId);
  if (startIdx > 0) {
    rotated = [...competitors.slice(startIdx), ...competitors.slice(0, startIdx)];
  }
  const rotatedIndexByCompId = new Map<string, number>();
  rotated.forEach((c, idx) => rotatedIndexByCompId.set(c.id, idx));

  const isCompNaturallyOnDuty = (compId: string, checkDateStr: string): boolean => {
    const idx = rotatedIndexByCompId.get(compId);
    if (idx === undefined) return false;
    const offset = diffDaysDateStr(checkDateStr, startDate);
    if (offset < 0) return false;
    return posMod(offset, cycleLengthDays) === idx || posMod(offset - 1, cycleLengthDays) === idx;
  };

  const getEffectiveReturnDate = (f: UsuarioFerias, compId: string): string => {
    let eff = f.dataRetorno;
    if (eff && getDayOfWeekUtc(eff) === 5) {
      const sat = addDaysDateStr(eff, 1);
      if (isCompNaturallyOnDuty(compId, sat)) {
        eff = sat;
      }
    }
    return eff;
  };

  const compById = new Map<string, PlantaoCompetitor>();
  const memberEntryByUserId = new Map<
    string,
    { member: PlantaoCompetitorMember; competitor: PlantaoCompetitor }
  >();
  for (const c of competitors) {
    compById.set(c.id, c);
    for (const m of c.membros) {
      if (!memberEntryByUserId.has(m.userId)) {
        memberEntryByUserId.set(m.userId, { member: m, competitor: c });
      }
    }
  }

  const daysTotal = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthStartStr = formatDateStr(year, month, 1);
  const monthEndStr = formatDateStr(year, month, daysTotal);
  const monthEndExclStr = addDaysDateStr(monthEndStr, 1);
  const todayStr = formatDateStr(
    referenceNow.getFullYear(),
    referenceNow.getMonth() + 1,
    referenceNow.getDate()
  );

  const isUserAbsentInWindow = (userId: string, compId: string, winStart: string, winEndExcl: string): boolean => {
    for (const f of feriasList) {
      if (f.userId !== userId || !f.dataInicio || !f.dataRetorno) continue;
      const effRet = getEffectiveReturnDate(f, compId);
      if (windowsOverlap(f.dataInicio, effRet, winStart, winEndExcl)) {
        return true;
      }
    }
    for (const a of afastamentosList) {
      if (!a.ativo || a.userId !== userId || !a.dataInicio) continue;
      if (isPatrimonial && a.podeParticiparPlantaoPatrimonial === true) continue;
      const aEndExcl = a.dataFim ? addDaysDateStr(a.dataFim, 1) : '9999-12-31';
      if (windowsOverlap(a.dataInicio, aEndExcl, winStart, winEndExcl)) {
        return true;
      }
    }
    return false;
  };

  const feriasById = new Map<string, UsuarioFerias>();
  for (const f of feriasList) {
    if (f.id) feriasById.set(f.id, f);
  }

  const activeTransfers: PlantaoActiveVacationTransfer[] = [];
  const pendingSuggestions: PlantaoVacationRebalancingSuggestion[] = [];
  const savedKeysHandled = new Set<string>();
  const revertedPendingEntries: Array<{
    rem: PlantaoRemanejamentoFerias;
    targetComp: PlantaoCompetitor;
    vacName: string;
    vacMasp?: string;
    previousDonorName?: string;
    dataInicio: string;
    dataRetorno: string;
  }> = [];

  // 1) Carrega remanejamentos salvos pelo gestor (aceitos / manuais / revertidos aguardando substituto)
  for (const r of remanejamentosFerias) {
    if (!r) continue;
    const vacEntry = r.vacationUserId ? memberEntryByUserId.get(r.vacationUserId) : undefined;
    const donorEntry = memberEntryByUserId.get(r.donorUserId);
    const targetComp = compById.get(r.targetCompetitorId) || vacEntry?.competitor;
    const donorComp = compById.get(r.donorCompetitorId) || donorEntry?.competitor;

    if (r.revertidoSemSubstituto) {
      if (r.feriasId && r.vacationUserId) {
        savedKeysHandled.add(`${r.feriasId}::${r.vacationUserId}`);
      }
      if (targetComp) {
        const linkedFerias = feriasById.get(r.feriasId);
        const dIni = linkedFerias?.dataInicio || r.dataInicio;
        const dRet = linkedFerias
          ? getEffectiveReturnDate(linkedFerias, targetComp.id)
          : r.dataRetorno;
        if (dIni && dRet && dRet > dIni) {
          revertedPendingEntries.push({
            rem: r,
            targetComp,
            vacName: vacEntry?.member.name || r.motivo || 'Plantão vago',
            vacMasp: vacEntry?.member.masp,
            previousDonorName: donorEntry?.member.name,
            dataInicio: dIni,
            dataRetorno: dRet
          });
        }
      }
      continue;
    }

    if (r.retornoConfirmado) {
      if (r.feriasId && r.vacationUserId) {
        savedKeysHandled.add(`${r.feriasId}::${r.vacationUserId}`);
      }
      continue;
    }

    if (!targetComp || !donorComp || !donorEntry || targetComp.id === donorComp.id) continue;

    const linkedFerias = feriasById.get(r.feriasId);
    const dataInicio = linkedFerias?.dataInicio || r.dataInicio;
    const dataRetorno = linkedFerias
      ? getEffectiveReturnDate(linkedFerias, targetComp.id)
      : r.dataRetorno;

    if (!dataInicio || !dataRetorno || dataRetorno <= dataInicio) continue;

    if (r.feriasId && r.vacationUserId) {
      savedKeysHandled.add(`${r.feriasId}::${r.vacationUserId}`);
    }
    activeTransfers.push({
      id: r.id,
      feriasId: r.feriasId,
      vacationUserId: r.vacationUserId || '',
      vacationUserName: vacEntry?.member.name || r.motivo || 'Distribuição nas Equipes',
      targetCompetitorId: targetComp.id,
      targetCompetitorLabel: targetComp.abreviacao,
      donorUserId: r.donorUserId,
      donorUserName: donorEntry.member.name,
      donorMasp: donorEntry.member.masp,
      donorCompetitorId: donorComp.id,
      donorCompetitorLabel: donorComp.abreviacao,
      dataInicio,
      dataRetorno,
      origem: r.origem,
      retornoConfirmado: false,
      isEndedInPeriod: dataRetorno <= todayStr,
      motivo: r.motivo
    });
  }

  // 2) Avalia todas as férias de integrantes da escala que se sobrepõem ao mês exibido
  interface CandidateVacation {
    ferias: UsuarioFerias;
    targetComp: PlantaoCompetitor;
    member: PlantaoCompetitorMember;
    winStart: string;
    winEnd: string;
  }

  const candidateVacations: CandidateVacation[] = [];
  for (const f of feriasList) {
    if (!f.userId || !f.dataInicio || !f.dataRetorno) continue;
    const entry = memberEntryByUserId.get(f.userId);
    if (!entry) continue;
    const effRet = getEffectiveReturnDate(f, entry.competitor.id);
    if (effRet <= f.dataInicio) continue;
    if (!windowsOverlap(f.dataInicio, effRet, monthStartStr, monthEndExclStr)) continue;
    candidateVacations.push({
      ferias: f,
      targetComp: entry.competitor,
      member: entry.member,
      winStart: f.dataInicio,
      winEnd: effRet
    });
  }

  // Prioriza férias em equipes com menor efetivo (solos primeiro) e mais antigas primeiro
  candidateVacations.sort((a, b) => {
    if (a.targetComp.membros.length !== b.targetComp.membros.length) {
      return a.targetComp.membros.length - b.targetComp.membros.length;
    }
    if (a.winStart !== b.winStart) return a.winStart.localeCompare(b.winStart);
    return a.member.name.localeCompare(b.member.name, 'pt-BR');
  });

  const isDonorBusyInWindow = (donorUserId: string, winStart: string, winEnd: string): boolean => {
    return activeTransfers.some(
      (t) => t.donorUserId === donorUserId && windowsOverlap(t.dataInicio, t.dataRetorno, winStart, winEnd)
    );
  };

  const countOutgoingFromCompInWindow = (compId: string, winStart: string, winEnd: string): number => {
    return activeTransfers.filter(
      (t) => t.donorCompetitorId === compId && windowsOverlap(t.dataInicio, t.dataRetorno, winStart, winEnd)
    ).length;
  };

  const countIncomingToCompInWindow = (compId: string, winStart: string, winEnd: string): number => {
    return activeTransfers.filter(
      (t) => t.targetCompetitorId === compId && windowsOverlap(t.dataInicio, t.dataRetorno, winStart, winEnd)
    ).length;
  };

  const cleanDesignatedId = designatedVacationCoverUserId ? String(designatedVacationCoverUserId).trim() : '';

  for (const cv of candidateVacations) {
    const dedupKey = `${cv.ferias.id}::${cv.member.userId}`;
    if (savedKeysHandled.has(dedupKey)) continue;

    // Efetivo ativo restante na equipe alvo durante o período de férias
    const targetNaturalActive = cv.targetComp.membros.filter(
      (m) => !isUserAbsentInWindow(m.userId, cv.targetComp.id, cv.winStart, cv.winEnd)
    ).length;
    const targetActiveCount = Math.max(
      0,
      targetNaturalActive +
        countIncomingToCompInWindow(cv.targetComp.id, cv.winStart, cv.winEnd) -
        countOutgoingFromCompInWindow(cv.targetComp.id, cv.winStart, cv.winEnd)
    );

    // Regra de equilíbrio sem horas extras: só há necessidade/viabilidade se existir outra equipe D com ativos(D) >= ativos(alvo) + 2
    const requiredDonorMinActive = targetActiveCount + 2;
    const eligibleDonors: PlantaoEligibleDonorOption[] = [];

    for (const dComp of competitors) {
      if (dComp.id === cv.targetComp.id) continue;
      const availableMembersInD = dComp.membros.filter(
        (m) =>
          !isUserAbsentInWindow(m.userId, dComp.id, cv.winStart, cv.winEnd) &&
          !isDonorBusyInWindow(m.userId, cv.winStart, cv.winEnd)
      );
      const effectiveDonorCompActive = Math.max(
        0,
        availableMembersInD.length + countIncomingToCompInWindow(dComp.id, cv.winStart, cv.winEnd)
      );
      if (effectiveDonorCompActive < requiredDonorMinActive) continue;

      for (const dm of availableMembersInD) {
        eligibleDonors.push({
          userId: dm.userId,
          userName: dm.name,
          masp: dm.masp,
          maspNumeric: parseMaspNumericValue(dm.masp),
          donorCompetitorId: dComp.id,
          donorCompetitorLabel: dComp.abreviacao,
          donorActiveCount: effectiveDonorCompActive,
          isDesignatedCover: Boolean(cleanDesignatedId && dm.userId === cleanDesignatedId)
        });
      }
    }

    if (eligibleDonors.length === 0) {
      // Nenhum outro plantão tem efetivo >= targetActiveCount + 2 (ex.: dupla ficando com 1 quando demais têm no máx. 2) -> sem necessidade de substituição
      continue;
    }

    // Ordenação: prioriza dias/equipes com MAIOR quantidade de integrantes ativos, e dentro destes, o MAIOR MASP
    eligibleDonors.sort((a, b) => {
      if (b.donorActiveCount !== a.donorActiveCount) return b.donorActiveCount - a.donorActiveCount;
      if (b.maspNumeric !== a.maspNumeric) return b.maspNumeric - a.maspNumeric;
      return a.userName.localeCompare(b.userName, 'pt-BR');
    });

    const suggestedDonor = eligibleDonors[0];

    // Se existe responsável automático por substituir férias configurado pelo gestor
    if (cleanDesignatedId) {
      const designatedOption = eligibleDonors.find((opt) => opt.userId === cleanDesignatedId);
      if (designatedOption) {
        activeTransfers.push({
          id: `auto-${cv.ferias.id}-${designatedOption.userId}`,
          feriasId: cv.ferias.id,
          vacationUserId: cv.member.userId,
          vacationUserName: cv.member.name,
          targetCompetitorId: cv.targetComp.id,
          targetCompetitorLabel: cv.targetComp.abreviacao,
          donorUserId: designatedOption.userId,
          donorUserName: designatedOption.userName,
          donorMasp: designatedOption.masp,
          donorCompetitorId: designatedOption.donorCompetitorId,
          donorCompetitorLabel: designatedOption.donorCompetitorLabel,
          dataInicio: cv.winStart,
          dataRetorno: cv.winEnd,
          origem: 'AUTO_DESIGNADO',
          retornoConfirmado: false,
          isEndedInPeriod: cv.winEnd <= todayStr
        });
        continue;
      }

      // Responsável automático não pôde assumir -> montar motivo claro e sugerir maior MASP da maior dupla/trio
      let designatedCoverUnavailableReason = '';
      const desEntry = memberEntryByUserId.get(cleanDesignatedId);
      if (cleanDesignatedId === cv.member.userId) {
        designatedCoverUnavailableReason =
          'O responsável automático por substituir férias está em férias neste período; sugerido o policial de maior MASP disponível na maior dupla/trio.';
      } else if (!desEntry) {
        designatedCoverUnavailableReason =
          'O responsável automático configurado não integra esta escala; sugerido o policial de maior MASP.';
      } else if (isUserAbsentInWindow(cleanDesignatedId, desEntry.competitor.id, cv.winStart, cv.winEnd)) {
        designatedCoverUnavailableReason = `Responsável automático (${desEntry.member.name}) encontra-se de férias ou afastado neste período.`;
      } else if (isDonorBusyInWindow(cleanDesignatedId, cv.winStart, cv.winEnd)) {
        designatedCoverUnavailableReason = `Responsável automático (${desEntry.member.name}) já está cobrindo outras férias neste período.`;
      } else if (desEntry.competitor.id === cv.targetComp.id) {
        designatedCoverUnavailableReason = `Responsável automático (${desEntry.member.name}) pertence ao mesmo plantão.`;
      } else {
        designatedCoverUnavailableReason = `Responsável automático (${desEntry.member.name}) não está em dupla/trio com excedente suficiente para remanejar sem desequilibrar a escala.`;
      }

      const reason =
        targetActiveCount === 0
          ? `${cv.member.name} concorre sozinho no plantão ${cv.targetComp.abreviacao} e entrará em férias. Sugerido desfazer temporariamente ${suggestedDonor.donorCompetitorLabel} (${suggestedDonor.donorActiveCount} ativos) e deslocar ${suggestedDonor.userName}${suggestedDonor.masp ? ` (MASP ${suggestedDonor.masp})` : ''} para cobrir o período sem gerar plantões extras.`
          : `Plantão ${cv.targetComp.abreviacao} ficará com ${targetActiveCount} ativo(s) enquanto ${suggestedDonor.donorCompetitorLabel} possui ${suggestedDonor.donorActiveCount} ativos. Sugerido remanejar ${suggestedDonor.userName}${suggestedDonor.masp ? ` (MASP ${suggestedDonor.masp})` : ''} para equilibrar a escala sem plantões extras.`;

      pendingSuggestions.push({
        feriasId: cv.ferias.id,
        vacationUserId: cv.member.userId,
        vacationUserName: cv.member.name,
        vacationUserMasp: cv.member.masp,
        targetCompetitorId: cv.targetComp.id,
        targetCompetitorLabel: cv.targetComp.abreviacao,
        targetActiveCount,
        dataInicio: cv.winStart,
        dataRetorno: cv.winEnd,
        suggestedDonor,
        eligibleDonors,
        reason,
        designatedCoverUnavailableReason
      });
      continue;
    }

    // Sem responsável automático definido -> gerar solicitação/sugestão para o gestor
    const reason =
      targetActiveCount === 0
        ? `${cv.member.name} está sozinho no plantão ${cv.targetComp.abreviacao} e entrará em férias. Solicita-se desfazer temporariamente ${suggestedDonor.donorCompetitorLabel} (${suggestedDonor.donorActiveCount} ativos) para que ${suggestedDonor.userName}${suggestedDonor.masp ? ` (maior MASP: ${suggestedDonor.masp})` : ' (maior MASP)'} assuma os plantões no período sem horas extras.`
        : `Plantão ${cv.targetComp.abreviacao} ficará com ${targetActiveCount} ativo(s) durante férias de ${cv.member.name}, enquanto ${suggestedDonor.donorCompetitorLabel} conta com ${suggestedDonor.donorActiveCount} ativos. Sugerido remanejar ${suggestedDonor.userName}${suggestedDonor.masp ? ` (maior MASP: ${suggestedDonor.masp})` : ''} para manter o equilíbrio sem plantões extras.`;

    pendingSuggestions.push({
      feriasId: cv.ferias.id,
      vacationUserId: cv.member.userId,
      vacationUserName: cv.member.name,
      vacationUserMasp: cv.member.masp,
      targetCompetitorId: cv.targetComp.id,
      targetCompetitorLabel: cv.targetComp.abreviacao,
      targetActiveCount,
      dataInicio: cv.winStart,
      dataRetorno: cv.winEnd,
      suggestedDonor,
      eligibleDonors,
      reason
    });
  }

  // 3) Sugestões de retorno à escala original ao término do período de férias
  const returnSuggestions: PlantaoVacationReturnSuggestion[] = [];
  for (const tr of activeTransfers) {
    if (tr.retornoConfirmado) continue;
    const endsInOrBeforeVisibleMonth = tr.dataRetorno <= monthEndStr || tr.dataRetorno <= todayStr;
    if (!endsInOrBeforeVisibleMonth) continue;
    returnSuggestions.push({
      transferId: tr.id,
      feriasId: tr.feriasId,
      donorUserId: tr.donorUserId,
      donorUserName: tr.donorUserName,
      donorCompetitorId: tr.donorCompetitorId,
      donorCompetitorLabel: tr.donorCompetitorLabel,
      targetCompetitorId: tr.targetCompetitorId,
      targetCompetitorLabel: tr.targetCompetitorLabel,
      vacationUserName: tr.vacationUserName,
      dataInicio: tr.dataInicio,
      dataRetorno: tr.dataRetorno,
      origem: tr.origem,
      alreadyEnded: tr.dataRetorno <= todayStr
    });
  }

  // 4) Detecção de vazios obrigatórios (qualquer dia/plantão que ficaria com 0 plantonistas por férias ou reversão)
  const computeVacantDatesInMonth = (compId: string, winStart: string, winEnd: string): string[] => {
    const dates: string[] = [];
    for (let d = 1; d <= daysTotal; d++) {
      const dStr = formatDateStr(year, month, d);
      if (dStr < winStart || dStr >= winEnd) continue;
      if (isCompNaturallyOnDuty(compId, dStr)) {
        dates.push(dStr);
      }
    }
    return dates;
  };

  const buildAllEligibleSubstitutes = (
    targetCompId: string,
    winStart: string,
    winEnd: string
  ): PlantaoEligibleDonorOption[] => {
    const list: PlantaoEligibleDonorOption[] = [];
    for (const dComp of competitors) {
      if (dComp.id === targetCompId) continue;
      const availableMembersInD = dComp.membros.filter(
        (m) =>
          !isUserAbsentInWindow(m.userId, dComp.id, winStart, winEnd) &&
          !isDonorBusyInWindow(m.userId, winStart, winEnd)
      );
      const effectiveDonorCompActive = Math.max(
        0,
        availableMembersInD.length + countIncomingToCompInWindow(dComp.id, winStart, winEnd)
      );
      for (const dm of availableMembersInD) {
        list.push({
          userId: dm.userId,
          userName: dm.name,
          masp: dm.masp,
          maspNumeric: parseMaspNumericValue(dm.masp),
          donorCompetitorId: dComp.id,
          donorCompetitorLabel: dComp.abreviacao,
          donorActiveCount: effectiveDonorCompActive,
          isDesignatedCover: Boolean(cleanDesignatedId && dm.userId === cleanDesignatedId)
        });
      }
    }
    list.sort((a, b) => {
      if (b.donorActiveCount !== a.donorActiveCount) return b.donorActiveCount - a.donorActiveCount;
      if (b.maspNumeric !== a.maspNumeric) return b.maspNumeric - a.maspNumeric;
      return a.userName.localeCompare(b.userName, 'pt-BR');
    });
    return list;
  };

  const mandatoryVacancies: PlantaoMandatoryVacancy[] = [];
  const mandatoryKeys = new Set<string>();

  // 4a) Reversões para a escala original que deixaram o plantão descoberto (vazio persistente)
  for (const rev of revertedPendingEntries) {
    const targetNaturalActive = rev.targetComp.membros.filter(
      (m) => !isUserAbsentInWindow(m.userId, rev.targetComp.id, rev.dataInicio, rev.dataRetorno)
    ).length;
    const targetActiveCount = Math.max(
      0,
      targetNaturalActive +
        countIncomingToCompInWindow(rev.targetComp.id, rev.dataInicio, rev.dataRetorno) -
        countOutgoingFromCompInWindow(rev.targetComp.id, rev.dataInicio, rev.dataRetorno)
    );
    if (targetActiveCount > 0) continue;

    const mKey = `${rev.rem.feriasId}::${rev.rem.vacationUserId || rev.targetComp.id}`;
    if (mandatoryKeys.has(mKey)) continue;
    mandatoryKeys.add(mKey);

    mandatoryVacancies.push({
      id: `vac-rev-${rev.rem.id}`,
      feriasId: rev.rem.feriasId,
      vacationUserId: rev.rem.vacationUserId,
      vacationUserName: rev.vacName,
      vacationUserMasp: rev.vacMasp,
      targetCompetitorId: rev.targetComp.id,
      targetCompetitorLabel: rev.targetComp.abreviacao,
      dataInicio: rev.dataInicio,
      dataRetorno: rev.dataRetorno,
      wasReverted: true,
      previousDonorUserId: rev.rem.donorUserId,
      previousDonorName: rev.previousDonorName,
      vacantDatesInMonth: computeVacantDatesInMonth(rev.targetComp.id, rev.dataInicio, rev.dataRetorno),
      eligibleSubstitutes: buildAllEligibleSubstitutes(rev.targetComp.id, rev.dataInicio, rev.dataRetorno)
    });
  }

  // 4b) Qualquer férias no mês que deixou um plantão com 0 plantonistas ativos (sem substituto)
  for (const cv of candidateVacations) {
    const mKey = `${cv.ferias.id}::${cv.member.userId}`;
    if (mandatoryKeys.has(mKey)) continue;

    const targetNaturalActive = cv.targetComp.membros.filter(
      (m) => !isUserAbsentInWindow(m.userId, cv.targetComp.id, cv.winStart, cv.winEnd)
    ).length;
    const targetActiveCount = Math.max(
      0,
      targetNaturalActive +
        countIncomingToCompInWindow(cv.targetComp.id, cv.winStart, cv.winEnd) -
        countOutgoingFromCompInWindow(cv.targetComp.id, cv.winStart, cv.winEnd)
    );
    if (targetActiveCount > 0) continue;

    const vacantDatesInMonth = computeVacantDatesInMonth(cv.targetComp.id, cv.winStart, cv.winEnd);
    if (vacantDatesInMonth.length === 0) continue;

    mandatoryKeys.add(mKey);
    mandatoryVacancies.push({
      id: `vac-fer-${cv.ferias.id}-${cv.member.userId}`,
      feriasId: cv.ferias.id,
      vacationUserId: cv.member.userId,
      vacationUserName: cv.member.name,
      vacationUserMasp: cv.member.masp,
      targetCompetitorId: cv.targetComp.id,
      targetCompetitorLabel: cv.targetComp.abreviacao,
      dataInicio: cv.winStart,
      dataRetorno: cv.winEnd,
      wasReverted: false,
      vacantDatesInMonth,
      eligibleSubstitutes: buildAllEligibleSubstitutes(cv.targetComp.id, cv.winStart, cv.winEnd)
    });
  }

  return {
    activeTransfers,
    pendingSuggestions,
    returnSuggestions,
    mandatoryVacancies
  };
}

/**
 * Gera o calendário mensal de plantões na regra 12x24 / 12x72, integrando:
 * - Férias Regulamentares e Férias-Prêmio (não escalando usuário em férias e exibindo "(Férias)" por equipe)
 * - Regra de retorno na sexta-feira com plantão no sábado
 * - Afastamentos (exibindo "(Afastado)" ou ocultando conforme escolha)
 * - 6º usuário substituto em equipe individual de 6 integrantes (não patrimonial)
 * - Remanejamento inteligente de férias em montagem livre (sem plantões extras)
 * - Status Oficial vs. Previsão (incluindo regra do dia 5 para o mês seguinte)
 */
export function generatePlantaoCalendarMonth(params: {
  year: number;
  month: number; // 1..12
  startDate: string; // YYYY-MM-DD
  startCompetitorId: string;
  competitors: PlantaoCompetitor[];
  substituteCompetitor?: PlantaoCompetitor | null;
  feriasList?: UsuarioFerias[];
  afastamentosList?: UsuarioAfastamento[];
  remanejamentosFerias?: PlantaoRemanejamentoFerias[];
  designatedVacationCoverUserId?: string | null;
  referenceNow?: Date;
  isPatrimonial?: boolean;
  horaInicioDiurno?: string;
  horaInicioNoturno?: string;
  holidayLocation?: HolidayLocationContext;
}): PlantaoMonthScheduleResult {
  const {
    year,
    month,
    startDate,
    startCompetitorId,
    competitors,
    substituteCompetitor = null,
    feriasList = [],
    afastamentosList = [],
    remanejamentosFerias = [],
    designatedVacationCoverUserId = null,
    referenceNow = new Date(),
    isPatrimonial = false,
    horaInicioDiurno = '07:00',
    horaInicioNoturno = '19:00',
    holidayLocation
  } = params;

  const diurnoNightMinutes = computeNightWindowMinutes(
    horaInicioDiurno,
    horaInicioNoturno,
    7 * 60,
    19 * 60
  );
  const noturnoNightMinutes = computeNightWindowMinutes(
    horaInicioNoturno,
    horaInicioDiurno,
    19 * 60,
    7 * 60
  );

  const count = competitors.length;
  const cycleLengthDays = count > 5 ? count : 5;
  const longRestHours = (cycleLengthDays - 2) * 24;

  let rotated: PlantaoCompetitor[] = [...competitors];
  if (count > 0) {
    const startIdx = competitors.findIndex((c) => c.id === startCompetitorId);
    if (startIdx > 0) {
      rotated = [...competitors.slice(startIdx), ...competitors.slice(0, startIdx)];
    }
  }

  const rotatedIndexByCompId = new Map<string, number>();
  rotated.forEach((c, idx) => rotatedIndexByCompId.set(c.id, idx));

  const isCompetitorNaturallyOnDutyOnDate = (compId: string, checkDateStr: string): boolean => {
    const idx = rotatedIndexByCompId.get(compId);
    if (idx === undefined) return false;
    const offset = diffDaysDateStr(checkDateStr, startDate);
    if (offset < 0) return false;
    return posMod(offset, cycleLengthDays) === idx || posMod(offset - 1, cycleLengthDays) === idx;
  };

  const statsByCompetitorId = new Map<string, PlantaoCompetitorMonthlyStats>();
  for (const c of competitors) {
    statsByCompetitorId.set(c.id, {
      competitorId: c.id,
      diurnos: 0,
      noturnos: 0,
      totalPlantoes: 0,
      totalHoras: 0,
      horasNoturnasMinutos: 0,
      horasNoturnas: 0,
      datasDiurno: [],
      datasNoturno: [],
      substituicoesAssumidas: 0
    });
  }
  if (substituteCompetitor) {
    statsByCompetitorId.set(substituteCompetitor.id, {
      competitorId: substituteCompetitor.id,
      diurnos: 0,
      noturnos: 0,
      totalPlantoes: 0,
      totalHoras: 0,
      horasNoturnasMinutos: 0,
      horasNoturnas: 0,
      datasDiurno: [],
      datasNoturno: [],
      substituicoesAssumidas: 0
    });
  }

  const fridayNotesMap = new Map<
    string,
    { userId: string; userName: string; originalReturnDate: string; effectiveSaturdayDate: string }
  >();

  const daysTotal = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth: PlantaoCalendarDay[] = [];
  let hasVacantSlots = false;

  const emptySlotInfo = (): PlantaoShiftSlotInfo => ({
    competitor: null,
    vacationMemberNames: [],
    afastadoVisibleMemberNames: [],
    fridayShiftReturnNames: []
  });

  const rebalancingPlan: PlantaoVacationRebalancingPlan = !substituteCompetitor
    ? computePlantaoVacationRebalancingPlan({
        year,
        month,
        startDate,
        startCompetitorId,
        competitors,
        feriasList,
        afastamentosList,
        remanejamentosFerias,
        designatedVacationCoverUserId,
        isPatrimonial,
        referenceNow
      })
    : { activeTransfers: [], pendingSuggestions: [], returnSuggestions: [], mandatoryVacancies: [] };

  const allScheduleMembers: PlantaoCompetitorMember[] = [];
  const memberByUserId = new Map<string, PlantaoCompetitorMember>();
  for (const c of competitors) {
    for (const m of c.membros) {
      if (!memberByUserId.has(m.userId)) {
        memberByUserId.set(m.userId, m);
        allScheduleMembers.push(m);
      }
    }
  }
  const baseShortNamesForTransfers = formatDisambiguatedFirstNames(
    allScheduleMembers.map((m) => ({ id: m.userId, name: m.name }))
  );
  const getMemberShortLabel = (m: PlantaoCompetitorMember): string => {
    if (m.scaleDisplayName) return capitalizeWord(m.scaleDisplayName);
    return baseShortNamesForTransfers.get(m.userId) || m.name.split(/\s+/)[0] || m.name;
  };

  const resolveSlot = (
    naturalComp: PlantaoCompetitor | null,
    dateStr: string,
    isCurrentMonth: boolean
  ): PlantaoShiftSlotInfo => {
    if (!naturalComp) return emptySlotInfo();

    const checkNatural = (dStr: string) => isCompetitorNaturallyOnDutyOnDate(naturalComp.id, dStr);

    const incomingTransfers = rebalancingPlan.activeTransfers.filter(
      (t) => t.targetCompetitorId === naturalComp.id && dateStr >= t.dataInicio && dateStr < t.dataRetorno
    );
    const outgoingTransfers = rebalancingPlan.activeTransfers.filter(
      (t) => t.donorCompetitorId === naturalComp.id && dateStr >= t.dataInicio && dateStr < t.dataRetorno
    );

    if (naturalComp.tipo === 'USUARIO') {
      const uid = naturalComp.id;
      const vac = getUserVacationOnDate({
        userId: uid,
        dateStr,
        feriasList,
        isNaturalTeamOnDutyOnDate: checkNatural
      });
      if (vac.shiftedFridayToSaturday && vac.ferias && vac.effectiveReturnDate && isCurrentMonth) {
        fridayNotesMap.set(`${uid}:${vac.ferias.id}`, {
          userId: uid,
          userName: naturalComp.nome,
          originalReturnDate: vac.ferias.dataRetorno,
          effectiveSaturdayDate: vac.effectiveReturnDate
        });
      }
      const afast = getUserAfastamentoOnDate(uid, dateStr, afastamentosList);
      // Em plantão patrimonial: se afastado E podeParticiparPlantaoPatrimonial === true, mantém escalado com aviso
      const afastBlocksShift =
        Boolean(afast) && !(isPatrimonial && afast?.podeParticiparPlantaoPatrimonial === true);

      if (vac.onVacation || afastBlocksShift) {
        // 1) Verifica se existe remanejamento inteligente de férias ativo para cobrir este plantão
        const coverTr = incomingTransfers[0];
        if (coverTr) {
          const donorMember = memberByUserId.get(coverTr.donorUserId);
          if (donorMember) {
            const donorShort = getMemberShortLabel(donorMember);
            const coveringComp: PlantaoCompetitor = {
              id: naturalComp.id,
              tipo: 'USUARIO',
              nome: donorMember.name,
              abreviacao: donorShort,
              colorIndex: 5,
              membros: [donorMember]
            };
            return {
              competitor: coveringComp,
              replacedCompetitor: naturalComp,
              isSubstitution: true,
              statusNote: `${donorShort} remanejado de ${coverTr.donorCompetitorLabel} p/ cobrir férias de ${naturalComp.abreviacao} (retorna em ${formatDateBr(coverTr.dataRetorno)})`,
              vacationMemberNames: vac.onVacation ? [naturalComp.nome] : [],
              afastadoVisibleMemberNames: afast && afast.exibirNaEscala ? [naturalComp.nome] : [],
              fridayShiftReturnNames: []
            };
          }
        }

        // 2) Check if legacy 6th substitute user can assume this shift!
        if (substituteCompetitor) {
          const subVac = getUserVacationOnDate({
            userId: substituteCompetitor.id,
            dateStr,
            feriasList,
            isNaturalTeamOnDutyOnDate: checkNatural
          });
          const subAfast = getUserAfastamentoOnDate(substituteCompetitor.id, dateStr, afastamentosList);
          const subAfastBlocks =
            Boolean(subAfast) && !(isPatrimonial && subAfast?.podeParticiparPlantaoPatrimonial === true);
          if (!subVac.onVacation && !subAfastBlocks) {
            return {
              competitor: substituteCompetitor,
              replacedCompetitor: naturalComp,
              isSubstitution: true,
              statusNote: vac.onVacation
                ? `Substituindo ${naturalComp.abreviacao} (Férias)`
                : isPatrimonial
                  ? `Substituindo ${naturalComp.abreviacao} (Afastado — impedido de plantão patrimonial)`
                  : `Substituindo ${naturalComp.abreviacao} (Afastado)`,
              vacationMemberNames: vac.onVacation ? [naturalComp.nome] : [],
              afastadoVisibleMemberNames: afast && afast.exibirNaEscala ? [naturalComp.nome] : [],
              fridayShiftReturnNames: []
            };
          }
        }

        // No substitute available
        if (afast && !afast.exibirNaEscala) {
          return {
            competitor: null,
            replacedCompetitor: naturalComp,
            isAfastadoVacant: true,
            hiddenAfastado: true,
            statusNote: isPatrimonial
              ? 'Turno vago (afastado — não pode participar do plantão patrimonial)'
              : 'Turno vago (policial afastado oculto da escala)',
            vacationMemberNames: [],
            afastadoVisibleMemberNames: [],
            fridayShiftReturnNames: []
          };
        }

        return {
          competitor: null,
          replacedCompetitor: naturalComp,
          isVacationVacant: vac.onVacation,
          isAfastadoVacant: Boolean(afastBlocksShift),
          statusNote: vac.onVacation
            ? `${naturalComp.abreviacao} (Férias — retirado da escala)`
            : isPatrimonial
              ? `${naturalComp.abreviacao} (Afastado — não pode plantão patrimonial)`
              : `${naturalComp.abreviacao} (Afastado)`,
          vacationMemberNames: vac.onVacation ? [naturalComp.nome] : [],
          afastadoVisibleMemberNames: afast && afast.exibirNaEscala ? [naturalComp.nome] : [],
          fridayShiftReturnNames: []
        };
      }

      // Caso o plantonista solo tenha sido remanejado manualmente para outra equipe neste período
      if (outgoingTransfers.length > 0 && incomingTransfers.length === 0) {
        const outTr = outgoingTransfers[0];
        return {
          competitor: null,
          replacedCompetitor: naturalComp,
          isVacationVacant: true,
          statusNote: `${naturalComp.abreviacao} remanejado p/ ${outTr.targetCompetitorLabel} — turno sem plantonista (substituição obrigatória)`,
          vacationMemberNames: [],
          afastadoVisibleMemberNames: [],
          fridayShiftReturnNames: []
        };
      }

      // Caso outro policial tenha sido remanejado manualmente para reforçar/distribuir junto com este plantonista solo
      if (incomingTransfers.length > 0) {
        const extraMembers: PlantaoCompetitorMember[] = [];
        for (const tr of incomingTransfers) {
          const dm = memberByUserId.get(tr.donorUserId);
          if (dm && dm.userId !== uid) extraMembers.push(dm);
        }
        if (extraMembers.length > 0) {
          const combinedMembers = [...naturalComp.membros, ...extraMembers];
          const combinedAbrev = combinedMembers.map((m) => getMemberShortLabel(m)).join('/');
          const combinedNome = combinedMembers.map((m) => m.name).join(' / ');
          const extraNote = incomingTransfers
            .map((tr) => {
              const dm = memberByUserId.get(tr.donorUserId);
              const dLbl = dm ? getMemberShortLabel(dm) : tr.donorUserName.split(/\s+/)[0];
              return `${dLbl} remanejado de ${tr.donorCompetitorLabel} (${tr.motivo || 'distribuição de equipe'}, retorna em ${formatDateBr(tr.dataRetorno)})`;
            })
            .join(' • ');
          return {
            competitor: {
              ...naturalComp,
              abreviacao: combinedAbrev,
              nome: combinedNome,
              colorIndex: 5,
              membros: combinedMembers
            },
            replacedCompetitor: naturalComp,
            isSubstitution: true,
            statusNote: extraNote,
            vacationMemberNames: [],
            afastadoVisibleMemberNames: [],
            fridayShiftReturnNames: vac.isReturningOnSaturdayShift ? [naturalComp.nome] : []
          };
        }
      }

      const liberatedAfastNote =
        isPatrimonial && afast && afast.podeParticiparPlantaoPatrimonial
          ? `${naturalComp.abreviacao} (Afastado das funções — liberado p/ plantão patrimonial)`
          : undefined;

      return {
        competitor: naturalComp,
        statusNote: liberatedAfastNote,
        vacationMemberNames: [],
        afastadoVisibleMemberNames: [],
        fridayShiftReturnNames: vac.isReturningOnSaturdayShift ? [naturalComp.nome] : []
      };
    }

    // EQUIPE or SUBEQUIPE mode: team remains scheduled; mark vacationing / afastado members
    const vacationMemberNames: string[] = [];
    const afastadoVisibleMemberNames: string[] = [];
    const fridayShiftReturnNames: string[] = [];
    const patrimonialBlockedAfastNames: string[] = [];
    const blockedUserIds = new Set<string>();

    for (const m of naturalComp.membros) {
      const vac = getUserVacationOnDate({
        userId: m.userId,
        dateStr,
        feriasList,
        isNaturalTeamOnDutyOnDate: checkNatural
      });
      if (vac.shiftedFridayToSaturday && vac.ferias && vac.effectiveReturnDate && isCurrentMonth) {
        fridayNotesMap.set(`${m.userId}:${vac.ferias.id}`, {
          userId: m.userId,
          userName: m.name,
          originalReturnDate: vac.ferias.dataRetorno,
          effectiveSaturdayDate: vac.effectiveReturnDate
        });
      }
      if (vac.onVacation) {
        vacationMemberNames.push(m.name);
        blockedUserIds.add(m.userId);
      } else if (vac.isReturningOnSaturdayShift) {
        fridayShiftReturnNames.push(m.name);
      }

      const afast = getUserAfastamentoOnDate(m.userId, dateStr, afastamentosList);
      if (afast) {
        if (isPatrimonial) {
          // Em plantão patrimonial, apenas quem tem "Não" em podeParticiparPlantaoPatrimonial é retirado
          if (afast.podeParticiparPlantaoPatrimonial !== true) {
            patrimonialBlockedAfastNames.push(m.name);
            afastadoVisibleMemberNames.push(m.name);
            blockedUserIds.add(m.userId);
          }
        } else {
          blockedUserIds.add(m.userId);
          if (afast.exibirNaEscala) {
            afastadoVisibleMemberNames.push(m.name);
          }
        }
      }
    }

    // Aplica remanejamentos temporários de férias (entrada de cobertura / saída temporária de dupla ou trio)
    if (incomingTransfers.length > 0 || outgoingTransfers.length > 0) {
      const outgoingUserIds = new Set(outgoingTransfers.map((t) => t.donorUserId));
      const remainingNaturalMembers = naturalComp.membros.filter(
        (m) => !blockedUserIds.has(m.userId) && !outgoingUserIds.has(m.userId)
      );
      const existingIds = new Set(remainingNaturalMembers.map((m) => m.userId));
      const incomingMembers: PlantaoCompetitorMember[] = [];
      for (const tr of incomingTransfers) {
        const dm = memberByUserId.get(tr.donorUserId);
        if (dm && !existingIds.has(dm.userId)) {
          existingIds.add(dm.userId);
          incomingMembers.push(dm);
        }
      }
      const effectiveMembers = [...remainingNaturalMembers, ...incomingMembers];

      const transferNotes: string[] = [];
      for (const tr of incomingTransfers) {
        const dm = memberByUserId.get(tr.donorUserId);
        const donorLbl = dm ? getMemberShortLabel(dm) : tr.donorUserName.split(/\s+/)[0];
        transferNotes.push(
          tr.vacationUserId
            ? `${donorLbl} remanejado de ${tr.donorCompetitorLabel} p/ cobrir férias de ${tr.vacationUserName.split(/\s+/)[0]} (retorna em ${formatDateBr(tr.dataRetorno)})`
            : `${donorLbl} remanejado de ${tr.donorCompetitorLabel} (${tr.motivo || 'distribuição de equipe'}, retorna em ${formatDateBr(tr.dataRetorno)})`
        );
      }
      for (const tr of outgoingTransfers) {
        const dm = memberByUserId.get(tr.donorUserId);
        const donorLbl = dm ? getMemberShortLabel(dm) : tr.donorUserName.split(/\s+/)[0];
        transferNotes.push(
          tr.vacationUserId
            ? `${donorLbl} remanejado p/ cobrir férias em ${tr.targetCompetitorLabel} (retorna em ${formatDateBr(tr.dataRetorno)})`
            : `${donorLbl} remanejado p/ ${tr.targetCompetitorLabel} (${tr.motivo || 'distribuição de equipe'}, retorna em ${formatDateBr(tr.dataRetorno)})`
        );
      }

      if (effectiveMembers.length === 0) {
        return {
          competitor: null,
          replacedCompetitor: naturalComp,
          isVacationVacant: vacationMemberNames.length > 0,
          isAfastadoVacant: (isPatrimonial ? patrimonialBlockedAfastNames : afastadoVisibleMemberNames).length > 0,
          statusNote: transferNotes.join(' • ') || `${naturalComp.abreviacao} indisponível`,
          vacationMemberNames,
          afastadoVisibleMemberNames,
          fridayShiftReturnNames
        };
      }

      const isUserNameListGroup = Boolean(naturalComp.isBinomio && naturalComp.nome.includes(' / '));
      let dynamicAbrev = naturalComp.abreviacao;
      let dynamicNome = naturalComp.nome;
      if (isUserNameListGroup) {
        dynamicAbrev = effectiveMembers.map((m) => getMemberShortLabel(m)).join('/');
        dynamicNome = effectiveMembers.map((m) => m.name).join(' / ');
      } else if (incomingMembers.length > 0) {
        const incLabels = incomingMembers.map((m) => getMemberShortLabel(m)).join('/');
        dynamicAbrev =
          remainingNaturalMembers.length === 0
            ? `${incLabels} (${naturalComp.abreviacao})`
            : `${naturalComp.abreviacao} + ${incLabels}`;
      }

      const dynamicComp: PlantaoCompetitor = {
        ...naturalComp,
        abreviacao: dynamicAbrev,
        nome: dynamicNome,
        colorIndex: incomingMembers.length > 0 ? 5 : naturalComp.colorIndex,
        membros: effectiveMembers
      };

      return {
        competitor: dynamicComp,
        replacedCompetitor: incomingMembers.length > 0 ? naturalComp : undefined,
        isSubstitution: incomingMembers.length > 0,
        statusNote: transferNotes.join(' • '),
        vacationMemberNames,
        afastadoVisibleMemberNames,
        fridayShiftReturnNames
      };
    }

    if (naturalComp.isBinomio && naturalComp.membros.length >= 1) {
      const blockedSet = new Set([
        ...vacationMemberNames,
        ...(isPatrimonial ? patrimonialBlockedAfastNames : afastadoVisibleMemberNames)
      ]);
      if (blockedSet.size >= naturalComp.membros.length) {
        const isSingle = naturalComp.membros.length === 1;
        return {
          competitor: null,
          replacedCompetitor: naturalComp,
          isVacationVacant: vacationMemberNames.length > 0,
          isAfastadoVacant: (isPatrimonial ? patrimonialBlockedAfastNames : afastadoVisibleMemberNames).length > 0,
          statusNote: isSingle
            ? `${naturalComp.abreviacao} (${vacationMemberNames.length > 0 ? 'Férias' : 'Afastado'})`
            : `${naturalComp.abreviacao} indisponível (${naturalComp.membros.map((m) => m.name).join(', ')})`,
          vacationMemberNames,
          afastadoVisibleMemberNames,
          fridayShiftReturnNames
        };
      }
    }

    let statusNote: string | undefined;
    if (naturalComp.isBinomio && naturalComp.membros.length >= 2) {
      const absentNames = Array.from(new Set([...vacationMemberNames, ...afastadoVisibleMemberNames]));
      if (absentNames.length > 0 && absentNames.length < naturalComp.membros.length) {
        const activePartners = naturalComp.membros.filter((m) => !absentNames.includes(m.name));
        if (activePartners.length > 0) {
          const absentText = absentNames
            .map((nm) => `${nm} (${vacationMemberNames.includes(nm) ? 'Férias' : 'Afastado'})`)
            .join(', ');
          statusNote = `${absentText} — cobertura por ${activePartners.map((p) => p.name).join(' / ')}`;
        }
      }
    }

    return {
      competitor: naturalComp,
      statusNote,
      vacationMemberNames,
      afastadoVisibleMemberNames,
      fridayShiftReturnNames
    };
  };

  const computeDay = (y: number, m: number, d: number, isCurrentMonth: boolean): PlantaoCalendarDay => {
    const dateStr = formatDateStr(y, m, d);
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const dayOffset = diffDaysDateStr(dateStr, startDate);
    const isBeforeStart = dayOffset < 0;

    let diurnoInfo = emptySlotInfo();
    let noturnoInfo = emptySlotInfo();

    if (!isBeforeStart && count > 0) {
      const diurnoIdx = posMod(dayOffset, cycleLengthDays);
      const noturnoIdx = posMod(dayOffset - 1, cycleLengthDays);
      const natDiurno = diurnoIdx < rotated.length ? rotated[diurnoIdx] : null;
      const natNoturno = noturnoIdx < rotated.length ? rotated[noturnoIdx] : null;

      diurnoInfo = resolveSlot(natDiurno, dateStr, isCurrentMonth);
      noturnoInfo = resolveSlot(natNoturno, dateStr, isCurrentMonth);

      if (isCurrentMonth) {
        if (!diurnoInfo.competitor || !noturnoInfo.competitor) hasVacantSlots = true;
        if (diurnoInfo.competitor) {
          const st = statsByCompetitorId.get(diurnoInfo.competitor.id);
          if (st) {
            st.diurnos += 1;
            st.totalPlantoes += 1;
            st.totalHoras += 12;
            st.horasNoturnasMinutos += diurnoNightMinutes;
            st.horasNoturnas = Math.round((st.horasNoturnasMinutos / 60) * 100) / 100;
            st.datasDiurno.push(d);
            if (diurnoInfo.isSubstitution) st.substituicoesAssumidas += 1;
          }
        }
        if (noturnoInfo.competitor) {
          const st = statsByCompetitorId.get(noturnoInfo.competitor.id);
          if (st) {
            st.noturnos += 1;
            st.totalPlantoes += 1;
            st.totalHoras += 12;
            st.horasNoturnasMinutos += noturnoNightMinutes;
            st.horasNoturnas = Math.round((st.horasNoturnasMinutos / 60) * 100) / 100;
            st.datasNoturno.push(d);
            if (noturnoInfo.isSubstitution) st.substituicoesAssumidas += 1;
          }
        }
      }
    }

    const holidayName = getHolidayName(dateStr, holidayLocation);
    const isWeekendOrHoliday = dayOfWeek === 0 || dayOfWeek === 6 || Boolean(holidayName);

    return {
      dateStr,
      dayOfMonth: d,
      dayOfWeek,
      isCurrentMonth,
      isBeforeStart,
      dayOffset,
      diurno: diurnoInfo.competitor,
      noturno: noturnoInfo.competitor,
      diurnoInfo,
      noturnoInfo,
      holidayName,
      isWeekendOrHoliday
    };
  };

  const allCells: PlantaoCalendarDay[] = [];
  if (firstDow > 0) {
    const prevMonthDate = new Date(Date.UTC(year, month - 1, 0));
    const prevYear = prevMonthDate.getUTCFullYear();
    const prevMonth = prevMonthDate.getUTCMonth() + 1;
    const prevDaysCount = prevMonthDate.getUTCDate();
    for (let i = firstDow - 1; i >= 0; i--) {
      allCells.push(computeDay(prevYear, prevMonth, prevDaysCount - i, false));
    }
  }

  for (let d = 1; d <= daysTotal; d++) {
    const dayObj = computeDay(year, month, d, true);
    daysInMonth.push(dayObj);
    allCells.push(dayObj);
  }

  const remainder = allCells.length % 7;
  if (remainder > 0) {
    const nextMonthDate = new Date(Date.UTC(year, month, 1));
    const nextYear = nextMonthDate.getUTCFullYear();
    const nextMonth = nextMonthDate.getUTCMonth() + 1;
    for (let d = 1; d <= 7 - remainder; d++) {
      allCells.push(computeDay(nextYear, nextMonth, d, false));
    }
  }

  const weeks: PlantaoCalendarDay[][] = [];
  for (let i = 0; i < allCells.length; i += 7) {
    weeks.push(allCells.slice(i, i + 7));
  }

  return {
    year,
    month,
    monthLabel: `${PT_MONTH_NAMES[month - 1] || ''} / ${year}`,
    cycleLengthDays,
    longRestHours,
    hasVacantSlots,
    officialStatus: getPlantaoMonthOfficialStatus(year, month, referenceNow),
    weeks,
    daysInMonth,
    statsByCompetitorId,
    substituteCompetitor,
    fridayToSaturdayNotes: Array.from(fridayNotesMap.values()),
    rebalancingPlan
  };
}

/**
 * Chave lógica de continuidade de uma escala:
 * - Escala de Equipes: uma linha contínua por unidade.
 * - Escala Individual: uma linha contínua por unidade + equipe.
 */
export function getPlantaoTrackKey(
  cfg: Pick<PlantaoEscalaConfig, 'unitId' | 'tipoEscala' | 'equipeUnicaId'>
): string {
  if (cfg.tipoEscala === 'ESCALA_INDIVIDUAL') {
    return `${cfg.unitId}::ESCALA_INDIVIDUAL::${cfg.equipeUnicaId || ''}`;
  }
  return `${cfg.unitId}::ESCALA_EQUIPES`;
}

/**
 * Ordena versões cronológicas de uma mesma escala (por dataInicio crescente; em empate, mais recente vence).
 */
export function sortPlantaoTrackVersions(configs: PlantaoEscalaConfig[]): PlantaoEscalaConfig[] {
  return [...configs].sort((a, b) => {
    const da = String(a.dataInicio || '');
    const db = String(b.dataInicio || '');
    if (da !== db) return da.localeCompare(db);
    const ta = String(a.updatedAt || a.createdAt || '');
    const tb = String(b.updatedAt || b.createdAt || '');
    return ta.localeCompare(tb);
  });
}

/**
 * Retorna a versão da escala vigente em uma data específica (a mais recente com dataInicio <= dateStr).
 * Enquanto não houver alteração posterior, mantém a última versão continuamente para todos os meses futuros.
 */
export function resolvePlantaoConfigForDate(
  versions: PlantaoEscalaConfig[],
  dateStr: string
): PlantaoEscalaConfig | null {
  if (!versions || versions.length === 0) return null;
  const sorted = sortPlantaoTrackVersions(versions);
  let active: PlantaoEscalaConfig | null = null;
  for (const v of sorted) {
    if (v.dataInicio && v.dataInicio <= dateStr) {
      active = v;
    }
  }
  return active;
}

export interface PlantaoTimelineMonthResult {
  schedule: PlantaoMonthScheduleResult;
  competitors: PlantaoCompetitor[];
  substituteCompetitor: PlantaoCompetitor | null;
  primaryVersion: PlantaoEscalaConfig | null;
  appliedVersions: PlantaoEscalaConfig[];
}

/**
 * Gera o calendário de qualquer mês respeitando a continuidade automática da escala:
 * - Uma escala salva se projeta indefinidamente para os meses futuros seguindo a mesma lógica 12x24 / 12x72.
 * - Caso haja uma alteração registrada a partir de uma data posterior, os dias/meses anteriores mantêm
 *   a escala original e os dias/meses a partir da nova data passam a seguir a escala alterada.
 */
export function generatePlantaoTimelineCalendarMonth(params: {
  versions: PlantaoEscalaConfig[];
  year: number;
  month: number; // 1..12
  equipes: EquipeUnidade[];
  allUsersById: Map<string, User>;
  feriasList?: UsuarioFerias[];
  afastamentosList?: UsuarioAfastamento[];
  referenceNow?: Date;
  isPatrimonial?: boolean;
  holidayLocation?: HolidayLocationContext;
}): PlantaoTimelineMonthResult {
  const {
    versions,
    year,
    month,
    equipes,
    allUsersById,
    feriasList = [],
    afastamentosList = [],
    referenceNow = new Date(),
    isPatrimonial = false,
    holidayLocation
  } = params;

  const sortedVersions = sortPlantaoTrackVersions(versions);
  const daysTotal = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthStartStr = formatDateStr(year, month, 1);
  const monthEndStr = formatDateStr(year, month, daysTotal);

  const buildForVersion = (cfg: PlantaoEscalaConfig) => {
    const built = buildPlantaoCompetitorsWithSubstitute({
      tipoEscala: cfg.tipoEscala,
      equipes,
      equipeUnicaId: cfg.equipeUnicaId,
      substitutoUserId: cfg.substitutoUserId,
      binomios: cfg.binomios,
      gruposLivres: cfg.gruposLivres,
      modoExibicao: cfg.modoExibicao,
      nomesEscalaPorUsuario: cfg.nomesEscalaPorUsuario,
      isPatrimonial,
      allUsersById,
      ordemCompetidores: cfg.ordemCompetidores
    });
    const effectiveStartId =
      cfg.competidorInicioId && built.competitors.some((c) => c.id === cfg.competidorInicioId)
        ? cfg.competidorInicioId
        : built.competitors[0]?.id || '';
    const sched = generatePlantaoCalendarMonth({
      year,
      month,
      startDate: cfg.dataInicio,
      startCompetitorId: effectiveStartId,
      competitors: built.competitors,
      substituteCompetitor: built.substituteCompetitor,
      feriasList,
      afastamentosList,
      remanejamentosFerias: cfg.remanejamentosFerias,
      designatedVacationCoverUserId: !built.substituteCompetitor ? cfg.substitutoUserId : null,
      referenceNow,
      isPatrimonial,
      horaInicioDiurno: cfg.horaInicioDiurno || '07:00',
      horaInicioNoturno: cfg.horaInicioNoturno || '19:00',
      holidayLocation
    });
    return { built, sched };
  };

  if (sortedVersions.length === 0) {
    return {
      schedule: generatePlantaoCalendarMonth({
        year,
        month,
        startDate: monthStartStr,
        startCompetitorId: '',
        competitors: [],
        feriasList,
        afastamentosList,
        referenceNow,
        holidayLocation
      }),
      competitors: [],
      substituteCompetitor: null,
      primaryVersion: null,
      appliedVersions: []
    };
  }

  // Determine which versions apply across days in this month
  const versionAtEnd = resolvePlantaoConfigForDate(sortedVersions, monthEndStr);
  const versionAtStart = resolvePlantaoConfigForDate(sortedVersions, monthStartStr);

  // If the entire month is before the very first version, render with first version (shows "Antes do início")
  if (!versionAtEnd) {
    const first = sortedVersions[0];
    const { built, sched } = buildForVersion(first);
    return {
      schedule: sched,
      competitors: built.competitors,
      substituteCompetitor: built.substituteCompetitor,
      primaryVersion: first,
      appliedVersions: []
    };
  }

  // Fast path: single version applies across the whole month (or only 1 version exists)
  const midMonthChanges = sortedVersions.filter(
    (v) => v.dataInicio > monthStartStr && v.dataInicio <= monthEndStr
  );
  if (
    sortedVersions.length === 1 ||
    (versionAtStart && versionAtStart.id === versionAtEnd.id && midMonthChanges.length === 0)
  ) {
    const { built, sched } = buildForVersion(versionAtEnd);
    return {
      schedule: sched,
      competitors: built.competitors,
      substituteCompetitor: built.substituteCompetitor,
      primaryVersion: versionAtEnd,
      appliedVersions: [versionAtEnd]
    };
  }

  // Mid-month transition path: merge day-by-day across versions active within [monthStartStr, monthEndStr]
  const cacheByVersionId = new Map<string, ReturnType<typeof buildForVersion>>();
  const getCached = (cfg: PlantaoEscalaConfig) => {
    const existing = cacheByVersionId.get(cfg.id);
    if (existing) return existing;
    const computed = buildForVersion(cfg);
    cacheByVersionId.set(cfg.id, computed);
    return computed;
  };

  const primaryComputed = getCached(versionAtEnd);
  const appliedMap = new Map<string, PlantaoEscalaConfig>();
  const mergedDaysInMonth: PlantaoCalendarDay[] = [];
  const mergedStats = new Map<string, PlantaoCompetitorMonthlyStats>();

  const ensureStat = (compId: string): PlantaoCompetitorMonthlyStats => {
    let st = mergedStats.get(compId);
    if (!st) {
      st = {
        competitorId: compId,
        diurnos: 0,
        noturnos: 0,
        totalPlantoes: 0,
        totalHoras: 0,
        horasNoturnasMinutos: 0,
        horasNoturnas: 0,
        datasDiurno: [],
        datasNoturno: [],
        substituicoesAssumidas: 0
      };
      mergedStats.set(compId, st);
    }
    return st;
  };

  for (const c of primaryComputed.built.competitors) ensureStat(c.id);
  if (primaryComputed.built.substituteCompetitor) {
    ensureStat(primaryComputed.built.substituteCompetitor.id);
  }

  let hasVacantSlots = false;
  const fridayNotesMap = new Map<
    string,
    { userId: string; userName: string; originalReturnDate: string; effectiveSaturdayDate: string }
  >();

  for (let d = 1; d <= daysTotal; d++) {
    const dateStr = formatDateStr(year, month, d);
    const activeCfg = resolvePlantaoConfigForDate(sortedVersions, dateStr);
    if (!activeCfg) {
      const fallbackDay = primaryComputed.sched.daysInMonth[d - 1];
      mergedDaysInMonth.push({
        ...fallbackDay,
        isBeforeStart: true,
        diurno: null,
        noturno: null,
        diurnoInfo: {
          competitor: null,
          vacationMemberNames: [],
          afastadoVisibleMemberNames: [],
          fridayShiftReturnNames: []
        },
        noturnoInfo: {
          competitor: null,
          vacationMemberNames: [],
          afastadoVisibleMemberNames: [],
          fridayShiftReturnNames: []
        }
      });
      continue;
    }

    appliedMap.set(activeCfg.id, activeCfg);
    const comp = getCached(activeCfg);
    const dayObj = comp.sched.daysInMonth[d - 1];
    mergedDaysInMonth.push(dayObj);

    for (const note of comp.sched.fridayToSaturdayNotes) {
      fridayNotesMap.set(`${note.userId}-${note.originalReturnDate}`, note);
    }

    if (!dayObj.isBeforeStart) {
      const cfgDiurnoNightMins = computeNightWindowMinutes(
        activeCfg.horaInicioDiurno || '07:00',
        activeCfg.horaInicioNoturno || '19:00',
        7 * 60,
        19 * 60
      );
      const cfgNoturnoNightMins = computeNightWindowMinutes(
        activeCfg.horaInicioNoturno || '19:00',
        activeCfg.horaInicioDiurno || '07:00',
        19 * 60,
        7 * 60
      );
      if (dayObj.diurnoInfo.competitor) {
        const st = ensureStat(dayObj.diurnoInfo.competitor.id);
        st.diurnos += 1;
        st.totalPlantoes += 1;
        st.totalHoras += 12;
        st.horasNoturnasMinutos += cfgDiurnoNightMins;
        st.horasNoturnas = Math.round((st.horasNoturnasMinutos / 60) * 100) / 100;
        st.datasDiurno.push(d);
        if (dayObj.diurnoInfo.isSubstitution) st.substituicoesAssumidas += 1;
      } else {
        hasVacantSlots = true;
      }
      if (dayObj.noturnoInfo.competitor) {
        const st = ensureStat(dayObj.noturnoInfo.competitor.id);
        st.noturnos += 1;
        st.totalPlantoes += 1;
        st.totalHoras += 12;
        st.horasNoturnasMinutos += cfgNoturnoNightMins;
        st.horasNoturnas = Math.round((st.horasNoturnasMinutos / 60) * 100) / 100;
        st.datasNoturno.push(d);
        if (dayObj.noturnoInfo.isSubstitution) st.substituicoesAssumidas += 1;
      } else {
        hasVacantSlots = true;
      }
    }
  }

  // Rebuild weeks preserving leading/trailing muted cells from primaryComputed
  const dayByDateStr = new Map(mergedDaysInMonth.map((day) => [day.dateStr, day]));
  const mergedWeeks: PlantaoCalendarDay[][] = primaryComputed.sched.weeks.map((week) =>
    week.map((cell) => (cell.isCurrentMonth && dayByDateStr.has(cell.dateStr) ? dayByDateStr.get(cell.dateStr)! : cell))
  );

  return {
    schedule: {
      ...primaryComputed.sched,
      hasVacantSlots,
      weeks: mergedWeeks,
      daysInMonth: mergedDaysInMonth,
      statsByCompetitorId: mergedStats,
      fridayToSaturdayNotes: Array.from(fridayNotesMap.values())
    },
    competitors: primaryComputed.built.competitors,
    substituteCompetitor: primaryComputed.built.substituteCompetitor,
    primaryVersion: versionAtEnd,
    appliedVersions: sortPlantaoTrackVersions(Array.from(appliedMap.values()))
  };
}

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export interface PlantaoPrintMonthItem {
  titulo: string;
  dataInicio: string;
  horaDiurno: string;
  horaNoturno: string;
  competidorInicioLabel: string;
  schedule: PlantaoMonthScheduleResult;
  competitors: PlantaoCompetitor[];
}

/**
 * Imprime a escala mensal (ou múltiplos meses), separando o calendário da relação
 * de equipes/plantonistas e integrantes em páginas distintas, com opção de imprimir
 * escala + componentes ou somente o calendário, utilizando iframe oculto (sem window.open).
 */
export function printPlantaoEscala(params: {
  titulo: string;
  unidadeNome: string;
  departamentoNome?: string;
  tipoEscalaLabel: string;
  dataInicio: string;
  horaDiurno: string;
  horaNoturno: string;
  competidorInicioLabel: string;
  schedule: PlantaoMonthScheduleResult;
  competitors: PlantaoCompetitor[];
  months?: PlantaoPrintMonthItem[];
  incluirComponentes?: boolean;
  feriasList?: UsuarioFerias[];
  afastamentosList?: UsuarioAfastamento[];
  geradoPorNome?: string;
  filterByCompetitorIds?: string[];
  filterLabel?: string;
  weatherDataset?: PlantaoWeatherDataset | null;
}): void {
  const {
    titulo,
    unidadeNome,
    departamentoNome,
    tipoEscalaLabel,
    dataInicio,
    horaDiurno,
    horaNoturno,
    competidorInicioLabel,
    schedule,
    competitors,
    months,
    incluirComponentes = true,
    feriasList = [],
    afastamentosList = [],
    geradoPorNome,
    filterByCompetitorIds,
    filterLabel,
    weatherDataset
  } = params;

  const itemsToPrint: PlantaoPrintMonthItem[] =
    months && months.length > 0
      ? months
      : [
          {
            titulo,
            dataInicio,
            horaDiurno,
            horaNoturno,
            competidorInicioLabel,
            schedule,
            competitors
          }
        ];

  const filterSet =
    filterByCompetitorIds && filterByCompetitorIds.length > 0
      ? new Set(filterByCompetitorIds)
      : null;

  const slotMatchesFilter = (slot: PlantaoShiftSlotInfo): boolean => {
    if (!filterSet) return true;
    if (slot.competitor && filterSet.has(slot.competitor.id)) return true;
    if (slot.replacedCompetitor && filterSet.has(slot.replacedCompetitor.id)) return true;
    return false;
  };

  const weekdayHeaders = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

  const sunSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" class="shift-icon" viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="#d97706" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';

  const renderShiftCellHtml = (
    slot: PlantaoShiftSlotInfo,
    prefix: 'D' | 'N',
    hora: string,
    dateStr?: string
  ): string => {
    const iconSvg =
      prefix === 'D' ? sunSvg : renderLunarPhaseSvgHtml(dateStr, '#059669', 11);
    const weatherCond = getShiftWeatherCondition(weatherDataset, dateStr, prefix);
    const weatherSvg = renderWeatherConditionSvgHtml(weatherCond, prefix, 11);
    const iconsHtml = `${iconSvg}${weatherSvg}`;
    if (slot.competitor) {
      const periodTheme = PLANTAO_SHIFT_PERIOD_THEME[prefix];
      const subSuffix = slot.isSubstitution ? ' (Subst.)' : '';
      const vacDot =
        slot.vacationMemberNames.length > 0 && !slot.isSubstitution ? ' • Férias' : '';
      const afastDot =
        slot.afastadoVisibleMemberNames.length > 0 && !slot.isSubstitution ? ' • Afast.' : '';
      return `<div class="shift-row" style="background:${periodTheme.printBg};border-color:${periodTheme.printBorder};color:${periodTheme.printText};">
        <span class="shift-tag">${iconsHtml}<span>${prefix} (${escapeHtml(hora)})</span></span>
        <strong class="shift-abrev">${escapeHtml(slot.competitor.abreviacao)}${escapeHtml(subSuffix)}${escapeHtml(vacDot)}${escapeHtml(afastDot)}</strong>
      </div>`;
    }
    if (slot.isVacationVacant && slot.replacedCompetitor) {
      return `<div class="shift-row shift-ferias">
        <span class="shift-tag">${iconsHtml}<span>${prefix}</span></span>
        <strong>${escapeHtml(slot.replacedCompetitor.abreviacao)} (Férias)</strong>
      </div>`;
    }
    if (slot.isAfastadoVacant && slot.replacedCompetitor && !slot.hiddenAfastado) {
      return `<div class="shift-row shift-afast">
        <span class="shift-tag">${iconsHtml}<span>${prefix}</span></span>
        <strong>${escapeHtml(slot.replacedCompetitor.abreviacao)} (Afastado)</strong>
      </div>`;
    }
    return `<div class="shift-row shift-vago"><span class="shift-tag">${iconsHtml}<span>${prefix}</span></span><span>Vago</span></div>`;
  };

  const issuedAtStr = new Date().toLocaleString('pt-BR');

  const pagesHtml = itemsToPrint
    .map((item) => {
      const itemSchedule = item.schedule;
      const itemCompetitors = item.competitors;
      const itemTitulo = item.titulo || titulo;
      const itemHoraDiurno = item.horaDiurno || horaDiurno;
      const itemHoraNoturno = item.horaNoturno || horaNoturno;
      const itemDataInicio = item.dataInicio || dataInicio;
      const itemCompetidorInicioLabel = item.competidorInicioLabel || competidorInicioLabel;
      const officialBannerClass = itemSchedule.officialStatus.isOfficial
        ? 'status-oficial'
        : 'status-previsao';

      const calendarRowsHtml = itemSchedule.weeks
        .map((week) => {
          const cells = week
            .map((day) => {
              if (!day.isCurrentMonth) {
                return `<td class="cell-muted"><div class="day-num muted">${day.dayOfMonth}</div></td>`;
              }
              const isSaturday = day.dayOfWeek === 6;
              const isSunday = day.dayOfWeek === 0;
              const isHoliday = Boolean(day.holidayName);
              const specialCellClass = isHoliday
                ? 'cell-holiday'
                : isSunday
                ? 'cell-sunday'
                : isSaturday
                ? 'cell-saturday'
                : '';
              const dayNumClass = isHoliday
                ? ' day-num-holiday'
                : isSunday
                ? ' day-num-sunday'
                : isSaturday
                ? ' day-num-saturday'
                : '';
              const badges: string[] = [];
              if (isHoliday) {
                badges.push(
                  `<span class="special-badge badge-holiday" title="${escapeHtml(day.holidayName || '')}">${escapeHtml(formatHolidayBadgeLabel(day.holidayName, 13))}</span>`
                );
              }
              if (isSunday) {
                badges.push('<span class="special-badge badge-sunday">DOMINGO</span>');
              } else if (isSaturday) {
                badges.push('<span class="special-badge badge-saturday">SÁBADO</span>');
              }
              const dayHeaderHtml = `<div class="day-header"><span class="day-num${dayNumClass}">${String(day.dayOfMonth).padStart(2, '0')}</span>${badges.length > 0 ? `<span class="day-badges">${badges.join('')}</span>` : ''}</div>`;
              if (day.isBeforeStart) {
                return `
                  <td class="cell-before ${specialCellClass}">
                    ${dayHeaderHtml}
                    <div class="before-lbl">Antes do início</div>
                  </td>
                `;
              }
              if (filterSet) {
                const showD = slotMatchesFilter(day.diurnoInfo);
                const showN = slotMatchesFilter(day.noturnoInfo);
                if (!showD && !showN) {
                  return `
                    <td class="cell-day ${specialCellClass}">
                      ${dayHeaderHtml}
                      <div class="before-lbl">Folga</div>
                    </td>
                  `;
                }
                return `
                  <td class="cell-day ${specialCellClass}">
                    ${dayHeaderHtml}
                    ${showD ? renderShiftCellHtml(day.diurnoInfo, 'D', itemHoraDiurno, day.dateStr) : '<div class="shift-row shift-placeholder" aria-hidden="true">&nbsp;</div>'}
                    ${showN ? renderShiftCellHtml(day.noturnoInfo, 'N', itemHoraNoturno, day.dateStr) : '<div class="shift-row shift-placeholder" aria-hidden="true">&nbsp;</div>'}
                  </td>
                `;
              }
              return `
                <td class="cell-day ${specialCellClass}">
                  ${dayHeaderHtml}
                  ${renderShiftCellHtml(day.diurnoInfo, 'D', itemHoraDiurno, day.dateStr)}
                  ${renderShiftCellHtml(day.noturnoInfo, 'N', itemHoraNoturno, day.dateStr)}
                </td>
              `;
            })
            .join('');
          return `<tr>${cells}</tr>`;
        })
        .join('');

      const calendarPageHtml = `
        <section class="print-page">
          <div class="header">
            <div>
              <h1 class="title">${escapeHtml(itemTitulo)} — ${escapeHtml(itemSchedule.monthLabel)}</h1>
              <div class="subtitle">
                <strong>Unidade:</strong> ${escapeHtml(unidadeNome)}
                ${departamentoNome ? ` &nbsp;|&nbsp; <strong>Departamento:</strong> ${escapeHtml(departamentoNome)}` : ''}
              </div>
            </div>
            <div class="meta-box">
              <div><strong>Modalidade:</strong> ${escapeHtml(tipoEscalaLabel)}</div>
              <div><strong>Início da Escala:</strong> ${escapeHtml(formatDateBr(itemDataInicio))} (${escapeHtml(itemCompetidorInicioLabel)})</div>
              ${filterLabel ? `<div><strong>Visualização:</strong> ${escapeHtml(filterLabel)}</div>` : ''}
            </div>
          </div>

          <div class="status-banner ${officialBannerClass}">
            <span>${escapeHtml(itemSchedule.officialStatus.badgeLabel)} — ${escapeHtml(itemSchedule.officialStatus.titleLabel)}</span>
            <span style="font-weight:500;">${escapeHtml(itemSchedule.officialStatus.notice)}</span>
          </div>

          <div class="regime-bar">
            <span><strong>Regime:</strong> 12h trabalho • 24h descanso • 12h trabalho • ${itemSchedule.longRestHours}h descanso</span>
            <span><span class="legend-swatch legend-day"></span><strong>Diurno (D):</strong> ${escapeHtml(itemHoraDiurno)} às ${escapeHtml(itemHoraNoturno)} &nbsp;|&nbsp; <span class="legend-swatch legend-night"></span><strong>Noturno (N):</strong> ${escapeHtml(itemHoraNoturno)} às ${escapeHtml(itemHoraDiurno)} &nbsp;|&nbsp; <span class="special-badge badge-saturday">SÁBADO</span> <span class="special-badge badge-sunday">DOMINGO</span> <span class="special-badge badge-holiday">FERIADO</span></span>
          </div>

          <table class="cal">
            <thead>
              <tr>
                ${weekdayHeaders.map((w) => `<th>${w}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${calendarRowsHtml}
            </tbody>
          </table>

          <div class="footer">
            <span>Emitido em ${escapeHtml(issuedAtStr)}${geradoPorNome ? ` por ${escapeHtml(geradoPorNome)}` : ''}</span>
            <span>Calendário — ${escapeHtml(itemSchedule.monthLabel)} • ${escapeHtml(itemSchedule.officialStatus.badgeLabel)} — Polícia Civil de Minas Gerais</span>
          </div>
        </section>
      `;

      if (!incluirComponentes) {
        return calendarPageHtml;
      }

      const baseTableCompetitors = itemSchedule.substituteCompetitor
        ? [...itemCompetitors, itemSchedule.substituteCompetitor]
        : itemCompetitors;
      const allTableCompetitors = filterSet
        ? baseTableCompetitors.filter((c) => filterSet.has(c.id))
        : baseTableCompetitors;

      const teamsRowsHtml = allTableCompetitors
        .map((c) => {
          if (c.tipo === 'USUARIO') {
            const stMonth = getUserMonthlyStatuses({
              userId: c.id,
              year: itemSchedule.year,
              month: itemSchedule.month,
              feriasList,
              afastamentosList
            });
            if (stMonth.shouldHideFromScale) return '';
          }

          const st = itemSchedule.statsByCompetitorId.get(c.id);

          const visibleMembers = c.membros.filter((m) => {
            const mStatus = getUserMonthlyStatuses({
              userId: m.userId,
              year: itemSchedule.year,
              month: itemSchedule.month,
              feriasList,
              afastamentosList
            });
            return !mStatus.shouldHideFromScale;
          });

          const teamFeriasSummaries: string[] = [];
          const teamAfastSummaries: string[] = [];

          const membrosHtml =
            visibleMembers.length > 0
              ? visibleMembers
                  .map((m) => {
                    const mStatus = getUserMonthlyStatuses({
                      userId: m.userId,
                      year: itemSchedule.year,
                      month: itemSchedule.month,
                      feriasList,
                      afastamentosList
                    });
                    const displayMemberShort = m.scaleDisplayName || m.name;
                    if (mStatus.feriasInMonth.length > 0) {
                      const periods = mStatus.feriasInMonth
                        .map((f) => `${formatDateBr(f.dataInicio)} a ${formatDateBr(f.dataRetorno)}`)
                        .join('; ');
                      teamFeriasSummaries.push(
                        `${escapeHtml(displayMemberShort)} (${escapeHtml(periods)})`
                      );
                    }
                    if (mStatus.afastamentosInMonth.length > 0) {
                      const periods = mStatus.afastamentosInMonth
                        .map((a) => {
                          const range = a.dataFim
                            ? `${formatDateBr(a.dataInicio)} a ${formatDateBr(a.dataFim)}`
                            : `desde ${formatDateBr(a.dataInicio)}`;
                          return a.motivo ? `${range} — ${a.motivo}` : range;
                        })
                        .join('; ');
                      teamAfastSummaries.push(
                        `${escapeHtml(displayMemberShort)} (${escapeHtml(periods)})`
                      );
                    }
                    const roleSuffix = m.isChefe
                      ? ' <strong>[Chefe]</strong>'
                      : m.isSegundoChefe
                      ? ' <strong>[2º Chefe]</strong>'
                      : '';
                    const feriasTag =
                      mStatus.feriasInMonth.length > 0
                        ? ` <span class="tag-ferias">(Férias: ${mStatus.feriasInMonth
                            .map((f) => `${formatDateBr(f.dataInicio)} a ${formatDateBr(f.dataRetorno)}`)
                            .join('; ')})</span>`
                        : '';
                    const afastTag =
                      mStatus.afastamentosInMonth.length > 0
                        ? ` <span class="tag-afast">(Afastado)</span>`
                        : '';
                    const maspPart = m.masp ? ` — MASP ${escapeHtml(m.masp)}` : '';
                    const cargoPart = m.cargo ? ` (${escapeHtml(m.cargo)})` : '';
                    const formattedMemberNameHtml = formatFullNameWithBoldScaleNameHtml(
                      m.name,
                      m.scaleDisplayName
                    );
                    return `<div class="member-line">• ${formattedMemberNameHtml}${roleSuffix}${cargoPart}${maspPart}${feriasTag}${afastTag}</div>`;
                  })
                  .join('')
              : '<span class="muted">Sem integrantes ativos exibidos</span>';

          const teamAbsencesHtml = [
            teamFeriasSummaries.length > 0
              ? `<div class="team-absence team-absence-ferias"><strong>Férias (${escapeHtml(itemSchedule.monthLabel)}):</strong> ${teamFeriasSummaries.join('; ')}</div>`
              : '',
            teamAfastSummaries.length > 0
              ? `<div class="team-absence team-absence-afast"><strong>Afastamento (${escapeHtml(itemSchedule.monthLabel)}):</strong> ${teamAfastSummaries.join('; ')}</div>`
              : ''
          ]
            .filter(Boolean)
            .join('');

          const compNomeHtml =
            c.tipo === 'USUARIO' && c.membros[0]
              ? isCustomScaleDisplayName(c.nome, c.membros[0].scaleDisplayName)
                ? formatFullNameWithBoldScaleNameHtml(c.nome, c.membros[0].scaleDisplayName)
                : `<strong>${escapeHtml(c.nome)}</strong>`
              : c.isBinomio && c.membros.length >= 2 && c.nome.includes(' / ')
                ? c.membros
                    .map((m) =>
                      isCustomScaleDisplayName(m.name, m.scaleDisplayName)
                        ? formatFullNameWithBoldScaleNameHtml(m.name, m.scaleDisplayName)
                        : `<strong>${escapeHtml(m.name)}</strong>`
                    )
                    .join(' / ')
                : `<strong>${escapeHtml(c.nome)}</strong>`;

          return `
            <tr>
              <td style="text-align:center;">
                <span class="abrev-pill" style="background:${PLANTAO_NEUTRAL_COMPETITOR_STYLE.printBg};border:1px solid ${PLANTAO_NEUTRAL_COMPETITOR_STYLE.printBorder};color:${PLANTAO_NEUTRAL_COMPETITOR_STYLE.printText};">
                  ${escapeHtml(c.abreviacao)}
                </span>
                ${c.isSubstitute ? '<div class="sub-meta"><strong>6º Substituto</strong></div>' : ''}
              </td>
              <td>
                ${compNomeHtml}
                ${c.isSubstitute ? '<div class="sub-meta">Substituto de férias/afastamentos</div>' : ''}
                ${c.chefeNome ? `<div class="sub-meta">Chefe: ${escapeHtml(c.chefeNome)}</div>` : ''}
                ${c.segundoChefeNome ? `<div class="sub-meta">2º Chefe: ${escapeHtml(c.segundoChefeNome)}</div>` : ''}
                ${teamAbsencesHtml}
              </td>
              <td>${membrosHtml}</td>
              <td style="text-align:center;font-family:monospace;">
                <div><strong>${st?.totalPlantoes || 0}</strong> plantões (${st?.totalHoras || 0}h)</div>
                <div class="sub-meta">${st?.diurnos || 0}D / ${st?.noturnos || 0}N</div>
                <div class="sub-meta night-hrs">${escapeHtml(formatNightHoursFromMinutes(st?.horasNoturnasMinutos || 0))} noturnas (22h–05h)</div>
                ${st?.substituicoesAssumidas ? `<div class="sub-meta">${st.substituicoesAssumidas} subst.</div>` : ''}
              </td>
            </tr>
          `;
        })
        .filter(Boolean)
        .join('');

      const scaleNameByUserId = new Map<string, string>();
      for (const c of allTableCompetitors) {
        for (const m of c.membros) {
          if (m.scaleDisplayName) scaleNameByUserId.set(m.userId, m.scaleDisplayName);
        }
      }

      const fridayNotesHtml =
        itemSchedule.fridayToSaturdayNotes.length > 0
          ? `<div class="note-box">
               <strong>Regra de Retorno de Férias (Sexta → Sábado):</strong>
               ${itemSchedule.fridayToSaturdayNotes
                 .map(
                   (n) =>
                     `${formatFullNameWithBoldScaleNameHtml(n.userName, scaleNameByUserId.get(n.userId))} (retorno original em sexta ${escapeHtml(formatDateBr(n.originalReturnDate))} transferido para o plantão da equipe em sábado ${escapeHtml(formatDateBr(n.effectiveSaturdayDate))})`
                 )
                 .join('; ')}.
             </div>`
          : '';

      const rebalancingTransfersForPrint = (
        itemSchedule.rebalancingPlan?.activeTransfers || []
      ).filter((tr) => !tr.retornoConfirmado);
      const rebalancingNotesHtml =
        rebalancingTransfersForPrint.length > 0
          ? `<div class="note-box" style="margin-top:6px;background:#f0f9ff;border-color:#0284c7;color:#0c4a6e;">
               <strong>Remanejamentos Temporários de Férias / Distribuição nas Equipes:</strong>
               ${rebalancingTransfersForPrint
                 .map((tr) =>
                   tr.vacationUserId
                     ? `${formatFullNameWithBoldScaleNameHtml(tr.donorUserName, scaleNameByUserId.get(tr.donorUserId))} (saído de ${escapeHtml(tr.donorCompetitorLabel)}) assume plantões de ${formatFullNameWithBoldScaleNameHtml(tr.vacationUserName, scaleNameByUserId.get(tr.vacationUserId))} (${escapeHtml(tr.targetCompetitorLabel)}) de ${escapeHtml(formatDateBr(tr.dataInicio))} a ${escapeHtml(formatDateBr(tr.dataRetorno))} — retorno à escala original em ${escapeHtml(formatDateBr(tr.dataRetorno))}`
                     : `${formatFullNameWithBoldScaleNameHtml(tr.donorUserName, scaleNameByUserId.get(tr.donorUserId))} (saído de ${escapeHtml(tr.donorCompetitorLabel)}) remanejado para ${escapeHtml(tr.targetCompetitorLabel)} (${escapeHtml(tr.motivo || 'distribuição nas equipes')}) de ${escapeHtml(formatDateBr(tr.dataInicio))} a ${escapeHtml(formatDateBr(tr.dataRetorno))} — retorno à escala original em ${escapeHtml(formatDateBr(tr.dataRetorno))}`
                 )
                 .join('; ')}.
             </div>`
          : '';

      const componentsPageHtml = `
        <section class="print-page">
          <div class="header">
            <div>
              <h1 class="title">${escapeHtml(itemTitulo)} — ${escapeHtml(itemSchedule.monthLabel)}</h1>
              <div class="subtitle">
                <strong>Componentes / Integrantes das Equipes e Plantonistas</strong> &nbsp;|&nbsp;
                <strong>Unidade:</strong> ${escapeHtml(unidadeNome)}
                ${departamentoNome ? ` &nbsp;|&nbsp; <strong>Departamento:</strong> ${escapeHtml(departamentoNome)}` : ''}
              </div>
            </div>
            <div class="meta-box">
              <div><strong>Modalidade:</strong> ${escapeHtml(tipoEscalaLabel)}</div>
              <div><strong>Referência:</strong> ${escapeHtml(itemSchedule.monthLabel)} (${escapeHtml(itemSchedule.officialStatus.badgeLabel)})</div>
              ${filterLabel ? `<div><strong>Visualização:</strong> ${escapeHtml(filterLabel)}</div>` : ''}
            </div>
          </div>

          <div class="section-title">Relação de Equipes / Plantonistas, Integrantes e Férias / Afastamentos (${escapeHtml(itemSchedule.monthLabel)})</div>
          <table class="teams">
            <thead>
              <tr>
                <th style="width: 11%; text-align:center;">Sigla / Nome</th>
                <th style="width: 26%;">Equipe / Plantonista e Férias / Afastamentos</th>
                <th style="width: 48%;">Integrantes</th>
                <th style="width: 15%; text-align:center;">Plantões no Mês</th>
              </tr>
            </thead>
            <tbody>
              ${teamsRowsHtml}
            </tbody>
          </table>

          ${fridayNotesHtml}
          ${rebalancingNotesHtml}

          <div class="footer">
            <span>Emitido em ${escapeHtml(issuedAtStr)}${geradoPorNome ? ` por ${escapeHtml(geradoPorNome)}` : ''}</span>
            <span>Componentes / Integrantes — ${escapeHtml(itemSchedule.monthLabel)} • ${escapeHtml(itemSchedule.officialStatus.badgeLabel)} — Polícia Civil de Minas Gerais</span>
          </div>
        </section>
      `;

      return `${calendarPageHtml}${componentsPageHtml}`;
    })
    .join('');

  const docTitlePeriod =
    itemsToPrint.length === 1
      ? itemsToPrint[0].schedule.monthLabel
      : `${itemsToPrint[0].schedule.monthLabel} a ${itemsToPrint[itemsToPrint.length - 1].schedule.monthLabel}`;

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1122, initial-scale=1.0" />
  <title>${escapeHtml(titulo)} — ${escapeHtml(docTitlePeriod)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    html {
      -webkit-text-size-adjust: 100%;
      text-size-adjust: 100%;
    }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 11px;
      width: 1047px;
      min-width: 1047px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-page {
      width: 1047px;
      min-width: 1047px;
      margin: 0 auto;
      page-break-after: always;
      break-after: page;
    }
    .print-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    @media print {
      html, body {
        width: 277mm !important;
        min-width: 277mm !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      .print-page {
        width: 277mm !important;
        min-width: 277mm !important;
      }
    }
    .header {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 8px;
      margin-bottom: 8px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
    }
    .title { font-size: 15px; font-weight: 800; margin: 0; text-transform: uppercase; }
    .subtitle { font-size: 10.5px; color: #334155; margin-top: 2px; }
    .meta-box { text-align: right; font-size: 9.5px; color: #334155; line-height: 1.45; }
    .status-banner {
      padding: 6px 10px;
      border-radius: 6px;
      margin-bottom: 8px;
      font-size: 10px;
      font-weight: 700;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }
    .status-oficial {
      background: #ecfdf5;
      border: 1.5px solid #059669;
      color: #065f46;
    }
    .status-previsao {
      background: #fffbeb;
      border: 1.5px solid #d97706;
      color: #92400e;
    }
    .regime-bar {
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 5px 10px;
      margin-bottom: 8px;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 9.5px;
    }
    table.cal {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      margin-bottom: 10px;
    }
    table.cal th {
      background: #0f172a;
      color: #ffffff;
      font-size: 9.5px;
      text-transform: uppercase;
      padding: 5px 4px;
      border: 1px solid #0f172a;
    }
    table.cal td {
      border: 1px solid #cbd5e1;
      vertical-align: top;
      padding: 4px;
      height: 62px;
    }
    .cell-muted { background: #f8fafc; }
    .cell-before { background: #f8fafc; color: #94a3b8; }
    .cell-saturday { background: #eef2ff; border-top: 2.5px solid #4f46e5 !important; }
    .cell-sunday { background: #fff1f2; border-top: 2.5px solid #e11d48 !important; }
    .cell-holiday { background: #fef2f2; border-top: 2.5px solid #dc2626 !important; }
    .day-header { display: flex; align-items: center; justify-content: space-between; gap: 3px; margin-bottom: 3px; }
    .day-badges { display: inline-flex; align-items: center; gap: 2px; flex-wrap: wrap; justify-content: flex-end; }
    .day-num { font-size: 10.5px; font-weight: 800; color: #0f172a; }
    .day-num.muted { color: #cbd5e1; margin-bottom: 3px; }
    .day-num-saturday { color: #3730a3; }
    .day-num-sunday { color: #be123c; }
    .day-num-holiday { color: #b91c1c; }
    .special-badge { font-size: 7px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.02em; border-radius: 3px; padding: 1px 4px; line-height: 1.1; }
    .badge-saturday { color: #3730a3; background: #e0e7ff; border: 1px solid #a5b4fc; }
    .badge-sunday { color: #be123c; background: #ffe4e6; border: 1px solid #fda4af; }
    .badge-holiday { color: #b91c1c; background: #fee2e2; border: 1px solid #fca5a5; }
    .before-lbl { font-size: 8.5px; font-style: italic; color: #94a3b8; }
    .shift-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 3px;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      padding: 2px 4px;
      margin-bottom: 2.5px;
      font-size: 9.5px;
      min-height: 18px;
      box-sizing: border-box;
      overflow: hidden;
    }
    .legend-swatch {
      display: inline-block;
      width: 11px;
      height: 8px;
      border-radius: 2px;
      vertical-align: middle;
      margin-right: 3px;
    }
    .legend-day { background: #fef3c7; border: 1px solid #d97706; }
    .legend-night { background: #d1fae5; border: 1px solid #059669; }
    .shift-placeholder { visibility: hidden; border-color: transparent; background: transparent; }
    .shift-tag { display: inline-flex; align-items: center; gap: 2.5px; font-size: 8px; opacity: 0.9; font-family: monospace; }
    .shift-icon { flex-shrink: 0; vertical-align: middle; }
    .shift-abrev { font-size: 9.5px; font-weight: 800; }
    .shift-vago { background: #f1f5f9; color: #64748b; border-style: dashed; }
    .shift-ferias { background: #fef3c7; color: #92400e; border-color: #f59e0b; border-style: dashed; }
    .shift-afast { background: #ffe4e6; color: #9f1239; border-color: #e11d48; border-style: dashed; }
    .section-title {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      margin: 6px 0 6px 0;
      padding-bottom: 3px;
      border-bottom: 1.5px solid #334155;
      page-break-after: avoid;
    }
    table.teams {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.5px;
    }
    table.teams th {
      background: #1e293b;
      color: #ffffff;
      text-align: left;
      padding: 5px 7px;
      border: 1px solid #1e293b;
      font-size: 9px;
      text-transform: uppercase;
    }
    table.teams td {
      border: 1px solid #cbd5e1;
      padding: 5px 7px;
      vertical-align: top;
    }
    table.teams tr { page-break-inside: avoid; }
    .abrev-pill {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 4px;
      font-weight: 800;
      font-size: 10.5px;
    }
    .team-absence {
      margin-top: 4px;
      padding: 3px 5px;
      border-radius: 4px;
      font-size: 8.5px;
      line-height: 1.35;
    }
    .team-absence-ferias {
      background: #fffbeb;
      border: 1px solid #f59e0b;
      color: #92400e;
    }
    .team-absence-afast {
      background: #fff1f2;
      border: 1px solid #e11d48;
      color: #9f1239;
    }
    .member-line { line-height: 1.4; }
    .tag-ferias { color: #b45309; font-weight: 700; }
    .tag-afast { color: #be123c; font-weight: 700; }
    .sub-meta { font-size: 8.5px; color: #475569; margin-top: 2px; }
    .night-hrs { color: #0369a1; font-weight: 700; }
    .muted { color: #64748b; font-style: italic; }
    .note-box {
      margin-top: 8px;
      padding: 6px 8px;
      background: #eff6ff;
      border: 1px solid #93c5fd;
      border-radius: 4px;
      font-size: 9.5px;
      color: #1e3a8a;
    }
    .footer {
      margin-top: 10px;
      font-size: 8.5px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
      border-top: 1px solid #cbd5e1;
      padding-top: 5px;
    }
  </style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;

  const fullDocTitle = `${titulo} — ${docTitlePeriod}`;
  const fileNameBase = `escala-plantao-${unidadeNome}-${docTitlePeriod}`;

  if (isMobilePrintEnvironment()) {
    void openMobileDesktopPrintExperience({
      html,
      docTitle: fullDocTitle,
      fileNameBase
    });
    return;
  }

  printDesktopHtmlViaIframe(html);
}
