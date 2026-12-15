import type {
  CftpAdequacaoIaResumo,
  CftpAdequacaoModalidade,
  CftpModuleScheduleRow,
  LessonPlanItem
} from '../types';
import {
  classifyLessonPlanItem,
  ExternalRangeSlot,
  formatIsoToBrDateServer,
  GeneratedHistoryDraft,
  isMeafScheduleRow,
  normalizeDateToIsoServer,
  normalizeTurmaKey,
  parseHorarioWindowServer,
  timeWindowsOverlap,
  WeaponBlockGroup
} from '../db/cftpRangeAdaptationEngine';
import {
  createServerGeminiClient,
  isTransientGeminiError,
  parseGeminiJsonResponse
} from './geminiRetry';

const AI_RANGE_MODEL = 'gemini-4-hydrogen';

export interface AiOptimizerCourseInput {
  courseId: string;
  courseName: string;
  situacaoCurso?: 'EM_ANDAMENTO' | 'NAO_INICIADO';
  scheduleRows: CftpModuleScheduleRow[];
  lessonsData: LessonPlanItem[];
  lessonsDataByTurmaKey?: Map<string, LessonPlanItem[]>;
  priorityOrder?: string[];
  preserveManualOverrides: boolean;
}

export interface OptimizeCftpRangeWithAiInput {
  primaryCourse: AiOptimizerCourseInput;
  relatedCourses?: AiOptimizerCourseInput[];
  fixedExternalSlots: ExternalRangeSlot[];
  todayIso: string;
  adminInstructions?: string;
  actor?: { id?: string | null; name?: string | null };
}

export interface AiCourseOptimizedOutput {
  courseId: string;
  courseName: string;
  situacaoCurso?: 'EM_ANDAMENTO' | 'NAO_INICIADO';
  updatedRows: CftpModuleScheduleRow[];
  modifiedTurmas: string[];
  historyEntries: GeneratedHistoryDraft[];
  changedSlotCount: number;
}

export interface OptimizeCftpRangeWithAiResult {
  primaryOutput: AiCourseOptimizedOutput;
  relatedOutputs: AiCourseOptimizedOutput[];
  otimizacaoIA: CftpAdequacaoIaResumo;
  improved: boolean;
}

interface ParsedMeta {
  lessonNumber: number;
  activity: string;
  modality: CftpAdequacaoModalidade;
  weapon: string;
  weaponGroup: WeaponBlockGroup;
}

interface CompactSlot {
  idx: number;
  rowIndex: number;
  isoDate: string;
  brDate: string;
  horario: string;
  startMin: number;
  endMin: number;
  immutable: boolean;
  lockReason?: string;
  originalLessonNum: number;
  currentLessonNum: number;
}

interface CompactTurmaModel {
  courseId: string;
  courseName: string;
  turmaKey: string;
  turmaDisplay: string;
  slots: CompactSlot[];
  lessonLookup: Map<number, ParsedMeta>;
  consecutiveTiroPairs: Array<[number, number]>;
  precedingManejoPairs: Array<[number, number]>;
}

interface CompactCourseModel {
  courseId: string;
  courseName: string;
  situacaoCurso?: 'EM_ANDAMENTO' | 'NAO_INICIADO';
  isPrimary: boolean;
  priorityOrder: string[];
  turmas: Map<string, CompactTurmaModel>;
  turmaKeysOrdered: string[];
  originalRows: CftpModuleScheduleRow[];
}

interface ConflictDetail {
  date: string;
  horarioA: string;
  courseIdA: string;
  courseNameA: string;
  turmaA: string;
  slotIdxA: number;
  lessonA: number;
  activityA: string;
  immutableA: boolean;
  againstType: 'INTERNAL' | 'RELATED_COURSE' | 'FIXED_EXTERNAL';
  courseIdB: string;
  courseNameB: string;
  turmaB: string;
  slotIdxB?: number;
  lessonB?: number;
  horarioB: string;
  immutableB: boolean;
}

interface GeminiRangeResponse {
  estrategiaResumo?: string;
  diagnosticoConflitosRestantes?: string;
  recomendacoesAdministrativas?: string[];
  alteracoesPorCurso?: Array<{
    courseId: string;
    turmas: Array<{
      turmaKey: string;
      lessonOrder: number[];
      justificativa?: string;
    }>;
  }>;
}

function buildLessonLookupLocal(items: LessonPlanItem[]): Map<number, ParsedMeta> {
  const map = new Map<number, ParsedMeta>();
  (Array.isArray(items) ? items : []).forEach((item, idx) => {
    const meta = classifyLessonPlanItem(item, idx + 1);
    map.set(meta.lessonNumber, meta);
  });
  return map;
}

function getMetaSafe(lookup: Map<number, ParsedMeta>, num: number): ParsedMeta {
  return (
    lookup.get(num) || {
      lessonNumber: num,
      activity: `Aula ${String(num).padStart(2, '0')}`,
      modality: 'MANEJO',
      weapon: '',
      weaponGroup: 'OUTRO'
    }
  );
}

function buildCourseModel(
  input: AiOptimizerCourseInput,
  isPrimary: boolean,
  todayIso: string
): CompactCourseModel {
  const defaultLookup = buildLessonLookupLocal(input.lessonsData);
  const specificLookups = new Map<string, Map<number, ParsedMeta>>();
  if (input.lessonsDataByTurmaKey) {
    for (const [k, items] of input.lessonsDataByTurmaKey.entries()) {
      specificLookups.set(normalizeTurmaKey(k), buildLessonLookupLocal(items));
    }
  }

  const slotsByTurma = new Map<string, Array<{ rowIndex: number; row: CftpModuleScheduleRow; isoDate: string; startMin: number; endMin: number }>>();
  const turmaDisplayByKey = new Map<string, string>();
  const firstOrder: string[] = [];

  input.scheduleRows.forEach((row, rowIndex) => {
    if (!isMeafScheduleRow(row)) return;
    const tKey = normalizeTurmaKey(row.turma);
    const isoDate = normalizeDateToIsoServer(row.data);
    if (!tKey || !isoDate) return;
    const win = parseHorarioWindowServer(row.horario);
    if (!slotsByTurma.has(tKey)) {
      slotsByTurma.set(tKey, []);
      turmaDisplayByKey.set(tKey, String(row.turma || tKey).trim());
      firstOrder.push(tKey);
    }
    slotsByTurma.get(tKey)!.push({
      rowIndex,
      row,
      isoDate,
      startMin: win.startMin,
      endMin: win.endMin
    });
  });

  const normPrio = (input.priorityOrder || [])
    .map(t => normalizeTurmaKey(t))
    .filter(k => k && slotsByTurma.has(k));
  const fallbackPrio = [...firstOrder].sort((a, b) =>
    (turmaDisplayByKey.get(a) || a).localeCompare(turmaDisplayByKey.get(b) || b, 'pt-BR', {
      numeric: true,
      sensitivity: 'base'
    })
  );
  const turmaKeysOrdered = Array.from(new Set([...normPrio, ...fallbackPrio]));

  const turmas = new Map<string, CompactTurmaModel>();

  for (const tKey of turmaKeysOrdered) {
    const rawList = slotsByTurma.get(tKey) || [];
    rawList.sort((a, b) => a.isoDate.localeCompare(b.isoDate) || a.startMin - b.startMin || a.rowIndex - b.rowIndex);
    const lookup = specificLookups.get(tKey) || defaultLookup;

    const slots: CompactSlot[] = rawList.map((entry, idx) => {
      const origNum = Number(entry.row.aulaOriginalNum || idx + 1);
      const currNum = Number(entry.row.aulaEfetivaNum || origNum);
      const isFirst = idx === 0;
      const isPast = Boolean(todayIso && entry.isoDate < todayIso);
      const isManual =
        input.preserveManualOverrides &&
        (Boolean(entry.row.adequacaoManual) || Number(entry.row.aprovadoAdmin || 0) === 1);

      let lockReason: string | undefined;
      if (isFirst) lockReason = '1a_aula_cronograma';
      else if (isPast) lockReason = 'aula_passada';
      else if (isManual) lockReason = 'trava_manual_admin';

      return {
        idx,
        rowIndex: entry.rowIndex,
        isoDate: entry.isoDate,
        brDate: formatIsoToBrDateServer(entry.isoDate),
        horario: String(entry.row.horario || '').trim(),
        startMin: entry.startMin,
        endMin: entry.endMin,
        immutable: Boolean(isFirst || isPast || isManual),
        lockReason,
        originalLessonNum: origNum,
        currentLessonNum: currNum
      };
    });

    // Garantir que currentLessonNum forme bijeção 1..N (proteção para grades legadas)
    const n = slots.length;
    const seen = new Set<number>();
    let validBijection = true;
    for (const s of slots) {
      if (s.currentLessonNum < 1 || s.currentLessonNum > n || seen.has(s.currentLessonNum)) {
        validBijection = false;
        break;
      }
      seen.add(s.currentLessonNum);
    }
    if (!validBijection) {
      slots.forEach((s, i) => {
        s.originalLessonNum = i + 1;
        s.currentLessonNum = i + 1;
      });
    }

    const consecutiveTiroPairs: Array<[number, number]> = [];
    const precedingManejoPairs: Array<[number, number]> = [];
    for (let num = 2; num <= n; num++) {
      const mCur = getMetaSafe(lookup, num);
      if (mCur.modality !== 'TIRO') continue;
      const mPrev = getMetaSafe(lookup, num - 1);
      if (mPrev.modality === 'TIRO') {
        consecutiveTiroPairs.push([num - 1, num]);
      } else if (mPrev.modality === 'MANEJO') {
        precedingManejoPairs.push([num - 1, num]);
      }
    }

    turmas.set(tKey, {
      courseId: input.courseId,
      courseName: input.courseName,
      turmaKey: tKey,
      turmaDisplay: turmaDisplayByKey.get(tKey) || tKey,
      slots,
      lessonLookup: lookup,
      consecutiveTiroPairs,
      precedingManejoPairs
    });
  }

  return {
    courseId: input.courseId,
    courseName: input.courseName,
    situacaoCurso: input.situacaoCurso,
    isPrimary,
    priorityOrder: turmaKeysOrdered,
    turmas,
    turmaKeysOrdered,
    originalRows: input.scheduleRows
  };
}

type StateMap = Map<string, Map<string, number[]>>; // courseId -> turmaKey -> lessonOrder[]

function captureCurrentState(courses: CompactCourseModel[]): StateMap {
  const state: StateMap = new Map();
  for (const c of courses) {
    const tMap = new Map<string, number[]>();
    for (const [tKey, tModel] of c.turmas.entries()) {
      tMap.set(tKey, tModel.slots.map(s => s.currentLessonNum));
    }
    state.set(c.courseId, tMap);
  }
  return state;
}

function cloneState(state: StateMap): StateMap {
  const copy: StateMap = new Map();
  for (const [cId, tMap] of state.entries()) {
    const tCopy = new Map<string, number[]>();
    for (const [tKey, arr] of tMap.entries()) {
      tCopy.set(tKey, [...arr]);
    }
    copy.set(cId, tCopy);
  }
  return copy;
}

function validateTurmaOrder(
  turma: CompactTurmaModel,
  candidateOrder: number[]
): { valid: boolean; reason?: string } {
  const n = turma.slots.length;
  if (!Array.isArray(candidateOrder) || candidateOrder.length !== n) {
    return {
      valid: false,
      reason: `Turma ${turma.turmaDisplay}: esperado vetor com exatamente ${n} aulas, recebido ${Array.isArray(candidateOrder) ? candidateOrder.length : 0}.`
    };
  }

  const posOf = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const num = Number(candidateOrder[i]);
    if (!Number.isInteger(num) || num < 1 || num > n) {
      return {
        valid: false,
        reason: `Turma ${turma.turmaDisplay}: aula inválida (${candidateOrder[i]}) no índice ${i}. Deve conter exatamente 1..${n}.`
      };
    }
    if (posOf.has(num)) {
      return {
        valid: false,
        reason: `Turma ${turma.turmaDisplay}: aula ${num} duplicada no vetor proposto.`
      };
    }
    posOf.set(num, i);

    const slot = turma.slots[i];
    if (slot.immutable && num !== slot.currentLessonNum) {
      return {
        valid: false,
        reason: `Turma ${turma.turmaDisplay}: slot índice ${i} (${slot.brDate} ${slot.horario}) é IMUTÁVEL (${slot.lockReason}) e deve manter a Aula ${slot.currentLessonNum} (proposta tentou Aula ${num}).`
      };
    }
  }

  // HARD: Aulas de TIRO consecutivas no plano original não podem ser separadas
  for (const [a, b] of turma.consecutiveTiroPairs) {
    const pa = posOf.get(a);
    const pb = posOf.get(b);
    if (pa === undefined || pb === undefined) {
      return { valid: false, reason: `Turma ${turma.turmaDisplay}: par de tiro consecutivo [${a},${b}] ausente.` };
    }
    const pinnedSep = turma.slots[pa].immutable || turma.slots[pb].immutable;
    if (!pinnedSep && pb !== pa + 1) {
      return {
        valid: false,
        reason: `Turma ${turma.turmaDisplay}: violação da regra inviolável de tiros consecutivos — Aulas ${a} e ${b} foram separadas (posições ${pa} e ${pb}).`
      };
    }
  }

  return { valid: true };
}

interface GlobalEvaluation {
  primaryConflicts: ConflictDetail[];
  totalSystemConflicts: number;
  brokenPrecedingManejos: number;
  brokenWeaponBlocks: number;
  changedSlotsCount: number;
}

function evaluateGlobalState(
  courses: CompactCourseModel[],
  state: StateMap,
  fixedExternalSlots: ExternalRangeSlot[],
  baselineState: StateMap
): GlobalEvaluation {
  interface ActiveTiro {
    courseId: string;
    courseName: string;
    isPrimary: boolean;
    turmaKey: string;
    turmaDisplay: string;
    slotIdx: number;
    isoDate: string;
    brDate: string;
    horario: string;
    startMin: number;
    endMin: number;
    lessonNum: number;
    activity: string;
    immutable: boolean;
  }

  const allTiros: ActiveTiro[] = [];
  let brokenPrecedingManejos = 0;
  let brokenWeaponBlocks = 0;
  let changedSlotsCount = 0;

  for (const course of courses) {
    const cMap = state.get(course.courseId)!;
    const baseMap = baselineState.get(course.courseId)!;
    for (const tKey of course.turmaKeysOrdered) {
      const turma = course.turmas.get(tKey)!;
      const order = cMap.get(tKey)!;
      const baseOrder = baseMap.get(tKey)!;
      const posOf = new Map<number, number>();

      for (let i = 0; i < order.length; i++) {
        const num = order[i];
        posOf.set(num, i);
        if (num !== baseOrder[i]) changedSlotsCount++;
        const meta = getMetaSafe(turma.lessonLookup, num);
        if (meta.modality === 'TIRO') {
          const slot = turma.slots[i];
          allTiros.push({
            courseId: course.courseId,
            courseName: course.courseName,
            isPrimary: course.isPrimary,
            turmaKey: tKey,
            turmaDisplay: turma.turmaDisplay,
            slotIdx: i,
            isoDate: slot.isoDate,
            brDate: slot.brDate,
            horario: slot.horario,
            startMin: slot.startMin,
            endMin: slot.endMin,
            lessonNum: num,
            activity: meta.activity,
            immutable: slot.immutable
          });
        }
      }

      for (const [m, t] of turma.precedingManejoPairs) {
        const pm = posOf.get(m);
        const pt = posOf.get(t);
        if (pm !== undefined && pt !== undefined && pt !== pm + 1) {
          brokenPrecedingManejos++;
        }
      }

      // Penalidade leve se blocos REVOLVER ou CALIBRE12 foram fragmentados em múltiplos trechos
      for (const grp of ['REVOLVER', 'CALIBRE12'] as const) {
        let transitions = 0;
        let inGrp = false;
        for (let i = 0; i < order.length; i++) {
          const isG = getMetaSafe(turma.lessonLookup, order[i]).weaponGroup === grp;
          if (isG && !inGrp) {
            transitions++;
            inGrp = true;
          } else if (!isG) {
            inGrp = false;
          }
        }
        if (transitions > 1) {
          brokenWeaponBlocks += transitions - 1;
        }
      }
    }
  }

  const primaryConflicts: ConflictDetail[] = [];
  let totalSystemConflicts = 0;

  // 1) Conflitos entre todos os tiros ativos dos cursos em otimização
  for (let i = 0; i < allTiros.length; i++) {
    const a = allTiros[i];
    for (let j = i + 1; j < allTiros.length; j++) {
      const b = allTiros[j];
      if (a.isoDate !== b.isoDate) continue;
      if (!timeWindowsOverlap(a.startMin, a.endMin, b.startMin, b.endMin)) continue;
      totalSystemConflicts++;
      if (a.isPrimary || b.isPrimary) {
        const prim = a.isPrimary ? a : b;
        const other = a.isPrimary ? b : a;
        primaryConflicts.push({
          date: prim.brDate,
          horarioA: prim.horario,
          courseIdA: prim.courseId,
          courseNameA: prim.courseName,
          turmaA: prim.turmaDisplay,
          slotIdxA: prim.slotIdx,
          lessonA: prim.lessonNum,
          activityA: prim.activity,
          immutableA: prim.immutable,
          againstType: other.isPrimary ? 'INTERNAL' : 'RELATED_COURSE',
          courseIdB: other.courseId,
          courseNameB: other.courseName,
          turmaB: other.turmaDisplay,
          slotIdxB: other.slotIdx,
          lessonB: other.lessonNum,
          horarioB: other.horario,
          immutableB: other.immutable
        });
      }
    }

    // 2) Conflitos contra slots externos fixos (outros CFTPs fora da coordenação)
    for (const ext of fixedExternalSlots) {
      if (ext.isoDate !== a.isoDate) continue;
      if (!timeWindowsOverlap(a.startMin, a.endMin, ext.startMin, ext.endMin)) continue;
      totalSystemConflicts++;
      if (a.isPrimary) {
        primaryConflicts.push({
          date: a.brDate,
          horarioA: a.horario,
          courseIdA: a.courseId,
          courseNameA: a.courseName,
          turmaA: a.turmaDisplay,
          slotIdxA: a.slotIdx,
          lessonA: a.lessonNum,
          activityA: a.activity,
          immutableA: a.immutable,
          againstType: 'FIXED_EXTERNAL',
          courseIdB: ext.courseId,
          courseNameB: ext.courseName || ext.courseId,
          turmaB: ext.turma,
          horarioB: ext.horario,
          immutableB: true
        });
      }
    }
  }

  return {
    primaryConflicts,
    totalSystemConflicts,
    brokenPrecedingManejos,
    brokenWeaponBlocks,
    changedSlotsCount
  };
}

function isEvaluationStrictlyBetter(candidate: GlobalEvaluation, best: GlobalEvaluation): boolean {
  if (candidate.primaryConflicts.length !== best.primaryConflicts.length) {
    return candidate.primaryConflicts.length < best.primaryConflicts.length;
  }
  if (candidate.totalSystemConflicts !== best.totalSystemConflicts) {
    return candidate.totalSystemConflicts < best.totalSystemConflicts;
  }
  if (candidate.brokenPrecedingManejos !== best.brokenPrecedingManejos) {
    return candidate.brokenPrecedingManejos < best.brokenPrecedingManejos;
  }
  if (candidate.brokenWeaponBlocks !== best.brokenWeaponBlocks) {
    return candidate.brokenWeaponBlocks < best.brokenWeaponBlocks;
  }
  return candidate.changedSlotsCount < best.changedSlotsCount;
}

const GEMINI_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    estrategiaResumo: {
      type: 'string',
      description: 'Resumo claro em português da estratégia aplicada pela IA para eliminar ou reduzir os conflitos de tiro.'
    },
    diagnosticoConflitosRestantes: {
      type: 'string',
      description: 'Caso algum conflito seja matematicamente inevitável (por travas imutáveis ou falta de horários livres), explique precisamente o motivo; caso contrário, string vazia.'
    },
    recomendacoesAdministrativas: {
      type: 'array',
      items: { type: 'string' },
      description: 'Lista objetiva de recomendações práticas ao gestor caso restem conflitos ou pontos de atenção.'
    },
    alteracoesPorCurso: {
      type: 'array',
      description: 'Lista de cursos cujas turmas foram reorganizadas. Inclua apenas turmas que tiveram mudança (ou todas que participaram da coordenação).',
      items: {
        type: 'object',
        properties: {
          courseId: { type: 'string', description: 'ID exato do curso (courseId).' },
          turmas: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                turmaKey: { type: 'string', description: 'Chave exata da turma (turmaKey).' },
                lessonOrder: {
                  type: 'array',
                  items: { type: 'integer' },
                  description: 'Permutação completa e exata dos números de aula 1..N nos índices 0..N-1 dos slots desta turma.'
                },
                justificativa: {
                  type: 'string',
                  description: 'Explicação breve da reorganização nesta turma.'
                }
              },
              required: ['turmaKey', 'lessonOrder']
            }
          }
        },
        required: ['courseId', 'turmas']
      }
    }
  },
  required: ['estrategiaResumo', 'alteracoesPorCurso']
};

const SYSTEM_INSTRUCTION = `Você é um otimizador especialista em programação combinatória de estande de tiro da Academia de Polícia Civil (CFTP / disciplina MEAF — Manejo e Emprego de Armas de Fogo).

Seu objetivo absoluto é fazer TODO O POSSÍVEL dentro das regras para ELIMINAR 100% dos conflitos simultâneos de aulas de TIRO REAL (capacidade unitária: no máximo 1 turma no estande de tiro no mesmo dia e faixa horária, considerando todas as turmas do curso atual, cursos relacionados futuros e horários ocupados por outros CFTPs).

REGRAS INVIOLÁVEIS (NUNCA VIOLE):
1. Bijeção exata por turma: cada turma tem N slots cronológicos (índices 0..N-1). O vetor \`lessonOrder\` DEVE ter comprimento exato N e conter CADA número inteiro de 1 até N exatamente uma vez (zero aulas duplicadas, zero aulas removidas).
2. Datas e horários são fixos: você só escolhe qual número de aula do plano de ensino entra em cada slot (índice 0..N-1).
3. Slots marcados com \`immutable: true\` (sempre inclui índice 0 = 1ª aula do cronograma, aulas já ocorridas no passado e eventuais travas manuais) DEVEM permanecer com exatamente o mesmo \`currentLessonNum\` naquele índice.
4. Tiros consecutivos indivisíveis: para cada par \`[a, b]\` em \`consecutiveTiroPairs\`, a posição de \`b\` em \`lessonOrder\` DEVE ser exatamente \`pos(a) + 1\`.

HIERARQUIA DE OTIMIZAÇÃO:
1º (MÁXIMA PRIORIDADE): ZERAR \`conflitos\` de TIRO REAL (nenhum par de aulas \`TIRO\` em janelas horárias sobrepostas no mesmo dia, nem contra \`fixedExternalTiroSlots\`). Use trocas coordenadas entre múltiplas turmas simultaneamente (ex.: mover Turma B para abrir espaço para Turma A e deslocar Turma C ao mesmo tempo) quando trocas simples de 1 turma não bastarem!
2º (PREFERÊNCIA FORTE): Manter cada par \`[m, t]\` de \`precedingManejoPairs\` junto (\`pos(t) === pos(m) + 1\`), ou seja, o último manejo imediatamente antes do tiro. Só relaxe esse acoplamento se for estritamente necessário para eliminar um conflito de tiro.
3º (PREFERÊNCIA): Ao deslocar aulas de \`REVOLVER\` ou \`CALIBRE12\`, mover o bloco completo desse armamento junto (ex.: entre aulas de \`PISTOLA\`) sem fragmentar o bloco.
4º (PREFERÊNCIA): Respeitar a \`priorityOrder\` das turmas (turmas no início da lista sofrem menos alterações) e minimizar alterações desnecessárias.

VERIFICAÇÃO MENTAL OBRIGATÓRIA ANTES DE RESPONDER:
- Antes de emitir o JSON, confira slot a slot de cada turma modificada:
  a) \`lessonOrder.length === N\` e contém exatamente \`1..N\`?
  b) Todos os slots \`immutable: true\` mantiveram seu \`currentLessonNum\`?
  c) Todos os pares em \`consecutiveTiroPairs\` estão adjacentes (\`pos(b) === pos(a) + 1\`)?
  d) Para cada dia/horário onde alguma turma ficou com aula \`TIRO\`, confira se nenhuma outra turma (ou slot externo fixo) tem \`TIRO\` em janela sobreposta!
- Responda estritamente no formato JSON solicitado, com texto claro e técnico em português do Brasil.`;

function buildCompactProblemPayload(
  courses: CompactCourseModel[],
  state: StateMap,
  fixedExternalSlots: ExternalRangeSlot[],
  evalNow: GlobalEvaluation,
  adminInstructions?: string,
  previousFeedback?: {
    validationErrors: string[];
    remainingConflicts: ConflictDetail[];
  }
) {
  // Filtrar fixedExternalSlots apenas para datas que existam nos cursos em otimização (reduz ruído de tokens)
  const relevantDates = new Set<string>();
  for (const c of courses) {
    for (const t of c.turmas.values()) {
      for (const s of t.slots) relevantDates.add(s.isoDate);
    }
  }

  const fixedExternalCompact = fixedExternalSlots
    .filter(ext => relevantDates.has(ext.isoDate))
    .map(ext => ({
      date: formatIsoToBrDateServer(ext.isoDate),
      isoDate: ext.isoDate,
      horario: ext.horario,
      startMin: ext.startMin,
      endMin: ext.endMin,
      courseName: ext.courseName || ext.courseId,
      turma: ext.turma
    }));

  const coursesCompact = courses.map(c => {
    const cState = state.get(c.courseId)!;
    return {
      courseId: c.courseId,
      courseName: c.courseName,
      role: c.isPrimary ? 'CURSO_PRINCIPAL' : `OUTRO_CFTP_${c.situacaoCurso || 'FUTURO'}`,
      priorityOrder: c.priorityOrder,
      turmas: c.turmaKeysOrdered.map(tKey => {
        const t = c.turmas.get(tKey)!;
        const order = cState.get(tKey)!;
        const n = t.slots.length;
        const lessonsSummary: Array<{
          num: number;
          mod: CftpAdequacaoModalidade;
          grp: WeaponBlockGroup;
          act: string;
        }> = [];
        for (let num = 1; num <= n; num++) {
          const m = getMetaSafe(t.lessonLookup, num);
          lessonsSummary.push({
            num,
            mod: m.modality,
            grp: m.weaponGroup,
            act: m.activity.slice(0, 70)
          });
        }
        return {
          turmaKey: t.turmaKey,
          turmaDisplay: t.turmaDisplay,
          totalSlots: n,
          currentLessonOrder: order,
          consecutiveTiroPairs: t.consecutiveTiroPairs,
          precedingManejoPairs: t.precedingManejoPairs,
          slots: t.slots.map((s, idx) => ({
            idx,
            date: s.brDate,
            iso: s.isoDate,
            horario: s.horario,
            win: [s.startMin, s.endMin],
            immutable: s.immutable,
            ...(s.lockReason ? { lock: s.lockReason } : {}),
            cur: order[idx],
            curMod: getMetaSafe(t.lessonLookup, order[idx]).modality
          })),
          lessons: lessonsSummary
        };
      })
    };
  });

  return {
    instrucoesAdicionaisGestor: adminInstructions?.trim() || null,
    resumoAtual: {
      conflitosNoCursoPrincipal: evalNow.primaryConflicts.length,
      conflitosTotaisSistema: evalNow.totalSystemConflicts,
      manejosPreviosSeparados: evalNow.brokenPrecedingManejos,
      blocosArmamentoFragmentados: evalNow.brokenWeaponBlocks
    },
    conflitosAtuaisParaEliminar: evalNow.primaryConflicts.slice(0, 80),
    horariosFixosOcupadosPorOutrosCftps: fixedExternalCompact,
    cursos: coursesCompact,
    ...(previousFeedback
      ? {
          feedbackDaRodadaAnterior: {
            aviso:
              'A rodada anterior apresentou erros de validação ou ainda manteve conflitos. Corrija TODOS os erros abaixo e tente novas combinações coordenadas entre múltiplas turmas para zerar os conflitos!',
            errosDeValidacao: previousFeedback.validationErrors.slice(0, 25),
            conflitosRestantes: previousFeedback.remainingConflicts.slice(0, 40)
          }
        }
      : {})
  };
}

async function callGeminiInteractionWithRetry(
  ai: ReturnType<typeof createServerGeminiClient>,
  promptText: string
): Promise<GeminiRangeResponse> {
  const maxAttempts = 2;
  let lastError: any = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: AI_RANGE_MODEL,
        input: promptText,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: {
          thinking_level: 'high'
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: GEMINI_RESPONSE_SCHEMA
        },
        store: false
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new Error('A Inteligência Artificial retornou resposta vazia ao analisar a grade do estande.');
      }
      return parseGeminiJsonResponse<GeminiRangeResponse>(rawText);
    } catch (err: any) {
      lastError = err;
      const status = Number(err?.status || err?.statusCode || err?.error?.code || 0);
      const rawMsg = String(err?.message || '');

      if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
        const wrapped: any = new Error(
          'Não foi possível autenticar a chave da API Gemini. Verifique a chave configurada no painel Settings > Secrets.'
        );
        wrapped.statusCode = status || 403;
        throw wrapped;
      }

      if (attempt < maxAttempts && isTransientGeminiError(err)) {
        await new Promise(resolve => setTimeout(resolve, 1200 * attempt));
        continue;
      }

      if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMsg)) {
        const wrapped: any = new Error(
          'Limite de requisições da Inteligência Artificial atingido no momento. Aguarde alguns instantes e tente novamente.'
        );
        wrapped.statusCode = 429;
        throw wrapped;
      }

      if (status === 503 || status === 504 || /UNAVAILABLE|OVERLOADED|HIGH DEMAND/i.test(rawMsg)) {
        const wrapped: any = new Error(
          'O serviço de Inteligência Artificial está temporariamente sobrecarregado. Aguarde alguns segundos e tente novamente.'
        );
        wrapped.statusCode = status === 504 ? 504 : 503;
        throw wrapped;
      }

      throw err;
    }
  }

  throw lastError || new Error('Falha inesperada na otimização por Inteligência Artificial.');
}

function applyCourseStateToRows(
  course: CompactCourseModel,
  finalCourseState: Map<string, number[]>,
  baselineCourseState: Map<string, number[]>,
  justificativaByTurma: Map<string, string>,
  estrategiaResumo: string,
  primaryCourseId: string,
  primaryCourseName: string,
  actor?: { id?: string | null; name?: string | null }
): AiCourseOptimizedOutput {
  const updatedRows = course.originalRows.map(r => ({ ...r }));
  const modifiedTurmas: string[] = [];
  const historyEntries: GeneratedHistoryDraft[] = [];
  let changedSlotCount = 0;

  for (const tKey of course.turmaKeysOrdered) {
    const turma = course.turmas.get(tKey)!;
    const finalOrder = finalCourseState.get(tKey)!;
    const baseOrder = baselineCourseState.get(tKey)!;

    let turmaChanged = false;
    const finalPosByLesson = new Map<number, number>();
    finalOrder.forEach((lNum, idx) => finalPosByLesson.set(lNum, idx));

    const movedSummaryParts: string[] = [];
    for (let idx = 0; idx < turma.slots.length; idx++) {
      const slot = turma.slots[idx];
      const newNum = finalOrder[idx];
      const prevNum = baseOrder[idx];
      if (newNum !== prevNum) {
        turmaChanged = true;
        changedSlotCount++;
        const newMeta = getMetaSafe(turma.lessonLookup, newNum);
        const prevMeta = getMetaSafe(turma.lessonLookup, prevNum);
        updatedRows[slot.rowIndex] = {
          ...updatedRows[slot.rowIndex],
          aulaOriginalNum: slot.originalLessonNum,
          aulaEfetivaNum: newNum,
          adequacaoOrigemCursoId: course.isPrimary ? updatedRows[slot.rowIndex].adequacaoOrigemCursoId || null : primaryCourseId,
          motivoAdequacao: `Otimização por IA (Gemini): ${justificativaByTurma.get(tKey) || estrategiaResumo}`.slice(0, 490)
        };
        if (movedSummaryParts.length < 4) {
          movedSummaryParts.push(
            `${slot.brDate} (${slot.horario}): Aula ${String(prevNum).padStart(2, '0')} [${prevMeta.modality}] → Aula ${String(newNum).padStart(2, '0')} [${newMeta.modality}]`
          );
        }
      }
    }

    if (turmaChanged) {
      modifiedTurmas.push(turma.turmaDisplay);
      const firstChangedIdx = turma.slots.findIndex((_, i) => finalOrder[i] !== baseOrder[i]);
      const sampleSlot = turma.slots[firstChangedIdx >= 0 ? firstChangedIdx : 0];
      const prevSampleNum = baseOrder[firstChangedIdx >= 0 ? firstChangedIdx : 0];
      const newSampleNum = finalOrder[firstChangedIdx >= 0 ? firstChangedIdx : 0];
      const prevSampleMeta = getMetaSafe(turma.lessonLookup, prevSampleNum);
      const newSampleMeta = getMetaSafe(turma.lessonLookup, newSampleNum);
      const destOfPrevIdx = finalPosByLesson.get(prevSampleNum);
      const destSlot = destOfPrevIdx !== undefined ? turma.slots[destOfPrevIdx] : undefined;

      historyEntries.push({
        turma: turma.turmaDisplay,
        tipoOperacao: 'OTIMIZACAO_IA',
        statusRegistro: 'APLICADA',
        aulaOriginalNum: prevSampleNum,
        atividadeOriginal: prevSampleMeta.activity,
        modalidadeOriginal: prevSampleMeta.modality,
        armamentoOriginal: prevSampleMeta.weapon || null,
        dataOriginal: sampleSlot.brDate,
        horarioOriginal: sampleSlot.horario,
        novaAulaNum: newSampleNum,
        novaAtividade: newSampleMeta.activity,
        novaModalidade: newSampleMeta.modality,
        novoArmamento: newSampleMeta.weapon || null,
        dataAjustada: sampleSlot.brDate,
        horarioAjustado: sampleSlot.horario,
        motivo: (justificativaByTurma.get(tKey) || estrategiaResumo || 'Reorganização coordenada por IA para eliminar conflitos no estande de tiro.').slice(0, 490),
        aulaCompensadaInfo: movedSummaryParts.join(' | ').slice(0, 490),
        dataCompensacao: destSlot?.brDate || null,
        horarioCompensacao: destSlot?.horario || null,
        situacaoTexto: 'Otimização coordenada por Inteligência Artificial validada integralmente.',
        escopoAdequacao: course.isPrimary
          ? 'CURSO_ATUAL'
          : course.situacaoCurso === 'EM_ANDAMENTO'
          ? 'OUTRO_CURSO_ANDAMENTO'
          : 'OUTRO_CURSO_NAO_INICIADO',
        cursoOrigemGatilhoId: course.isPrimary ? null : primaryCourseId,
        cursoOrigemGatilhoNome: course.isPrimary ? null : primaryCourseName,
        responsavelId: actor?.id || null,
        responsavelNome: actor?.name || null
      });
    }
  }

  return {
    courseId: course.courseId,
    courseName: course.courseName,
    situacaoCurso: course.situacaoCurso,
    updatedRows,
    modifiedTurmas,
    historyEntries,
    changedSlotCount
  };
}

/**
 * Otimizador Inteligente do Estande de Tiro assistido por IA (Gemini Interactions API).
 * Executa até 2 rodadas de raciocínio profundo + validação matemática rigorosa de todas as invariantes
 * (bijeção 1..N, 1ª aula imutável, aulas passadas/travas manuais preservadas e tiros consecutivos indivisíveis).
 */
export async function optimizeCftpRangeWithAi(
  input: OptimizeCftpRangeWithAiInput
): Promise<OptimizeCftpRangeWithAiResult> {
  const ai = createServerGeminiClient(
    'Chave GEMINI_API_KEY não configurada no servidor. Configure a chave no painel Settings > Secrets para usar a Adequação com Inteligência Artificial.'
  );

  const primaryModel = buildCourseModel(input.primaryCourse, true, input.todayIso);
  const relatedModels = (input.relatedCourses || []).map(rc => buildCourseModel(rc, false, input.todayIso));
  const allCourses: CompactCourseModel[] = [primaryModel, ...relatedModels];

  const baselineState = captureCurrentState(allCourses);
  const initialEval = evaluateGlobalState(allCourses, baselineState, input.fixedExternalSlots, baselineState);

  let bestState = cloneState(baselineState);
  let bestEval = initialEval;
  let bestJustificativas = new Map<string, Map<string, string>>();
  let bestEstrategia = '';
  let bestDiagnostico: string | null = null;
  let bestRecomendacoes: string[] = [];

  const maxRounds = 2;
  let roundsExecuted = 0;
  let previousFeedback: { validationErrors: string[]; remainingConflicts: ConflictDetail[] } | undefined;

  for (let round = 1; round <= maxRounds; round++) {
    roundsExecuted = round;
    const payload = buildCompactProblemPayload(
      allCourses,
      bestState,
      input.fixedExternalSlots,
      bestEval,
      input.adminInstructions,
      previousFeedback
    );

    const promptText =
      round === 1
        ? `Analise a grade horária MEAF abaixo e proponha a melhor reorganização coordenada das aulas do plano de ensino para ELIMINAR o máximo possível (idealmente TODOS) os conflitos simultâneos no estande de tiro.\n\nDADOS DA GRADE:\n${JSON.stringify(payload)}`
        : `RODADA ${round} (REFINAMENTO E CORREÇÃO): Revise os erros de validação e/ou conflitos remanescentes abaixo. Faça uma reorganização ainda mais profunda (coordenando múltiplas turmas, blocos de Revólver/Calibre 12 e, se presente, cursos relacionados futuros) respeitando RIGOROSAMENTE todas as regras invioláveis.\n\nDADOS ATUALIZADOS:\n${JSON.stringify(payload)}`;

    const aiResp = await callGeminiInteractionWithRetry(ai, promptText);

    const validationErrors: string[] = [];
    const candidateState = cloneState(bestState);
    const roundJustificativas = new Map<string, Map<string, string>>();
    const courseById = new Map<string, CompactCourseModel>();
    allCourses.forEach(c => courseById.set(c.courseId, c));

    const proposedCourses = Array.isArray(aiResp.alteracoesPorCurso) ? aiResp.alteracoesPorCurso : [];
    for (const pc of proposedCourses) {
      const cModel = courseById.get(String(pc.courseId || '').trim());
      if (!cModel) continue;
      const cStateMap = candidateState.get(cModel.courseId)!;
      if (!roundJustificativas.has(cModel.courseId)) {
        roundJustificativas.set(cModel.courseId, new Map());
      }
      const justMap = roundJustificativas.get(cModel.courseId)!;

      for (const pt of Array.isArray(pc.turmas) ? pc.turmas : []) {
        const normKey = normalizeTurmaKey(pt.turmaKey);
        const tModel = cModel.turmas.get(normKey) || cModel.turmas.get(String(pt.turmaKey || '').trim());
        if (!tModel) continue;

        const cleanOrder = Array.isArray(pt.lessonOrder) ? pt.lessonOrder.map(x => Number(x)) : [];
        const check = validateTurmaOrder(tModel, cleanOrder);
        if (!check.valid) {
          validationErrors.push(check.reason || `Turma ${tModel.turmaDisplay}: permutação inválida.`);
          continue;
        }
        cStateMap.set(tModel.turmaKey, cleanOrder);
        if (pt.justificativa) {
          justMap.set(tModel.turmaKey, String(pt.justificativa).trim());
        }
      }
    }

    const candidateEval = evaluateGlobalState(allCourses, candidateState, input.fixedExternalSlots, baselineState);

    // Captura explicações mais recentes da IA (mesmo se não reduziu mais conflitos, preserva diagnóstico!)
    if (aiResp.estrategiaResumo && (!bestEstrategia || isEvaluationStrictlyBetter(candidateEval, bestEval))) {
      bestEstrategia = String(aiResp.estrategiaResumo).trim();
    }
    if (typeof aiResp.diagnosticoConflitosRestantes === 'string') {
      bestDiagnostico = aiResp.diagnosticoConflitosRestantes.trim() || null;
    }
    if (Array.isArray(aiResp.recomendacoesAdministrativas) && aiResp.recomendacoesAdministrativas.length > 0) {
      bestRecomendacoes = aiResp.recomendacoesAdministrativas
        .map(s => String(s || '').trim())
        .filter(Boolean)
        .slice(0, 6);
    }

    if (isEvaluationStrictlyBetter(candidateEval, bestEval)) {
      bestState = candidateState;
      bestEval = candidateEval;
      bestJustificativas = roundJustificativas;
      if (aiResp.estrategiaResumo) {
        bestEstrategia = String(aiResp.estrategiaResumo).trim();
      }
    }

    // Se zerou todos os conflitos (e não houve erro de validação relevante), encerramos com êxito!
    if (bestEval.primaryConflicts.length === 0 && bestEval.totalSystemConflicts === 0) {
      bestDiagnostico = null;
      break;
    }

    // Se ainda restam conflitos ou houve erro de validação, prepara feedback detalhado para a rodada 2
    previousFeedback = {
      validationErrors,
      remainingConflicts: bestEval.primaryConflicts
    };
  }

  const improved = isEvaluationStrictlyBetter(bestEval, initialEval);
  const estrategiaFinal =
    bestEstrategia ||
    (bestEval.primaryConflicts.length === 0
      ? 'A Inteligência Artificial validou a grade e confirmou ausência total de conflitos no estande de tiro.'
      : 'A Inteligência Artificial avaliou combinações coordenadas entre turmas e preservou integralmente todas as regras obrigatórias do plano de ensino.');

  const primaryOutput = applyCourseStateToRows(
    primaryModel,
    bestState.get(primaryModel.courseId)!,
    baselineState.get(primaryModel.courseId)!,
    bestJustificativas.get(primaryModel.courseId) || new Map(),
    estrategiaFinal,
    primaryModel.courseId,
    primaryModel.courseName,
    input.actor
  );

  const relatedOutputs = relatedModels
    .map(rm =>
      applyCourseStateToRows(
        rm,
        bestState.get(rm.courseId)!,
        baselineState.get(rm.courseId)!,
        bestJustificativas.get(rm.courseId) || new Map(),
        estrategiaFinal,
        primaryModel.courseId,
        primaryModel.courseName,
        input.actor
      )
    )
    .filter(ro => ro.changedSlotCount > 0);

  const conflitosAntes = initialEval.primaryConflicts.length;
  const conflitosDepois = bestEval.primaryConflicts.length;
  const conflitosEliminados = Math.max(0, conflitosAntes - conflitosDepois);

  const otimizacaoIA: CftpAdequacaoIaResumo = {
    executadaEm: new Date().toISOString(),
    modelo: AI_RANGE_MODEL,
    conflitosAntes,
    conflitosDepois,
    conflitosEliminados,
    rodadasIA: roundsExecuted,
    estrategiaResumo: estrategiaFinal,
    diagnosticoConflitosRestantes: conflitosDepois > 0 ? bestDiagnostico : null,
    recomendacoesAdministrativas: bestRecomendacoes,
    turmasReorganizadasIA: primaryOutput.modifiedTurmas,
    cursosCoordenadosIA: relatedOutputs.map(r => r.courseName)
  };

  return {
    primaryOutput,
    relatedOutputs,
    otimizacaoIA,
    improved
  };
}
