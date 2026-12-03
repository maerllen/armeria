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
  responsavelId?: string | null;
  responsavelNome?: string | null;
  justificativaManual?: string | null;
}

export interface RangeAdaptationEngineInput {
  courseId: string;
  scheduleRows: CftpModuleScheduleRow[];
  lessonsData: LessonPlanItem[];
  turmaPriorityOrder?: string[];
  preservedManualOverrides?: Map<string, { aulaEfetivaNum: number; aprovadoAdmin: number; motivo?: string | null }>;
  externalOccupiedSlots?: ExternalRangeSlot[];
}

export interface RangeAdaptationEngineResult {
  adaptedRows: CftpModuleScheduleRow[];
  summary: CftpAdequacaoResumo;
  historyEntries: GeneratedHistoryDraft[];
  resolvedPriorityOrder: string[];
}

interface ParsedLessonMeta {
  lessonNumber: number;
  activity: string;
  modality: CftpAdequacaoModalidade;
  weapon: string;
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

export function classifyLessonPlanItem(item: LessonPlanItem | undefined, fallbackNum: number): ParsedLessonMeta {
  if (!item) {
    return {
      lessonNumber: fallbackNum,
      activity: `Aula ${String(fallbackNum).padStart(2, '0')}`,
      modality: 'MANEJO',
      weapon: ''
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

  return {
    lessonNumber,
    activity: activity.slice(0, 240),
    modality,
    weapon: weapon.slice(0, 240)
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
      weapon: ''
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
    turmaPriorityOrder = [],
    preservedManualOverrides = new Map(),
    externalOccupiedSlots = []
  } = input;

  const lessonLookup = buildLessonLookup(lessonsData);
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
      lockedManual: false,
      aprovadoAdmin: 0
    });
  });

  // Ordenar cronologicamente os slots MEAF de cada turma e atribuir a grade original 1..M
  const allTurmaKeys = Array.from(slotsByTurma.keys());
  for (const tKey of allTurmaKeys) {
    const list = slotsByTurma.get(tKey)!;
    list.sort((a, b) => a.isoDate.localeCompare(b.isoDate) || a.startMin - b.startMin || a.rowIndex - b.rowIndex);
    list.forEach((slot, k) => {
      slot.originalLessonNum = k + 1;
      slot.effectiveLessonNum = k + 1;
    });

    // Aplicar eventuais alterações manuais previamente aprovadas (preservando bijeção na turma)
    if (preservedManualOverrides.size > 0) {
      const assignedByIndex = new Map<number, { aulaEfetivaNum: number; aprovadoAdmin: number; motivo?: string | null }>();
      list.forEach((slot, k) => {
        const key = `${tKey}|${slot.isoDate}|${slot.slotKey}`;
        const ov = preservedManualOverrides.get(key);
        if (ov && ov.aulaEfetivaNum >= 1 && ov.aulaEfetivaNum <= list.length) {
          assignedByIndex.set(k, ov);
        }
      });
      if (assignedByIndex.size > 0) {
        const usedLessons = new Set<number>();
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

  // ETAPAS 2, 4, 5 e 6 – Identificação de conflitos de TIRO, substituição por MANEJO e compensação na próxima aula da mesma turma
  const maxPasses = Math.max(20, allSlotsFlat.length * 4);
  for (let pass = 0; pass < maxPasses; pass++) {
    let changedInPass = false;

    for (const isoDate of sortedDates) {
      const dayTiroSlots = allSlotsFlat
        .filter(item => {
          if (item.slot.isoDate !== isoDate) return false;
          const meta = getLessonMeta(lessonLookup, item.slot.effectiveLessonNum);
          return meta.modality === 'TIRO';
        })
        .sort(
          (a, b) =>
            a.slot.startMin - b.slot.startMin ||
            (priorityRank.get(a.turmaKey) ?? 9999) - (priorityRank.get(b.turmaKey) ?? 9999)
        );

      if (dayTiroSlots.length === 0) continue;

      const dayExternalSlots = externalOccupiedSlots.filter(ext => ext.isoDate === isoDate);

      // Processar conflitos em ordem cronológica no dia
      const keptTiroSlots: Array<{ turmaKey: string; indexInTurma: number; slot: InternalTurmaSlot }> = [];

      // Primeiro garantir prioridade a slots travados manualmente pelo administrador
      const orderedCandidates = [...dayTiroSlots].sort((a, b) => {
        if (a.slot.lockedManual !== b.slot.lockedManual) {
          return a.slot.lockedManual ? -1 : 1;
        }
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

        // Conflito identificado no estande de tiro!
        const conflictEventKey = `${isoDate}|${candidate.slot.startMin}-${candidate.slot.endMin}|${candidate.turmaKey}|L${candidate.slot.effectiveLessonNum}`;
        detectedConflictKeys.add(conflictEventKey);

        const turmaSlots = slotsByTurma.get(candidate.turmaKey)!;
        const k = candidate.indexInTurma;
        const displacedTiroNum = candidate.slot.effectiveLessonNum;
        const displacedTiroMeta = getLessonMeta(lessonLookup, displacedTiroNum);

        // Não sobrescrever automaticamente slot travado pelo admin; sinalizar para análise
        if (candidate.slot.lockedManual) {
          const uKey = `${candidate.turmaKey}|${isoDate}|${candidate.slot.slotKey}`;
          if (!unresolvedKeys.has(uKey)) {
            unresolvedKeys.add(uKey);
            const motivo = conflictWithExternal
              ? `Conflito no estande com outro CFTP (${conflictWithExternal.courseName || conflictWithExternal.courseId} - Turma ${conflictWithExternal.turma}) em horário travado manualmente.`
              : `Conflito no estande com Turma ${conflictWithKept!.slot.turmaRaw} em horário com alteração manual preservada.`;
            unresolvedList.push({
              turma: candidate.slot.turmaRaw,
              data: candidate.slot.brDate,
              horario: candidate.slot.horarioRaw,
              aulaNum: displacedTiroNum,
              atividade: displacedTiroMeta.activity,
              motivo
            });
            historyEntries.push({
              turma: candidate.slot.turmaRaw,
              tipoOperacao: 'ALERTA_CONFLITO',
              statusRegistro: 'PENDENTE_ANALISE',
              aulaOriginalNum: candidate.slot.originalLessonNum,
              atividadeOriginal: displacedTiroMeta.activity,
              modalidadeOriginal: 'TIRO',
              armamentoOriginal: displacedTiroMeta.weapon || null,
              dataOriginal: candidate.slot.brDate,
              horarioOriginal: candidate.slot.horarioRaw,
              novaAulaNum: displacedTiroNum,
              novaAtividade: displacedTiroMeta.activity,
              novaModalidade: 'TIRO',
              novoArmamento: displacedTiroMeta.weapon || null,
              dataAjustada: candidate.slot.brDate,
              horarioAjustado: candidate.slot.horarioRaw,
              motivo,
              aulaCompensadaInfo: null,
              dataCompensacao: null,
              horarioCompensacao: null,
              situacaoTexto: 'Sinalizado para análise administrativa (alteração manual preservada).'
            });
          }
          keptTiroSlots.push(candidate);
          continue;
        }

        // ETAPA 4 – Localizar a próxima aula de MANEJO disponível na própria grade curricular da turma afetada (j > k)
        let manejoIdx = -1;
        for (let j = k + 1; j < turmaSlots.length; j++) {
          if (turmaSlots[j].lockedManual) continue;
          const metaJ = getLessonMeta(lessonLookup, turmaSlots[j].effectiveLessonNum);
          if (metaJ.modality === 'MANEJO') {
            manejoIdx = j;
            break;
          }
        }

        if (manejoIdx === -1) {
          // Sem aula de manejo futura compatível: NÃO corrompe a grade — sinaliza para análise administrativa
          const uKey = `${candidate.turmaKey}|${isoDate}|${candidate.slot.slotKey}`;
          if (!unresolvedKeys.has(uKey)) {
            unresolvedKeys.add(uKey);
            const motivo = conflictWithExternal
              ? `Conflito de utilização do estande de tiro com outro CFTP (${conflictWithExternal.courseName || conflictWithExternal.courseId}) sem aula de manejo futura disponível na turma ${candidate.slot.turmaRaw} para substituição.`
              : `Conflito de utilização do estande de tiro com a turma ${conflictWithKept!.slot.turmaRaw} sem aula de manejo futura disponível na turma ${candidate.slot.turmaRaw} para substituição.`;
            unresolvedList.push({
              turma: candidate.slot.turmaRaw,
              data: candidate.slot.brDate,
              horario: candidate.slot.horarioRaw,
              aulaNum: displacedTiroNum,
              atividade: displacedTiroMeta.activity,
              motivo
            });
            historyEntries.push({
              turma: candidate.slot.turmaRaw,
              tipoOperacao: 'ALERTA_CONFLITO',
              statusRegistro: 'PENDENTE_ANALISE',
              aulaOriginalNum: candidate.slot.originalLessonNum,
              atividadeOriginal: displacedTiroMeta.activity,
              modalidadeOriginal: 'TIRO',
              armamentoOriginal: displacedTiroMeta.weapon || null,
              dataOriginal: candidate.slot.brDate,
              horarioOriginal: candidate.slot.horarioRaw,
              novaAulaNum: displacedTiroNum,
              novaAtividade: displacedTiroMeta.activity,
              novaModalidade: 'TIRO',
              novoArmamento: displacedTiroMeta.weapon || null,
              dataAjustada: candidate.slot.brDate,
              horarioAjustado: candidate.slot.horarioRaw,
              motivo,
              aulaCompensadaInfo: 'Nenhuma aula de manejo futura disponível na turma para compensação automática.',
              dataCompensacao: null,
              horarioCompensacao: null,
              situacaoTexto: 'Pendente de análise administrativa.'
            });
          }
          keptTiroSlots.push(candidate);
          continue;
        }

        // ETAPA 4 e 5 – Substituir o tiro conflitante pela próxima aula de MANEJO (manejoIdx -> k)
        // e priorizar a aula de TIRO deslocada na próxima data/horário de aula MEAF da mesma turma (k -> k+1),
        // deslocando as demais aulas intermediárias em cadeia sem excluir nem duplicar nenhuma aula.
        const manejoLessonNum = turmaSlots[manejoIdx].effectiveLessonNum;
        const manejoMeta = getLessonMeta(lessonLookup, manejoLessonNum);

        // Construir índices desbloqueados entre k e manejoIdx para garantir que slots travados manualmente não sejam movidos
        const unlockedChain: number[] = [];
        for (let idxPos = k; idxPos <= manejoIdx; idxPos++) {
          if (!turmaSlots[idxPos].lockedManual) unlockedChain.push(idxPos);
        }

        // Rotação para a direita nos índices desbloqueados:
        // ultimo (manejoIdx) vai para o primeiro (k); k vai para o próximo desbloqueado (normalmente k+1)
        const nextCompSlotIdx = unlockedChain[1];
        for (let c = unlockedChain.length - 1; c >= 1; c--) {
          turmaSlots[unlockedChain[c]].effectiveLessonNum = turmaSlots[unlockedChain[c - 1]].effectiveLessonNum;
        }
        turmaSlots[unlockedChain[0]].effectiveLessonNum = manejoLessonNum;

        const compSlot = turmaSlots[nextCompSlotIdx];
        const motivoConflito = conflictWithExternal
          ? `Conflito de utilização do estande de tiro com ${conflictWithExternal.courseName || 'outro CFTP'} (Turma ${conflictWithExternal.turma}).`
          : `Conflito de utilização do estande de tiro (prioridade mantida para Turma ${conflictWithKept!.slot.turmaRaw}).`;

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
          novaAulaNum: manejoLessonNum,
          novaAtividade: manejoMeta.activity,
          novaModalidade: 'MANEJO',
          novoArmamento: manejoMeta.weapon || null,
          dataAjustada: candidate.slot.brDate,
          horarioAjustado: candidate.slot.horarioRaw,
          motivo: motivoConflito,
          aulaCompensadaInfo: `Aula ${String(displacedTiroNum).padStart(2, '0')} (${displacedTiroMeta.activity}) reprogramada para ${compSlot.brDate} (${compSlot.horarioRaw}) no lugar da Aula ${String(manejoLessonNum).padStart(2, '0')} (${manejoMeta.activity}) antecipada.`,
          dataCompensacao: compSlot.brDate,
          horarioCompensacao: compSlot.horarioRaw,
          situacaoTexto: 'Adequação automática realizada.'
        });

        changedInPass = true;
        break; // Reinicia a verificação do dia/cronologia para reavaliar cascatas com segurança
      }

      if (changedInPass) break;
    }

    if (!changedInPass) break;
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

  // Verificar conflitos finais no estande de tiro após todas as passagens
  const finalConflictRowIndices = new Set<number>();
  const finalUnresolvedMap = new Map<string, CftpAdequacaoConflitoPendente>();
  for (const u of unresolvedList) {
    finalUnresolvedMap.set(`${normalizeTurmaKey(u.turma)}|${u.data}|${u.horario}`, u);
  }

  for (const isoDate of sortedDates) {
    const dayTiros = allSlotsFlat.filter(
      item => item.slot.isoDate === isoDate && getLessonMeta(lessonLookup, item.slot.effectiveLessonNum).modality === 'TIRO'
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
            const meta = getLessonMeta(lessonLookup, b.slot.effectiveLessonNum);
            finalUnresolvedMap.set(key, {
              turma: b.slot.turmaRaw,
              data: b.slot.brDate,
              horario: b.slot.horarioRaw,
              aulaNum: b.slot.effectiveLessonNum,
              atividade: meta.activity,
              motivo: `Conflito residual no estande de tiro com Turma ${a.slot.turmaRaw} em ${b.slot.brDate} (${b.slot.horarioRaw}).`
            });
          }
        }
      }
      for (const ext of dayExt) {
        if (timeWindowsOverlap(a.slot.startMin, a.slot.endMin, ext.startMin, ext.endMin)) {
          finalConflictRowIndices.add(a.slot.rowIndex);
          const key = `${a.turmaKey}|${a.slot.brDate}|${a.slot.horarioRaw}`;
          if (!finalUnresolvedMap.has(key)) {
            const meta = getLessonMeta(lessonLookup, a.slot.effectiveLessonNum);
            finalUnresolvedMap.set(key, {
              turma: a.slot.turmaRaw,
              data: a.slot.brDate,
              horario: a.slot.horarioRaw,
              aulaNum: a.slot.effectiveLessonNum,
              atividade: meta.activity,
              motivo: `Conflito residual no estande de tiro com outro CFTP (${ext.courseName || ext.courseId} - Turma ${ext.turma}).`
            });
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
      const origMeta = getLessonMeta(lessonLookup, slot.originalLessonNum);
      const effMeta = getLessonMeta(lessonLookup, slot.effectiveLessonNum);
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

      let motivoLinha: string | null = slot.manualMotivo || null;
      if (!motivoLinha) {
        if (status === 'ANTECIPADA') {
          motivoLinha = `Aula de manejo antecipada para substituir ${origMeta.activity} (conflito no estande de tiro). Compensação em ${compData || 'próxima aula'}.`;
        } else if (status === 'REPROGRAMADA') {
          motivoLinha = `Compensação da aula de tiro (${effMeta.activity}) deslocada por conflito no estande.`;
        } else if (status === 'ADIADA') {
          motivoLinha = `Aula de manejo reposicionada na sequência após compensação de aula de tiro.`;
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
  externalOccupiedSlots: ExternalRangeSlot[] = []
): {
  updatedRows: CftpModuleScheduleRow[];
  summary: CftpAdequacaoResumo;
} {
  const lessonLookup = buildLessonLookup(lessonsData);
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
      s => s.isoDate === isoDate && getLessonMeta(lessonLookup, s.effectiveLessonNum).modality === 'TIRO'
    );
    const dayExt = externalOccupiedSlots.filter(e => e.isoDate === isoDate);
    for (let i = 0; i < dayTiros.length; i++) {
      for (let j = i + 1; j < dayTiros.length; j++) {
        if (timeWindowsOverlap(dayTiros[i].startMin, dayTiros[i].endMin, dayTiros[j].startMin, dayTiros[j].endMin)) {
          conflictRowSet.add(dayTiros[j].rowIndex);
          const meta = getLessonMeta(lessonLookup, dayTiros[j].effectiveLessonNum);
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
          const meta = getLessonMeta(lessonLookup, dayTiros[i].effectiveLessonNum);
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

  for (const [, list] of slotsByTurma.entries()) {
    const locMap = new Map<number, InternalTurmaSlot>();
    list.forEach(s => locMap.set(s.effectiveLessonNum, s));
    for (const s of list) {
      qtdAulasMeaf++;
      const origMeta = getLessonMeta(lessonLookup, s.originalLessonNum);
      const effMeta = getLessonMeta(lessonLookup, s.effectiveLessonNum);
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
