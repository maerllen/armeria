import type {
  CftpAdequacaoConflitoPendente,
  CftpAdequacaoModalidade,
  CftpAdequacaoMovimentoResumo,
  CftpAdequacaoResumo,
  CftpAdequacaoStatus,
  CftpModuleScheduleRow,
  LessonPlanItem
} from '../types';

export interface ExternalRangeSlot {
  courseId: string;
  courseName?: string;
  turma: string;
  isoDate: string;
  startMin: number;
  endMin: number;
  horario: string;
}

export interface GeneratedHistoryDraft {
  turma: string;
  tipoOperacao:
    | 'AUTOMATICA'
    | 'OTIMIZACAO_IA'
    | 'MANUAL'
    | 'REVERSAO'
    | 'APROVACAO'
    | 'REJEICAO'
    | 'PRIORIDADE'
    | 'REPROCESSAMENTO'
    | 'ALERTA_CONFLITO';
  statusRegistro: 'APLICADA' | 'APROVADA' | 'REJEITADA' | 'REVERTIDA' | 'PENDENTE_ANALISE';
  aulaOriginalNum: number | null;
  atividadeOriginal: string | null;
  modalidadeOriginal: CftpAdequacaoModalidade | null;
  armamentoOriginal: string | null;
  dataOriginal: string | null;
  horarioOriginal: string | null;
  novaAulaNum: number | null;
  novaAtividade: string | null;
  novaModalidade: CftpAdequacaoModalidade | null;
  novoArmamento: string | null;
  dataAjustada: string | null;
  horarioAjustado: string | null;
  motivo: string;
  aulaCompensadaInfo: string | null;
  dataCompensacao: string | null;
  horarioCompensacao: string | null;
  situacaoTexto: string;
  escopoAdequacao?: string | null;
  cursoOrigemGatilhoId?: string | null;
  cursoOrigemGatilhoNome?: string | null;
  responsavelId?: string | null;
  responsavelNome?: string | null;
  justificativaManual?: string | null;
}

export interface RangeAdaptationEngineInput {
  courseId: string;
  scheduleRows: CftpModuleScheduleRow[];
  lessonsData: LessonPlanItem[];
  lessonsDataByTurmaKey?: Map<string, LessonPlanItem[]>;
  turmaPriorityOrder?: string[];
  preservedManualOverrides?: Map<string, { aulaEfetivaNum: number; aprovadoAdmin: number; motivo?: string | null }>;
  externalOccupiedSlots?: ExternalRangeSlot[];
  /** ISO date YYYY-MM-DD used to lock already-occurred past lessons when protectPastLessons is enabled */
  todayIso?: string;
  /** When true, lessons with isoDate < todayIso are locked and cannot be moved (used for in-progress courses) */
  protectPastLessons?: boolean;
  /** Optional scope tag for history entries (e.g., 'CURSO_ATUAL', 'OUTRO_CURSO_ANDAMENTO', 'OUTRO_CURSO_NAO_INICIADO') */
  escopoAdequacao?: string;
  cursoOrigemGatilhoId?: string | null;
  cursoOrigemGatilhoNome?: string | null;
}

export interface RangeAdaptationEngineResult {
  adaptedRows: CftpModuleScheduleRow[];
  summary: CftpAdequacaoResumo;
  historyEntries: GeneratedHistoryDraft[];
  resolvedPriorityOrder: string[];
}

export type WeaponBlockGroup = 'REVOLVER' | 'CALIBRE12' | 'PISTOLA' | 'OUTRO';

interface ParsedLessonMeta {
  lessonNumber: number;
  activity: string;
  modality: CftpAdequacaoModalidade;
  weapon: string;
  weaponGroup: WeaponBlockGroup;
}

interface InternalTurmaSlot {
  rowIndex: number;
  turmaRaw: string;
  turmaKey: string;
  isoDate: string;
  brDate: string;
  horarioRaw: string;
  slotKey: string;
  startMin: number;
  endMin: number;
  originalLessonNum: number;
  effectiveLessonNum: number;
  lockedFirstLesson: boolean;
  lockedPast: boolean;
  lockedManual: boolean;
  aprovadoAdmin: number;
  manualMotivo?: string | null;
}

export function normalizeTurmaKey(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

export function normalizeDateToIsoServer(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const dashBr = s.match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (dashBr) return `${dashBr[3]}-${dashBr[2]}-${dashBr[1]}`;
  return '';
}

export function formatIsoToBrDateServer(iso?: string | null): string {
  const clean = normalizeDateToIsoServer(iso);
  if (!clean) return String(iso || '').trim();
  const [y, m, d] = clean.split('-');
  return `${d}/${m}/${y}`;
}

export function parseHorarioWindowServer(raw?: string | null): {
  slotKey: string;
  startMin: number;
  endMin: number;
  order: number;
} {
  const text = String(raw || '').trim();
  const norm = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  // Extrai dois horários explícitos quando presentes (ex: "08:00 às 09:40", "08h às 10h", "13h30min - 15h10min")
  const timeMatches = Array.from(
    norm.matchAll(/(\d{1,2})\s*(?::|H)\s*(\d{2})?(?:\s*MIN)?/g)
  );
  if (timeMatches.length >= 2) {
    const h1 = Number(timeMatches[0][1]);
    const m1 = Number(timeMatches[0][2] || '0');
    const h2 = Number(timeMatches[1][1]);
    const m2 = Number(timeMatches[1][2] || '0');
    if (
      Number.isFinite(h1) &&
      Number.isFinite(m1) &&
      Number.isFinite(h2) &&
      Number.isFinite(m2) &&
      h1 >= 0 &&
      h1 <= 23 &&
      h2 >= 0 &&
      h2 <= 23
    ) {
      const startMin = h1 * 60 + m1;
      const endMin = h2 * 60 + m2 > startMin ? h2 * 60 + m2 : startMin + 100;
      const slotKey = deriveCanonicalSlotKey(startMin, norm);
      return { slotKey, startMin, endMin, order: startMin };
    }
  }

  // Fallback para slots padrão CFTP
  if (norm.includes('1O') || norm.includes('1º') || norm.includes('08:00') || norm.includes('8H')) {
    return { slotKey: 'slot1', startMin: 8 * 60, endMin: 9 * 60 + 40, order: 480 };
  }
  if (norm.includes('2O') || norm.includes('2º') || norm.includes('10:00') || norm.includes('10H')) {
    return { slotKey: 'slot2', startMin: 10 * 60, endMin: 11 * 60 + 40, order: 600 };
  }
  if (norm.includes('3O') || norm.includes('3º') || norm.includes('13:30') || norm.includes('13H')) {
    return { slotKey: 'slot3', startMin: 13 * 60 + 30, endMin: 15 * 60 + 10, order: 810 };
  }
  if (norm.includes('4O') || norm.includes('4º') || norm.includes('15:30') || norm.includes('15H')) {
    return { slotKey: 'slot4', startMin: 15 * 60 + 30, endMin: 17 * 60 + 10, order: 930 };
  }
  if (norm.includes('5O') || norm.includes('5º') || norm.includes('17:20') || norm.includes('17H') || norm.includes('NOITE') || norm.includes('EXTRA')) {
    return { slotKey: 'slot5', startMin: 17 * 60 + 20, endMin: 19 * 60, order: 1040 };
  }

  return { slotKey: `raw:${norm || '0'}`, startMin: 8 * 60, endMin: 9 * 60 + 40, order: 480 };
}

function deriveCanonicalSlotKey(startMin: number, normText: string): string {
  if (startMin >= 420 && startMin < 570) return 'slot1';
  if (startMin >= 570 && startMin < 750) return 'slot2';
  if (startMin >= 750 && startMin < 900) return 'slot3';
  if (startMin >= 900 && startMin < 1020) return 'slot4';
  if (startMin >= 1020) return 'slot5';
  return `min:${startMin}:${normText.slice(0, 12)}`;
}

export function timeWindowsOverlap(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && startB < endA;
}

export function isMeafScheduleRow(row: Pick<CftpModuleScheduleRow, 'sigla' | 'disciplina'>): boolean {
  const sig = String(row.sigla || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
  const disc = String(row.disciplina || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();

  if (sig === 'MEAF') return true;
  if (sig.startsWith('MEAF ') || sig.includes('MEAF')) return true;
  if (disc.includes('MANEJO E EMPREGO DE ARMAS') || disc.includes('ARMAS DE FOGO') || /\bMEAF\b/.test(disc)) {
    return true;
  }
  return false;
}

export function buildSlotOverrideKey(turmaRaw: string, dataRaw: string, horarioRaw: string): string {
  const tKey = normalizeTurmaKey(turmaRaw);
  const iso = normalizeDateToIsoServer(dataRaw);
  const win = parseHorarioWindowServer(horarioRaw);
  return `${tKey}|${iso}|${win.slotKey}`;
}

export function detectLessonWeaponGroup(textRaw: string): WeaponBlockGroup {
  const norm = String(textRaw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  if (/\bREVOLVER\b|\bREV\.?\b|\.38\b|\b38\s*SPL\b|\bCAL\.?\s*38\b|\bCALIBRE\s*38\b/.test(norm)) {
    return 'REVOLVER';
  }
  if (
    /\bCALIBRE\s*12\b|\bCAL\.?\s*12\b|\bESPINGARDA\b|\bESCOPETA\b|\b12\s*GA\b|\bGAUGE\s*12\b|\bPUMP\b/.test(norm)
  ) {
    return 'CALIBRE12';
  }
  if (/\bPISTOLA\b|\bPST\b|\bGLOCK\b|\b9\s*MM\b|\b9X19\b|\.40\b|\bPT\s*\d/.test(norm)) {
    return 'PISTOLA';
  }
  return 'OUTRO';
}

export function classifyLessonPlanItem(item: LessonPlanItem | undefined, fallbackNum: number): ParsedLessonMeta {
  if (!item) {
    return {
      lessonNumber: fallbackNum,
      activity: `Aula ${String(fallbackNum).padStart(2, '0')}`,
      modality: 'MANEJO',
      weapon: '',
      weaponGroup: 'OUTRO'
    };
  }

  const lessonNumber = Number(item.lessonNumber) > 0 ? Number(item.lessonNumber) : fallbackNum;
  const rawName = String(item.name || '').trim();
  const rawTitle = String(item.title || '').trim();
  const rawDesc = String(item.description || item.content || '').trim();

  let activity = rawTitle || rawName || `Aula ${String(lessonNumber).padStart(2, '0')}`;
  if (rawName && rawTitle && rawName.toLowerCase() !== rawTitle.toLowerCase()) {
    activity = rawName.toLowerCase().startsWith('aula') ? `${rawName} — ${rawTitle}` : `${rawName} (${rawTitle})`;
  } else if (!rawTitle && rawName && rawName.toLowerCase() === `aula ${lessonNumber}` && rawDesc) {
    activity = `${rawName} — ${rawDesc.slice(0, 80)}`;
  }

  // Extrai armamento utilizado
  let weapon = '';
  if (Array.isArray(item.weapons) && item.weapons.length > 0) {
    weapon = item.weapons
      .map(w => w.label || [w.weaponType, w.weaponModel, w.caliberName].filter(Boolean).join(' - '))
      .filter(Boolean)
      .join(', ');
  } else {
    weapon =
      String(item.weaponUsed || '').trim() ||
      [item.weaponType, item.weaponModel, item.caliberName].map(s => String(s || '').trim()).filter(Boolean).join(' - ');
  }

  // Classificação rigorosa da modalidade: TIRO vs MANEJO
  const cls = String(item.classification || '').toUpperCase().trim();
  const rangeAct = String(item.rangeActivityType || '').toUpperCase().trim();
  const evalType = String(item.avaliacaoTipo || '').toUpperCase().trim();
  const shots = Number(item.shotsPerStudent || 0);
  const textNorm = `${rawName} ${rawTitle} ${rawDesc}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  let modality: CftpAdequacaoModalidade = 'MANEJO';
  if (
    cls === 'TIRO' ||
    rangeAct === 'TIRO' ||
    evalType === 'PROVA_TIRO' ||
    evalType === 'RECUPERACAO' ||
    shots > 0
  ) {
    modality = 'TIRO';
  } else if (
    cls === 'MANEJO' ||
    cls === 'TEORICA' ||
    rangeAct === 'MANEJO'
  ) {
    modality = 'MANEJO';
  } else if (/\bTIRO\b|\bDISPARO\b|\bDISPAROS\b|\bPROVA PRATICA\b/.test(textNorm) && !/\bSEM TIRO\b|\bA SECO\b/.test(textNorm)) {
    modality = 'TIRO';
  }

  const weaponGroup = detectLessonWeaponGroup(`${rawName} ${rawTitle} ${weapon} ${rawDesc}`);

  return {
    lessonNumber,
    activity: activity.slice(0, 240),
    modality,
    weapon: weapon.slice(0, 240),
    weaponGroup
  };
}

function buildLessonLookup(lessonsData: LessonPlanItem[]): Map<number, ParsedLessonMeta> {
  const map = new Map<number, ParsedLessonMeta>();
  const arr = Array.isArray(lessonsData) ? lessonsData : [];
  arr.forEach((item, idx) => {
    const meta = classifyLessonPlanItem(item, idx + 1);
    map.set(meta.lessonNumber, meta);
  });
  return map;
}

function getLessonMeta(lookup: Map<number, ParsedLessonMeta>, lessonNum: number): ParsedLessonMeta {
  return (
    lookup.get(lessonNum) || {
      lessonNumber: lessonNum,
      activity: `Aula ${String(lessonNum).padStart(2, '0')}`,
      modality: 'MANEJO',
      weapon: '',
      weaponGroup: 'OUTRO'
    }
  );
}

/**
 * Motor determinístico e íntegro de adequação automática de horários do estande de tiro (CFTP / MEAF).
 * Garante capacidade unitária (1 turma por data/horário de TIRO), preserva integralmente o plano de ensino
 * de cada turma sem perder, excluir ou duplicar aulas e sem invadir horários de outras disciplinas.
 */
export function runCftpRangeAdaptationEngine(input: RangeAdaptationEngineInput): RangeAdaptationEngineResult {
  const {
    courseId,
    scheduleRows,
    lessonsData,
    lessonsDataByTurmaKey,
    turmaPriorityOrder = [],
    preservedManualOverrides = new Map(),
    externalOccupiedSlots = [],
    todayIso = '',
    protectPastLessons = false,
    escopoAdequacao = 'CURSO_ATUAL',
    cursoOrigemGatilhoId = null,
    cursoOrigemGatilhoNome = null
  } = input;

  const cleanTodayIso = normalizeDateToIsoServer(todayIso);

  const defaultLessonLookup = buildLessonLookup(lessonsData);
  const turmaLessonLookupMap = new Map<string, Map<number, ParsedLessonMeta>>();
  if (lessonsDataByTurmaKey) {
    for (const [tKey, items] of lessonsDataByTurmaKey.entries()) {
      turmaLessonLookupMap.set(normalizeTurmaKey(tKey), buildLessonLookup(items));
    }
  }
  const getTurmaLessonMeta = (turmaKey: string, lessonNum: number): ParsedLessonMeta => {
    const specific = turmaLessonLookupMap.get(turmaKey);
    return getLessonMeta(specific || defaultLessonLookup, lessonNum);
  };

  const adaptedRows: CftpModuleScheduleRow[] = scheduleRows.map(r => ({
    ...r,
    data: String(r.data || '').trim(),
    horario: String(r.horario || '').trim(),
    turma: String(r.turma || '').trim(),
    sigla: String(r.sigla || '').trim(),
    disciplina: String(r.disciplina || '').trim(),
    sala: String(r.sala || '').trim()
  }));

  // ETAPA 1 – LEITURA DA GRADE CURRICULAR (apenas aulas MEAF participam da adequação do estande)
  const slotsByTurma = new Map<string, InternalTurmaSlot[]>();
  const turmaDisplayByKey = new Map<string, string>();
  const firstAppearanceOrder: string[] = [];

  adaptedRows.forEach((row, idx) => {
    if (!isMeafScheduleRow(row)) return;
    const turmaKey = normalizeTurmaKey(row.turma);
    const isoDate = normalizeDateToIsoServer(row.data);
    if (!turmaKey || !isoDate) return;

    const win = parseHorarioWindowServer(row.horario);
    if (!slotsByTurma.has(turmaKey)) {
      slotsByTurma.set(turmaKey, []);
      turmaDisplayByKey.set(turmaKey, row.turma || turmaKey);
      firstAppearanceOrder.push(turmaKey);
    }
    slotsByTurma.get(turmaKey)!.push({
      rowIndex: idx,
      turmaRaw: row.turma || turmaKey,
      turmaKey,
      isoDate,
      brDate: formatIsoToBrDateServer(isoDate),
      horarioRaw: row.horario,
      slotKey: win.slotKey,
      startMin: win.startMin,
      endMin: win.endMin,
      originalLessonNum: 0,
      effectiveLessonNum: 0,
      lockedFirstLesson: false,
      lockedPast: Boolean(protectPastLessons && cleanTodayIso && isoDate < cleanTodayIso),
      lockedManual: false,
      aprovadoAdmin: 0
    });
  });

  const isSlotImmutable = (slot: InternalTurmaSlot): boolean =>
    Boolean(slot.lockedFirstLesson || slot.lockedPast || slot.lockedManual);

  // Ordenar cronologicamente os slots MEAF de cada turma e atribuir a grade original 1..M
  const allTurmaKeys = Array.from(slotsByTurma.keys());
  for (const tKey of allTurmaKeys) {
    const list = slotsByTurma.get(tKey)!;
    list.sort((a, b) => a.isoDate.localeCompare(b.isoDate) || a.startMin - b.startMin || a.rowIndex - b.rowIndex);
    list.forEach((slot, k) => {
      slot.originalLessonNum = k + 1;
      slot.effectiveLessonNum = k + 1;
      // REGRA INVIOLÁVEL: A 1ª aula (índice 0) nunca pode ser alterada — sempre será a prevista no cronograma
      if (k === 0) {
        slot.lockedFirstLesson = true;
      }
      // Para cursos em andamento, preservar exatamente a aula efetiva que já ocorreu no passado
      if (slot.lockedPast) {
        const prevEff = Number(adaptedRows[slot.rowIndex]?.aulaEfetivaNum || 0);
        if (prevEff >= 1 && prevEff <= list.length) {
          slot.effectiveLessonNum = prevEff;
        }
      }
    });

    // Garantir bijeção caso aulas passadas já tivessem alguma permutação prévia
    if (protectPastLessons && cleanTodayIso && list.some(s => s.lockedPast)) {
      const usedPast = new Set<number>();
      for (const s of list) {
        if (s.lockedPast) {
          if (usedPast.has(s.effectiveLessonNum)) {
            s.effectiveLessonNum = s.originalLessonNum;
          }
          usedPast.add(s.effectiveLessonNum);
        }
      }
      // Também manter aula 1 no índice 0 se não estiver travada no passado em outro slot
      if (list[0] && !list[0].lockedPast && !usedPast.has(1)) {
        list[0].effectiveLessonNum = 1;
        usedPast.add(1);
      }
      const remainingNums: number[] = [];
      for (let num = 1; num <= list.length; num++) {
        if (!usedPast.has(num)) remainingNums.push(num);
      }
      let remIdx = 0;
      for (let k = 0; k < list.length; k++) {
        const s = list[k];
        if (s.lockedPast || (k === 0 && s.effectiveLessonNum === 1)) continue;
        s.effectiveLessonNum = remainingNums[remIdx++];
      }
    }

    // Aplicar eventuais alterações manuais previamente aprovadas (preservando bijeção e aula 1 / aulas passadas)
    if (preservedManualOverrides.size > 0) {
      const assignedByIndex = new Map<number, { aulaEfetivaNum: number; aprovadoAdmin: number; motivo?: string | null }>();
      list.forEach((slot, k) => {
        if (k === 0 || slot.lockedPast) return;
        const key = `${tKey}|${slot.isoDate}|${slot.slotKey}`;
        const ov = preservedManualOverrides.get(key);
        if (ov && ov.aulaEfetivaNum >= 1 && ov.aulaEfetivaNum <= list.length) {
          assignedByIndex.set(k, ov);
        }
      });
      if (assignedByIndex.size > 0) {
        const usedLessons = new Set<number>();
        list.forEach((slot, k) => {
          if (k === 0 || slot.lockedPast) usedLessons.add(slot.effectiveLessonNum);
        });
        const validLocks = new Map<number, { aulaEfetivaNum: number; aprovadoAdmin: number; motivo?: string | null }>();
        for (const [k, ov] of assignedByIndex.entries()) {
          if (!usedLessons.has(ov.aulaEfetivaNum)) {
            usedLessons.add(ov.aulaEfetivaNum);
            validLocks.set(k, ov);
          }
        }
        const remainingLessons: number[] = [];
        for (let num = 1; num <= list.length; num++) {
          if (!usedLessons.has(num)) remainingLessons.push(num);
        }
        let remPtr = 0;
        list.forEach((slot, k) => {
          if (k === 0 || slot.lockedPast) return;
          const lock = validLocks.get(k);
          if (lock) {
            slot.effectiveLessonNum = lock.aulaEfetivaNum;
            slot.lockedManual = true;
            slot.aprovadoAdmin = lock.aprovadoAdmin;
            slot.manualMotivo = lock.motivo || null;
          } else {
            slot.effectiveLessonNum = remainingLessons[remPtr++];
          }
        });
      }
    }
  }

  // ETAPA 3 – PRIORIZAÇÃO (respeita prioridade configurada pelo admin; padrão = ordem natural de programação)
  const normCustomPriority = turmaPriorityOrder
    .map(t => normalizeTurmaKey(t))
    .filter(k => k && slotsByTurma.has(k));
  const naturalFallback = [...firstAppearanceOrder].sort((a, b) =>
    (turmaDisplayByKey.get(a) || a).localeCompare(turmaDisplayByKey.get(b) || b, 'pt-BR', {
      numeric: true,
      sensitivity: 'base'
    })
  );
  const resolvedPriorityOrder: string[] = Array.from(new Set([...normCustomPriority, ...naturalFallback]));
  const priorityRank = new Map<string, number>();
  resolvedPriorityOrder.forEach((tKey, idx) => priorityRank.set(tKey, idx));

  const historyEntries: GeneratedHistoryDraft[] = [];
  const unresolvedKeys = new Set<string>();
  const unresolvedList: CftpAdequacaoConflitoPendente[] = [];
  const detectedConflictKeys = new Set<string>();

  // Construir lista cronológica de todos os slots MEAF para detecção e resolução iterativa
  const allSlotsFlat: Array<{ turmaKey: string; indexInTurma: number; slot: InternalTurmaSlot }> = [];
  for (const tKey of resolvedPriorityOrder) {
    const list = slotsByTurma.get(tKey) || [];
    list.forEach((slot, idx) => {
      allSlotsFlat.push({ turmaKey: tKey, indexInTurma: idx, slot });
    });
  }

  const getAllUniqueDatesSorted = () =>
    Array.from(new Set(allSlotsFlat.map(x => x.slot.isoDate))).sort((a, b) => a.localeCompare(b));

  const sortedDates = getAllUniqueDatesSorted();

  // Helper para contar conflitos simultâneos de TIRO REAL em toda a grade (internos + externos)
  const countTotalRangeConflicts = (): number => {
    let total = 0;
    for (const isoDate of sortedDates) {
      const dayTiros = allSlotsFlat.filter(
        item =>
          item.slot.isoDate === isoDate &&
          getTurmaLessonMeta(item.turmaKey, item.slot.effectiveLessonNum).modality === 'TIRO'
      );
      const dayExt = externalOccupiedSlots.filter(ext => ext.isoDate === isoDate);
      for (let i = 0; i < dayTiros.length; i++) {
        for (let j = i + 1; j < dayTiros.length; j++) {
          if (
            timeWindowsOverlap(
              dayTiros[i].slot.startMin,
              dayTiros[i].slot.endMin,
              dayTiros[j].slot.startMin,
              dayTiros[j].slot.endMin
            )
          ) {
            total++;
          }
        }
        for (const ext of dayExt) {
          if (timeWindowsOverlap(dayTiros[i].slot.startMin, dayTiros[i].slot.endMin, ext.startMin, ext.endMin)) {
            total++;
          }
        }
      }
    }
    return total;
  };

  // Pré-computa as regras pedagógicas e de segurança de cada turma:
  // 1) HARD: Aulas de TIRO consecutivas no plano original NUNCA podem ser separadas ([L, L+1]).
  // 2) REGRA DE ACOPLAMENTO ÚNICA: O último MANEJO imediatamente anterior a uma aula/bloco de TIRO
  //    deve permanecer imediatamente antes desse TIRO ([ultimoManejo, tiro_1, ..., tiro_m]).
  // 3) HARD: A 1ª aula do cronograma (índice 0) NUNCA é alterada.
  // 4) HARD: Aulas já ocorridas no passado (quando protectPastLessons=true) e alterações manuais NUNCA são alteradas.
  interface TurmaCouplingMeta {
    consecutiveTiroPairs: Array<[number, number]>;
    precedingManejoPairs: Array<[number, number]>;
    precedingManejoSet: Set<number>;
    tiroToPrecedingManejo: Map<number, number>;
    tiroNextMap: Map<number, number>;
    tiroPrevMap: Map<number, number>;
  }

  const turmaCouplingByKey = new Map<string, TurmaCouplingMeta>();
  for (const tKey of resolvedPriorityOrder) {
    const list = slotsByTurma.get(tKey) || [];
    const consecutiveTiroPairs: Array<[number, number]> = [];
    const precedingManejoPairs: Array<[number, number]> = [];
    const precedingManejoSet = new Set<number>();
    const tiroToPrecedingManejo = new Map<number, number>();
    const tiroNextMap = new Map<number, number>();
    const tiroPrevMap = new Map<number, number>();

    for (let num = 1; num <= list.length; num++) {
      const mCur = getTurmaLessonMeta(tKey, num);
      if (mCur.modality !== 'TIRO') continue;
      if (num > 1) {
        const mPrev = getTurmaLessonMeta(tKey, num - 1);
        if (mPrev.modality === 'TIRO') {
          consecutiveTiroPairs.push([num - 1, num]);
          tiroNextMap.set(num - 1, num);
          tiroPrevMap.set(num, num - 1);
        } else if (mPrev.modality === 'MANEJO') {
          precedingManejoPairs.push([num - 1, num]);
          precedingManejoSet.add(num - 1);
          tiroToPrecedingManejo.set(num, num - 1);
        }
      }
    }

    turmaCouplingByKey.set(tKey, {
      consecutiveTiroPairs,
      precedingManejoPairs,
      precedingManejoSet,
      tiroToPrecedingManejo,
      tiroNextMap,
      tiroPrevMap
    });
  }

  // Validador de invariantes para qualquer ordem candidata de aulas numa turma
  const validateCandidateOrder = (
    tKey: string,
    slots: InternalTurmaSlot[],
    candidateOrder: number[],
    requirePrecedingManejo: boolean
  ): boolean => {
    if (candidateOrder.length !== slots.length) return false;
    const posOf = new Map<number, number>();
    for (let i = 0; i < candidateOrder.length; i++) {
      const num = candidateOrder[i];
      if (posOf.has(num)) return false;
      posOf.set(num, i);
      if (isSlotImmutable(slots[i]) && num !== slots[i].effectiveLessonNum) {
        return false;
      }
    }

    const coupling = turmaCouplingByKey.get(tKey);
    if (!coupling) return true;

    // 1) HARD: NUNCA separar duas aulas de TIRO consecutivas
    for (const [a, b] of coupling.consecutiveTiroPairs) {
      const pa = posOf.get(a);
      const pb = posOf.get(b);
      if (pa === undefined || pb === undefined) return false;
      // Só tolera se já estivesse travado separadamente por edição manual/passado
      const pinnedSep = isSlotImmutable(slots[pa]) || isSlotImmutable(slots[pb]);
      if (!pinnedSep && pb !== pa + 1) return false;
    }

    // 2) REGRA DE ACOPLAMENTO ÚNICA: O manejo imediatamente anterior ao tiro deve permanecer junto ao tiro
    if (requirePrecedingManejo) {
      for (const [m, t] of coupling.precedingManejoPairs) {
        const pm = posOf.get(m);
        const pt = posOf.get(t);
        if (pm === undefined || pt === undefined) return false;
        const mLocked = isSlotImmutable(slots[pm]);
        const tLocked = isSlotImmutable(slots[pt]);
        if (!mLocked && !tLocked && pt !== pm + 1) return false;
        // Se apenas o manejo está travado no índice 0 (Aula 1) e t ainda está colado, manter acoplado enquanto requirePrecedingManejo=true
        if (mLocked && !tLocked && pt !== pm + 1) return false;
      }
    }

    return true;
  };

  // Identifica a unidade atômica contígua [uStart..uEnd] que contém um slot de TIRO no índice `k`
  const getAtomicUnitBoundsForTiro = (
    tKey: string,
    slots: InternalTurmaSlot[],
    k: number,
    includePrecedingManejo: boolean
  ): { start: number; end: number; hasImmutable: boolean } => {
    const coupling = turmaCouplingByKey.get(tKey);
    let start = k;
    let end = k;

    // Expande para trás em aulas de TIRO consecutivas
    while (start > 0) {
      const curNum = slots[start].effectiveLessonNum;
      const prevNum = slots[start - 1].effectiveLessonNum;
      if (coupling?.tiroPrevMap.get(curNum) === prevNum) {
        start--;
      } else {
        break;
      }
    }
    // Expande para frente em aulas de TIRO consecutivas
    while (end + 1 < slots.length) {
      const curNum = slots[end].effectiveLessonNum;
      const nextNum = slots[end + 1].effectiveLessonNum;
      if (coupling?.tiroNextMap.get(curNum) === nextNum) {
        end++;
      } else {
        break;
      }
    }
    // Inclui o MANEJO imediatamente anterior ao primeiro TIRO da sequência
    if (includePrecedingManejo && start > 0) {
      const firstTiroNum = slots[start].effectiveLessonNum;
      const expectedPrevManejo = coupling?.tiroToPrecedingManejo.get(firstTiroNum);
      if (expectedPrevManejo && slots[start - 1].effectiveLessonNum === expectedPrevManejo) {
        start--;
      }
    }

    let hasImmutable = false;
    for (let p = start; p <= end; p++) {
      if (isSlotImmutable(slots[p])) {
        hasImmutable = true;
        break;
      }
    }
    return { start, end, hasImmutable };
  };

  // Particiona um intervalo contíguo de slots desbloqueados em unidades atômicas
  // ([ultimoManejo, tiro_1..tiro_m] ou [tiro_1..tiro_m] ou aula individual de manejo livre)
  const partitionIntoAtomicUnits = (
    tKey: string,
    slots: InternalTurmaSlot[],
    includePrecedingManejo: boolean
  ): Array<{ start: number; end: number; lessons: number[]; hasTiro: boolean; immutable: boolean }> => {
    const coupling = turmaCouplingByKey.get(tKey);
    const units: Array<{ start: number; end: number; lessons: number[]; hasTiro: boolean; immutable: boolean }> = [];
    let i = 0;
    while (i < slots.length) {
      if (isSlotImmutable(slots[i])) {
        const meta = getTurmaLessonMeta(tKey, slots[i].effectiveLessonNum);
        units.push({
          start: i,
          end: i,
          lessons: [slots[i].effectiveLessonNum],
          hasTiro: meta.modality === 'TIRO',
          immutable: true
        });
        i++;
        continue;
      }

      const curNum = slots[i].effectiveLessonNum;
      const curMeta = getTurmaLessonMeta(tKey, curNum);

      // Caso A: este slot é o manejo imediatamente anterior ao próximo slot (que é TIRO e desbloqueado)
      if (
        includePrecedingManejo &&
        curMeta.modality === 'MANEJO' &&
        i + 1 < slots.length &&
        !isSlotImmutable(slots[i + 1]) &&
        coupling?.tiroToPrecedingManejo.get(slots[i + 1].effectiveLessonNum) === curNum
      ) {
        let end = i + 1;
        while (
          end + 1 < slots.length &&
          !isSlotImmutable(slots[end + 1]) &&
          coupling?.tiroNextMap.get(slots[end].effectiveLessonNum) === slots[end + 1].effectiveLessonNum
        ) {
          end++;
        }
        units.push({
          start: i,
          end,
          lessons: slots.slice(i, end + 1).map(s => s.effectiveLessonNum),
          hasTiro: true,
          immutable: false
        });
        i = end + 1;
        continue;
      }

      // Caso B: início de sequência contígua de TIRO
      if (curMeta.modality === 'TIRO') {
        let end = i;
        while (
          end + 1 < slots.length &&
          !isSlotImmutable(slots[end + 1]) &&
          coupling?.tiroNextMap.get(slots[end].effectiveLessonNum) === slots[end + 1].effectiveLessonNum
        ) {
          end++;
        }
        units.push({
          start: i,
          end,
          lessons: slots.slice(i, end + 1).map(s => s.effectiveLessonNum),
          hasTiro: true,
          immutable: false
        });
        i = end + 1;
        continue;
      }

      // Caso C: aula de MANEJO livre
      units.push({
        start: i,
        end: i,
        lessons: [curNum],
        hasTiro: false,
        immutable: false
      });
      i++;
    }
    return units;
  };

  // Helper para coletar turmas atualmente em conflito de TIRO
  const getConflictedTurmaKeysNow = (): Set<string> => {
    const conflicted = new Set<string>();
    for (const isoDate of sortedDates) {
      const dayTiros = allSlotsFlat.filter(
        item =>
          item.slot.isoDate === isoDate &&
          getTurmaLessonMeta(item.turmaKey, item.slot.effectiveLessonNum).modality === 'TIRO'
      );
      const dayExt = externalOccupiedSlots.filter(ext => ext.isoDate === isoDate);
      for (let i = 0; i < dayTiros.length; i++) {
        for (let j = i + 1; j < dayTiros.length; j++) {
          if (
            timeWindowsOverlap(
              dayTiros[i].slot.startMin,
              dayTiros[i].slot.endMin,
              dayTiros[j].slot.startMin,
              dayTiros[j].slot.endMin
            )
          ) {
            conflicted.add(dayTiros[i].turmaKey);
            conflicted.add(dayTiros[j].turmaKey);
          }
        }
        for (const ext of dayExt) {
          if (timeWindowsOverlap(dayTiros[i].slot.startMin, dayTiros[i].slot.endMin, ext.startMin, ext.endMin)) {
            conflicted.add(dayTiros[i].turmaKey);
          }
        }
      }
    }
    return conflicted;
  };

  const blockMovedMotivoByRowIndex = new Map<number, string>();

  // ETAPAS 2, 4 e 5 – Adequação padrão preservando [último manejo + tiro(s) consecutivo(s)] e Aula 1
  const runStandardManejoPasses = (maxPassesLimit: number) => {
    for (let pass = 0; pass < maxPassesLimit; pass++) {
      let changedInPass = false;

      for (const isoDate of sortedDates) {
        const dayTiroSlots = allSlotsFlat
          .filter(item => {
            if (item.slot.isoDate !== isoDate) return false;
            const meta = getTurmaLessonMeta(item.turmaKey, item.slot.effectiveLessonNum);
            return meta.modality === 'TIRO';
          })
          .sort(
            (a, b) =>
              a.slot.startMin - b.slot.startMin ||
              (priorityRank.get(a.turmaKey) ?? 9999) - (priorityRank.get(b.turmaKey) ?? 9999)
          );

        if (dayTiroSlots.length === 0) continue;

        const dayExternalSlots = externalOccupiedSlots.filter(ext => ext.isoDate === isoDate);
        const keptTiroSlots: Array<{ turmaKey: string; indexInTurma: number; slot: InternalTurmaSlot }> = [];

        const orderedCandidates = [...dayTiroSlots].sort((a, b) => {
          const aLock = isSlotImmutable(a.slot);
          const bLock = isSlotImmutable(b.slot);
          if (aLock !== bLock) return aLock ? -1 : 1;
          return (
            a.slot.startMin - b.slot.startMin ||
            (priorityRank.get(a.turmaKey) ?? 9999) - (priorityRank.get(b.turmaKey) ?? 9999)
          );
        });

        for (const candidate of orderedCandidates) {
          const conflictWithExternal = dayExternalSlots.find(ext =>
            timeWindowsOverlap(candidate.slot.startMin, candidate.slot.endMin, ext.startMin, ext.endMin)
          );
          const conflictWithKept = keptTiroSlots.find(kept =>
            timeWindowsOverlap(candidate.slot.startMin, candidate.slot.endMin, kept.slot.startMin, kept.slot.endMin)
          );

          if (!conflictWithExternal && !conflictWithKept) {
            keptTiroSlots.push(candidate);
            continue;
          }

          const conflictEventKey = `${isoDate}|${candidate.slot.startMin}-${candidate.slot.endMin}|${candidate.turmaKey}|L${candidate.slot.effectiveLessonNum}`;
          detectedConflictKeys.add(conflictEventKey);

          const turmaSlots = slotsByTurma.get(candidate.turmaKey)!;
          const k = candidate.indexInTurma;
          const displacedTiroNum = candidate.slot.effectiveLessonNum;
          const displacedTiroMeta = getTurmaLessonMeta(candidate.turmaKey, displacedTiroNum);

          if (isSlotImmutable(candidate.slot)) {
            keptTiroSlots.push(candidate);
            continue;
          }

          // Identificar a unidade acoplada [último manejo, tiro_1, ..., tiro_m]
          const unit = getAtomicUnitBoundsForTiro(candidate.turmaKey, turmaSlots, k, true);
          if (unit.hasImmutable) {
            keptTiroSlots.push(candidate);
            continue;
          }

          const coupling = turmaCouplingByKey.get(candidate.turmaKey);
          const snapshot = turmaSlots.map(s => s.effectiveLessonNum);
          const currentConflicts = countTotalRangeConflicts();

          // Localizar a próxima aula de MANEJO livre (que não esteja acoplada a outro tiro) após unit.end
          let appliedManejoIdx = -1;
          let appliedOrder: number[] | null = null;
          for (let j = unit.end + 1; j < turmaSlots.length; j++) {
            if (isSlotImmutable(turmaSlots[j])) continue;
            const numJ = turmaSlots[j].effectiveLessonNum;
            const metaJ = getTurmaLessonMeta(candidate.turmaKey, numJ);
            if (metaJ.modality !== 'MANEJO') continue;
            // Não arrancar o manejo acoplado de um tiro subsequente
            if (
              coupling?.precedingManejoSet.has(numJ) &&
              j + 1 < turmaSlots.length &&
              coupling?.tiroToPrecedingManejo.get(turmaSlots[j + 1].effectiveLessonNum) === numJ
            ) {
              continue;
            }

            // Construir ordem rotacionando a aula livre `j` para antes de `unit.start` (mantendo apenas índices desbloqueados)
            const unlockedChain: number[] = [];
            for (let idxPos = unit.start; idxPos <= j; idxPos++) {
              if (!isSlotImmutable(turmaSlots[idxPos])) unlockedChain.push(idxPos);
            }
            if (unlockedChain.length < 2) continue;

            const candidateOrder = [...snapshot];
            const movedManejoNum = candidateOrder[unlockedChain[unlockedChain.length - 1]];
            for (let c = unlockedChain.length - 1; c >= 1; c--) {
              candidateOrder[unlockedChain[c]] = candidateOrder[unlockedChain[c - 1]];
            }
            candidateOrder[unlockedChain[0]] = movedManejoNum;

            if (!validateCandidateOrder(candidate.turmaKey, turmaSlots, candidateOrder, true)) {
              continue;
            }

            // Verificar se este deslocamento não piora os conflitos (ou resolve o conflito atual)
            for (let p = 0; p < turmaSlots.length; p++) {
              turmaSlots[p].effectiveLessonNum = candidateOrder[p];
            }
            const nextConflicts = countTotalRangeConflicts();
            for (let p = 0; p < turmaSlots.length; p++) {
              turmaSlots[p].effectiveLessonNum = snapshot[p];
            }

            // Aceitar se reduziu conflitos globais OU deslocou este tiro para fora do slot atual sem piorar conflitos
            if (nextConflicts < currentConflicts || (nextConflicts <= currentConflicts && j === unit.end + 1)) {
              appliedManejoIdx = j;
              appliedOrder = candidateOrder;
              break;
            }
          }

          if (appliedManejoIdx === -1 || !appliedOrder) {
            keptTiroSlots.push(candidate);
            continue;
          }

          const manejoLessonNum = snapshot[appliedManejoIdx];
          const manejoMeta = getTurmaLessonMeta(candidate.turmaKey, manejoLessonNum);

          for (let p = 0; p < turmaSlots.length; p++) {
            turmaSlots[p].effectiveLessonNum = appliedOrder[p];
          }

          const newTiroPos = appliedOrder.indexOf(displacedTiroNum);
          const compSlot = turmaSlots[newTiroPos >= 0 ? newTiroPos : Math.min(k + 1, turmaSlots.length - 1)];
          const motivoConflito = conflictWithExternal
            ? `Conflito de utilização do estande de tiro com ${conflictWithExternal.courseName || 'outro CFTP'} (Turma ${conflictWithExternal.turma}). Bloco [manejo prévio + tiro] preservado intacto.`
            : `Conflito de utilização do estande de tiro (prioridade mantida para Turma ${conflictWithKept!.slot.turmaRaw}). Bloco [manejo prévio + tiro] preservado intacto.`;

          historyEntries.push({
            turma: candidate.slot.turmaRaw,
            tipoOperacao: 'AUTOMATICA',
            statusRegistro: 'APLICADA',
            aulaOriginalNum: displacedTiroNum,
            atividadeOriginal: displacedTiroMeta.activity,
            modalidadeOriginal: 'TIRO',
            armamentoOriginal: displacedTiroMeta.weapon || null,
            dataOriginal: candidate.slot.brDate,
            horarioOriginal: candidate.slot.horarioRaw,
            novaAulaNum: turmaSlots[k].effectiveLessonNum,
            novaAtividade: getTurmaLessonMeta(candidate.turmaKey, turmaSlots[k].effectiveLessonNum).activity,
            novaModalidade: getTurmaLessonMeta(candidate.turmaKey, turmaSlots[k].effectiveLessonNum).modality,
            novoArmamento: getTurmaLessonMeta(candidate.turmaKey, turmaSlots[k].effectiveLessonNum).weapon || null,
            dataAjustada: candidate.slot.brDate,
            horarioAjustado: candidate.slot.horarioRaw,
            motivo: motivoConflito,
            aulaCompensadaInfo: `Aula ${String(displacedTiroNum).padStart(2, '0')} (${displacedTiroMeta.activity}) reprogramada em conjunto com seu manejo prévio para ${compSlot.brDate} (${compSlot.horarioRaw}), antecipando Aula ${String(manejoLessonNum).padStart(2, '0')} (${manejoMeta.activity}).`,
            dataCompensacao: compSlot.brDate,
            horarioCompensacao: compSlot.horarioRaw,
            situacaoTexto: 'Adequação automática realizada (manejo prévio e tiro mantidos juntos).',
            escopoAdequacao,
            cursoOrigemGatilhoId,
            cursoOrigemGatilhoNome
          });

          changedInPass = true;
          break;
        }

        if (changedInPass) break;
      }

      if (!changedInPass) break;
    }
  };

  // PASSO 1 – Adequação padrão acoplada ([último manejo, tiro(s) consecutivo(s)])
  const maxPasses = Math.max(20, allSlotsFlat.length * 4);
  runStandardManejoPasses(maxPasses);

  // PASSO 2 – BLOCOS INTACTOS DE ARMAMENTO (Revólver e Calibre 12) entre aulas de Pistola
  // Nunca altera a 1ª aula (índice 0), aulas passadas ou travadas manualmente, e nunca separa
  // blocos Revólver/Calibre 12 nem viola [último manejo + tiro(s) consecutivo(s)].
  const findContiguousWeaponBlocks = (
    turmaKey: string,
    slots: InternalTurmaSlot[]
  ): Array<{ group: 'REVOLVER' | 'CALIBRE12'; startIdx: number; endIdx: number }> => {
    const blocks: Array<{ group: 'REVOLVER' | 'CALIBRE12'; startIdx: number; endIdx: number }> = [];
    let i = 1; // Índice 0 (1ª aula do cronograma) é estritamente imutável
    while (i < slots.length) {
      const meta = getTurmaLessonMeta(turmaKey, slots[i].effectiveLessonNum);
      if (meta.weaponGroup === 'REVOLVER' || meta.weaponGroup === 'CALIBRE12') {
        const grp = meta.weaponGroup;
        const start = i;
        let hasTiro = meta.modality === 'TIRO';
        let hasImmutable = isSlotImmutable(slots[i]);
        while (i + 1 < slots.length) {
          const nextMeta = getTurmaLessonMeta(turmaKey, slots[i + 1].effectiveLessonNum);
          if (nextMeta.weaponGroup !== grp) break;
          i++;
          if (nextMeta.modality === 'TIRO') hasTiro = true;
          if (isSlotImmutable(slots[i])) hasImmutable = true;
        }
        const end = i;
        if (hasTiro && !hasImmutable) {
          blocks.push({ group: grp, startIdx: start, endIdx: end });
        }
      }
      i++;
    }
    return blocks;
  };

  const maxBlockPasses = 30;
  for (let bPass = 0; bPass < maxBlockPasses; bPass++) {
    const currentConflicts = countTotalRangeConflicts();
    if (currentConflicts === 0) break;

    const conflictedTurmaKeys = getConflictedTurmaKeysNow();
    const candidateTurmas = Array.from(conflictedTurmaKeys).sort(
      (a, b) => (priorityRank.get(b) ?? 0) - (priorityRank.get(a) ?? 0)
    );

    let bestMove: {
      turmaKey: string;
      group: 'REVOLVER' | 'CALIBRE12';
      startIdx: number;
      endIdx: number;
      targetStart: number;
      newLessonsOrder: number[];
      newConflicts: number;
      placedBetweenPistola: boolean;
      movedForward: boolean;
      distance: number;
      turmaRank: number;
    } | null = null;

    for (const tKey of candidateTurmas) {
      const slots = slotsByTurma.get(tKey);
      if (!slots || slots.length < 3) continue;

      const blocks = findContiguousWeaponBlocks(tKey, slots);
      if (blocks.length === 0) continue;

      const snapshot = slots.map(s => s.effectiveLessonNum);

      for (const blk of blocks) {
        const blockLen = blk.endIdx - blk.startIdx + 1;
        const blockLessons = snapshot.slice(blk.startIdx, blk.endIdx + 1);
        const remainingLessons = [
          ...snapshot.slice(0, blk.startIdx),
          ...snapshot.slice(blk.endIdx + 1)
        ];

        // targetStart começa em 1 para JAMAIS alterar a 1ª aula (índice 0)
        for (let targetStart = 1; targetStart <= remainingLessons.length; targetStart++) {
          if (targetStart === blk.startIdx) continue;

          // Não mover sobre slots imutáveis (1ª aula, aulas passadas ou travadas manualmente)
          const affectedMin = Math.min(blk.startIdx, targetStart);
          const affectedMax = Math.max(blk.endIdx, targetStart + blockLen - 1);
          let touchesLock = false;
          for (let p = affectedMin; p <= affectedMax; p++) {
            if (!slots[p] || isSlotImmutable(slots[p])) {
              touchesLock = true;
              break;
            }
          }
          if (touchesLock) continue;

          // Não separar outro bloco de Revólver ou Calibre 12 ao inserir este bloco
          if (targetStart > 0 && targetStart < remainingLessons.length) {
            const leftGrp = getTurmaLessonMeta(tKey, remainingLessons[targetStart - 1]).weaponGroup;
            const rightGrp = getTurmaLessonMeta(tKey, remainingLessons[targetStart]).weaponGroup;
            if (leftGrp === rightGrp && (leftGrp === 'REVOLVER' || leftGrp === 'CALIBRE12')) {
              continue;
            }
          }

          const candidateOrder = [
            ...remainingLessons.slice(0, targetStart),
            ...blockLessons,
            ...remainingLessons.slice(targetStart)
          ];

          if (!validateCandidateOrder(tKey, slots, candidateOrder, true)) {
            continue;
          }

          for (let p = 0; p < slots.length; p++) {
            slots[p].effectiveLessonNum = candidateOrder[p];
          }
          const newConflicts = countTotalRangeConflicts();
          for (let p = 0; p < slots.length; p++) {
            slots[p].effectiveLessonNum = snapshot[p];
          }

          if (newConflicts >= currentConflicts) continue;

          const leftIsPistola =
            targetStart > 0 && getTurmaLessonMeta(tKey, remainingLessons[targetStart - 1]).weaponGroup === 'PISTOLA';
          const rightIsPistola =
            targetStart < remainingLessons.length &&
            getTurmaLessonMeta(tKey, remainingLessons[targetStart]).weaponGroup === 'PISTOLA';
          const placedBetweenPistola = leftIsPistola || rightIsPistola;
          const movedForward = targetStart > blk.startIdx;
          const distance = Math.abs(targetStart - blk.startIdx);
          const tRank = priorityRank.get(tKey) ?? 0;

          const isBetter =
            !bestMove ||
            newConflicts < bestMove.newConflicts ||
            (newConflicts === bestMove.newConflicts && tRank > bestMove.turmaRank) ||
            (newConflicts === bestMove.newConflicts &&
              tRank === bestMove.turmaRank &&
              placedBetweenPistola !== bestMove.placedBetweenPistola &&
              placedBetweenPistola) ||
            (newConflicts === bestMove.newConflicts &&
              tRank === bestMove.turmaRank &&
              placedBetweenPistola === bestMove.placedBetweenPistola &&
              movedForward !== bestMove.movedForward &&
              movedForward) ||
            (newConflicts === bestMove.newConflicts &&
              tRank === bestMove.turmaRank &&
              placedBetweenPistola === bestMove.placedBetweenPistola &&
              movedForward === bestMove.movedForward &&
              distance < bestMove.distance);

          if (isBetter) {
            bestMove = {
              turmaKey: tKey,
              group: blk.group,
              startIdx: blk.startIdx,
              endIdx: blk.endIdx,
              targetStart,
              newLessonsOrder: candidateOrder,
              newConflicts,
              placedBetweenPistola,
              movedForward,
              distance,
              turmaRank: tRank
            };
          }
        }
      }
    }

    if (!bestMove) break;

    const targetSlots = slotsByTurma.get(bestMove.turmaKey)!;
    const blockLen = bestMove.endIdx - bestMove.startIdx + 1;
    const blockNums = targetSlots
      .slice(bestMove.startIdx, bestMove.endIdx + 1)
      .map(s => s.effectiveLessonNum);
    const firstOrigSlot = targetSlots[bestMove.startIdx];
    const lastOrigSlot = targetSlots[bestMove.endIdx];
    const firstDestSlot = targetSlots[bestMove.targetStart];
    const lastDestSlot = targetSlots[bestMove.targetStart + blockLen - 1];
    const groupLabel = bestMove.group === 'REVOLVER' ? 'Revólver' : 'Calibre 12';
    const blockRangeLabel =
      blockNums.length > 1
        ? `Aulas ${String(blockNums[0]).padStart(2, '0')} a ${String(blockNums[blockNums.length - 1]).padStart(2, '0')}`
        : `Aula ${String(blockNums[0]).padStart(2, '0')}`;

    for (let p = 0; p < targetSlots.length; p++) {
      targetSlots[p].effectiveLessonNum = bestMove.newLessonsOrder[p];
    }

    const blockReason = `Adequação em último caso: bloco completo de ${groupLabel} (${blockRangeLabel}) reposicionado intacto ${
      bestMove.placedBetweenPistola ? 'entre aulas de Pistola ' : ''
    }(${firstDestSlot.brDate} a ${lastDestSlot.brDate}) para evitar duas aulas de tiro real no mesmo horário.`;

    for (let p = bestMove.targetStart; p < bestMove.targetStart + blockLen; p++) {
      blockMovedMotivoByRowIndex.set(targetSlots[p].rowIndex, blockReason);
    }

    const firstMeta = getTurmaLessonMeta(bestMove.turmaKey, blockNums[0]);
    const destOrigMeta = getTurmaLessonMeta(bestMove.turmaKey, targetSlots[bestMove.startIdx].effectiveLessonNum);
    historyEntries.push({
      turma: firstOrigSlot.turmaRaw,
      tipoOperacao: 'AUTOMATICA',
      statusRegistro: 'APLICADA',
      aulaOriginalNum: blockNums[0],
      atividadeOriginal: `Bloco ${groupLabel} (${blockRangeLabel})`,
      modalidadeOriginal: 'TIRO',
      armamentoOriginal: firstMeta.weapon || groupLabel,
      dataOriginal: firstOrigSlot.brDate,
      horarioOriginal: firstOrigSlot.horarioRaw,
      novaAulaNum: targetSlots[bestMove.startIdx].effectiveLessonNum,
      novaAtividade: destOrigMeta.activity,
      novaModalidade: destOrigMeta.modality,
      novoArmamento: destOrigMeta.weapon || null,
      dataAjustada: firstOrigSlot.brDate,
      horarioAjustado: firstOrigSlot.horarioRaw,
      motivo: blockReason,
      aulaCompensadaInfo: `Bloco intacto de ${groupLabel} (${blockRangeLabel}, ${firstOrigSlot.brDate}–${lastOrigSlot.brDate}) movido sem separação para ${firstDestSlot.brDate} (${firstDestSlot.horarioRaw}) até ${lastDestSlot.brDate} (${lastDestSlot.horarioRaw}).`,
      dataCompensacao: firstDestSlot.brDate,
      horarioCompensacao: firstDestSlot.horarioRaw,
      situacaoTexto: `Bloco intacto de ${groupLabel} reposicionado automaticamente (último recurso).`,
      escopoAdequacao,
      cursoOrigemGatilhoId,
      cursoOrigemGatilhoNome
    });

    runStandardManejoPasses(Math.max(10, allSlotsFlat.length * 2));
  }

  // PASSO 3 – REPOSICIONAMENTO GENERALIZADO DE UNIDADES ATÔMICAS EM TODA A GRADE (INCLUSIVE OUTROS MÓDULOS)
  // Mantém datas e horários fixos, substituindo apenas o conteúdo previsto no plano de aulas:
  // - 1ª rodada (`requirePrecedingManejo = true`): preserva [último manejo + tiro(s) consecutivo(s)] + Aula 1 + tiros consecutivos.
  // - 2ª rodada (apenas se ainda restarem conflitos): relaxa somente o acoplamento do manejo prévio,
  //   MANTENDO estritamente a 1ª aula intacta e tiros consecutivos sempre juntos.
  const runGeneralizedAtomicRelocation = (requirePrecedingManejo: boolean) => {
    const maxRelocPasses = 40;
    for (let rPass = 0; rPass < maxRelocPasses; rPass++) {
      const currentConflicts = countTotalRangeConflicts();
      if (currentConflicts === 0) break;

      const conflictedTurmaKeys = getConflictedTurmaKeysNow();
      const candidateTurmas = Array.from(conflictedTurmaKeys).sort(
        (a, b) => (priorityRank.get(b) ?? 0) - (priorityRank.get(a) ?? 0)
      );

      let bestReloc: {
        turmaKey: string;
        unitStart: number;
        unitEnd: number;
        unitLessons: number[];
        destSlotIndex: number;
        newOrder: number[];
        newConflicts: number;
        distance: number;
        turmaRank: number;
      } | null = null;

      for (const tKey of candidateTurmas) {
        const slots = slotsByTurma.get(tKey);
        if (!slots || slots.length < 3) continue;

        const snapshot = slots.map(s => s.effectiveLessonNum);
        const units = partitionIntoAtomicUnits(tKey, slots, requirePrecedingManejo);
        const tRank = priorityRank.get(tKey) ?? 0;

        // Separa segmentos contínuos entre slots imutáveis (para nunca cruzar um slot passado/manual/aula 1)
        // Na verdade podemos mover unidades entre quaisquer posições desbloqueadas reconstruindo o array
        // mantendo cada slot imutável fixo em seu índice original!
        const mutableUnitIndices = units
          .map((u, idx) => ({ u, idx }))
          .filter(x => !x.u.immutable);

        if (mutableUnitIndices.length < 2) continue;

        const rebuildOrderWithMutableUnits = (orderedMutableUnits: typeof units): number[] | null => {
          const flattened: number[] = [];
          for (const mu of orderedMutableUnits) {
            flattened.push(...mu.lessons);
          }
          const result: number[] = new Array(slots.length);
          let ptr = 0;
          for (let i = 0; i < slots.length; i++) {
            if (isSlotImmutable(slots[i])) {
              result[i] = snapshot[i];
            } else {
              if (ptr >= flattened.length) return null;
              result[i] = flattened[ptr++];
            }
          }
          if (ptr !== flattened.length) return null;
          return result;
        };

        const mutableUnitsOnly = mutableUnitIndices.map(x => x.u);

        for (let fromIdx = 0; fromIdx < mutableUnitsOnly.length; fromIdx++) {
          const movingUnit = mutableUnitsOnly[fromIdx];
          if (!movingUnit.hasTiro) continue;

          const withoutMoving = [
            ...mutableUnitsOnly.slice(0, fromIdx),
            ...mutableUnitsOnly.slice(fromIdx + 1)
          ];

          for (let insertAt = 0; insertAt <= withoutMoving.length; insertAt++) {
            if (insertAt === fromIdx) continue;
            const reorderedMutable = [
              ...withoutMoving.slice(0, insertAt),
              movingUnit,
              ...withoutMoving.slice(insertAt)
            ];

            const candidateOrder = rebuildOrderWithMutableUnits(reorderedMutable);
            if (!candidateOrder) continue;
            if (!validateCandidateOrder(tKey, slots, candidateOrder, requirePrecedingManejo)) continue;

            for (let p = 0; p < slots.length; p++) {
              slots[p].effectiveLessonNum = candidateOrder[p];
            }
            const newConflicts = countTotalRangeConflicts();
            for (let p = 0; p < slots.length; p++) {
              slots[p].effectiveLessonNum = snapshot[p];
            }

            if (newConflicts >= currentConflicts) continue;

            const destSlotIndex = candidateOrder.indexOf(movingUnit.lessons[0]);
            const distance = Math.abs(destSlotIndex - movingUnit.start);

            const isBetter =
              !bestReloc ||
              newConflicts < bestReloc.newConflicts ||
              (newConflicts === bestReloc.newConflicts && tRank > bestReloc.turmaRank) ||
              (newConflicts === bestReloc.newConflicts && tRank === bestReloc.turmaRank && distance < bestReloc.distance);

            if (isBetter) {
              bestReloc = {
                turmaKey: tKey,
                unitStart: movingUnit.start,
                unitEnd: movingUnit.end,
                unitLessons: movingUnit.lessons,
                destSlotIndex: destSlotIndex >= 0 ? destSlotIndex : movingUnit.start,
                newOrder: candidateOrder,
                newConflicts,
                distance,
                turmaRank: tRank
              };
            }
          }
        }
      }

      if (!bestReloc) break;

      const targetSlots = slotsByTurma.get(bestReloc.turmaKey)!;
      const origSlot = targetSlots[bestReloc.unitStart];
      const destSlot = targetSlots[bestReloc.destSlotIndex];
      const firstLessonNum = bestReloc.unitLessons[0];
      const lastLessonNum = bestReloc.unitLessons[bestReloc.unitLessons.length - 1];
      const unitRangeLabel =
        bestReloc.unitLessons.length > 1
          ? `Aulas ${String(firstLessonNum).padStart(2, '0')} a ${String(lastLessonNum).padStart(2, '0')}`
          : `Aula ${String(firstLessonNum).padStart(2, '0')}`;

      for (let p = 0; p < targetSlots.length; p++) {
        targetSlots[p].effectiveLessonNum = bestReloc.newOrder[p];
      }

      const relocReason = requirePrecedingManejo
        ? `Adequação flexível da grade: bloco [${unitRangeLabel}] (manejo prévio + tiro) reposicionado intacto para ${destSlot.brDate} (${destSlot.horarioRaw}) mantendo datas/horários e a 1ª aula inalterada.`
        : `Adequação em último recurso: sequência de tiro [${unitRangeLabel}] reposicionada para ${destSlot.brDate} (${destSlot.horarioRaw}) mantendo tiros consecutivos juntos e a 1ª aula inalterada.`;

      for (const lNum of bestReloc.unitLessons) {
        const pos = bestReloc.newOrder.indexOf(lNum);
        if (pos >= 0 && targetSlots[pos]) {
          blockMovedMotivoByRowIndex.set(targetSlots[pos].rowIndex, relocReason);
        }
      }

      const origMeta = getTurmaLessonMeta(bestReloc.turmaKey, firstLessonNum);
      const replacedNum = targetSlots[bestReloc.unitStart].effectiveLessonNum;
      const replacedMeta = getTurmaLessonMeta(bestReloc.turmaKey, replacedNum);
      historyEntries.push({
        turma: origSlot.turmaRaw,
        tipoOperacao: 'AUTOMATICA',
        statusRegistro: 'APLICADA',
        aulaOriginalNum: firstLessonNum,
        atividadeOriginal: `${unitRangeLabel} (${origMeta.activity})`,
        modalidadeOriginal: 'TIRO',
        armamentoOriginal: origMeta.weapon || null,
        dataOriginal: origSlot.brDate,
        horarioOriginal: origSlot.horarioRaw,
        novaAulaNum: replacedNum,
        novaAtividade: replacedMeta.activity,
        novaModalidade: replacedMeta.modality,
        novoArmamento: replacedMeta.weapon || null,
        dataAjustada: origSlot.brDate,
        horarioAjustado: origSlot.horarioRaw,
        motivo: relocReason,
        aulaCompensadaInfo: `${unitRangeLabel} reposicionada para ${destSlot.brDate} (${destSlot.horarioRaw}) sem alterar datas/horários da grade.`,
        dataCompensacao: destSlot.brDate,
        horarioCompensacao: destSlot.horarioRaw,
        situacaoTexto: requirePrecedingManejo
          ? 'Adequação flexível com manejo prévio e tiro preservados juntos.'
          : 'Adequação em último recurso com tiros consecutivos e 1ª aula preservados.',
        escopoAdequacao,
        cursoOrigemGatilhoId,
        cursoOrigemGatilhoNome
      });
    }
  };

  if (countTotalRangeConflicts() > 0) {
    runGeneralizedAtomicRelocation(true);
  }
  if (countTotalRangeConflicts() > 0) {
    runGeneralizedAtomicRelocation(false);
  }

  // ETAPA 6 – VALIDAÇÃO COMPLETA DA PROGRAMAÇÃO (integridade, ausência de duplicidade/perda, conflitos finais)
  let integridadeValidada = true;
  for (const tKey of resolvedPriorityOrder) {
    const list = slotsByTurma.get(tKey) || [];
    const expected = list.map(s => s.originalLessonNum).sort((a, b) => a - b);
    const actual = list.map(s => s.effectiveLessonNum).sort((a, b) => a - b);
    if (expected.length !== actual.length || expected.some((v, idx) => v !== actual[idx])) {
      integridadeValidada = false;
      throw new Error(
        `Falha de integridade na adequação da turma ${turmaDisplayByKey.get(tKey) || tKey}: divergência no conjunto de aulas do plano de ensino.`
      );
    }
  }

  // Verificar conflitos finais no estande de tiro após todas as passagens (padrão + blocos intactos)
  const finalConflictRowIndices = new Set<number>();
  const finalUnresolvedMap = new Map<string, CftpAdequacaoConflitoPendente>();

  for (const isoDate of sortedDates) {
    const dayTiros = allSlotsFlat
      .filter(
        item =>
          item.slot.isoDate === isoDate &&
          getTurmaLessonMeta(item.turmaKey, item.slot.effectiveLessonNum).modality === 'TIRO'
      )
      .sort(
        (a, b) =>
          (a.slot.lockedManual === b.slot.lockedManual ? 0 : a.slot.lockedManual ? -1 : 1) ||
          a.slot.startMin - b.slot.startMin ||
          (priorityRank.get(a.turmaKey) ?? 9999) - (priorityRank.get(b.turmaKey) ?? 9999)
      );
    const dayExt = externalOccupiedSlots.filter(ext => ext.isoDate === isoDate);

    for (let i = 0; i < dayTiros.length; i++) {
      const a = dayTiros[i];
      for (let j = i + 1; j < dayTiros.length; j++) {
        const b = dayTiros[j];
        if (timeWindowsOverlap(a.slot.startMin, a.slot.endMin, b.slot.startMin, b.slot.endMin)) {
          finalConflictRowIndices.add(b.slot.rowIndex);
          const key = `${b.turmaKey}|${b.slot.brDate}|${b.slot.horarioRaw}`;
          if (!finalUnresolvedMap.has(key)) {
            const meta = getTurmaLessonMeta(b.turmaKey, b.slot.effectiveLessonNum);
            const motivo = b.slot.lockedManual
              ? `Conflito no estande com Turma ${a.slot.turmaRaw} em horário com alteração manual preservada.`
              : `Conflito residual no estande de tiro com Turma ${a.slot.turmaRaw} em ${b.slot.brDate} (${b.slot.horarioRaw}).`;
            finalUnresolvedMap.set(key, {
              turma: b.slot.turmaRaw,
              data: b.slot.brDate,
              horario: b.slot.horarioRaw,
              aulaNum: b.slot.effectiveLessonNum,
              atividade: meta.activity,
              motivo
            });
            if (!unresolvedKeys.has(key)) {
              unresolvedKeys.add(key);
              unresolvedList.push(finalUnresolvedMap.get(key)!);
              historyEntries.push({
                turma: b.slot.turmaRaw,
                tipoOperacao: 'ALERTA_CONFLITO',
                statusRegistro: 'PENDENTE_ANALISE',
                aulaOriginalNum: b.slot.originalLessonNum,
                atividadeOriginal: meta.activity,
                modalidadeOriginal: 'TIRO',
                armamentoOriginal: meta.weapon || null,
                dataOriginal: b.slot.brDate,
                horarioOriginal: b.slot.horarioRaw,
                novaAulaNum: b.slot.effectiveLessonNum,
                novaAtividade: meta.activity,
                novaModalidade: 'TIRO',
                novoArmamento: meta.weapon || null,
                dataAjustada: b.slot.brDate,
                horarioAjustado: b.slot.horarioRaw,
                motivo,
                aulaCompensadaInfo: 'Sem opção automática (manejo futuro ou movimentação de bloco) sem gerar novo conflito.',
                dataCompensacao: null,
                horarioCompensacao: null,
                situacaoTexto: 'Pendente de análise administrativa.'
              });
            }
          }
        }
      }
      for (const ext of dayExt) {
        if (timeWindowsOverlap(a.slot.startMin, a.slot.endMin, ext.startMin, ext.endMin)) {
          finalConflictRowIndices.add(a.slot.rowIndex);
          const key = `${a.turmaKey}|${a.slot.brDate}|${a.slot.horarioRaw}`;
          if (!finalUnresolvedMap.has(key)) {
            const meta = getTurmaLessonMeta(a.turmaKey, a.slot.effectiveLessonNum);
            const motivo = `Conflito residual no estande de tiro com outro CFTP (${ext.courseName || ext.courseId} - Turma ${ext.turma}).`;
            finalUnresolvedMap.set(key, {
              turma: a.slot.turmaRaw,
              data: a.slot.brDate,
              horario: a.slot.horarioRaw,
              aulaNum: a.slot.effectiveLessonNum,
              atividade: meta.activity,
              motivo
            });
            if (!unresolvedKeys.has(key)) {
              unresolvedKeys.add(key);
              unresolvedList.push(finalUnresolvedMap.get(key)!);
              historyEntries.push({
                turma: a.slot.turmaRaw,
                tipoOperacao: 'ALERTA_CONFLITO',
                statusRegistro: 'PENDENTE_ANALISE',
                aulaOriginalNum: a.slot.originalLessonNum,
                atividadeOriginal: meta.activity,
                modalidadeOriginal: 'TIRO',
                armamentoOriginal: meta.weapon || null,
                dataOriginal: a.slot.brDate,
                horarioOriginal: a.slot.horarioRaw,
                novaAulaNum: a.slot.effectiveLessonNum,
                novaAtividade: meta.activity,
                novaModalidade: 'TIRO',
                novoArmamento: meta.weapon || null,
                dataAjustada: a.slot.brDate,
                horarioAjustado: a.slot.horarioRaw,
                motivo,
                aulaCompensadaInfo: 'Conflito externo pendente de análise administrativa.',
                dataCompensacao: null,
                horarioCompensacao: null,
                situacaoTexto: 'Pendente de análise administrativa.'
              });
            }
          }
        }
      }
    }
  }

  // Preencher metadados finais em cada linha MEAF e montar o resumo operacional
  let qtdAulasMeaf = 0;
  let qtdAulasTiro = 0;
  let qtdAdequacoesRealizadas = 0;
  const turmasModificadasSet = new Set<string>();
  const aulasAntecipadasECompensadas: CftpAdequacaoMovimentoResumo[] = [];

  for (const tKey of resolvedPriorityOrder) {
    const list = slotsByTurma.get(tKey) || [];
    // Mapa: número da aula -> slot onde ela efetivamente ficou alocada nesta turma
    const effectiveSlotByLessonNum = new Map<number, InternalTurmaSlot>();
    list.forEach(s => effectiveSlotByLessonNum.set(s.effectiveLessonNum, s));

    for (const slot of list) {
      qtdAulasMeaf++;
      const origMeta = getTurmaLessonMeta(tKey, slot.originalLessonNum);
      const effMeta = getTurmaLessonMeta(tKey, slot.effectiveLessonNum);
      if (effMeta.modality === 'TIRO') qtdAulasTiro++;

      let status: CftpAdequacaoStatus = 'MANTIDA';
      if (finalConflictRowIndices.has(slot.rowIndex)) {
        status = 'CONFLITO_PENDENTE';
      } else if (slot.lockedManual) {
        status = 'ALTERADA_MANUALMENTE';
      } else if (slot.effectiveLessonNum === slot.originalLessonNum) {
        status = 'MANTIDA';
      } else if (slot.effectiveLessonNum > slot.originalLessonNum) {
        status = 'ANTECIPADA';
      } else if (effMeta.modality === 'TIRO') {
        status = 'REPROGRAMADA';
      } else {
        status = 'ADIADA';
      }

      // Onde a aula original deste slot foi parar?
      const whereOriginalWent = effectiveSlotByLessonNum.get(slot.originalLessonNum);
      const compData =
        slot.effectiveLessonNum !== slot.originalLessonNum && whereOriginalWent ? whereOriginalWent.brDate : null;
      const compHorario =
        slot.effectiveLessonNum !== slot.originalLessonNum && whereOriginalWent ? whereOriginalWent.horarioRaw : null;
      const compAulaNum =
        slot.effectiveLessonNum !== slot.originalLessonNum ? slot.originalLessonNum : null;

      let motivoLinha: string | null = slot.manualMotivo || blockMovedMotivoByRowIndex.get(slot.rowIndex) || null;
      if (!motivoLinha) {
        if (status === 'ANTECIPADA') {
          motivoLinha = `Aula antecipada para substituir ${origMeta.activity} (conflito no estande de tiro). Compensação em ${compData || 'próxima aula'}.`;
        } else if (status === 'REPROGRAMADA') {
          motivoLinha = `Compensação da aula de tiro (${effMeta.activity}) deslocada por conflito no estande.`;
        } else if (status === 'ADIADA') {
          motivoLinha = `Aula reposicionada na sequência após adequação do estande de tiro.`;
        } else if (status === 'CONFLITO_PENDENTE') {
          motivoLinha = `Conflito no estande de tiro pendente de análise administrativa.`;
        }
      }

      if (status !== 'MANTIDA') {
        turmasModificadasSet.add(slot.turmaRaw);
      }
      if (status === 'ANTECIPADA') {
        qtdAdequacoesRealizadas++;
        aulasAntecipadasECompensadas.push({
          turma: slot.turmaRaw,
          dataOriginal: slot.brDate,
          horarioOriginal: slot.horarioRaw,
          aulaOriginalNum: slot.originalLessonNum,
          atividadeOriginal: origMeta.activity,
          aulaSubstitutaNum: slot.effectiveLessonNum,
          atividadeSubstituta: effMeta.activity,
          dataCompensacao: compData || '—',
          horarioCompensacao: compHorario || '—',
          status
        });
      }

      adaptedRows[slot.rowIndex] = {
        ...adaptedRows[slot.rowIndex],
        aulaOriginalNum: slot.originalLessonNum,
        aulaEfetivaNum: slot.effectiveLessonNum,
        atividadeOriginal: origMeta.activity,
        modalidadeOriginal: origMeta.modality,
        armamentoOriginal: origMeta.weapon || null,
        atividadeEfetiva: effMeta.activity,
        modalidadeEfetiva: effMeta.modality,
        armamentoEfetivo: effMeta.weapon || null,
        statusAdequacao: status,
        adequacaoManual: slot.lockedManual,
        aprovadoAdmin: slot.aprovadoAdmin,
        motivoAdequacao: motivoLinha,
        compensacaoRefData: compData,
        compensacaoRefHorario: compHorario,
        compensacaoRefAulaNum: compAulaNum
      };
    }
  }

  // Também atualizar os registros de histórico automático com a data FINAL de compensação
  // (caso uma aula de tiro tenha sido deslocada em cascata mais de uma vez, ex: Turma 3 do Dia 01 -> Dia 02 -> Dia 03)
  const finalLessonLocationByTurma = new Map<string, InternalTurmaSlot>();
  for (const tKey of resolvedPriorityOrder) {
    for (const s of slotsByTurma.get(tKey) || []) {
      finalLessonLocationByTurma.set(`${tKey}|${s.effectiveLessonNum}`, s);
    }
  }
  for (const h of historyEntries) {
    if (h.tipoOperacao === 'AUTOMATICA' && h.aulaOriginalNum) {
      const finalSlot = finalLessonLocationByTurma.get(`${normalizeTurmaKey(h.turma)}|${h.aulaOriginalNum}`);
      if (finalSlot) {
        h.dataCompensacao = finalSlot.brDate;
        h.horarioCompensacao = finalSlot.horarioRaw;
        h.aulaCompensadaInfo = `Aula ${String(h.aulaOriginalNum).padStart(2, '0')} (${h.atividadeOriginal || 'Tiro'}) programada para ${finalSlot.brDate} (${finalSlot.horarioRaw}) na turma ${h.turma}.`;
      }
    }
  }

  const conflitosNaoResolvidos = Array.from(finalUnresolvedMap.values());
  const summary: CftpAdequacaoResumo = {
    cursoId: courseId,
    qtdTurmas: resolvedPriorityOrder.length,
    qtdAulasMeaf,
    qtdAulasTiro,
    qtdConflitosIdentificados: Math.max(detectedConflictKeys.size, aulasAntecipadasECompensadas.length + conflitosNaoResolvidos.length),
    qtdAdequacoesRealizadas: Math.max(qtdAdequacoesRealizadas, historyEntries.filter(h => h.tipoOperacao === 'AUTOMATICA').length),
    turmasModificadas: Array.from(turmasModificadasSet),
    aulasAntecipadasECompensadas,
    conflitosNaoResolvidos,
    semConflitosEstande: conflitosNaoResolvidos.length === 0,
    integridadeValidada,
    executadoEm: new Date().toISOString()
  };

  return {
    adaptedRows,
    summary,
    historyEntries,
    resolvedPriorityOrder
  };
}

/**
 * Recalcula integridade, conflitos no estande e resumo sobre uma grade já existente
 * (usado após edição manual, reversão ou aprovação administrativa).
 */
export function evaluateExistingScheduleIntegrity(
  courseId: string,
  scheduleRows: CftpModuleScheduleRow[],
  lessonsData: LessonPlanItem[],
  externalOccupiedSlots: ExternalRangeSlot[] = [],
  lessonsDataByTurmaKey?: Map<string, LessonPlanItem[]>
): {
  updatedRows: CftpModuleScheduleRow[];
  summary: CftpAdequacaoResumo;
} {
  const defaultLessonLookup = buildLessonLookup(lessonsData);
  const turmaLookupMap = new Map<string, Map<number, ParsedLessonMeta>>();
  if (lessonsDataByTurmaKey) {
    for (const [tKey, items] of lessonsDataByTurmaKey.entries()) {
      turmaLookupMap.set(normalizeTurmaKey(tKey), buildLessonLookup(items));
    }
  }
  const getTurmaMeta = (turmaKey: string, lessonNum: number): ParsedLessonMeta =>
    getLessonMeta(turmaLookupMap.get(turmaKey) || defaultLessonLookup, lessonNum);

  const updatedRows = scheduleRows.map(r => ({ ...r }));
  const slotsByTurma = new Map<string, InternalTurmaSlot[]>();

  updatedRows.forEach((row, idx) => {
    if (!isMeafScheduleRow(row)) return;
    const turmaKey = normalizeTurmaKey(row.turma);
    const isoDate = normalizeDateToIsoServer(row.data);
    if (!turmaKey || !isoDate) return;
    const win = parseHorarioWindowServer(row.horario);
    if (!slotsByTurma.has(turmaKey)) slotsByTurma.set(turmaKey, []);
    slotsByTurma.get(turmaKey)!.push({
      rowIndex: idx,
      turmaRaw: row.turma || turmaKey,
      turmaKey,
      isoDate,
      brDate: formatIsoToBrDateServer(isoDate),
      horarioRaw: row.horario,
      slotKey: win.slotKey,
      startMin: win.startMin,
      endMin: win.endMin,
      originalLessonNum: Number(row.aulaOriginalNum || 0),
      effectiveLessonNum: Number(row.aulaEfetivaNum || 0),
      lockedFirstLesson: false,
      lockedPast: false,
      lockedManual: Boolean(row.adequacaoManual),
      aprovadoAdmin: Number(row.aprovadoAdmin || 0),
      manualMotivo: row.motivoAdequacao || null
    });
  });

  const allSlotsFlat: InternalTurmaSlot[] = [];
  let integridadeValidada = true;

  for (const [, list] of slotsByTurma.entries()) {
    list.sort((a, b) => a.isoDate.localeCompare(b.isoDate) || a.startMin - b.startMin || a.rowIndex - b.rowIndex);
    list.forEach((s, idx) => {
      if (!s.originalLessonNum) s.originalLessonNum = idx + 1;
      if (!s.effectiveLessonNum) s.effectiveLessonNum = s.originalLessonNum;
      allSlotsFlat.push(s);
    });
    const exp = list.map(s => s.originalLessonNum).sort((a, b) => a - b);
    const act = list.map(s => s.effectiveLessonNum).sort((a, b) => a - b);
    if (exp.length !== act.length || exp.some((v, i) => v !== act[i])) {
      integridadeValidada = false;
    }
  }

  const conflictRowSet = new Set<number>();
  const conflitosNaoResolvidos: CftpAdequacaoConflitoPendente[] = [];
  const dates = Array.from(new Set(allSlotsFlat.map(s => s.isoDate))).sort();

  for (const isoDate of dates) {
    const dayTiros = allSlotsFlat.filter(
      s => s.isoDate === isoDate && getTurmaMeta(s.turmaKey, s.effectiveLessonNum).modality === 'TIRO'
    );
    const dayExt = externalOccupiedSlots.filter(e => e.isoDate === isoDate);
    for (let i = 0; i < dayTiros.length; i++) {
      for (let j = i + 1; j < dayTiros.length; j++) {
        if (timeWindowsOverlap(dayTiros[i].startMin, dayTiros[i].endMin, dayTiros[j].startMin, dayTiros[j].endMin)) {
          conflictRowSet.add(dayTiros[j].rowIndex);
          const meta = getTurmaMeta(dayTiros[j].turmaKey, dayTiros[j].effectiveLessonNum);
          conflitosNaoResolvidos.push({
            turma: dayTiros[j].turmaRaw,
            data: dayTiros[j].brDate,
            horario: dayTiros[j].horarioRaw,
            aulaNum: dayTiros[j].effectiveLessonNum,
            atividade: meta.activity,
            motivo: `Conflito no estande de tiro entre Turma ${dayTiros[i].turmaRaw} e Turma ${dayTiros[j].turmaRaw}.`
          });
        }
      }
      for (const ext of dayExt) {
        if (timeWindowsOverlap(dayTiros[i].startMin, dayTiros[i].endMin, ext.startMin, ext.endMin)) {
          conflictRowSet.add(dayTiros[i].rowIndex);
          const meta = getTurmaMeta(dayTiros[i].turmaKey, dayTiros[i].effectiveLessonNum);
          conflitosNaoResolvidos.push({
            turma: dayTiros[i].turmaRaw,
            data: dayTiros[i].brDate,
            horario: dayTiros[i].horarioRaw,
            aulaNum: dayTiros[i].effectiveLessonNum,
            atividade: meta.activity,
            motivo: `Conflito no estande de tiro com outro CFTP (${ext.courseName || ext.courseId} - Turma ${ext.turma}).`
          });
        }
      }
    }
  }

  let qtdAulasMeaf = 0;
  let qtdAulasTiro = 0;
  let qtdAdequacoes = 0;
  const turmasModificadas = new Set<string>();
  const movimentos: CftpAdequacaoMovimentoResumo[] = [];

  for (const [tKey, list] of slotsByTurma.entries()) {
    const locMap = new Map<number, InternalTurmaSlot>();
    list.forEach(s => locMap.set(s.effectiveLessonNum, s));
    for (const s of list) {
      qtdAulasMeaf++;
      const origMeta = getTurmaMeta(tKey, s.originalLessonNum);
      const effMeta = getTurmaMeta(tKey, s.effectiveLessonNum);
      if (effMeta.modality === 'TIRO') qtdAulasTiro++;

      let status: CftpAdequacaoStatus = 'MANTIDA';
      if (conflictRowSet.has(s.rowIndex)) {
        status = 'CONFLITO_PENDENTE';
      } else if (s.lockedManual) {
        status = 'ALTERADA_MANUALMENTE';
      } else if (s.effectiveLessonNum === s.originalLessonNum) {
        status = 'MANTIDA';
      } else if (s.effectiveLessonNum > s.originalLessonNum) {
        status = 'ANTECIPADA';
      } else if (effMeta.modality === 'TIRO') {
        status = 'REPROGRAMADA';
      } else {
        status = 'ADIADA';
      }

      const compSlot = s.effectiveLessonNum !== s.originalLessonNum ? locMap.get(s.originalLessonNum) : undefined;
      if (status !== 'MANTIDA') {
        turmasModificadas.add(s.turmaRaw);
        if (status === 'ANTECIPADA' || status === 'ALTERADA_MANUALMENTE') {
          qtdAdequacoes++;
          movimentos.push({
            turma: s.turmaRaw,
            dataOriginal: s.brDate,
            horarioOriginal: s.horarioRaw,
            aulaOriginalNum: s.originalLessonNum,
            atividadeOriginal: origMeta.activity,
            aulaSubstitutaNum: s.effectiveLessonNum,
            atividadeSubstituta: effMeta.activity,
            dataCompensacao: compSlot?.brDate || '—',
            horarioCompensacao: compSlot?.horarioRaw || '—',
            status
          });
        }
      }

      updatedRows[s.rowIndex] = {
        ...updatedRows[s.rowIndex],
        aulaOriginalNum: s.originalLessonNum,
        aulaEfetivaNum: s.effectiveLessonNum,
        atividadeOriginal: origMeta.activity,
        modalidadeOriginal: origMeta.modality,
        armamentoOriginal: origMeta.weapon || null,
        atividadeEfetiva: effMeta.activity,
        modalidadeEfetiva: effMeta.modality,
        armamentoEfetivo: effMeta.weapon || null,
        statusAdequacao: status,
        adequacaoManual: s.lockedManual,
        aprovadoAdmin: s.aprovadoAdmin,
        compensacaoRefData: compSlot?.brDate || null,
        compensacaoRefHorario: compSlot?.horarioRaw || null,
        compensacaoRefAulaNum: s.effectiveLessonNum !== s.originalLessonNum ? s.originalLessonNum : null
      };
    }
  }

  return {
    updatedRows,
    summary: {
      cursoId: courseId,
      qtdTurmas: slotsByTurma.size,
      qtdAulasMeaf,
      qtdAulasTiro,
      qtdConflitosIdentificados: movimentos.length + conflitosNaoResolvidos.length,
      qtdAdequacoesRealizadas: qtdAdequacoes,
      turmasModificadas: Array.from(turmasModificadas),
      aulasAntecipadasECompensadas: movimentos,
      conflitosNaoResolvidos,
      semConflitosEstande: conflitosNaoResolvidos.length === 0,
      integridadeValidada,
      executadoEm: new Date().toISOString()
    }
  };
}
