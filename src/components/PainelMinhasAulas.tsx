import React, { useEffect, useMemo, useState } from 'react';
import {
  User,
  AcademyCourse,
  LessonPlan,
  LessonPlanItem,
  LessonExamType,
  LessonExamShotSpec,
  LessonExamTimeRule,
  EquipeProfessoresCursoFormacao,
  DesignacaoEquipeTurmaCftp,
  TurmaCftp,
  GestaoCursosRemessa,
  GestaoCursosRemessaMunicao,
  GestaoCursosDefeitoTipo,
  GestaoCursosAulaSessao,
  GestaoCursosAulaAlunoRegistro,
  GestaoCursosAlunoTiroResultado,
  DEFAULT_SYSTEM_LOGO
} from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import { showTopAlert } from './TopLayerAlert';
import { ModalRecibosMovimentacaoAula, buildPaneReceiptSentence } from './ModalRecibosMovimentacaoAula';
import {
  normCftpTurmaKey,
  normPersonName,
  normalizeSubjectCode,
  formatHourHumanPt,
  resolveLessonPlanForCourseSubject,
  roundSuggestedCourseAmmo
} from '../utils/cftpScheduleFormat';
import {
  extractLessonMaterialRequirements,
  evaluateRemessasForLessonRequirements,
  type LessonMaterialRequirements
} from '../utils/lessonMaterialRequirements';
import { formatCftpTurmaDisplay } from '../utils/cftpTurmaDisplay';
import {
  Clock,
  Play,
  Square,
  Users,
  Crosshair,
  Package,
  Disc,
  AlertTriangle,
  ShieldCheck,
  Printer,
  CheckCircle2,
  MapPin,
  Lock,
  Plus,
  X,
  ArrowRight,
  ClipboardList,
  UserCheck,
  UserX,
  Award,
  Search,
  Save,
  FileText,
  MessageSquare,
  MessageSquareText,
  RefreshCw,
  Timer,
  Target,
  Wrench,
  Trash2,
  Filter,
  GraduationCap,
  CalendarDays
} from 'lucide-react';

interface PainelMinhasAulasProps {
  currentUser: User;
  cftpCourses: AcademyCourse[];
  equipesCftpList: EquipeProfessoresCursoFormacao[];
  designacoesCftpList: DesignacaoEquipeTurmaCftp[];
  turmasCftpList: TurmaCftp[];
  onRefresh: () => Promise<void>;
}

interface UserLessonRow {
  key: string;
  cursoId: string;
  cursoNome: string;
  cursoCodigo?: string;
  cursoStartDate?: string;
  cursoEndDate?: string;
  cursoPortariaNome?: string | null;
  wasPresentConfirmed?: boolean;
  isClosedTodayAbsent?: boolean;
  isoDate: string;
  brDate: string;
  slotId: 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5';
  slotOrder: number;
  slotTitle: string;
  horarioInicio: string;
  horarioFim: string;
  startDateObj: Date;
  endDateObj: Date;
  turmaId?: string;
  turmaKey: string;
  turmaLabel: string;
  sigla: string;
  disciplina: string;
  sala: string;
  aulaNumero: number;
  tituloAula: string;
  classificacaoAula: string;
  avaliacaoTipo: LessonExamType;
  notaMaximaProva: number | null;
  notaMinimaAprovacao: number | null;
  provaTirosConfig: LessonExamShotSpec[] | null;
  descricaoMapa: string;
  tirosPorAluno: number;
  municaoPrevista: number;
  municaoSugerida10Pct: number;
  professores: Array<{ id?: string; nome: string; masp?: string }>;
  nextLesson?: {
    turmaLabel: string;
    aulaNumero: number;
    tituloAula: string;
    horarioInicio: string;
    horarioFim: string;
    sala: string;
    professores: Array<{ id?: string; nome: string; masp?: string }>;
  } | null;
  requisitos: LessonMaterialRequirements;
}

function buildLessonSessionKey(lesson: {
  cursoId: string;
  isoDate: string;
  slotId: string;
  turmaKey: string;
  sigla: string;
  aulaNumero: number;
}): string {
  return `${lesson.cursoId}|${lesson.isoDate}|${lesson.slotId}|${lesson.turmaKey}|${lesson.sigla}|${lesson.aulaNumero}`;
}

function resolveLessonExamMeta(
  planLesson?: LessonPlanItem,
  allPlanLessons?: LessonPlanItem[]
): {
  avaliacaoTipo: LessonExamType;
  notaMaximaProva: number | null;
  notaMinimaAprovacao: number | null;
  provaTirosConfig: LessonExamShotSpec[] | null;
  descricaoMapa: string;
} {
  const rawParts = [
    String(planLesson?.description || '').trim(),
    String(planLesson?.content || '').trim()
  ].filter(Boolean);
  const uniqueParts: string[] = [];
  for (const p of rawParts) {
    if (!uniqueParts.some((u) => u.toLowerCase() === p.toLowerCase())) {
      uniqueParts.push(p);
    }
  }
  const descricaoMapa = uniqueParts.join('\n');

  let avaliacaoTipo: LessonExamType = 'NENHUMA';
  if (planLesson?.avaliacaoTipo === 'PROVA_TIRO' || planLesson?.avaliacaoTipo === 'RECUPERACAO') {
    avaliacaoTipo = planLesson.avaliacaoTipo;
  } else {
    const searchable = [
      planLesson?.name,
      planLesson?.title,
      planLesson?.description,
      planLesson?.content,
      planLesson?.classification
    ]
      .filter(Boolean)
      .join(' ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    if (
      /\bRECUPERACAO\b/.test(searchable) ||
      /\bREAVALIACAO\b/.test(searchable) ||
      /\bSEGUNDA\s+CHAMADA\b/.test(searchable) ||
      /\b2[Aª]?\s*CHAMADA\b/.test(searchable)
    ) {
      avaliacaoTipo = 'RECUPERACAO';
    } else if (
      /\bPROVA\s+DE\s+TIRO\b/.test(searchable) ||
      /\bAVALIACAO\s+DE\s+TIRO\b/.test(searchable) ||
      /\bEXAME\s+DE\s+TIRO\b/.test(searchable) ||
      /\bPROVA\s+PRATICA\b/.test(searchable) ||
      /\bAVALIACAO\s+PRATICA\b/.test(searchable) ||
      /\bPROVA\b/.test(searchable)
    ) {
      avaliacaoTipo = 'PROVA_TIRO';
    }
  }

  const extractShotsConfig = (item?: LessonPlanItem): LessonExamShotSpec[] | null => {
    if (!item || !Array.isArray(item.provaTirosConfig) || item.provaTirosConfig.length === 0) {
      return null;
    }
    const clean = item.provaTirosConfig
      .map((s, idx) => ({
        numeroTiro: Number(s?.numeroTiro) > 0 ? Math.trunc(Number(s.numeroTiro)) : idx + 1,
        notaMinima: Number.isFinite(Number(s?.notaMinima)) ? Math.max(0, Number(s.notaMinima)) : 0,
        notaMaxima: Number.isFinite(Number(s?.notaMaxima)) ? Math.max(0, Number(s.notaMaxima)) : 10,
        tempoSegundos: Number.isFinite(Number(s?.tempoSegundos)) ? Math.max(0, Number(s.tempoSegundos)) : 0,
        tempoRegra: (String(s?.tempoRegra || '').toUpperCase() === 'ACIMA' ? 'ACIMA' : 'ABAIXO') as LessonExamTimeRule
      }))
      .sort((a, b) => a.numeroTiro - b.numeroTiro);
    return clean.length > 0 ? clean : null;
  };

  let provaTirosConfig = extractShotsConfig(planLesson);

  // Para aula de Recuperação sem configuração própria, herda automaticamente a configuração da Prova de Tiro do mesmo plano
  const fallbackProvaLesson =
    avaliacaoTipo === 'RECUPERACAO' && Array.isArray(allPlanLessons)
      ? allPlanLessons.find(
          (l) =>
            l.avaliacaoTipo === 'PROVA_TIRO' &&
            Array.isArray(l.provaTirosConfig) &&
            l.provaTirosConfig.length > 0
        ) || allPlanLessons.find((l) => l.avaliacaoTipo === 'PROVA_TIRO')
      : undefined;

  if (!provaTirosConfig && fallbackProvaLesson) {
    provaTirosConfig = extractShotsConfig(fallbackProvaLesson);
  }

  const rawNotaMax =
    planLesson?.notaMaximaProva ?? fallbackProvaLesson?.notaMaximaProva ?? null;
  const computedMaxFromShots =
    provaTirosConfig && provaTirosConfig.length > 0
      ? Math.round(provaTirosConfig.reduce((acc, s) => acc + s.notaMaxima, 0) * 100) / 100
      : null;

  const notaMaximaProva =
    computedMaxFromShots !== null && computedMaxFromShots > 0
      ? computedMaxFromShots
      : rawNotaMax !== null &&
          rawNotaMax !== undefined &&
          Number.isFinite(Number(rawNotaMax)) &&
          Number(rawNotaMax) > 0
        ? Number(rawNotaMax)
        : null;

  const rawNotaMin =
    planLesson?.notaMinimaAprovacao ?? fallbackProvaLesson?.notaMinimaAprovacao ?? null;
  const notaMinimaAprovacao =
    rawNotaMin !== null &&
    rawNotaMin !== undefined &&
    Number.isFinite(Number(rawNotaMin)) &&
    Number(rawNotaMin) >= 0
      ? Number(rawNotaMin)
      : null;

  return {
    avaliacaoTipo,
    notaMaximaProva,
    notaMinimaAprovacao,
    provaTirosConfig,
    descricaoMapa
  };
}

const SLOT_DEF: Record<
  'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5',
  { order: number; title: string; start: string; end: string }
> = {
  slot1: { order: 1, title: '1º Horário', start: '08:00', end: '09:40' },
  slot2: { order: 2, title: '2º Horário', start: '10:00', end: '11:40' },
  slot3: { order: 3, title: '3º Horário', start: '14:00', end: '15:40' },
  slot4: { order: 4, title: '4º Horário', start: '16:00', end: '17:40' },
  slot5: { order: 5, title: '5º Horário', start: '18:00', end: '19:40' }
};

const DEFEITOS_LISTA: GestaoCursosDefeitoTipo[] = [
  'Ejeção',
  'Extração',
  'Percussão',
  'Parada de Cano',
  'Desconhecido',
  'Outros'
];

function normalizeSlot(rawHora: any): 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' {
  const h = String(rawHora || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (h.includes('5o') || h.includes('5º') || h.includes('5ª') || h.includes('18:') || h.includes('18h')) return 'slot5';
  if (h.includes('4o') || h.includes('4º') || h.includes('4ª') || h.includes('16:') || h.includes('16h')) return 'slot4';
  if (h.includes('3o') || h.includes('3º') || h.includes('3ª') || h.includes('14:') || h.includes('14h')) return 'slot3';
  if (h.includes('2o') || h.includes('2º') || h.includes('2ª') || h.includes('10:') || h.includes('10h')) return 'slot2';
  return 'slot1';
}

function normalizeIso(raw: string): string {
  const t = String(raw || '').trim();
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

function formatBr(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

function normKey(v?: string | null): string {
  return normCftpTurmaKey(v);
}

function isMeafUnit(unitId?: string | null, unitName?: string | null): boolean {
  if (String(unitId || '').toLowerCase().trim() === 'unit-acad-meaf') return true;
  const n = String(unitName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  return n.includes('MEAF');
}

function buildLocalDate(isoDate: string, hhmm: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export const PainelMinhasAulas: React.FC<PainelMinhasAulasProps> = ({
  currentUser,
  cftpCourses,
  equipesCftpList,
  designacoesCftpList,
  turmasCftpList,
  onRefresh
}) => {
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [filterScope, setFilterScope] = useState<'hoje' | 'proximas' | 'todas'>('hoje');
  const [todasCourseFilter, setTodasCourseFilter] = useState<string>('TODOS');
  const [todasTurmaFilter, setTodasTurmaFilter] = useState<string>('TODAS');
  const [activeLessonKey, setActiveLessonKey] = useState<string | null>(null);

  // Estado de confirmação / edição de professores ao Iniciar Aula
  const [confirmedProfNames, setConfirmedProfNames] = useState<string[]>([]);
  const [addProfUserId, setAddProfUserId] = useState<string>('');
  const [startSignPassword, setStartSignPassword] = useState<string>('');
  const [startingClass, setStartingClass] = useState<boolean>(false);

  // Modal de Pane / Defeito durante a aula
  const [showPaneModal, setShowPaneModal] = useState<boolean>(false);
  const [paneSerial, setPaneSerial] = useState<string>('');
  const [paneDefeito, setPaneDefeito] = useState<GestaoCursosDefeitoTipo>('Ejeção');
  const [paneDesc, setPaneDesc] = useState<string>('');
  const [paneTirosAulaInput, setPaneTirosAulaInput] = useState<string>('');
  const [paneSubmitting, setPaneSubmitting] = useState<boolean>(false);

  // Modal de Encerrar Aula (somente assinatura do professor logado — recebedor assina na própria conta)
  const [showCloseModal, setShowCloseModal] = useState<boolean>(false);
  const [closeTirosPorArma, setCloseTirosPorArma] = useState<number>(0);
  const [closeDestinoArmas, setCloseDestinoArmas] = useState<'PROXIMO_PROFESSOR' | 'SETOR_MEAF' | 'NENHUM'>('SETOR_MEAF');
  const [closeLocalArmas, setCloseLocalArmas] = useState<'COFRE_ESTANDE' | 'EM_MAOS'>('COFRE_ESTANDE');
  const [closeNextProfArmasId, setCloseNextProfArmasId] = useState<string>('');
  const [closeDestinoByRmId, setCloseDestinoByRmId] = useState<Record<string, 'SETOR_MEAF' | 'PROXIMO_PROFESSOR'>>({});
  const [closeNextProfSobraId, setCloseNextProfSobraId] = useState<string>('');
  const [closeMeafUserId, setCloseMeafUserId] = useState<string>('');
  const [closeOutgoingPassword, setCloseOutgoingPassword] = useState<string>('');
  const [closeObs, setCloseObs] = useState<string>('');
  const [sobraByRmId, setSobraByRmId] = useState<Record<string, number>>({});
  const [closePanesDraft, setClosePanesDraft] = useState<
    Array<{
      weaponKey: string;
      remessaId: string;
      caixaId: string;
      weaponId: string;
      serial: string;
      label: string;
      defeitoTipo: GestaoCursosDefeitoTipo;
      defeitoDescricao: string;
      tirosNaAula: number;
    }>
  >([]);
  const [closePaneWeaponKey, setClosePaneWeaponKey] = useState<string>('');
  const [closePaneDefeito, setClosePaneDefeito] = useState<GestaoCursosDefeitoTipo>('Ejeção');
  const [closePaneDesc, setClosePaneDesc] = useState<string>('');
  const [closePaneTirosInput, setClosePaneTirosInput] = useState<string>('');
  const [closingClass, setClosingClass] = useState<boolean>(false);

  // Modal de assinatura de repasse/remessa pendente destinada diretamente ao usuário logado
  const [directSignRemessa, setDirectSignRemessa] = useState<GestaoCursosRemessa | null>(null);
  const [directSignPassword, setDirectSignPassword] = useState<string>('');
  const [directSigning, setDirectSigning] = useState<boolean>(false);

  // Modal de recibos gerados
  const [printRemessas, setPrintRemessas] = useState<GestaoCursosRemessa[] | null>(null);

  // Estado da chamada de alunos e lançamento de notas (compartilhado em tempo real)
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [studentFilter, setStudentFilter] = useState<'todos' | 'presentes' | 'faltosos' | 'sem_nota'>('todos');
  const [savingAlunoIds, setSavingAlunoIds] = useState<Record<string, boolean>>({});
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, string>>({});
  const [justDrafts, setJustDrafts] = useState<Record<string, string>>({});
  const [openObsAlunoIds, setOpenObsAlunoIds] = useState<Record<string, boolean>>({});
  const [obsDrafts, setObsDrafts] = useState<Record<string, string>>({});
  const [syncingRecovery, setSyncingRecovery] = useState<boolean>(false);

  // Modal de lançamento tiro a tiro (Prova de Tiro / Recuperação)
  const [gradingAlunoId, setGradingAlunoId] = useState<string | null>(null);
  const [gradingShotsDraft, setGradingShotsDraft] = useState<
    Array<{ numeroTiro: number; notaInformada: string; tempoStatus: LessonExamTimeRule | '' }>
  >([]);
  const [gradingObsOpen, setGradingObsOpen] = useState<boolean>(false);
  const [gradingObsDraft, setGradingObsDraft] = useState<string>('');
  const [savingGradingModal, setSavingGradingModal] = useState<boolean>(false);

  const [showCloseSessionOnlyModal, setShowCloseSessionOnlyModal] = useState<boolean>(false);
  const [closingSessionOnly, setClosingSessionOnly] = useState<boolean>(false);

  // Sincronização em tempo real com o servidor (SSE -> storage.subscribe)
  const [syncTick, setSyncTick] = useState<number>(0);

  // Modal de Recibo ao tentar Iniciar Aula (materiais destinados ou assumidos de aula anterior encerrada)
  const [showStartReceiptModal, setShowStartReceiptModal] = useState<boolean>(false);
  const [selectedClaimRemIds, setSelectedClaimRemIds] = useState<string[]>([]);
  const [receiptModalPassword, setReceiptModalPassword] = useState<string>('');
  const [receiptModalSubmitting, setReceiptModalSubmitting] = useState<boolean>(false);

  // Modal para regularizar Recibo Pendente de aula anterior
  const [regularizeRemessa, setRegularizeRemessa] = useState<GestaoCursosRemessa | null>(null);
  const [regularizePassword, setRegularizePassword] = useState<string>('');
  const [regularizeObs, setRegularizeObs] = useState<string>('');
  const [regularizing, setRegularizing] = useState<boolean>(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const unsub = storage.subscribe(() => {
      setSyncTick((t) => t + 1);
    });
    return unsub;
  }, []);
  void syncTick;

  const allUsers = storage.getAllUsers();
  const units = storage.getAllUnits();
  const lessonPlans = storage.getLessonPlans();
  const alunosTurmaCftp = storage.getAlunosTurmaCftp();
  const remessas = storage.getGestaoCursosRemessas();
  const panes = storage.getGestaoCursosPanes();
  const aulasSessoes = storage.getGestaoCursosAulasSessoes();
  const permutas = storage.getGestaoCursosPermutas();

  const unitNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of units) m.set(u.id, u.name);
    return m;
  }, [units]);

  const meafUsers = useMemo(
    () => allUsers.filter((u) => isMeafUnit(u.unitId, unitNameById.get(u.unitId || ''))),
    [allUsers, unitNameById]
  );

  const todayIso = useMemo(() => {
    const d = new Date(nowTs);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }, [nowTs]);

  // Montar todas as aulas do usuário logado em ordem cronológica + detectar presença confirmada e próxima aula consecutiva
  const myLessons = useMemo<UserLessonRow[]>(() => {
    const uid = String(currentUser.id || '').trim();
    const uNameNorm = normPersonName(currentUser.name);

    const parseConfirmedNames = (raw?: string | null): string[] =>
      String(raw || '')
        .split(/[,;]+/)
        .map((s) => normPersonName(s))
        .filter(Boolean);

    const allScheduledByCourse: Array<UserLessonRow & { isMine: boolean }> = [];
    const seen = new Set<string>();

    for (const course of cftpCourses) {
      const rawRows = Array.isArray(course.moduleSchedule) ? course.moduleSchedule : [];

      const sortedRows = rawRows
        .map((r) => ({
          r,
          iso: normalizeIso(r.data),
          slotId: normalizeSlot(r.horario),
          turmaKey: normKey(r.turma),
          sigla: String(r.sigla || '').trim().toUpperCase()
        }))
        .filter((x) => x.iso && x.turmaKey && x.sigla)
        .sort(
          (a, b) =>
            a.iso.localeCompare(b.iso) ||
            SLOT_DEF[a.slotId].order - SLOT_DEF[b.slotId].order ||
            a.turmaKey.localeCompare(b.turmaKey)
        );

      const seqCounter = new Map<string, number>();

      for (const item of sortedRows) {
        const seqKey = `${item.turmaKey}|${item.sigla}`;
        const seqNum = (seqCounter.get(seqKey) || 0) + 1;
        seqCounter.set(seqKey, seqNum);
        const aulaNum = Number(item.r.aulaEfetivaNum || 0) > 0 ? Number(item.r.aulaEfetivaNum) : seqNum;

        const dedupKey = `${course.id}|${item.iso}|${item.slotId}|${item.turmaKey}|${item.sigla}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const turmaObj = turmasCftpList.find(
          (t) => t.cursoId === course.id && normKey(t.turma) === item.turmaKey
        );
        const turmaLabel = turmaObj?.turma || String(item.r.turma || '').trim();
        const alunosCount =
          alunosTurmaCftp.filter(
            (a) =>
              (turmaObj && a.turmaCftpId === turmaObj.id) ||
              (a.cursoId === course.id && normKey(a.turma) === item.turmaKey)
          ).length || 30;

        const matchedDesigs = designacoesCftpList.filter((d) => {
          if (d.cursoId !== course.id) return false;
          if (normKey(d.turma) !== item.turmaKey) return false;
          if (String(d.materia || '').trim().toUpperCase() !== item.sigla) return false;
          const p = normalizeIso(d.primeiraAula || '');
          const u = normalizeIso(d.ultimaAula || '');
          if (p && item.iso < p) return false;
          if (u && item.iso > u) return false;
          return true;
        });

        const profs: Array<{ id?: string; nome: string; masp?: string }> = [];
        const addResolvedProf = (rawId?: string, rawNome?: string) => {
          const cleanNome = String(rawNome || '').trim();
          if (!cleanNome && !rawId) return;
          const mu =
            (rawId ? allUsers.find((u) => u.id === rawId) : undefined) ||
            (cleanNome
              ? allUsers.find((u) => normPersonName(u.name) === normPersonName(cleanNome))
              : undefined);
          const resolvedName = mu?.name || cleanNome;
          const resolvedId = mu?.id || rawId;
          if (
            resolvedName &&
            !profs.some((p) => normPersonName(p.nome) === normPersonName(resolvedName))
          ) {
            profs.push({ id: resolvedId, nome: resolvedName, masp: mu?.masp });
          }
        };

        // 1. Prioriza escala detalhada por aula das equipes do curso (contempla Professores do Interior, múltiplos Prof 01 e rodízio 02/03/04)
        const matchingCourseTeams = equipesCftpList.filter((e) => {
          if (e.cursoId !== course.id) return false;
          const eqMat = String(e.materia || '').trim().toUpperCase();
          if (eqMat && eqMat !== item.sigla) return false;
          const hasTurmaInTeam =
            (Array.isArray(e.turmas) && e.turmas.some((t) => normKey(t) === item.turmaKey)) ||
            (Array.isArray(e.escalaAulas) &&
              e.escalaAulas.some((a) => normKey(a.turma) === item.turmaKey));
          return hasTurmaInTeam || matchedDesigs.some((d) => d.equipeId === e.id);
        });

        let resolvedFromDetailedSchedule = false;
        for (const eq of matchingCourseTeams) {
          const aulas = Array.isArray(eq.escalaAulas) ? eq.escalaAulas : [];
          const matchedEscala =
            aulas.find(
              (a) =>
                normalizeIso(a.data) === item.iso &&
                normKey(a.turma) === item.turmaKey &&
                (!a.horario || normalizeSlot(a.horario) === item.slotId)
            ) ||
            aulas.find(
              (a) => normalizeIso(a.data) === item.iso && normKey(a.turma) === item.turmaKey
            );
          if (matchedEscala) {
            resolvedFromDetailedSchedule = true;
            const escalaSlots = [
              { id: matchedEscala.prof01Id, nome: matchedEscala.prof01Nome },
              { id: matchedEscala.prof02Id, nome: matchedEscala.prof02Nome },
              { id: matchedEscala.prof03Id, nome: matchedEscala.prof03Nome },
              { id: matchedEscala.prof04Id, nome: matchedEscala.prof04Nome }
            ];
            for (const p of escalaSlots) {
              addResolvedProf(p.id, p.nome);
            }
          }
        }

        // 2. Se ainda não encontrou via escalaAulas, usa professoresEscalados persistidos na linha do horário CFTP
        if (!resolvedFromDetailedSchedule && Array.isArray(item.r.professoresEscalados) && item.r.professoresEscalados.length > 0) {
          resolvedFromDetailedSchedule = true;
          for (const p of item.r.professoresEscalados) {
            addResolvedProf(p.id, p.nome);
          }
        }

        // 3. Fallback: designações + equipe base (com suporte a períodos de múltiplos Professores 01)
        if (!resolvedFromDetailedSchedule) {
          const fallbackEquipes: Array<{ eq?: EquipeProfessoresCursoFormacao; d?: DesignacaoEquipeTurmaCftp }> =
            matchedDesigs.length > 0
              ? matchedDesigs.map((d) => ({ eq: equipesCftpList.find((e) => e.id === d.equipeId), d }))
              : matchingCourseTeams.map((eq) => ({ eq }));

          for (const { eq, d } of fallbackEquipes) {
            const matchedPeriodo01 = Array.isArray(eq?.periodosProf01)
              ? eq.periodosProf01.find((p) => {
                  const ini = normalizeIso(p.dataInicio);
                  const fim = normalizeIso(p.dataFim);
                  return (!ini || item.iso >= ini) && (!fim || item.iso <= fim);
                })
              : undefined;
            const slots = [
              {
                id: matchedPeriodo01?.prof01Id || eq?.equipe01Id,
                nome: matchedPeriodo01?.prof01Nome || d?.equipe01 || eq?.equipe01
              },
              { id: eq?.equipe02Id, nome: d?.equipe02 || eq?.equipe02 },
              { id: eq?.equipe03Id, nome: d?.equipe03 || eq?.equipe03 },
              { id: eq?.equipe04Id, nome: d?.equipe04 || eq?.equipe04 },
              { id: eq?.equipe05Id, nome: d?.equipe05 || eq?.equipe05 },
              { id: eq?.equipe06Id, nome: d?.equipe06 || eq?.equipe06 }
            ];
            for (const s of slots) {
              addResolvedProf(s.id, s.nome);
            }
          }
        }

        // Aplica permutas DEFERIDAS para esta aula específica (sem alterar a equipe)
        const matchingApprovedPermutas = permutas.filter((perm) => {
          if (perm.status !== 'DEFERIDA') return false;
          if (perm.aulaChave && perm.aulaChave === dedupKey) return true;
          const sameDate = perm.dataAula === item.iso;
          const sameTurma = normKey(perm.turmaCodigo) === item.turmaKey;
          const sameNum = Number(perm.numeroAula) === aulaNum;
          const sameSigla = !perm.siglaDisciplina || String(perm.siglaDisciplina).trim().toUpperCase() === item.sigla;
          const sameCurso = !perm.cursoId || perm.cursoId === course.id;
          return sameDate && sameTurma && sameNum && sameSigla && sameCurso;
        });
        for (const perm of matchingApprovedPermutas) {
          const solId = String(perm.solicitanteUserId || '').trim();
          const solNorm = normPersonName(perm.solicitanteNome);
          const subId = String(perm.substitutoUserId || '').trim();
          const subUser =
            (subId ? allUsers.find((u) => u.id === subId) : undefined) ||
            allUsers.find((u) => normPersonName(u.name) === normPersonName(perm.substitutoNome));
          const subName = subUser?.name || perm.substitutoNome;
          // Remove solicitante desta aula específica
          for (let pi = profs.length - 1; pi >= 0; pi--) {
            const pItem = profs[pi];
            if (
              (solId && pItem.id && String(pItem.id).trim() === solId) ||
              (solNorm && normPersonName(pItem.nome) === solNorm)
            ) {
              profs.splice(pi, 1);
            }
          }
          // Adiciona substituto nesta aula específica
          if (subName && !profs.some((p) => normPersonName(p.nome) === normPersonName(subName))) {
            profs.push({ id: subUser?.id || subId || undefined, nome: subName, masp: subUser?.masp || perm.substitutoMasp || undefined });
          }
        }

        // Previsto na equipe (já com permutas deferidas)
        let isScheduledMine = profs.some(
          (p) =>
            (uid && p.id && String(p.id).trim() === uid) ||
            (uNameNorm && normPersonName(p.nome) === uNameNorm)
        );

        // Remessas vinculadas a esta aula
        const matchingRems = remessas.filter((rem) => {
          if (rem.status === 'CANCELADA') return false;
          const sameDate = !rem.dataAula || String(rem.dataAula).slice(0, 10) === item.iso;
          if (!sameDate) return false;
          if (normKey(rem.turmaCodigo) !== item.turmaKey) return false;
          if (Number(rem.numeroAula) !== aulaNum) return false;
          const sameCourse = !rem.cursoId || rem.cursoId === course.id;
          if (!sameCourse) return false;
          const sameSigla =
            !rem.siglaDisciplina ||
            String(rem.siglaDisciplina).trim().toUpperCase() === item.sigla;
          return sameSigla;
        });

        const hasDirectRemessa = matchingRems.some((rem) => {
          if (uid && rem.professorUserId === uid) return true;
          if (uNameNorm && normPersonName(rem.professorNome) === uNameNorm) return true;
          const equipeNames = parseConfirmedNames(
            `${rem.professoresConfirmados || ''}, ${rem.professoresEquipeNomes || ''}`
          );
          if (uNameNorm && equipeNames.includes(uNameNorm)) return true;
          return false;
        });
        if (hasDirectRemessa) isScheduledMine = true;

        // Sessão de aula registrada (para verificar presença efetiva em aulas ministradas)
        const matchingSess =
          aulasSessoes.find((sess) => {
            if (sess.aulaChave === dedupKey) return true;
            if (sess.dataAula !== item.iso) return false;
            if (normKey(sess.turmaCodigo) !== item.turmaKey) return false;
            if (Number(sess.numeroAula) !== aulaNum) return false;
            const sameCourse = !sess.cursoId || sess.cursoId === course.id;
            const sameSigla =
              !sess.siglaDisciplina ||
              String(sess.siglaDisciplina).trim().toUpperCase() === item.sigla;
            return sameCourse && sameSigla;
          }) || null;

        const startedRems = matchingRems.filter(
          (rem) =>
            rem.status === 'AULA_INICIADA' ||
            rem.status === 'AULA_ENCERRADA' ||
            rem.status === 'DEVOLVIDA' ||
            rem.status === 'AGUARDANDO_RECEBIMENTO_MEAF' ||
            Boolean(rem.aulaIniciadaEm)
        );

        let wasPresentConfirmed = false;
        let isClosedTodayAbsent = false;

        if (matchingSess) {
          const confirmedList = parseConfirmedNames(matchingSess.professoresConfirmados);
          if (confirmedList.length > 0) {
            wasPresentConfirmed = Boolean(uNameNorm && confirmedList.includes(uNameNorm));
            if (item.iso === todayIso && matchingSess.status === 'ENCERRADA' && !wasPresentConfirmed) {
              isClosedTodayAbsent = true;
            }
          } else {
            wasPresentConfirmed = Boolean(
              (uid && matchingSess.abertaPorUserId === uid) ||
                (uNameNorm && normPersonName(matchingSess.abertaPorNome) === uNameNorm)
            );
          }
        } else if (startedRems.length > 0) {
          const hasConfirmedInRem = startedRems.some(
            (r) => parseConfirmedNames(r.professoresConfirmados).length > 0
          );
          if (hasConfirmedInRem) {
            wasPresentConfirmed = startedRems.some(
              (r) => Boolean(uNameNorm && parseConfirmedNames(r.professoresConfirmados).includes(uNameNorm))
            );
          } else {
            wasPresentConfirmed = startedRems.some(
              (r) =>
                (uid && r.professorUserId === uid) ||
                (uNameNorm && normPersonName(r.professorNome) === uNameNorm)
            );
          }
        }

        // Regra de pertencimento:
        // - Aulas passadas (< hoje): entram APENAS se foram ministradas e o professor ESTEVE PRESENTE (wasPresentConfirmed)
        // - Aulas de hoje e futuras (>= hoje): entram se o professor está previsto para ministrar ou confirmado na sessão
        const isMine =
          item.iso < todayIso
            ? wasPresentConfirmed
            : isScheduledMine || wasPresentConfirmed;

        const slotMeta = SLOT_DEF[item.slotId];
        // Adota SOMENTE o Mapa/Plano de Aula pertencente exclusivamente à matéria desta aula
        const plan: LessonPlan | undefined = resolveLessonPlanForCourseSubject(
          course,
          lessonPlans,
          item.sigla,
          String(item.r.disciplina || ''),
          item.turmaLabel || item.r.turma
        );
        const planLesson = plan?.lessonsData?.find((l) => Number(l.lessonNumber) === aulaNum);
        const examMeta = resolveLessonExamMeta(planLesson, plan?.lessonsData);
        const shotsStudent = Number(planLesson?.shotsPerStudent || 0);
        const shotsProf =
          planLesson?.instructorShots != null
            ? Number(planLesson.instructorShots)
            : shotsStudent > 0
              ? Math.ceil(shotsStudent / 2)
              : 0;
        const munPrev = shotsStudent > 0 ? alunosCount * shotsStudent + Math.max(1, profs.length) * shotsProf : 0;
        const planCalibers = Array.isArray(planLesson?.weapons)
          ? planLesson!.weapons
              .map((w: any) => String(w?.caliber || w?.weaponCaliber || w?.model || '').trim())
              .filter(Boolean)
          : [];
        const munSugerida10 = roundSuggestedCourseAmmo(munPrev, planCalibers).suggestedQty;

        allScheduledByCourse.push({
          key: dedupKey,
          cursoId: course.id,
          cursoNome: course.module || course.name,
          cursoCodigo: course.code,
          cursoStartDate: (course.startDate || '').slice(0, 10),
          cursoEndDate: (course.endDate || '').slice(0, 10),
          cursoPortariaNome: course.portariaNome || null,
          wasPresentConfirmed,
          isClosedTodayAbsent,
          isoDate: item.iso,
          brDate: formatBr(item.iso),
          slotId: item.slotId,
          slotOrder: slotMeta.order,
          slotTitle: slotMeta.title,
          horarioInicio: slotMeta.start,
          horarioFim: slotMeta.end,
          startDateObj: buildLocalDate(item.iso, slotMeta.start),
          endDateObj: buildLocalDate(item.iso, slotMeta.end),
          turmaId: turmaObj?.id,
          turmaKey: item.turmaKey,
          turmaLabel,
          sigla: item.sigla,
          disciplina: String(item.r.disciplina || item.sigla).trim(),
          sala: String(item.r.sala || '').trim(),
          aulaNumero: aulaNum,
          tituloAula: planLesson?.title || `Aula ${aulaNum}`,
          classificacaoAula: planLesson?.classification || (munPrev > 0 ? 'TIRO' : 'TEORICA'),
          avaliacaoTipo: examMeta.avaliacaoTipo,
          notaMaximaProva: examMeta.notaMaximaProva,
          notaMinimaAprovacao: examMeta.notaMinimaAprovacao,
          provaTirosConfig: examMeta.provaTirosConfig,
          descricaoMapa: examMeta.descricaoMapa,
          tirosPorAluno: shotsStudent,
          municaoPrevista: munPrev,
          municaoSugerida10Pct: munSugerida10,
          professores: profs,
          requisitos: extractLessonMaterialRequirements(planLesson, munPrev),
          isMine
        });
      }
    }

    // Relacionar cada aula minha com a próxima aula imediatamente consecutiva (mesmo dia, próxima faixa horária, mesma disciplina)
    const mineOnly = allScheduledByCourse
      .filter((x) => x.isMine)
      .map((lesson) => {
        const nextCandidate = allScheduledByCourse.find(
          (other) =>
            other.key !== lesson.key &&
            other.cursoId === lesson.cursoId &&
            other.isoDate === lesson.isoDate &&
            other.sigla === lesson.sigla &&
            other.slotOrder === lesson.slotOrder + 1 &&
            (other.sala === lesson.sala || other.turmaKey === lesson.turmaKey || true)
        );
        return {
          ...lesson,
          nextLesson: nextCandidate
            ? {
                turmaLabel: nextCandidate.turmaLabel,
                aulaNumero: nextCandidate.aulaNumero,
                tituloAula: nextCandidate.tituloAula,
                horarioInicio: nextCandidate.horarioInicio,
                horarioFim: nextCandidate.horarioFim,
                sala: nextCandidate.sala,
                professores: nextCandidate.professores
              }
            : null
        };
      });

    return mineOnly.sort(
      (a, b) =>
        a.isoDate.localeCompare(b.isoDate) ||
        a.slotOrder - b.slotOrder ||
        a.turmaLabel.localeCompare(b.turmaLabel, 'pt-BR', { numeric: true })
    );
  }, [
    currentUser,
    cftpCourses,
    lessonPlans,
    turmasCftpList,
    alunosTurmaCftp,
    designacoesCftpList,
    equipesCftpList,
    allUsers,
    remessas,
    aulasSessoes,
    permutas,
    todayIso
  ]);

  // Vincular remessas existentes a cada aula
  const getRemessasForLesson = (lesson: UserLessonRow): GestaoCursosRemessa[] => {
    return remessas.filter((r) => {
      if (r.status === 'CANCELADA') return false;
      const sameTurma = normKey(r.turmaCodigo) === lesson.turmaKey;
      const sameAulaNum = Number(r.numeroAula) === lesson.aulaNumero;
      const sameDate = !r.dataAula || String(r.dataAula).slice(0, 10) === lesson.isoDate;
      const sameCourse = !r.cursoId || r.cursoId === lesson.cursoId;
      const sameSigla =
        !r.siglaDisciplina ||
        String(r.siglaDisciplina).trim().toUpperCase() === lesson.sigla;
      return sameTurma && sameAulaNum && sameDate && sameCourse && sameSigla;
    });
  };

  // Vincular sessão compartilhada de aula (aberta ou encerrada)
  const getSessionForLesson = (lesson: UserLessonRow): GestaoCursosAulaSessao | null => {
    const exactKey = buildLessonSessionKey(lesson);
    const byKey = aulasSessoes.find((s) => s.aulaChave === exactKey);
    if (byKey) return byKey;
    return (
      aulasSessoes.find((s) => {
        if (s.dataAula !== lesson.isoDate) return false;
        if (normKey(s.turmaCodigo) !== lesson.turmaKey) return false;
        if (Number(s.numeroAula) !== lesson.aulaNumero) return false;
        const sameCourse = !s.cursoId || s.cursoId === lesson.cursoId;
        const sameSigla =
          !s.siglaDisciplina ||
          String(s.siglaDisciplina).trim().toUpperCase() === lesson.sigla;
        return sameCourse && sameSigla;
      }) || null
    );
  };

  // Listas por aba:
  // 1) Hoje: aulas do dia independentemente do CFTP
  const hojeLessons = useMemo(
    () => myLessons.filter((l) => l.isoDate === todayIso),
    [myLessons, todayIso]
  );

  // 2) Hoje e Próximas: todas as aulas futuras/hoje que o professor irá ministrar (agrupadas por CFTP)
  const proximasLessons = useMemo(
    () => myLessons.filter((l) => l.isoDate >= todayIso && !l.isClosedTodayAbsent),
    [myLessons, todayIso]
  );

  const groupedUpcomingByCftp = useMemo(() => {
    const map = new Map<
      string,
      {
        cursoId: string;
        cursoNome: string;
        cursoCodigo?: string;
        cursoStartDate?: string;
        cursoEndDate?: string;
        cursoPortariaNome?: string | null;
        lessons: UserLessonRow[];
      }
    >();
    for (const l of proximasLessons) {
      const existing = map.get(l.cursoId);
      if (existing) {
        existing.lessons.push(l);
      } else {
        map.set(l.cursoId, {
          cursoId: l.cursoId,
          cursoNome: l.cursoNome,
          cursoCodigo: l.cursoCodigo,
          cursoStartDate: l.cursoStartDate,
          cursoEndDate: l.cursoEndDate,
          cursoPortariaNome: l.cursoPortariaNome,
          lessons: [l]
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const firstA = a.lessons[0]?.isoDate || '';
      const firstB = b.lessons[0]?.isoDate || '';
      return firstA.localeCompare(firstB) || a.cursoNome.localeCompare(b.cursoNome, 'pt-BR');
    });
  }, [proximasLessons]);

  // 3) Todas: aulas ministradas em que esteve presente + futuras previstas para ministrar
  const todasBaseLessons = useMemo(
    () => myLessons.filter((l) => !l.isClosedTodayAbsent),
    [myLessons]
  );

  const todasCourseOptions = useMemo(() => {
    const map = new Map<string, { id: string; nome: string; codigo?: string; count: number }>();
    for (const l of todasBaseLessons) {
      const ex = map.get(l.cursoId);
      if (ex) {
        ex.count += 1;
      } else {
        map.set(l.cursoId, {
          id: l.cursoId,
          nome: l.cursoNome,
          codigo: l.cursoCodigo,
          count: 1
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [todasBaseLessons]);

  const todasTurmaOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number; cursoId?: string }>();
    for (const l of todasBaseLessons) {
      if (todasCourseFilter !== 'TODOS' && l.cursoId !== todasCourseFilter) continue;
      const dispLabel = formatCftpTurmaDisplay(l.turmaLabel, l.cursoId);
      const optKey = todasCourseFilter === 'TODOS' ? `${l.cursoId}|${l.turmaKey}` : l.turmaKey;
      const ex = map.get(optKey);
      if (ex) {
        ex.count += 1;
      } else {
        map.set(optKey, { key: optKey, label: dispLabel, count: 1, cursoId: l.cursoId });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label, 'pt-BR', { numeric: true })
    );
  }, [todasBaseLessons, todasCourseFilter]);

  const filteredLessons = useMemo(() => {
    if (filterScope === 'hoje') return hojeLessons;
    if (filterScope === 'proximas') return proximasLessons;
    return todasBaseLessons.filter((l) => {
      if (todasCourseFilter !== 'TODOS' && l.cursoId !== todasCourseFilter) return false;
      if (todasTurmaFilter !== 'TODAS') {
        const expectedKey = todasCourseFilter === 'TODOS' ? `${l.cursoId}|${l.turmaKey}` : l.turmaKey;
        if (expectedKey !== todasTurmaFilter && l.turmaKey !== todasTurmaFilter) return false;
      }
      return true;
    });
  }, [
    filterScope,
    hojeLessons,
    proximasLessons,
    todasBaseLessons,
    todasCourseFilter,
    todasTurmaFilter
  ]);

  // Remessas pendentes direcionadas diretamente ao usuário logado (ex.: repasse de professor anterior)
  // que não estejam visíveis nas aulas listadas no filtro atual
  const orphanPendingRemessasForMe = useMemo(() => {
    const uid = String(currentUser.id || '').trim();
    const uMasp = String(currentUser.masp || '').replace(/\D/g, '').trim();
    const visibleRemIds = new Set<string>();
    for (const l of filteredLessons) {
      for (const r of getRemessasForLesson(l)) {
        visibleRemIds.add(r.id);
      }
    }
    return remessas.filter((r) => {
      if (r.status !== 'AGUARDANDO_ASSINATURA_PROFESSOR') return false;
      if (visibleRemIds.has(r.id)) return false;
      const rMasp = String(r.professorMasp || '').replace(/\D/g, '').trim();
      return (Boolean(uid) && r.professorUserId === uid) || (Boolean(uMasp) && rMasp === uMasp);
    });
  }, [remessas, filteredLessons, currentUser]);

  // Remessas marcadas como "Recibo Pendente" onde o usuário logado era o professor responsável
  const myPendingReceiptRegularizations = useMemo(() => {
    const uid = String(currentUser.id || '').trim();
    const uMasp = String(currentUser.masp || '').replace(/\D/g, '').trim();
    const uNameNorm = normPersonName(currentUser.name);
    return remessas.filter((r) => {
      if (!r.reciboPendente) return false;
      if (r.status === 'CANCELADA') return false;
      const rMasp = String(r.professorMasp || '').replace(/\D/g, '').trim();
      return (
        (Boolean(uid) && r.professorUserId === uid) ||
        (Boolean(uMasp) && rMasp === uMasp) ||
        (Boolean(uNameNorm) && normPersonName(r.professorNome) === uNameNorm)
      );
    });
  }, [remessas, currentUser]);

  // Identifica caixas/armas/materiais de aulas anteriores encerradas (ou cujo horário já terminou)
  // que ainda estão disponíveis para recebimento pelo próximo professor mesmo sem emissão de recibo
  const getClaimablePreviousRemessasForLesson = (lesson: UserLessonRow): GestaoCursosRemessa[] => {
    const ownRems = getRemessasForLesson(lesson);
    const ownIds = new Set(ownRems.map((r) => r.id));
    const alreadyHasSignedBoxes = ownRems.some(
      (r) =>
        (r.caixas || []).some((c) => !c.devolvida) &&
        r.status !== 'AGUARDANDO_ASSINATURA_PROFESSOR' &&
        r.status !== 'CANCELADA'
    );
    if (alreadyHasSignedBoxes) return [];

    // Remessas que já possuem um repasse pendente gerado não precisam ser assumidas via claim paralelo
    const originsWithPendingChild = new Set(
      remessas
        .filter((r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR' && r.remessaOrigemId)
        .map((r) => String(r.remessaOrigemId))
    );

    const closedSessionKeys = new Set(
      aulasSessoes.filter((s) => s.status === 'ENCERRADA').map((s) => s.aulaChave)
    );

    return remessas.filter((r) => {
      if (ownIds.has(r.id)) return false;
      if (originsWithPendingChild.has(r.id)) return false;
      if (!['AULA_ENCERRADA', 'EM_AULA', 'AULA_INICIADA'].includes(r.status)) return false;
      const hasUnreturnedBoxes = (r.caixas || []).some((c) => !c.devolvida);
      if (!hasUnreturnedBoxes) return false;

      const remDate = r.dataAula ? String(r.dataAula).slice(0, 10) : '';
      const sameDate = !remDate || remDate === lesson.isoDate;
      const sameCourse = !r.cursoId || !lesson.cursoId || r.cursoId === lesson.cursoId;
      const sameSigla =
        !r.siglaDisciplina ||
        String(r.siglaDisciplina).trim().toUpperCase() === lesson.sigla;
      if (!sameDate || (!sameCourse && !sameSigla)) return false;

      if (r.status === 'AULA_ENCERRADA') return true;

      // Regra obrigatória: somente permite receber/repassar material de aula anterior já encerrada
      const remSessKey = `${r.cursoId || lesson.cursoId}|${remDate || lesson.isoDate}|${normKey(r.turmaCodigo)}|${String(r.siglaDisciplina || lesson.sigla).toUpperCase()}|${r.numeroAula}`;
      if (closedSessionKeys.has(remSessKey)) return true;
      return false;
    });
  };

  const getEarlierOpenSessionForLesson = (lesson: UserLessonRow): GestaoCursosAulaSessao | null => {
    const ownKey = buildLessonSessionKey(lesson);
    return (
      aulasSessoes.find((s) => {
        if (s.status !== 'ABERTA') return false;
        if (s.aulaChave === ownKey) return false;
        if (s.dataAula !== lesson.isoDate) return false;
        if (s.cursoId && lesson.cursoId && s.cursoId !== lesson.cursoId) return false;
        const sSigla = String(s.siglaDisciplina || '').trim().toUpperCase();
        if (sSigla && lesson.sigla && sSigla !== lesson.sigla) return false;
        const earlierTime = Boolean(s.horarioInicio && lesson.horarioInicio && String(s.horarioInicio) < lesson.horarioInicio);
        const earlierSameTurma =
          normKey(s.turmaCodigo) === lesson.turmaKey && Number(s.numeroAula) < lesson.aulaNumero;
        return earlierTime || earlierSameTurma;
      }) || null
    );
  };

  // Cálculo inteligente da sugestão de devolução de munição ao término de aula com tiro:
  // (tirosPorAluno × alunosFaltosos) + margemExtraMeaf + margem10Pct + qtdArredondada
  const computeSuggestedAmmoReturn = (
    m: GestaoCursosRemessaMunicao,
    lesson: UserLessonRow,
    faltososCount: number
  ) => {
    const tirosPorAluno = Math.max(0, Math.trunc(Number(lesson.tirosPorAluno || 0)));
    const faltas = Math.max(0, Math.trunc(Number(faltososCount || 0)));
    const faltososTiros = tirosPorAluno * faltas;
    const enviada = Math.max(0, Math.trunc(Number(m.quantidadeEnviada || 0)));
    const prevista = Math.max(0, Math.trunc(Number(m.quantidadePrevista || lesson.municaoPrevista || 0)));

    let margem10Pct = Math.max(0, Math.trunc(Number(m.margem10Pct || 0)));
    let qtdArredondada = Math.max(0, Math.trunc(Number(m.qtdArredondada || 0)));
    let margemExtraMeaf = Math.max(0, Math.trunc(Number(m.margemExtraMeaf || 0)));

    // Retrocompatibilidade: se a remessa foi emitida antes das colunas explícitas, calcula os componentes
    if (margem10Pct === 0 && qtdArredondada === 0 && margemExtraMeaf === 0 && prevista > 0 && enviada > prevista) {
      const calc = roundSuggestedCourseAmmo(prevista, [m.calibreNome || '']);
      margem10Pct = Math.max(0, calc.rawWith10Pct - prevista);
      qtdArredondada = Math.max(0, calc.suggestedQty - calc.rawWith10Pct);
      margemExtraMeaf = Math.max(0, enviada - calc.suggestedQty);
      if (enviada < calc.suggestedQty) {
        const diff = Math.max(0, enviada - prevista);
        margem10Pct = Math.min(margem10Pct, diff);
        qtdArredondada = Math.max(0, diff - margem10Pct);
        margemExtraMeaf = 0;
      }
    }

    const rawSuggested = faltososTiros + margemExtraMeaf + margem10Pct + qtdArredondada;
    const suggested = Math.min(enviada, Math.max(0, rawSuggested));
    return {
      suggested,
      tirosPorAluno,
      faltososCount: faltas,
      faltososTiros,
      margem10Pct,
      qtdArredondada,
      margemExtraMeaf
    };
  };

  const activeLesson = useMemo(
    () => myLessons.find((l) => l.key === activeLessonKey) || null,
    [myLessons, activeLessonKey]
  );

  const activeLessonRemessas = useMemo(
    () => (activeLesson ? getRemessasForLesson(activeLesson) : []),
    [activeLesson, remessas]
  );

  const activeClaimablePreviousRemessas = useMemo(
    () => (activeLesson ? getClaimablePreviousRemessasForLesson(activeLesson) : []),
    [activeLesson, remessas, aulasSessoes]
  );

  const activeSession = useMemo(
    () => (activeLesson ? getSessionForLesson(activeLesson) : null),
    [activeLesson, aulasSessoes]
  );

  const activeTurmaStudentsCount = useMemo(() => {
    if (!activeLesson) return 0;
    return alunosTurmaCftp.filter(
      (a) =>
        (activeLesson.turmaId && a.turmaCftpId === activeLesson.turmaId) ||
        (a.cursoId === activeLesson.cursoId && normKey(a.turma) === activeLesson.turmaKey)
    ).length;
  }, [activeLesson, alunosTurmaCftp]);

  const activeWeaponRemessa = useMemo(
    () =>
      activeLessonRemessas.find(
        (r) =>
          r.tipoRecibo !== 'PANE_MANUTENCAO' &&
          ((r.caixas && r.caixas.length > 0) ||
            r.tipoRecibo === 'ARMAS_MATERIAIS' ||
            r.tipoRecibo === 'COMPLETO')
      ) ||
      activeLessonRemessas.find((r) => r.tipoRecibo !== 'PANE_MANUTENCAO') ||
      null,
    [activeLessonRemessas]
  );

  // Inclui munições desta aula + sobras repassadas de aulas anteriores ainda sob custódia do professor no dia
  const activeAmmoRemessas = useMemo(() => {
    const base = activeLessonRemessas.filter(
      (r) => r.tipoRecibo !== 'PANE_MANUTENCAO' && (r.municoes || []).length > 0
    );
    const seenIds = new Set(base.map((r) => r.id));
    if (activeLesson) {
      for (const r of remessas) {
        if (seenIds.has(r.id)) continue;
        if (r.tipoRecibo !== 'SOBRA_MUNICOES') continue;
        if (!['EM_AULA', 'AULA_INICIADA'].includes(r.status)) continue;
        if ((r.municoes || []).length === 0) continue;
        const sameDate = !r.dataAula || String(r.dataAula).slice(0, 10) === activeLesson.isoDate;
        const sameProf =
          r.professorUserId === currentUser.id ||
          normPersonName(r.professorNome) === normPersonName(currentUser.name);
        if (sameDate && sameProf) {
          seenIds.add(r.id);
          base.push(r);
        }
      }
    }
    return base;
  }, [activeLessonRemessas, remessas, activeLesson, currentUser]);

  const activeWeaponSerials = useMemo(() => {
    const list: Array<{
      weaponKey: string;
      remessaId: string;
      caixaId: string;
      weaponId: string;
      serial: string;
      label: string;
      caixaNome: string;
    }> = [];
    for (const r of activeLessonRemessas) {
      if (r.tipoRecibo === 'PANE_MANUTENCAO' || r.status === 'CANCELADA') continue;
      for (const cx of r.caixas || []) {
        if (cx.devolvida) continue;
        for (const it of cx.itensSnapshot || []) {
          if (it.tipoItem === 'ARMA' && it.weaponSerialNumber && !it.retiradaPane && it.weaponId) {
            list.push({
              weaponKey: `${r.id}|${cx.caixaId}|${it.weaponId}`,
              remessaId: r.id,
              caixaId: cx.caixaId,
              weaponId: it.weaponId,
              serial: it.weaponSerialNumber,
              label: `${it.weaponType || 'Arma'} ${it.weaponModel || ''} (${it.weaponCaliber || ''})`,
              caixaNome: cx.caixaNome
            });
          }
        }
      }
    }
    return list;
  }, [activeLessonRemessas]);

  const isActiveUltimaAulaDoDia = Boolean(activeLesson && !activeLesson.nextLesson);

  const openLessonWorkspace = (
    lesson: UserLessonRow,
    allowViewClosed = false,
    autoOpenReceiptModal = false
  ) => {
    const existingSess = getSessionForLesson(lesson);
    if (lesson.isoDate < todayIso && !(allowViewClosed && existingSess)) {
      showTopAlert('Aulas de dias anteriores já constam como encerradas e não podem ser abertas.', 'warning');
      return;
    }
    setActiveLessonKey(lesson.key);
    setStudentSearch('');
    setStudentFilter('todos');
    setGradeDrafts({});
    setJustDrafts({});
    setOpenObsAlunoIds({});
    setObsDrafts({});
    setGradingAlunoId(null);
    const rems = getRemessasForLesson(lesson);
    const existingConfirmed =
      existingSess?.professoresConfirmados ||
      rems.find((r) => r.professoresConfirmados)?.professoresConfirmados;
    if (existingConfirmed) {
      setConfirmedProfNames(
        existingConfirmed
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      );
    } else if (lesson.professores.length > 0) {
      setConfirmedProfNames(lesson.professores.map((p) => p.nome));
    } else {
      setConfirmedProfNames([currentUser.name]);
    }
    setStartSignPassword('');

    if (autoOpenReceiptModal && !allowViewClosed) {
      const pendingRems = rems.filter((r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR');
      const claimableRems = getClaimablePreviousRemessasForLesson(lesson);
      if (pendingRems.length > 0 || claimableRems.length > 0) {
        setSelectedClaimRemIds(claimableRems.map((r) => r.id));
        setReceiptModalPassword('');
        setShowStartReceiptModal(true);
      }
    }
  };

  const handleConfirmStartClass = async () => {
    if (!activeLesson) return;
    if (activeLesson.isoDate < todayIso) {
      showTopAlert('Não é possível abrir ou iniciar aulas de dias anteriores; elas constam como encerradas.', 'warning');
      return;
    }
    if (confirmedProfNames.length === 0) {
      showTopAlert('Confirme ao menos um professor para iniciar a aula.', 'warning');
      return;
    }

    // Regra obrigatória: a próxima aula só pode ser aberta quando a aula anterior for fechada
    if (!activeSession || activeSession.status !== 'ABERTA') {
      const earlierOpen = getEarlierOpenSessionForLesson(activeLesson);
      if (earlierOpen) {
        showTopAlert(
          `A aula anterior (Turma ${earlierOpen.turmaCodigo} • Aula ${earlierOpen.numeroAula}) ainda está aberta. A próxima aula só poderá ser aberta após o fechamento da aula anterior.`,
          'warning'
        );
        return;
      }
    }

    const pendingRems = activeLessonRemessas.filter(
      (r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR'
    );
    const claimableRems = activeClaimablePreviousRemessas;
    const receivedRems = activeLessonRemessas.filter(
      (r) => r.status === 'EM_AULA' || r.status === 'AULA_INICIADA'
    );

    // Se houver material/armamento/munição pendente de recebimento ou disponível de aula anterior encerrada,
    // abre o Recibo para conferência e assinatura obrigatória do professor antes de iniciar a aula!
    if (pendingRems.length > 0 || (!activeSession && claimableRems.length > 0)) {
      setSelectedClaimRemIds(claimableRems.map((r) => r.id));
      setReceiptModalPassword(startSignPassword || '');
      setShowStartReceiptModal(true);
      return;
    }

    // PRIORIDADE MÁXIMA (LASTRO): Nenhuma aula pode iniciar sem recebimento (recibo eletrônico) do material/arma/munição previstos
    if (!activeSession || activeSession.status !== 'ABERTA') {
      if (receivedRems.length === 0) {
        showTopAlert(
          'Esta aula só pode ser iniciada após o recebimento (recibo eletrônico assinado) do material, arma e munição destinado à aula.',
          'warning'
        );
        return;
      }
      const reqCheck = evaluateRemessasForLessonRequirements(receivedRems, activeLesson.requisitos);
      if (!reqCheck.ok) {
        showTopAlert(
          `Requisitos obrigatórios não atendidos para iniciar a aula: ${reqCheck.missing.join(' | ')}.`,
          'warning'
        );
        return;
      }
    }

    setStartingClass(true);
    try {
      const prevNames = activeLesson.professores.map((p) => p.nome);
      const ensuredConfirmed = confirmedProfNames.some(
        (n) => normPersonName(n) === normPersonName(currentUser.name)
      )
        ? confirmedProfNames
        : [currentUser.name, ...confirmedProfNames];

      if (activeSession && activeSession.status === 'ABERTA') {
        const updRes = await storage.atualizarProfessoresAulaSessao(
          activeSession.id,
          ensuredConfirmed,
          undefined,
          { professoresPrevistos: prevNames }
        );
        if (!updRes.success) {
          showTopAlert(updRes.error || 'Erro ao atualizar professores da aula.', 'warning');
          return;
        }
        showTopAlert('Professores desta aula atualizados (sem alterar a equipe).', 'success');
        await onRefresh();
        return;
      }

      const sessRes = await storage.abrirAulaSessao({
        aulaChave: buildLessonSessionKey(activeLesson),
        cursoId: activeLesson.cursoId,
        cursoNome: activeLesson.cursoNome,
        turmaId: activeLesson.turmaId,
        turmaCodigo: activeLesson.turmaLabel,
        siglaDisciplina: activeLesson.sigla,
        numeroAula: activeLesson.aulaNumero,
        dataAula: activeLesson.isoDate,
        slotId: activeLesson.slotId,
        horarioInicio: activeLesson.horarioInicio,
        horarioFim: activeLesson.horarioFim,
        salaAula: activeLesson.sala,
        avaliacaoTipo: activeLesson.avaliacaoTipo,
        notaMaxima: activeLesson.notaMaximaProva,
        notaMinima: activeLesson.notaMinimaAprovacao,
        provaTirosConfig: activeLesson.provaTirosConfig,
        descricaoMapa: activeLesson.descricaoMapa,
        tituloMapa: activeLesson.tituloAula,
        professoresConfirmados: ensuredConfirmed.join(', '),
        professoresPrevistos: prevNames,
        requisitosPrevistos: {
          requiresWeapon: activeLesson.requisitos.requiresWeapon,
          weaponSummaryLabel: activeLesson.requisitos.weaponSummaryLabel,
          requiresAdditionalMagazines: activeLesson.requisitos.requiresAdditionalMagazines,
          requiredMagazinesCount: activeLesson.requisitos.requiredMagazinesCount,
          requiresAmmo: activeLesson.requisitos.requiresAmmo,
          municaoPrevista: activeLesson.requisitos.municaoPrevista
        }
      });
      if (!sessRes.success) {
        if (sessRes.code === 'MATERIAL_PENDENTE_RECEBIMENTO') {
          await onRefresh();
          setReceiptModalPassword('');
          setShowStartReceiptModal(true);
        }
        showTopAlert(sessRes.error || 'Erro ao abrir a aula compartilhada.', 'warning');
        return;
      }

      const primaryRem = activeLessonRemessas[0];
      if (primaryRem) {
        const res = await storage.iniciarAulaRemessa(primaryRem.id, {
          professoresConfirmados: ensuredConfirmed.join(', '),
          siblingRemessaIds: activeLessonRemessas.slice(1).map((r) => r.id),
          professorPassword: startSignPassword || undefined
        });
        if (!res.success) {
          showTopAlert(res.error || 'Erro ao atualizar remessa da aula.', 'error');
          return;
        }
      }

      const qtdAlunos = sessRes.sessao?.alunos?.length || 0;
      const isRecupOpened = activeLesson.avaliacaoTipo === 'RECUPERACAO';
      showTopAlert(
        isRecupOpened
          ? `Aula de Recuperação aberta! ${qtdAlunos} aluno(s) em recuperação listado(s) para refazer a prova.`
          : `Aula aberta para todos os professores! ${qtdAlunos} aluno(s) da Turma ${activeLesson.turmaLabel} listado(s) com presença padrão.`,
        'success'
      );
      setStartSignPassword('');
      await onRefresh();
    } finally {
      setStartingClass(false);
    }
  };

  const handleConfirmReceiptModalAndStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLesson) return;

    const earlierOpen = getEarlierOpenSessionForLesson(activeLesson);
    if (earlierOpen) {
      showTopAlert(
        `A aula anterior (Turma ${earlierOpen.turmaCodigo} • Aula ${earlierOpen.numeroAula}) ainda está aberta. Encerre-a antes de iniciar esta aula.`,
        'warning'
      );
      return;
    }

    const pendingRems = activeLessonRemessas.filter(
      (r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR'
    );
    const receivedRems = activeLessonRemessas.filter(
      (r) => r.status === 'EM_AULA' || r.status === 'AULA_INICIADA'
    );
    const selectedClaimRems = activeClaimablePreviousRemessas.filter((r) =>
      selectedClaimRemIds.includes(r.id)
    );
    const claimIdsToUse = selectedClaimRems.map((r) => r.id);

    if (pendingRems.length === 0 && claimIdsToUse.length === 0) {
      setShowStartReceiptModal(false);
      await handleConfirmStartClass();
      return;
    }

    const combinedCheck = evaluateRemessasForLessonRequirements(
      [...receivedRems, ...pendingRems, ...selectedClaimRems],
      activeLesson.requisitos
    );
    if (!combinedCheck.ok) {
      showTopAlert(
        `A aula não pode ser iniciada sem receber todos os itens previstos no plano: ${combinedCheck.missing.join(' | ')}.`,
        'warning'
      );
      return;
    }

    if (!receiptModalPassword.trim()) {
      showTopAlert('Informe sua senha para assinar o recibo de recebimento dos materiais.', 'warning');
      return;
    }

    setReceiptModalSubmitting(true);
    try {
      // 1) Primeiro assina e recebe TODOS os materiais/armas/munições (e assume caixas de aula anterior se selecionado)
      const signRes = await storage.assumirMaterialEIniciarAula({
        password: receiptModalPassword,
        pendingRemessaIds: pendingRems.map((r) => r.id),
        claimFromRemessaIds: claimIdsToUse,
        aulaInfo: {
          tipoCurso: 'Formação',
          cursoId: activeLesson.cursoId,
          cursoNome: activeLesson.cursoNome,
          turmaId: activeLesson.turmaId,
          turmaCodigo: activeLesson.turmaLabel,
          siglaDisciplina: activeLesson.sigla,
          numeroAula: activeLesson.aulaNumero,
          tituloAula: activeLesson.tituloAula,
          classificacaoAula: activeLesson.classificacaoAula,
          dataAula: activeLesson.isoDate,
          horarioInicio: activeLesson.horarioInicio,
          horarioFim: activeLesson.horarioFim,
          salaAula: activeLesson.sala,
          professoresEquipeNomes: confirmedProfNames.join(', ') || currentUser.name,
          quantidadeAlunos: activeLesson.quantidadeAlunos,
          planoAulaId: activeLesson.planoAulaId,
          planoAulaNome: activeLesson.planoAulaNome
        }
      });

      if (!signRes.success) {
        showTopAlert(signRes.error || 'Erro ao assinar recebimento dos materiais.', 'error');
        return;
      }

      // 2) Somente após o material ser recebido pelo professor, abre a sessão da aula!
      const sessRes = await storage.abrirAulaSessao({
        aulaChave: buildLessonSessionKey(activeLesson),
        cursoId: activeLesson.cursoId,
        cursoNome: activeLesson.cursoNome,
        turmaId: activeLesson.turmaId,
        turmaCodigo: activeLesson.turmaLabel,
        siglaDisciplina: activeLesson.sigla,
        numeroAula: activeLesson.aulaNumero,
        dataAula: activeLesson.isoDate,
        slotId: activeLesson.slotId,
        horarioInicio: activeLesson.horarioInicio,
        horarioFim: activeLesson.horarioFim,
        salaAula: activeLesson.sala,
        avaliacaoTipo: activeLesson.avaliacaoTipo,
        notaMaxima: activeLesson.notaMaximaProva,
        notaMinima: activeLesson.notaMinimaAprovacao,
        provaTirosConfig: activeLesson.provaTirosConfig,
        descricaoMapa: activeLesson.descricaoMapa,
        tituloMapa: activeLesson.tituloAula,
        professoresConfirmados: confirmedProfNames.join(', ') || currentUser.name,
        professoresPrevistos: activeLesson.professores.map((p) => p.nome),
        requisitosPrevistos: {
          requiresWeapon: activeLesson.requisitos.requiresWeapon,
          weaponSummaryLabel: activeLesson.requisitos.weaponSummaryLabel,
          requiresAdditionalMagazines: activeLesson.requisitos.requiresAdditionalMagazines,
          requiredMagazinesCount: activeLesson.requisitos.requiredMagazinesCount,
          requiresAmmo: activeLesson.requisitos.requiresAmmo,
          municaoPrevista: activeLesson.requisitos.municaoPrevista
        }
      });

      if (!sessRes.success) {
        showTopAlert(sessRes.error || 'Material recebido, mas houve erro ao abrir a sessão da aula.', 'error');
        return;
      }

      setShowStartReceiptModal(false);
      setReceiptModalPassword('');
      setStartSignPassword('');
      const claimedCount = (signRes.createdClaimRemessaIds || []).length;
      showTopAlert(
        claimedCount > 0
          ? `Recibo assinado e aula iniciada! ${claimedCount} carga(s) da aula anterior assumida(s) (constando como Recibo Pendente para o professor anterior).`
          : 'Recibo de recebimento assinado e aula iniciada com sucesso!',
        'success'
      );
      await onRefresh();
    } finally {
      setReceiptModalSubmitting(false);
    }
  };

  const handleConfirmRegularizeReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regularizeRemessa) return;
    if (!regularizePassword.trim()) {
      showTopAlert('Informe sua senha para regularizar o recibo pendente.', 'warning');
      return;
    }
    setRegularizing(true);
    try {
      const res = await storage.regularizarReciboPendenteRemessa(regularizeRemessa.id, {
        password: regularizePassword,
        observacoes: regularizeObs.trim() || undefined
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao regularizar recibo pendente.', 'error');
        return;
      }
      showTopAlert(`Recibo pendente (${regularizeRemessa.protocolo}) regularizado com sucesso!`, 'success');
      setRegularizeRemessa(null);
      setRegularizePassword('');
      setRegularizeObs('');
      await onRefresh();
    } finally {
      setRegularizing(false);
    }
  };

  const handleToggleAlunoPresenca = async (aluno: GestaoCursosAulaAlunoRegistro) => {
    if (!activeSession || activeSession.status !== 'ABERTA') return;
    if (aluno.presencaPorUserId && aluno.presencaPorUserId !== currentUser.id) {
      showTopAlert(
        `A frequência de ${aluno.alunoNome} já foi lançada por ${aluno.presencaPorNome || 'outro professor'}.`,
        'warning'
      );
      return;
    }
    const nextPresente = !aluno.presente;
    setSavingAlunoIds((prev) => ({ ...prev, [aluno.alunoId]: true }));
    try {
      const res = await storage.atualizarAlunosAulaSessao(activeSession.id, [
        {
          alunoId: aluno.alunoId,
          expectedVersao: aluno.versao,
          presente: nextPresente,
          justificativaFalta: nextPresente ? null : justDrafts[aluno.alunoId] ?? aluno.justificativaFalta ?? null
        }
      ]);
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao atualizar frequência do aluno.', res.conflict ? 'warning' : 'error');
      }
    } finally {
      setSavingAlunoIds((prev) => ({ ...prev, [aluno.alunoId]: false }));
    }
  };

  const handleSaveAlunoJustificativa = async (aluno: GestaoCursosAulaAlunoRegistro) => {
    if (!activeSession || activeSession.status !== 'ABERTA') return;
    if (aluno.presencaPorUserId && aluno.presencaPorUserId !== currentUser.id) return;
    const draft = (justDrafts[aluno.alunoId] ?? aluno.justificativaFalta ?? '').trim();
    if (draft === (aluno.justificativaFalta || '').trim()) return;
    setSavingAlunoIds((prev) => ({ ...prev, [aluno.alunoId]: true }));
    try {
      const res = await storage.atualizarAlunosAulaSessao(activeSession.id, [
        {
          alunoId: aluno.alunoId,
          expectedVersao: aluno.versao,
          justificativaFalta: draft || null
        }
      ]);
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao salvar justificativa da falta.', res.conflict ? 'warning' : 'error');
      }
      setJustDrafts((prev) => {
        const next = { ...prev };
        delete next[aluno.alunoId];
        return next;
      });
    } finally {
      setSavingAlunoIds((prev) => ({ ...prev, [aluno.alunoId]: false }));
    }
  };

  const handleSaveAlunoNota = async (aluno: GestaoCursosAulaAlunoRegistro) => {
    if (!activeSession || activeSession.status !== 'ABERTA') return;
    if (aluno.notaPorUserId && aluno.notaPorUserId !== currentUser.id) {
      showTopAlert(
        `A nota de ${aluno.alunoNome} já foi lançada por ${aluno.notaPorNome || 'outro professor'}.`,
        'warning'
      );
      return;
    }
    const rawStr = gradeDrafts[aluno.alunoId];
    if (rawStr === undefined) return;
    const trimmed = rawStr.trim();

    let parsedNota: number | null = null;
    if (trimmed !== '') {
      const n = Number(trimmed.replace(',', '.'));
      const maxAllowed = activeSession.notaMaxima ?? activeLesson?.notaMaximaProva ?? 1000;
      if (!Number.isFinite(n) || n < 0 || n > maxAllowed) {
        showTopAlert(
          `Nota inválida para ${aluno.alunoNome}. Informe um valor entre 0 e ${maxAllowed}.`,
          'warning'
        );
        return;
      }
      parsedNota = Math.round(n * 100) / 100;
    }

    if (parsedNota === aluno.notaProva) {
      setGradeDrafts((prev) => {
        const next = { ...prev };
        delete next[aluno.alunoId];
        return next;
      });
      return;
    }

    setSavingAlunoIds((prev) => ({ ...prev, [aluno.alunoId]: true }));
    try {
      const res = await storage.atualizarAlunosAulaSessao(activeSession.id, [
        {
          alunoId: aluno.alunoId,
          expectedVersao: aluno.versao,
          notaProva: parsedNota,
          ...(parsedNota !== null ? { presente: true, justificativaFalta: null } : {})
        }
      ]);
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao lançar nota do aluno.', res.conflict ? 'warning' : 'error');
        if (res.conflict) {
          setGradeDrafts((prev) => {
            const next = { ...prev };
            delete next[aluno.alunoId];
            return next;
          });
        }
        return;
      }
      setGradeDrafts((prev) => {
        const next = { ...prev };
        delete next[aluno.alunoId];
        return next;
      });
    } finally {
      setSavingAlunoIds((prev) => ({ ...prev, [aluno.alunoId]: false }));
    }
  };

  const handleSaveAlunoObservacao = async (aluno: GestaoCursosAulaAlunoRegistro) => {
    if (!activeSession || activeSession.status !== 'ABERTA') return;
    const draft = (obsDrafts[aluno.alunoId] ?? aluno.observacao ?? '').trim();
    if (draft === (aluno.observacao || '').trim()) {
      setObsDrafts((prev) => {
        const next = { ...prev };
        delete next[aluno.alunoId];
        return next;
      });
      return;
    }
    setSavingAlunoIds((prev) => ({ ...prev, [aluno.alunoId]: true }));
    try {
      const res = await storage.atualizarAlunosAulaSessao(activeSession.id, [
        {
          alunoId: aluno.alunoId,
          expectedVersao: aluno.versao,
          observacao: draft || null
        }
      ]);
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao salvar observação do aluno.', res.conflict ? 'warning' : 'error');
      } else {
        setObsDrafts((prev) => {
          const next = { ...prev };
          delete next[aluno.alunoId];
          return next;
        });
      }
    } finally {
      setSavingAlunoIds((prev) => ({ ...prev, [aluno.alunoId]: false }));
    }
  };

  const handleSyncRecoveryStudents = async () => {
    if (!activeSession || activeSession.status !== 'ABERTA') return;
    setSyncingRecovery(true);
    try {
      const res = await storage.sincronizarRecuperacaoAulaSessao(activeSession.id);
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao sincronizar alunos em recuperação.', 'error');
        return;
      }
      const total = res.sessao?.alunos?.length || 0;
      showTopAlert(
        total > 0
          ? `Lista de recuperação sincronizada: ${total} aluno(s) apto(s) a refazer a prova.`
          : 'Nenhum aluno em recuperação encontrado na Prova de Tiro desta turma.',
        total > 0 ? 'success' : 'info'
      );
      await onRefresh();
    } finally {
      setSyncingRecovery(false);
    }
  };

  const openShotGradingModal = (
    aluno: GestaoCursosAulaAlunoRegistro,
    shotsConfig: LessonExamShotSpec[]
  ) => {
    const existingByShot = new Map<number, GestaoCursosAlunoTiroResultado>();
    for (const t of aluno.tirosLancados || []) {
      existingByShot.set(Number(t.numeroTiro), t);
    }
    setGradingShotsDraft(
      shotsConfig.map((spec) => {
        const saved = existingByShot.get(spec.numeroTiro);
        return {
          numeroTiro: spec.numeroTiro,
          notaInformada:
            saved && Number.isFinite(Number(saved.notaInformada))
              ? String(saved.notaInformada)
              : '',
          tempoStatus:
            saved && (saved.tempoStatus === 'ABAIXO' || saved.tempoStatus === 'ACIMA')
              ? saved.tempoStatus
              : spec.tempoRegra
        };
      })
    );
    const initialObs = (obsDrafts[aluno.alunoId] ?? aluno.observacao ?? '').trim();
    setGradingObsDraft(initialObs);
    setGradingObsOpen(Boolean(initialObs));
    setGradingAlunoId(aluno.alunoId);
  };

  const handleSaveShotGrading = async (
    aluno: GestaoCursosAulaAlunoRegistro,
    shotsConfig: LessonExamShotSpec[],
    notaMinima: number | null
  ) => {
    if (!activeSession || activeSession.status !== 'ABERTA') return;
    const payloadShots: Array<{
      numeroTiro: number;
      notaInformada: number;
      tempoStatus: LessonExamTimeRule;
    }> = [];

    for (let i = 0; i < shotsConfig.length; i++) {
      const spec = shotsConfig[i];
      const draft = gradingShotsDraft[i];
      if (!draft || draft.notaInformada.trim() === '') {
        showTopAlert(
          `Informe a nota do ${spec.numeroTiro}º tiro para ${aluno.alunoNome}.`,
          'warning'
        );
        return;
      }
      const parsed = Number(draft.notaInformada.replace(',', '.'));
      if (!Number.isFinite(parsed) || parsed < spec.notaMinima || parsed > spec.notaMaxima) {
        showTopAlert(
          `A nota do ${spec.numeroTiro}º tiro deve estar entre ${spec.notaMinima} e ${spec.notaMaxima}.`,
          'warning'
        );
        return;
      }
      if (draft.tempoStatus !== 'ABAIXO' && draft.tempoStatus !== 'ACIMA') {
        showTopAlert(
          `Indique se o ${spec.numeroTiro}º tiro ficou ABAIXO ou ACIMA do tempo (${spec.tempoSegundos}s).`,
          'warning'
        );
        return;
      }
      payloadShots.push({
        numeroTiro: spec.numeroTiro,
        notaInformada: Math.round(parsed * 100) / 100,
        tempoStatus: draft.tempoStatus
      });
    }

    setSavingGradingModal(true);
    try {
      const res = await storage.atualizarAlunosAulaSessao(activeSession.id, [
        {
          alunoId: aluno.alunoId,
          expectedVersao: aluno.versao,
          presente: true,
          justificativaFalta: null,
          tirosLancados: payloadShots,
          observacao: gradingObsDraft.trim() || null
        }
      ]);
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao lançar notas dos tiros.', res.conflict ? 'warning' : 'error');
        return;
      }
      const savedAluno = res.sessao?.alunos?.find((a) => a.alunoId === aluno.alunoId);
      const totalPts =
        savedAluno?.notaProva ??
        payloadShots.reduce((acc, s, idx) => {
          const sp = shotsConfig[idx];
          return acc + (s.tempoStatus === sp.tempoRegra ? s.notaInformada : 0);
        }, 0);
      const statusTxt =
        notaMinima !== null
          ? totalPts >= notaMinima
            ? 'APROVADO'
            : 'EM RECUPERAÇÃO'
          : 'NOTA LANÇADA';
      showTopAlert(
        `${aluno.alunoNome}: ${totalPts} pts (${statusTxt}) — presença confirmada automaticamente.`,
        totalPts >= (notaMinima ?? 0) ? 'success' : 'warning'
      );
      setGradingAlunoId(null);
      setObsDrafts((prev) => {
        const next = { ...prev };
        delete next[aluno.alunoId];
        return next;
      });
    } finally {
      setSavingGradingModal(false);
    }
  };

  const handleConfirmCloseSessionOnly = async () => {
    if (!activeSession) return;
    setClosingSessionOnly(true);
    try {
      const res = await storage.encerrarAulaSessao(activeSession.id);
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao encerrar aula.', 'error');
        return;
      }
      setShowCloseSessionOnlyModal(false);
      showTopAlert('Aula encerrada com sucesso! Frequência e notas foram salvas.', 'success');
      await onRefresh();
    } finally {
      setClosingSessionOnly(false);
    }
  };

  const handleRegistrarPane = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWeaponRemessa) {
      showTopAlert('Nenhuma remessa de armamento encontrada para esta aula.', 'warning');
      return;
    }
    if (!paneSerial.trim()) {
      showTopAlert('Informe o número de série da arma que apresentou defeito.', 'warning');
      return;
    }
    const trimmedTiros = paneTirosAulaInput.trim();
    const parsedTiros = Number(trimmedTiros);
    if (!trimmedTiros || !Number.isFinite(parsedTiros) || parsedTiros < 0) {
      showTopAlert('Informe a quantidade de tiros aproximados antes da pane.', 'warning');
      return;
    }
    const matchedWeapon = activeWeaponSerials.find(
      (w) => w.serial.trim().toLowerCase() === paneSerial.trim().toLowerCase()
    );
    setPaneSubmitting(true);
    try {
      const res = await storage.registrarPaneArmaRemessa(matchedWeapon?.remessaId || activeWeaponRemessa.id, {
        ...(matchedWeapon ? { caixaId: matchedWeapon.caixaId, weaponId: matchedWeapon.weaponId } : {}),
        numeroSerie: paneSerial.trim(),
        defeitoTipo: paneDefeito,
        defeitoDescricao: paneDesc.trim().slice(0, 200) || undefined,
        tirosNaAula: Math.trunc(parsedTiros)
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao registrar pane na arma.', 'error');
        return;
      }
      showTopAlert(
        `${res.fraseRecibo} (Caixa "${res.caixaNome}" identificada automaticamente; recibo separado ao Setor MEAF será gerado ao encerrar a aula).`,
        'success'
      );
      setShowPaneModal(false);
      setPaneSerial('');
      setPaneDesc('');
      setPaneTirosAulaInput('');
      await onRefresh();
    } finally {
      setPaneSubmitting(false);
    }
  };

  const handleAddClosePaneDesktop = () => {
    const target = activeWeaponSerials.find((w) => w.weaponKey === closePaneWeaponKey);
    if (!target) {
      showTopAlert('Selecione a arma pelo número de série.', 'warning');
      return;
    }
    if (closePanesDraft.some((p) => p.weaponKey === target.weaponKey)) {
      showTopAlert('Esta arma já foi adicionada à lista de PANE no encerramento.', 'warning');
      return;
    }
    const trimmedTiros = closePaneTirosInput.trim();
    const parsedTiros = Number(trimmedTiros);
    if (!trimmedTiros || !Number.isFinite(parsedTiros) || parsedTiros < 0) {
      showTopAlert('Informe a quantidade de tiros aproximados antes da pane.', 'warning');
      return;
    }
    setClosePanesDraft((prev) => [
      ...prev,
      {
        weaponKey: target.weaponKey,
        remessaId: target.remessaId,
        caixaId: target.caixaId,
        weaponId: target.weaponId,
        serial: target.serial,
        label: `${target.label} (${target.caixaNome})`,
        defeitoTipo: closePaneDefeito,
        defeitoDescricao: closePaneDesc.trim(),
        tirosNaAula: Math.trunc(parsedTiros)
      }
    ]);
    setClosePaneWeaponKey('');
    setClosePaneDesc('');
    setClosePaneTirosInput('');
  };

  const openCloseClassModal = () => {
    if (!activeLesson) return;
    setCloseTirosPorArma(activeLesson.tirosPorAluno || 0);
    const hasBoxes = activeLessonRemessas.some(
      (r) => r.tipoRecibo !== 'PANE_MANUTENCAO' && (r.caixas || []).some((c) => !c.devolvida)
    );
    const isLast = !activeLesson.nextLesson;
    const nextProfId = activeLesson.nextLesson?.professores.find((p) => p.id)?.id || '';

    setCloseDestinoArmas(hasBoxes ? (isLast ? 'SETOR_MEAF' : 'PROXIMO_PROFESSOR') : 'NENHUM');
    setCloseLocalArmas('COFRE_ESTANDE');
    setCloseNextProfArmasId(isLast ? '' : nextProfId);

    const faltososCount = (activeSession?.alunos || []).filter((a) => !a.presente).length;
    const initSobras: Record<string, number> = {};
    const initDestByRm: Record<string, 'SETOR_MEAF' | 'PROXIMO_PROFESSOR'> = {};
    for (const r of activeAmmoRemessas) {
      for (const m of r.municoes || []) {
        const sug =
          r.tipoRecibo === 'SOBRA_MUNICOES'
            ? Math.max(0, Math.trunc(Number(m.quantidadeEnviada || 0)))
            : computeSuggestedAmmoReturn(m, activeLesson, faltososCount).suggested;
        initSobras[m.id] = sug;
        initDestByRm[m.id] = isLast ? 'SETOR_MEAF' : 'PROXIMO_PROFESSOR';
      }
    }
    setSobraByRmId(initSobras);
    setCloseDestinoByRmId(initDestByRm);
    setCloseNextProfSobraId(isLast ? '' : nextProfId);
    setCloseMeafUserId('');
    setCloseOutgoingPassword('');
    setCloseObs('');
    setClosePanesDraft([]);
    setClosePaneWeaponKey('');
    setClosePaneDefeito('Ejeção');
    setClosePaneDesc('');
    setClosePaneTirosInput('');
    setShowCloseModal(true);
  };

  const totalSobraInformada = useMemo(
    () =>
      (Object.values(sobraByRmId) as number[]).reduce(
        (acc, v) => acc + Math.max(0, Math.trunc(Number(v || 0))),
        0
      ),
    [sobraByRmId]
  );

  const anyDesktopAmmoToNextProf = useMemo(() => {
    if (isActiveUltimaAulaDoDia) return false;
    return activeAmmoRemessas.some((r) =>
      (r.municoes || []).some((m) => {
        const qtd = Math.max(0, Math.trunc(Number(sobraByRmId[m.id] || 0)));
        return qtd > 0 && (closeDestinoByRmId[m.id] || 'SETOR_MEAF') === 'PROXIMO_PROFESSOR';
      })
    );
  }, [activeAmmoRemessas, sobraByRmId, closeDestinoByRmId, isActiveUltimaAulaDoDia]);

  const anyDesktopAmmoToMeaf = useMemo(() => {
    return activeAmmoRemessas.some((r) =>
      (r.municoes || []).some((m) => {
        const qtd = Math.max(0, Math.trunc(Number(sobraByRmId[m.id] || 0)));
        return qtd > 0 && (isActiveUltimaAulaDoDia || (closeDestinoByRmId[m.id] || 'SETOR_MEAF') === 'SETOR_MEAF');
      })
    );
  }, [activeAmmoRemessas, sobraByRmId, closeDestinoByRmId, isActiveUltimaAulaDoDia]);

  const handleConfirmCloseClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLesson) return;
    const primaryRem = activeWeaponRemessa || activeAmmoRemessas[0] || activeLessonRemessas[0];
    if (!primaryRem) {
      showTopAlert('Não há remessa ativa vinculada a esta aula para encerrar.', 'warning');
      return;
    }
    if (!closeOutgoingPassword.trim()) {
      showTopAlert('Informe sua senha para assinar o encerramento da aula.', 'warning');
      return;
    }

    const isLast = isActiveUltimaAulaDoDia;
    const hasBoxesToReturn = activeLessonRemessas.some(
      (r) => r.tipoRecibo !== 'PANE_MANUTENCAO' && (r.caixas || []).some((c) => !c.devolvida)
    );
    const effDestinoArmas = isLast
      ? hasBoxesToReturn
        ? 'SETOR_MEAF'
        : 'NENHUM'
      : hasBoxesToReturn
        ? closeDestinoArmas
        : 'NENHUM';

    if (hasBoxesToReturn && effDestinoArmas !== 'SETOR_MEAF' && effDestinoArmas !== 'PROXIMO_PROFESSOR') {
      showTopAlert(
        'Armas e materiais da aula devem obrigatoriamente ser devolvidos ao Setor MEAF ou transferidos para outro professor.',
        'warning'
      );
      return;
    }
    if (hasBoxesToReturn && effDestinoArmas === 'PROXIMO_PROFESSOR' && !closeNextProfArmasId) {
      showTopAlert('Selecione o professor que receberá as armas e materiais.', 'warning');
      return;
    }

    const sobrasPayload: Array<{
      remessaMunicaoId: string;
      quantidadeUtilizada: number;
      quantidadeSobra: number;
      destino?: 'PROXIMO_PROFESSOR' | 'SETOR_MEAF';
      proximoProfessorId?: string;
    }> = [];
    let hasNextProfSobra = false;
    let hasMeafSobra = false;
    for (const r of activeAmmoRemessas) {
      for (const m of r.municoes || []) {
        const sobra = Math.min(Number(m.quantidadeEnviada || 0), Math.max(0, Math.trunc(Number(sobraByRmId[m.id] || 0))));
        const lotDest: 'SETOR_MEAF' | 'PROXIMO_PROFESSOR' = isLast
          ? 'SETOR_MEAF'
          : closeDestinoByRmId[m.id] || 'SETOR_MEAF';
        if (sobra > 0) {
          if (lotDest === 'PROXIMO_PROFESSOR') hasNextProfSobra = true;
          else hasMeafSobra = true;
        }
        sobrasPayload.push({
          remessaMunicaoId: m.id,
          quantidadeUtilizada: Math.max(0, Number(m.quantidadeEnviada || 0) - sobra),
          quantidadeSobra: sobra,
          ...(sobra > 0
            ? {
                destino: lotDest,
                proximoProfessorId: lotDest === 'PROXIMO_PROFESSOR' ? closeNextProfSobraId || undefined : undefined
              }
            : {})
        });
      }
    }

    if (hasNextProfSobra && !closeNextProfSobraId) {
      showTopAlert('Selecione o professor que receberá a sobra de munições repassada em mãos.', 'warning');
      return;
    }

    const effectiveDestinoSobra: 'PROXIMO_PROFESSOR' | 'SETOR_MEAF' | 'SEM_SOBRA' =
      totalSobraInformada <= 0
        ? 'SEM_SOBRA'
        : hasNextProfSobra && !hasMeafSobra
          ? 'PROXIMO_PROFESSOR'
          : 'SETOR_MEAF';

    setClosingClass(true);
    try {
      const res = await storage.fecharAulaRemessa(primaryRem.id, {
        professorPassword: closeOutgoingPassword,
        tirosNaAulaPorArma: Math.max(0, Math.trunc(Number(closeTirosPorArma || 0))),
        isUltimaAulaDoDia: isLast,
        weaponRemessaId: activeWeaponRemessa?.id,
        ammoRemessaIds: activeAmmoRemessas.map((r) => r.id),
        destinoArmas: effDestinoArmas,
        localEntregaArmas: closeLocalArmas,
        proximoProfessorArmasId: effDestinoArmas === 'PROXIMO_PROFESSOR' ? closeNextProfArmasId || undefined : undefined,
        proximaAulaInfo:
          !isLast && activeLesson.nextLesson
            ? {
                numeroAula: activeLesson.nextLesson.aulaNumero,
                tituloAula: activeLesson.nextLesson.tituloAula,
                dataAula: activeLesson.isoDate,
                horarioInicio: activeLesson.nextLesson.horarioInicio,
                horarioFim: activeLesson.nextLesson.horarioFim,
                salaAula: activeLesson.nextLesson.sala,
                turmaCodigo: activeLesson.nextLesson.turmaLabel,
                professoresEquipeNomes: activeLesson.nextLesson.professores.map((p) => p.nome).join(', ')
              }
            : undefined,
        meafReceiverUserId: closeMeafUserId || undefined,
        sobrasMunicoes: sobrasPayload,
        destinoSobra: effectiveDestinoSobra,
        proximoProfessorSobraId: hasNextProfSobra ? closeNextProfSobraId || undefined : undefined,
        panesNoEncerramento:
          closePanesDraft.length > 0
            ? closePanesDraft.map((p) => ({
                remessaId: p.remessaId,
                caixaId: p.caixaId,
                weaponId: p.weaponId,
                defeitoTipo: p.defeitoTipo,
                defeitoDescricao: p.defeitoDescricao || undefined,
                tirosNaAula: p.tirosNaAula
              }))
            : undefined,
        observacoesDevolucao: closeObs.trim() || undefined
      });

      if (!res.success) {
        showTopAlert(res.error || 'Erro ao encerrar aula.', 'error');
        return;
      }

      // Também encerra a sessão compartilhada de chamada/notas, se estiver aberta
      if (activeSession && activeSession.status === 'ABERTA') {
        const closeSessRes = await storage.encerrarAulaSessao(activeSession.id);
        if (!closeSessRes.success) {
          await onRefresh();
          showTopAlert(
            closeSessRes.error || 'Ainda há material ou pane pendente de guia/recibo antes de encerrar a aula.',
            'warning'
          );
          return;
        }
      }

      await onRefresh();
      setShowCloseModal(false);

      const updatedRemessas = storage.getGestaoCursosRemessas();
      const generated = updatedRemessas.filter((r) => (res.generatedRemessaIds || []).includes(r.id));
      const notes: string[] = [];
      if (res.paneRemessaId) {
        notes.push('Recibo separado de armamento com PANE destinado ao Setor MEAF gerado.');
      }
      if (res.pendingNextProfReceipt) {
        notes.push('O próximo professor deve logar na própria conta para assinar o recebimento.');
      }
      if (res.pendingMeafReceipt) {
        notes.push('A devolução aguarda login e assinatura de um usuário vinculado à unidade MEAF.');
      }
      showTopAlert(`Aula encerrada com sucesso!${notes.length > 0 ? ' ' + notes.join(' ') : ''}`, 'success');

      if (generated.length > 0) {
        setPrintRemessas(generated);
      } else {
        const refreshedPrimary = updatedRemessas.find((r) => r.id === primaryRem.id);
        if (refreshedPrimary) setPrintRemessas([refreshedPrimary]);
      }
    } finally {
      setClosingClass(false);
    }
  };

  const handleConfirmDirectSign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directSignRemessa) return;
    if (!directSignPassword.trim()) {
      showTopAlert('Informe sua própria senha para assinar o recebimento.', 'warning');
      return;
    }
    setDirectSigning(true);
    try {
      const res = await storage.assinarProfessorGestaoCursosRemessa(directSignRemessa.id, {
        professorMasp: currentUser.masp,
        professorPassword: directSignPassword
      });
      if (!res.success) {
        showTopAlert(res.error || 'Falha ao assinar recebimento.', 'error');
        return;
      }
      showTopAlert(`Recebimento do protocolo ${directSignRemessa.protocolo} assinado com sucesso!`, 'success');
      setDirectSignRemessa(null);
      setDirectSignPassword('');
      await onRefresh();
    } finally {
      setDirectSigning(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Barra de filtros */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Minhas Aulas — {currentUser.name}
            </h3>
            <p className="text-xs text-slate-400">
              {filterScope === 'hoje'
                ? `Aulas de hoje (${formatBr(todayIso)}) independentemente do CFTP — gerencie materiais, armas e munições de cada aula.`
                : filterScope === 'proximas'
                  ? `Todas as aulas que você irá ministrar a partir de hoje (${formatBr(todayIso)}), separadas por CFTP.`
                  : 'Aulas ministradas em que você esteve presente e futuras aulas previstas para ministrar, com filtro por CFTP e Turma.'}
            </p>
          </div>

          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-bold shrink-0">
            {(
              [
                ['hoje', `Hoje (${hojeLessons.length})`],
                ['proximas', `Hoje e Próximas (${proximasLessons.length})`],
                ['todas', `Todas (${todasBaseLessons.length})`]
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilterScope(id)}
                className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition ${
                  filterScope === id ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Filtros exclusivos da guia "Todas": CFTP e Turma */}
        {filterScope === 'todas' && (
          <div className="pt-3 border-t border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Filter className="w-3.5 h-3.5 text-amber-400" />
                <span>Filtros:</span>
              </div>
              <select
                value={todasCourseFilter}
                onChange={(e) => {
                  setTodasCourseFilter(e.target.value);
                  setTodasTurmaFilter('TODAS');
                }}
                aria-label="Filtrar por CFTP"
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none min-w-[200px]"
              >
                <option value="TODOS">Todos os CFTPs ({todasCourseOptions.length})</option>
                {todasCourseOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}{c.codigo ? ` (${c.codigo})` : ''} — {c.count} aula(s)
                  </option>
                ))}
              </select>

              <select
                value={todasTurmaFilter}
                onChange={(e) => setTodasTurmaFilter(e.target.value)}
                aria-label="Filtrar por Turma"
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none min-w-[160px]"
              >
                <option value="TODAS">Todas as Turmas ({todasTurmaOptions.length})</option>
                {todasTurmaOptions.map((t) => (
                  <option key={t.key} value={t.key}>
                    Turma {t.label} ({t.count})
                  </option>
                ))}
              </select>

              {(todasCourseFilter !== 'TODOS' || todasTurmaFilter !== 'TODAS') && (
                <button
                  type="button"
                  onClick={() => {
                    setTodasCourseFilter('TODOS');
                    setTodasTurmaFilter('TODAS');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <X className="w-3 h-3" />
                  <span>Limpar</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                Ministradas (presente):{' '}
                <strong>
                  {filteredLessons.filter((l) => l.isoDate < todayIso && l.wasPresentConfirmed).length}
                </strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300">
                Previstas (hoje/futuras):{' '}
                <strong>
                  {filteredLessons.filter((l) => l.isoDate >= todayIso).length}
                </strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* REPASSES / RECEBIMENTOS DIRECIONADOS DIRETAMENTE AO USUÁRIO LOGADO */}
      {orphanPendingRemessasForMe.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              {orphanPendingRemessasForMe.length} recebimento(s) de material/munição pendente(s) de sua assinatura
            </span>
          </div>
          <div className="space-y-2">
            {orphanPendingRemessasForMe.map((rem) => (
              <div
                key={rem.id}
                className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-bold text-slate-100">
                    <span className="font-mono text-amber-400 mr-2">{rem.protocolo}</span>
                    Turma {formatCftpTurmaDisplay(rem.turmaCodigo, rem.cursoId)} • Aula {rem.numeroAula} ({rem.tipoRecibo === 'SOBRA_MUNICOES' ? 'Sobra de Munições' : 'Armamento/Materiais'})
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Remetente: <strong className="text-slate-200">{rem.remetenteNome}</strong> • Modalidade:{' '}
                    <strong className="text-amber-300">
                      {rem.localEntrega === 'COFRE_ESTANDE' ? 'Cofre do Estande' : 'Em Mãos'}
                    </strong>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPrintRemessas([rem])}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" /> Recibo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDirectSignRemessa(rem);
                      setDirectSignPassword('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Assinar Recebimento
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* RECIBOS PENDENTES (AULA ANTERIOR ENCERRADA SEM EMISSÃO DE RECIBO) */}
      {myPendingReceiptRegularizations.length > 0 && (
        <div className="bg-red-500/10 border border-red-500/45 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-red-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {myPendingReceiptRegularizations.length} movimentação(ões) com RECIBO PENDENTE aguardando sua regularização
            </span>
          </div>
          <div className="space-y-2">
            {myPendingReceiptRegularizations.map((rem) => (
              <div
                key={rem.id}
                className="bg-slate-950/80 border border-red-500/30 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-bold text-slate-100">
                    <span className="font-mono text-red-300 mr-2">{rem.protocolo}</span>
                    Turma {formatCftpTurmaDisplay(rem.turmaCodigo, rem.cursoId)} • Aula {rem.numeroAula}
                    {rem.dataAula ? ` • ${formatBr(String(rem.dataAula).slice(0, 10))}` : ''}
                    {rem.horarioInicio ? ` (${rem.horarioInicio}${rem.horarioFim ? `–${rem.horarioFim}` : ''})` : ''}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {rem.observacoesDevolucao ||
                      'Aula encerrada sem emissão prévia do recibo de repasse/devolução. O material foi liberado para o próximo professor.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPrintRemessas([rem])}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" /> Recibo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRegularizeRemessa(rem);
                      setRegularizePassword('');
                      setRegularizeObs('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Regularizar Recibo
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PAINEL DA AULA ATIVA / INICIAR AULA (QUANDO SELECIONADA) */}
      {activeLesson && (() => {
        const isPastDay = activeLesson.isoDate < todayIso;
        const msToStart = activeLesson.startDateObj.getTime() - nowTs;
        const msToEnd = activeLesson.endDateObj.getTime() - nowTs;
        const within30MinOfEnd = msToEnd <= 30 * 60 * 1000;
        const isStarted =
          activeSession?.status === 'ABERTA' ||
          activeLessonRemessas.some((r) => r.status === 'AULA_INICIADA' || Boolean(r.aulaIniciadaEm));
        const isClosed =
          isPastDay ||
          activeSession?.status === 'ENCERRADA' ||
          (activeLessonRemessas.length > 0 &&
            activeLessonRemessas.every(
              (r) =>
                r.status === 'DEVOLVIDA' ||
                r.status === 'AULA_ENCERRADA' ||
                r.status === 'AGUARDANDO_RECEBIMENTO_MEAF'
            ));
        const effectiveExamType: LessonExamType =
          activeSession && activeSession.avaliacaoTipo !== 'NENHUMA'
            ? activeSession.avaliacaoTipo
            : activeLesson.avaliacaoTipo;
        const isExamLesson =
          effectiveExamType === 'PROVA_TIRO' || effectiveExamType === 'RECUPERACAO';
        const effectiveShotsConfig: LessonExamShotSpec[] =
          activeSession?.provaTirosConfig && activeSession.provaTirosConfig.length > 0
            ? activeSession.provaTirosConfig
            : activeLesson.provaTirosConfig || [];
        const hasShotByShotExam = isExamLesson && effectiveShotsConfig.length > 0;
        const effectiveNotaMax =
          activeSession?.notaMaxima ??
          activeLesson.notaMaximaProva ??
          (effectiveShotsConfig.length > 0
            ? Math.round(effectiveShotsConfig.reduce((acc, s) => acc + s.notaMaxima, 0) * 100) / 100
            : null);
        const effectiveNotaMin = activeSession?.notaMinima ?? activeLesson.notaMinimaAprovacao;
        const effectiveDescMapa = activeSession?.descricaoMapa || activeLesson.descricaoMapa;
        const pendingSignRems = activeLessonRemessas.filter((r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR');
        const activePanes = panes.filter((p) =>
          activeLessonRemessas.some((r) => r.id === p.remessaId)
        );
        const sessionAlunos = activeSession?.alunos || [];
        const presentesCount = sessionAlunos.filter((a) => a.presente).length;
        const faltososCount = sessionAlunos.filter((a) => !a.presente).length;
        const notasLancadasCount = sessionAlunos.filter((a) => a.notaProva !== null && a.notaProva !== undefined).length;
        const filteredSessionAlunos = sessionAlunos.filter((a) => {
          if (studentFilter === 'presentes' && !a.presente) return false;
          if (studentFilter === 'faltosos' && a.presente) return false;
          if (studentFilter === 'sem_nota' && (a.notaProva !== null && a.notaProva !== undefined)) return false;
          const q = studentSearch.trim().toLowerCase();
          if (!q) return true;
          return (
            a.alunoNome.toLowerCase().includes(q) ||
            String(a.alunoMasp || '').toLowerCase().includes(q)
          );
        });

        return (
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-5 space-y-5 shadow-xl">
            {/* Cabeçalho + Cronômetro Regressivo */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                    {activeLesson.brDate} • {activeLesson.horarioInicio} às {activeLesson.horarioFim}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200">
                    Turma {formatCftpTurmaDisplay(activeLesson.turmaLabel, activeLesson.cursoId)}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300">
                    {activeLesson.sala || 'Sala / Estande'}
                  </span>
                  {effectiveExamType === 'PROVA_TIRO' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-[10px] font-extrabold text-amber-300 uppercase">
                      <Award className="w-3 h-3" /> Prova de Tiro
                    </span>
                  )}
                  {effectiveExamType === 'RECUPERACAO' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/50 text-[10px] font-extrabold text-purple-300 uppercase">
                      <Award className="w-3 h-3" /> Recuperação
                    </span>
                  )}
                </div>
                <h4 className="text-base font-extrabold text-slate-100 mt-1">
                  Aula {activeLesson.aulaNumero} ({activeLesson.sigla}) — {activeLesson.tituloAula}
                </h4>
                <p className="text-xs text-slate-400">{activeLesson.cursoNome}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Contagem regressiva oficial */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-right min-w-[230px]">
                  {msToStart > 0 ? (
                    <>
                      <span className="text-[10px] font-mono uppercase text-amber-400 block">
                        Início de acordo com o horário ({activeLesson.horarioInicio})
                      </span>
                      <span className="text-xl font-mono font-black text-amber-300 tabular-nums">
                        {formatCountdown(msToStart)}
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        A aula começará oficialmente às {activeLesson.horarioInicio}
                      </span>
                    </>
                  ) : msToEnd > 0 ? (
                    <>
                      <span className="text-[10px] font-mono uppercase text-emerald-400 block">
                        Aula em andamento • Restante p/ encerrar
                      </span>
                      <span className="text-xl font-mono font-black text-emerald-300 tabular-nums">
                        {formatCountdown(msToEnd)}
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        Término previsto às {activeLesson.horarioFim}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[10px] font-mono uppercase text-slate-400 block">
                        Horário previsto encerrado
                      </span>
                      <span className="text-sm font-mono font-bold text-slate-200 tabular-nums">
                        {activeLesson.horarioInicio} – {activeLesson.horarioFim}
                      </span>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveLessonKey(null)}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                  aria-label="Fechar painel da aula"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 1. Confirmação / Alteração de Professores */}
            {(() => {
              const targetSubjectCode = normalizeSubjectCode(
                currentUser.teacherSubject || activeLesson.sigla,
                activeLesson.disciplina
              );
              const eligibleSubjectTeachers = allUsers
                .filter((u) => {
                  if (!u.isTeacher) return false;
                  if (confirmedProfNames.some((n) => normPersonName(n) === normPersonName(u.name))) {
                    return false;
                  }
                  if (targetSubjectCode) {
                    const uSubj = normalizeSubjectCode(u.teacherSubject, u.teacherSubject);
                    if (uSubj !== targetSubjectCode) return false;
                  }
                  return true;
                })
                .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

              return (
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                        <Users className="w-4 h-4 text-amber-400" />
                        <span>1. Confirmar Professores da Aula</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Somente professores da Acadepol vinculados à matéria{' '}
                        <strong className="text-amber-300">{targetSubjectCode || activeLesson.sigla}</strong>. A troca vale apenas para esta aula e não altera a equipe.
                      </p>
                    </div>
                    {isStarted && (
                      <span className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Aula Iniciada
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {confirmedProfNames.map((name) => {
                      const isSelf = normPersonName(name) === normPersonName(currentUser.name);
                      return (
                        <span
                          key={name}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                            isSelf
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                              : 'bg-slate-900 border-slate-700 text-slate-100'
                          }`}
                        >
                          <span>{name}</span>
                          {isSelf ? (
                            <span className="text-[10px] font-bold text-amber-300/90 flex items-center gap-0.5">
                              <Lock className="w-3 h-3" /> Você
                            </span>
                          ) : (
                            !isClosed && (
                              <button
                                type="button"
                                onClick={() => setConfirmedProfNames((prev) => prev.filter((p) => p !== name))}
                                className="text-slate-400 hover:text-red-400"
                                title="Remover professor desta aula"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </span>
                      );
                    })}
                  </div>

                  {!isClosed && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={addProfUserId}
                        onChange={(e) => setAddProfUserId(e.target.value)}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none min-w-[260px]"
                      >
                        <option value="">
                          {eligibleSubjectTeachers.length > 0
                            ? `Adicionar / substituir professor (${targetSubjectCode || activeLesson.sigla})...`
                            : `Nenhum outro professor da Acadepol disponível em ${targetSubjectCode || activeLesson.sigla}`}
                        </option>
                        {eligibleSubjectTeachers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({formatMasp(u.masp)})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!addProfUserId}
                        onClick={() => {
                          const u = eligibleSubjectTeachers.find((x) => x.id === addProfUserId);
                          if (u && !confirmedProfNames.some((n) => normPersonName(n) === normPersonName(u.name))) {
                            setConfirmedProfNames((prev) => [...prev, u.name]);
                            setAddProfUserId('');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Adicionar
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* PRIORIDADE #1: Materiais, Armas e Munições Adquiridos para esta Aula (Lastro Obrigatório) */}
            <div className="bg-slate-950/70 border border-amber-500/30 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                  <Package className="w-4 h-4 text-amber-400" />
                  <span>Prioridade — Materiais, Armamento e Munições da Aula (Lastro Obrigatório)</span>
                </div>
                {activeLessonRemessas.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPrintRemessas(activeLessonRemessas)}
                    className="text-xs font-bold text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" /> Ver / Imprimir Recibos ({activeLessonRemessas.length})
                  </button>
                )}
              </div>

              {activeLessonRemessas.length === 0 ? (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200 space-y-1">
                  <p className="font-bold flex items-center gap-1.5 text-rose-300">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    Aguardando envio e recebimento de material, arma e munição pelo Setor
                  </p>
                  <p className="text-slate-300">
                    A aula só pode ser iniciada após o professor receber (mediante recibo eletrônico assinado) o material, arma e munição destinado para esta aula.
                    {activeLesson.municaoSugerida10Pct > 0 && (
                      <>
                        {' '}Sugestão de munição (+10%):{' '}
                        <strong className="font-mono text-emerald-400">{activeLesson.municaoSugerida10Pct} un.</strong>
                      </>
                    )}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeLessonRemessas.map((rem) => {
                    const isPending = rem.status === 'AGUARDANDO_ASSINATURA_PROFESSOR';
                    return (
                      <div
                        key={rem.id}
                        className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                          isPending
                            ? 'bg-amber-500/10 border-amber-500/35'
                            : 'bg-slate-900/70 border-slate-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-amber-300">{rem.protocolo}</span>
                            <span className={`font-bold ${rem.tipoRecibo === 'PANE_MANUTENCAO' ? 'text-red-400' : 'text-slate-100'}`}>
                              {rem.tipoRecibo === 'ARMAS_MATERIAIS'
                                ? 'Armas e Materiais'
                                : rem.tipoRecibo === 'SOBRA_MUNICOES'
                                  ? 'Sobra de Munições (Em Mãos)'
                                  : rem.tipoRecibo === 'PANE_MANUTENCAO'
                                    ? 'Pane / Manutenção (Setor MEAF)'
                                    : rem.tipoRecibo === 'MUNICOES'
                                      ? 'Munições da Aula'
                                      : 'Remessa Completa'}
                            </span>
                            {rem.localEntrega === 'COFRE_ESTANDE' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-amber-300 text-[10px] font-bold">
                                <MapPin className="w-3 h-3" /> Cofre do Estande
                              </span>
                            )}
                            {rem.reciboPendente && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/20 border border-red-500/50 text-red-200 text-[10px] font-extrabold uppercase">
                                <AlertTriangle className="w-3 h-3" /> Recibo Pendente
                              </span>
                            )}
                          </div>
                          <span className={`font-semibold text-[11px] ${isPending ? 'text-amber-300' : 'text-emerald-400'}`}>
                            {isPending ? 'Aguardando sua assinatura de recebimento' : 'Recebido e Assinado'}
                          </span>
                        </div>

                        {(rem.caixas || []).map((cx) => (
                          <p key={cx.id} className="text-slate-300">
                            <Crosshair className="w-3 h-3 inline mr-1 text-amber-400" />
                            <strong>{cx.caixaNome}:</strong>{' '}
                            {cx.itensSnapshot.filter((i: any) => !i.retiradaPane).length} item(ns) ativo(s)
                          </p>
                        ))}
                        {(rem.municoes || []).map((m) => (
                          <p key={m.id} className="text-slate-300">
                            <Disc className="w-3 h-3 inline mr-1 text-emerald-400" />
                            <strong>{m.calibreNome}:</strong>{' '}
                            <span className="font-mono font-bold text-emerald-300">{m.quantidadeEnviada} un.</span>{' '}
                            ({m.cofreCodigo || 'Cofre Munições'})
                          </p>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Materiais de aula anterior encerrada disponíveis para assumir mesmo sem recibo emitido */}
              {!isClosed && activeClaimablePreviousRemessas.length > 0 && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-300 flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5" />
                      {activeClaimablePreviousRemessas.length} carga(s) de aula anterior encerrada disponível(is) para recebimento
                    </span>
                    <span className="text-[10px] font-semibold text-amber-200/90">
                      Recibo anterior ficará como Recibo Pendente
                    </span>
                  </div>
                  {activeClaimablePreviousRemessas.map((cr) => (
                    <p key={cr.id} className="text-[11px] text-slate-300">
                      • <span className="font-mono text-amber-300">{cr.protocolo}</span> — Turma {formatCftpTurmaDisplay(cr.turmaCodigo, cr.cursoId)}, Aula {cr.numeroAula} (Prof. {cr.professorNome}):{' '}
                      {(cr.caixas || []).filter((c) => !c.devolvida).map((c) => c.caixaNome).join(', ')}
                    </p>
                  ))}
                </div>
              )}

              {/* Panes já registradas nesta aula */}
              {activePanes.length > 0 && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 space-y-1">
                  <p className="text-[11px] font-bold text-red-300">Armas retiradas por defeito nesta aula:</p>
                  {activePanes.map((p) => (
                    <p key={p.id} className="text-xs text-red-200">
                      • {buildPaneReceiptSentence(p)}
                    </p>
                  ))}
                </div>
              )}

              {/* Requisitos obrigatórios para iniciar a aula */}
              {(() => {
                const receivedRemsForReq = activeLessonRemessas.filter(
                  (r) => r.status === 'EM_AULA' || r.status === 'AULA_INICIADA'
                );
                const reqPreview = evaluateRemessasForLessonRequirements(
                  receivedRemsForReq.length > 0
                    ? receivedRemsForReq
                    : [...activeLessonRemessas, ...activeClaimablePreviousRemessas],
                  activeLesson.requisitos
                );
                if (
                  !reqPreview.details.weaponRequired &&
                  reqPreview.details.magazinesRequired === 0 &&
                  reqPreview.details.ammoRequired === 0
                ) {
                  return null;
                }
                return (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] bg-slate-900/70 border border-slate-800 rounded-xl px-3 py-2">
                    <span className="font-mono uppercase text-[10px] font-bold text-slate-400">
                      Requisitos obrigatórios:
                    </span>
                    {reqPreview.details.weaponRequired && (
                      <span
                        className={`px-2 py-0.5 rounded font-semibold border ${
                          reqPreview.details.weaponOk
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                        }`}
                      >
                        {reqPreview.details.weaponOk ? '✓' : '!'} Arma: {activeLesson.requisitos.weaponSummaryLabel || 'Prevista'}
                      </span>
                    )}
                    {reqPreview.details.magazinesRequired > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded font-semibold border ${
                          reqPreview.details.magazinesOk
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                        }`}
                      >
                        {reqPreview.details.magazinesOk ? '✓' : '!'} Carregadores adicionais: {reqPreview.details.magazinesReceived}/{reqPreview.details.magazinesRequired}
                      </span>
                    )}
                    {reqPreview.details.ammoRequired > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded font-semibold border ${
                          reqPreview.details.ammoOk
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                        }`}
                      >
                        {reqPreview.details.ammoOk ? '✓' : '!'} Munição: {reqPreview.details.ammoReceived}/{reqPreview.details.ammoRequired} un.
                      </span>
                    )}
                  </div>
                );
              })()}

              {/* Assinatura / Confirmação de Início */}
              {!isClosed && (() => {
                const receivedRemsNow = activeLessonRemessas.filter(
                  (r) => r.status === 'EM_AULA' || r.status === 'AULA_INICIADA'
                );
                const hasReceivedMaterial = receivedRemsNow.length > 0;
                const reqCheckReceived = evaluateRemessasForLessonRequirements(
                  receivedRemsNow,
                  activeLesson.requisitos
                );
                const earlierOpenDesktop = !isStarted ? getEarlierOpenSessionForLesson(activeLesson) : null;
                const needsReceiptToStart =
                  pendingSignRems.length > 0 || (!isStarted && activeClaimablePreviousRemessas.length > 0);
                const blockedByNoMaterial =
                  !isStarted &&
                  (Boolean(earlierOpenDesktop) ||
                    (!needsReceiptToStart && (!hasReceivedMaterial || !reqCheckReceived.ok)));

                return (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={startingClass || blockedByNoMaterial}
                        onClick={handleConfirmStartClass}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-xs whitespace-nowrap transition ${
                          blockedByNoMaterial
                            ? 'bg-slate-800 text-slate-400 cursor-not-allowed opacity-70'
                            : 'bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white'
                        }`}
                      >
                        {blockedByNoMaterial ? (
                          <Lock className="w-4 h-4" />
                        ) : (
                          <ShieldCheck className="w-4 h-4" />
                        )}
                        <span>
                          {startingClass
                            ? 'Confirmando...'
                            : earlierOpenDesktop
                              ? `Aguardando encerrar Aula ${earlierOpenDesktop.numeroAula} (Turma ${formatCftpTurmaDisplay(earlierOpenDesktop.turmaCodigo, earlierOpenDesktop.cursoId)})`
                              : blockedByNoMaterial
                                ? 'Aguardando Material Previsto para Iniciar'
                                : needsReceiptToStart
                                  ? 'Abrir Recibo de Material, Assinar e Iniciar Aula'
                                  : isStarted
                                    ? 'Atualizar Professores da Aula'
                                    : 'Confirmar Professores e Iniciar Aula'}
                        </span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {activeWeaponSerials.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaneSerial('');
                            setPaneDefeito('Ejeção');
                            setPaneDesc('');
                            setPaneTirosAulaInput('');
                            setShowPaneModal(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/30 border border-red-500/45 text-red-300 font-extrabold text-xs whitespace-nowrap transition"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          <span>PANE</span>
                        </button>
                      )}

                      {activeLessonRemessas.length > 0 || activeAmmoRemessas.length > 0 ? (
                        <button
                          type="button"
                          onClick={openCloseClassModal}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap transition"
                        >
                          <Square className="w-3.5 h-3.5" />
                          <span>Encerrar Aula</span>
                        </button>
                      ) : activeSession?.status === 'ABERTA' ? (
                        <button
                          type="button"
                          onClick={() => setShowCloseSessionOnlyModal(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap transition"
                        >
                          <Square className="w-3.5 h-3.5" />
                          <span>Encerrar Aula</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* 3. CHAMADA DE ALUNOS (PRESENÇA PADRÃO / FALTOSOS) + NOTAS DA PROVA (PROVA DE TIRO / RECUPERAÇÃO) */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-100">
                  <ClipboardList className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    {isExamLesson
                      ? `3. Chamada de Alunos & Lançamento de Notas — ${
                          effectiveExamType === 'RECUPERACAO' ? 'Recuperação' : 'Prova de Tiro'
                        }`
                      : '3. Chamada de Alunos da Turma (Presença Padrão)'}
                  </span>
                  {activeSession && (
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        activeSession.status === 'ABERTA'
                          ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-800 border border-slate-700 text-slate-300'
                      }`}
                    >
                      {activeSession.status === 'ABERTA'
                        ? `Aberta por ${activeSession.abertaPorNome}`
                        : `Encerrada${activeSession.encerradaPorNome ? ` por ${activeSession.encerradaPorNome}` : ''}`}
                    </span>
                  )}
                </div>

                {activeSession && sessionAlunos.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                      Total: <strong className="text-white">{sessionAlunos.length}</strong>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                      Presentes: <strong>{presentesCount}</strong>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-red-500/10 border border-red-500/30 text-red-300">
                      Faltosos: <strong>{faltososCount}</strong>
                    </span>
                    {isExamLesson && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/35 text-amber-300">
                        Notas: <strong>{notasLancadasCount}/{sessionAlunos.length}</strong>
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Critérios do Mapa de Aula (para Prova de Tiro e Recuperação) */}
              {isExamLesson && (
                <div
                  className={`rounded-xl border p-3.5 space-y-2.5 ${
                    effectiveExamType === 'RECUPERACAO'
                      ? 'bg-purple-500/10 border-purple-500/35'
                      : 'bg-amber-500/10 border-amber-500/35'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      className={`flex items-center gap-1.5 text-xs font-extrabold ${
                        effectiveExamType === 'RECUPERACAO' ? 'text-purple-200' : 'text-amber-200'
                      }`}
                    >
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>
                        {effectiveExamType === 'RECUPERACAO'
                          ? 'Critérios da Recuperação (Mapa de Aula)'
                          : 'Critérios da Prova de Tiro (Mapa de Aula)'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      {hasShotByShotExam && (
                        <span className="px-2 py-0.5 rounded bg-slate-950/70 border border-slate-700 text-amber-300">
                          Tiros: <strong>{effectiveShotsConfig.length}</strong>
                        </span>
                      )}
                      {effectiveNotaMax !== null && (
                        <span className="px-2 py-0.5 rounded bg-slate-950/70 border border-slate-700 text-slate-200">
                          Nota Máxima: <strong>{effectiveNotaMax}</strong>
                        </span>
                      )}
                      {effectiveNotaMin !== null && (
                        <span className="px-2 py-0.5 rounded bg-slate-950/70 border border-slate-700 text-emerald-300">
                          Mínimo p/ Aprovação: <strong>{effectiveNotaMin}</strong>
                        </span>
                      )}
                      {effectiveExamType === 'RECUPERACAO' &&
                        activeSession &&
                        activeSession.status === 'ABERTA' &&
                        !isPastDay && (
                          <button
                            type="button"
                            disabled={syncingRecovery}
                            onClick={handleSyncRecoveryStudents}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-600/30 hover:bg-purple-600/45 border border-purple-400/50 text-purple-100 font-sans text-[11px] font-bold transition disabled:opacity-50"
                            title="Buscar alunos que ficaram em recuperação na Prova de Tiro"
                          >
                            <RefreshCw className={`w-3 h-3 ${syncingRecovery ? 'animate-spin' : ''}`} />
                            {syncingRecovery ? 'Sincronizando...' : 'Sincronizar Recuperação'}
                          </button>
                        )}
                    </div>
                  </div>

                  {hasShotByShotExam && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 pt-0.5">
                      {effectiveShotsConfig.map((shot) => (
                        <div
                          key={shot.numeroTiro}
                          className="rounded-lg bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-[10px] space-y-0.5"
                        >
                          <div className="font-bold text-slate-100 flex items-center justify-between">
                            <span>{shot.numeroTiro}º Tiro</span>
                            <span className="font-mono text-amber-300">
                              {shot.notaMinima}–{shot.notaMaxima}
                            </span>
                          </div>
                          <div className="text-slate-400 font-mono flex items-center gap-1">
                            <Timer className="w-2.5 h-2.5 text-cyan-400 shrink-0" />
                            <span>
                              {shot.tempoRegra === 'ABAIXO' ? 'Abaixo' : 'Acima'} de {shot.tempoSegundos}s
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="text-xs text-slate-200 whitespace-pre-line leading-relaxed">
                    {effectiveDescMapa
                      ? effectiveDescMapa
                      : hasShotByShotExam
                        ? 'Selecione cada aluno para lançar a nota e o tempo (abaixo ou acima) de cada tiro. Tiros fora do tempo não têm pontuação computada. Ao lançar a nota, a presença é confirmada automaticamente.'
                        : 'Lance a nota de cada aluno conforme os critérios previstos no Mapa de Aula desta disciplina. Ao lançar a nota, a presença é confirmada automaticamente.'}
                  </p>
                  {effectiveExamType === 'RECUPERACAO' && (
                    <p className="text-[11px] text-purple-200/90 font-semibold">
                      Regra da Recuperação: somente alunos que ficaram abaixo da nota mínima ou faltaram/não tiveram nota na Prova de Tiro podem refazer a avaliação.
                    </p>
                  )}
                </div>
              )}

              {!activeSession ? (
                <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-slate-200">
                      Turma {formatCftpTurmaDisplay(activeLesson.turmaLabel, activeLesson.cursoId)} — {activeTurmaStudentsCount} aluno(s) matriculado(s)
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {effectiveExamType === 'RECUPERACAO' ? (
                        <>
                          Ao clicar em <strong className="text-emerald-300">&quot;Confirmar Professores e Iniciar Aula&quot;</strong>, serão carregados <strong className="text-purple-300">somente os alunos em recuperação</strong> (reprovados ou faltosos na Prova de Tiro desta turma/disciplina) para refazerem a prova.
                        </>
                      ) : (
                        <>
                          Ao clicar em <strong className="text-emerald-300">&quot;Confirmar Professores e Iniciar Aula&quot;</strong>, todos os professores desta aula passarão a ver a lista completa de alunos em tempo real, já marcados como <strong className="text-emerald-300">Presente por padrão</strong>, bastando sinalizar apenas os faltosos
                          {isExamLesson ? ' e lançar as notas da prova conforme o mapa de aula.' : '.'}
                        </>
                      )}
                    </p>
                  </div>
                </div>
              ) : sessionAlunos.length === 0 ? (
                <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400">
                  <div>
                    {effectiveExamType === 'RECUPERACAO' ? (
                      <>
                        <p className="font-semibold text-purple-200">
                          Nenhum aluno em recuperação encontrado para a Turma {formatCftpTurmaDisplay(activeLesson.turmaLabel, activeLesson.cursoId)} ({activeLesson.sigla}).
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          Somente alunos com nota inferior à mínima de aprovação ou faltosos/sem nota na Prova de Tiro aparecem nesta lista. Se a Prova de Tiro foi concluída agora, clique em sincronizar.
                        </p>
                      </>
                    ) : (
                      <span>
                        Nenhum aluno cadastrado na Turma {formatCftpTurmaDisplay(activeLesson.turmaLabel, activeLesson.cursoId)} no módulo de Gestão de Cursos de Formação. Cadastre os alunos da turma para que apareçam automaticamente na chamada.
                      </span>
                    )}
                  </div>
                  {effectiveExamType === 'RECUPERACAO' && activeSession.status === 'ABERTA' && !isPastDay && (
                    <button
                      type="button"
                      disabled={syncingRecovery}
                      onClick={handleSyncRecoveryStudents}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shrink-0 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingRecovery ? 'animate-spin' : ''}`} />
                      {syncingRecovery ? 'Sincronizando...' : 'Sincronizar Recuperação'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Busca e filtro rápido */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder="Buscar aluno por nome ou MASP..."
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      {(
                        [
                          ['todos', `Todos (${sessionAlunos.length})`],
                          ['presentes', `Presentes (${presentesCount})`],
                          ['faltosos', `Faltosos (${faltososCount})`],
                          ...(isExamLesson
                            ? ([['sem_nota', `Sem Nota (${sessionAlunos.length - notasLancadasCount})`]] as const)
                            : [])
                        ] as const
                      ).map(([fid, flabel]) => (
                        <button
                          key={fid}
                          type="button"
                          onClick={() => setStudentFilter(fid as any)}
                          className={`px-2.5 py-1 rounded-lg border transition ${
                            studentFilter === fid
                              ? 'bg-emerald-600 border-emerald-500 text-white'
                              : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          {flabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tabela compartilhada de alunos */}
                  <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-900/60">
                    <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-950/95 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800 sticky top-0 z-10">
                          <tr>
                            <th className="px-3 py-2.5 w-10">#</th>
                            <th className="px-3 py-2.5">Aluno / MASP</th>
                            <th className="px-3 py-2.5">Frequência &amp; Obs.</th>
                            {isExamLesson && (
                              <th className="px-3 py-2.5">
                                {hasShotByShotExam
                                  ? `Avaliação (${effectiveShotsConfig.length} tiros${effectiveNotaMax !== null ? ` • máx. ${effectiveNotaMax}` : ''})`
                                  : `Nota da Prova${effectiveNotaMax !== null ? ` (0–${effectiveNotaMax})` : ''}`}
                              </th>
                            )}
                            <th className="px-3 py-2.5 text-right">Registro</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {filteredSessionAlunos.map((aluno, idx) => {
                            const isSaving = Boolean(savingAlunoIds[aluno.alunoId]);
                            const canEditSession = activeSession.status === 'ABERTA' && !isPastDay;
                            const draftNota =
                              gradeDrafts[aluno.alunoId] !== undefined
                                ? gradeDrafts[aluno.alunoId]
                                : aluno.notaProva !== null && aluno.notaProva !== undefined
                                  ? String(aluno.notaProva)
                                  : '';
                            const hasUnsavedNota =
                              gradeDrafts[aluno.alunoId] !== undefined &&
                              gradeDrafts[aluno.alunoId].trim() !==
                                (aluno.notaProva !== null && aluno.notaProva !== undefined
                                  ? String(aluno.notaProva)
                                  : '');
                            const draftJust =
                              justDrafts[aluno.alunoId] !== undefined
                                ? justDrafts[aluno.alunoId]
                                : aluno.justificativaFalta || '';
                            const draftObs =
                              obsDrafts[aluno.alunoId] !== undefined
                                ? obsDrafts[aluno.alunoId]
                                : aluno.observacao || '';
                            const hasSavedObs = Boolean((aluno.observacao || '').trim());
                            const hasUnsavedObs =
                              obsDrafts[aluno.alunoId] !== undefined &&
                              obsDrafts[aluno.alunoId].trim() !== (aluno.observacao || '').trim();
                            const isObsOpen = Boolean(openObsAlunoIds[aluno.alunoId]);
                            const validShotsCount = Array.isArray(aluno.tirosLancados)
                              ? aluno.tirosLancados.filter((t) => t.tempoValido).length
                              : 0;
                            const totalShotsRecorded = Array.isArray(aluno.tirosLancados)
                              ? aluno.tirosLancados.length
                              : 0;
                            const presencaLockedByOther = Boolean(
                              aluno.presencaPorUserId && aluno.presencaPorUserId !== currentUser.id
                            );
                            const notaLockedByOther = Boolean(
                              aluno.notaPorUserId && aluno.notaPorUserId !== currentUser.id
                            );
                            const gradeBlockedByOtherAbsence = Boolean(
                              !aluno.presente && presencaLockedByOther
                            );
                            const canEditPresencaRow = canEditSession && !presencaLockedByOther;
                            const canEditNotaRow =
                              canEditSession && !notaLockedByOther && !gradeBlockedByOtherAbsence;

                            return (
                              <tr
                                key={aluno.alunoId}
                                className={`transition ${
                                  !aluno.presente ? 'bg-red-500/[0.06]' : 'hover:bg-slate-950/40'
                                }`}
                              >
                                <td className="px-3 py-2.5 font-mono text-slate-500 tabular-nums align-top">
                                  {idx + 1}
                                </td>
                                <td className="px-3 py-2.5 align-top">
                                  <p className="font-semibold text-slate-100">{aluno.alunoNome}</p>
                                  {aluno.alunoMasp && (
                                    <p className="text-[11px] font-mono text-slate-400">
                                      MASP: {formatMasp(aluno.alunoMasp)}
                                    </p>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 align-top">
                                  <div className="flex flex-col gap-1.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={!canEditPresencaRow || isSaving}
                                        onClick={() => handleToggleAlunoPresenca(aluno)}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition disabled:opacity-60 disabled:cursor-not-allowed ${
                                          aluno.presente
                                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-red-500/15 hover:border-red-500/40 hover:text-red-300'
                                            : 'bg-red-500/20 border-red-500/50 text-red-200 hover:bg-emerald-500/15 hover:border-emerald-500/40 hover:text-emerald-300'
                                        }`}
                                        title={
                                          presencaLockedByOther
                                            ? `Frequência já lançada por ${aluno.presencaPorNome || 'outro professor'}`
                                            : canEditSession
                                              ? aluno.presente
                                                ? 'Clique para sinalizar como Faltoso'
                                                : 'Clique para marcar novamente como Presente'
                                              : undefined
                                        }
                                      >
                                        {presencaLockedByOther ? (
                                          <Lock className="w-3 h-3" />
                                        ) : aluno.presente ? (
                                          <UserCheck className="w-3.5 h-3.5" />
                                        ) : (
                                          <UserX className="w-3.5 h-3.5" />
                                        )}
                                        <span>{aluno.presente ? 'Presente' : 'Faltoso'}</span>
                                      </button>

                                      {/* Botão ícone ao lado de Presente/Faltoso para revelar campo oculto de observação */}
                                      {(canEditSession || hasSavedObs) && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setOpenObsAlunoIds((prev) => ({
                                              ...prev,
                                              [aluno.alunoId]: !prev[aluno.alunoId]
                                            }))
                                          }
                                          className={`inline-flex items-center justify-center p-1.5 rounded-lg border transition ${
                                            isObsOpen || hasSavedObs
                                              ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-300 hover:bg-cyan-500/25'
                                              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-cyan-300 hover:border-cyan-500/40'
                                          }`}
                                          title={
                                            hasSavedObs
                                              ? 'Ver / editar observação da aula para este aluno'
                                              : 'Adicionar observação da aula para este aluno'
                                          }
                                          aria-label={`Observação da aula para ${aluno.alunoNome}`}
                                        >
                                          {hasSavedObs ? (
                                            <MessageSquareText className="w-3.5 h-3.5" />
                                          ) : (
                                            <MessageSquare className="w-3.5 h-3.5" />
                                          )}
                                        </button>
                                      )}

                                      {presencaLockedByOther ? (
                                        <span className="text-[10px] text-amber-300/90 font-semibold">
                                          por {aluno.presencaPorNome}
                                        </span>
                                      ) : canEditSession && aluno.presente ? (
                                        <span className="text-[10px] text-slate-500 hidden xl:inline">
                                          (clique p/ falta)
                                        </span>
                                      ) : null}
                                    </div>

                                    {!aluno.presente && (
                                      <input
                                        type="text"
                                        disabled={!canEditPresencaRow || isSaving}
                                        value={draftJust}
                                        onChange={(e) =>
                                          setJustDrafts((prev) => ({
                                            ...prev,
                                            [aluno.alunoId]: e.target.value.slice(0, 300)
                                          }))
                                        }
                                        onBlur={() => handleSaveAlunoJustificativa(aluno)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            void handleSaveAlunoJustificativa(aluno);
                                          }
                                        }}
                                        placeholder="Motivo / justificativa da falta (opcional)..."
                                        className="w-full max-w-xs bg-slate-950 border border-red-500/35 rounded-lg px-2.5 py-1 text-[11px] text-slate-100 focus:border-red-400 focus:outline-none disabled:opacity-60"
                                      />
                                    )}

                                    {/* Campo oculto de observação da aula por aluno (exibido ao clicar no ícone) */}
                                    {isObsOpen && (
                                      <div className="flex items-center gap-1.5 max-w-xs">
                                        <input
                                          type="text"
                                          disabled={!canEditSession || isSaving}
                                          value={draftObs}
                                          onChange={(e) =>
                                            setObsDrafts((prev) => ({
                                              ...prev,
                                              [aluno.alunoId]: e.target.value.slice(0, 500)
                                            }))
                                          }
                                          onBlur={() => handleSaveAlunoObservacao(aluno)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              void handleSaveAlunoObservacao(aluno);
                                            }
                                          }}
                                          placeholder="Observação da aula sobre o aluno..."
                                          className="flex-1 bg-slate-950 border border-cyan-500/40 rounded-lg px-2.5 py-1 text-[11px] text-slate-100 focus:border-cyan-400 focus:outline-none disabled:opacity-60"
                                        />
                                        {canEditSession && hasUnsavedObs && (
                                          <button
                                            type="button"
                                            disabled={isSaving}
                                            onClick={() => handleSaveAlunoObservacao(aluno)}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-bold shrink-0"
                                            title="Salvar observação"
                                          >
                                            <Save className="w-3 h-3" />
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </td>

                                {isExamLesson && (
                                  <td className="px-3 py-2.5 align-top">
                                    {hasShotByShotExam ? (
                                      <div className="flex flex-wrap items-center gap-2">
                                        {canEditNotaRow ? (
                                          <button
                                            type="button"
                                            disabled={isSaving}
                                            onClick={() => openShotGradingModal(aluno, effectiveShotsConfig)}
                                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition disabled:opacity-50 ${
                                              aluno.notaProva !== null && aluno.notaProva !== undefined
                                                ? 'bg-slate-800 hover:bg-slate-700 border-amber-500/40 text-amber-200'
                                                : 'bg-amber-500 hover:bg-amber-400 border-amber-400 text-slate-950'
                                            }`}
                                          >
                                            <Target className="w-3.5 h-3.5" />
                                            <span>
                                              {aluno.notaProva !== null && aluno.notaProva !== undefined
                                                ? 'Editar Tiros'
                                                : 'Lançar Tiros'}
                                            </span>
                                          </button>
                                        ) : totalShotsRecorded > 0 ? (
                                          <button
                                            type="button"
                                            onClick={() => openShotGradingModal(aluno, effectiveShotsConfig)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold"
                                            title={
                                              notaLockedByOther
                                                ? `Nota já lançada por ${aluno.notaPorNome || 'outro professor'}`
                                                : undefined
                                            }
                                          >
                                            {notaLockedByOther ? <Lock className="w-3 h-3 text-amber-400" /> : <Target className="w-3 h-3" />}
                                            Ver Tiros
                                          </button>
                                        ) : gradeBlockedByOtherAbsence ? (
                                          <span className="inline-flex items-center gap-1 text-[10px] text-red-300 font-semibold">
                                            <Lock className="w-3 h-3" /> Falta por {aluno.presencaPorNome}
                                          </span>
                                        ) : null}

                                        {aluno.notaProva !== null && aluno.notaProva !== undefined ? (
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-mono font-extrabold text-amber-200 tabular-nums">
                                              {aluno.notaProva}
                                              {effectiveNotaMax !== null ? `/${effectiveNotaMax}` : ' pts'}
                                            </span>
                                            {aluno.aprovado === true ? (
                                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                                                Aprovado
                                              </span>
                                            ) : aluno.aprovado === false ? (
                                              <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/45 text-purple-200 text-[10px] font-bold">
                                                Em Recuperação
                                              </span>
                                            ) : (
                                              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold">
                                                Lançada
                                              </span>
                                            )}
                                            {totalShotsRecorded > 0 && (
                                              <span className="text-[10px] font-mono text-slate-400">
                                                ({validShotsCount}/{totalShotsRecorded} no tempo)
                                              </span>
                                            )}
                                            {notaLockedByOther && (
                                              <span className="text-[10px] text-amber-300/90 font-semibold">
                                                (por {aluno.notaPorNome})
                                              </span>
                                            )}
                                          </div>
                                        ) : !aluno.presente ? (
                                          <span className="text-[10px] text-red-300 font-semibold">
                                            Falta registrada
                                          </span>
                                        ) : (
                                          <span className="text-[10px] text-slate-500">
                                            Aguardando lançamento
                                          </span>
                                        )}
                                      </div>
                                    ) : (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <input
                                          type="number"
                                          step="0.1"
                                          min={0}
                                          max={effectiveNotaMax ?? 1000}
                                          disabled={!canEditNotaRow || isSaving}
                                          value={draftNota}
                                          onChange={(e) =>
                                            setGradeDrafts((prev) => ({
                                              ...prev,
                                              [aluno.alunoId]: e.target.value
                                            }))
                                          }
                                          onBlur={() => {
                                            if (gradeDrafts[aluno.alunoId] !== undefined) {
                                              void handleSaveAlunoNota(aluno);
                                            }
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              void handleSaveAlunoNota(aluno);
                                            }
                                          }}
                                          placeholder="Nota"
                                          title={
                                            notaLockedByOther
                                              ? `Nota já lançada por ${aluno.notaPorNome || 'outro professor'}`
                                              : gradeBlockedByOtherAbsence
                                                ? `Falta registrada por ${aluno.presencaPorNome || 'outro professor'}`
                                                : undefined
                                          }
                                          className="w-24 bg-slate-950 border border-amber-500/40 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-amber-200 tabular-nums focus:border-amber-400 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                                        />
                                        {canEditNotaRow && hasUnsavedNota && (
                                          <button
                                            type="button"
                                            disabled={isSaving}
                                            onClick={() => handleSaveAlunoNota(aluno)}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-extrabold transition"
                                            title="Salvar nota (confirma presença automaticamente)"
                                          >
                                            <Save className="w-3 h-3" /> Salvar
                                          </button>
                                        )}
                                        {notaLockedByOther && (
                                          <span className="inline-flex items-center gap-1 text-[10px] text-amber-300 font-semibold">
                                            <Lock className="w-3 h-3" /> {aluno.notaPorNome}
                                          </span>
                                        )}
                                        {aluno.notaProva !== null && aluno.notaProva !== undefined && (
                                          aluno.aprovado === true ? (
                                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                                              Aprovado
                                            </span>
                                          ) : aluno.aprovado === false ? (
                                            <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/45 text-purple-200 text-[10px] font-bold">
                                              Em Recuperação
                                            </span>
                                          ) : (
                                            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold">
                                              Lançada
                                            </span>
                                          )
                                        )}
                                      </div>
                                    )}
                                  </td>
                                )}

                                <td className="px-3 py-2.5 text-right text-[10px] text-slate-400 whitespace-nowrap align-top">
                                  {isSaving ? (
                                    <span className="text-amber-300 font-semibold">Salvando...</span>
                                  ) : aluno.atualizadoPorNome ? (
                                    <span>por {aluno.atualizadoPorNome}</span>
                                  ) : (
                                    <span className="text-slate-500">Presença padrão</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Faltando 30 min para encerrar — Exibir Professores da Próxima Aula Consecutiva */}
            {within30MinOfEnd && activeLesson.nextLesson && !isClosed && (
              <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                    <ArrowRight className="w-4 h-4" />
                    <span>Próxima Aula Consecutiva ({activeLesson.nextLesson.horarioInicio}–{activeLesson.nextLesson.horarioFim})</span>
                  </div>
                  <p className="text-xs text-slate-200">
                    Turma <strong>{formatCftpTurmaDisplay(activeLesson.nextLesson.turmaLabel, activeLesson.cursoId)}</strong> • Aula {activeLesson.nextLesson.aulaNumero} ({activeLesson.nextLesson.sala || activeLesson.sala})
                  </p>
                  <p className="text-xs text-slate-300">
                    <strong>Professores da próxima aula:</strong>{' '}
                    {activeLesson.nextLesson.professores.map((p) => p.nome).join(', ') || 'Não designados'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Você pode remeter armas/materiais (no Cofre do Estande ou Em Mãos) e sobras de munições (somente Em Mãos) ao fechar a aula.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCloseClassModal}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 transition"
                >
                  Remeter &amp; Fechar Aula
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* LISTA CRONOLÓGICA DAS MINHAS AULAS */}
      {(() => {
        const renderLessonRow = (lesson: UserLessonRow, showCftpBadge: boolean) => {
          const msToStart = lesson.startDateObj.getTime() - nowTs;
          const msToEnd = lesson.endDateObj.getTime() - nowTs;
          const minutesToStart = msToStart / 60000;
          const isToday = lesson.isoDate === todayIso;
          const isPastDay = lesson.isoDate < todayIso;
          const lessonRems = getRemessasForLesson(lesson);
          const lessonSess = getSessionForLesson(lesson);
          const pendingSignCount = isPastDay
            ? 0
            : lessonRems.filter(
                (r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR'
              ).length;
          const pendingHasArmas =
            !isPastDay &&
            lessonRems.some(
              (r) =>
                r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR' &&
                ((r.caixas || []).length > 0 || r.tipoRecibo === 'ARMAS_MATERIAIS')
            );
          const pendingHasMun =
            !isPastDay &&
            lessonRems.some(
              (r) =>
                r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR' &&
                ((r.municoes || []).length > 0 || r.tipoRecibo === 'MUNICOES')
            );
          const isStarted =
            lessonSess?.status === 'ABERTA' ||
            lessonRems.some((r) => r.status === 'AULA_INICIADA' || Boolean(r.aulaIniciadaEm));
          const claimablePrevCount = !isPastDay && !isStarted
            ? getClaimablePreviousRemessasForLesson(lesson).length
            : 0;
          const hasReciboPendente = lessonRems.some((r) => Boolean(r.reciboPendente));
          const hasPendingMeafReturn = lessonRems.some((r) => r.status === 'AGUARDANDO_RECEBIMENTO_MEAF');
          const isClosed =
            isPastDay ||
            lessonSess?.status === 'ENCERRADA' ||
            (lessonRems.length > 0 &&
              lessonRems.every(
                (r) =>
                  r.status === 'DEVOLVIDA' ||
                  r.status === 'AULA_ENCERRADA' ||
                  r.status === 'AGUARDANDO_RECEBIMENTO_MEAF'
              ));
          const canStartNow =
            !isClosed &&
            !isPastDay &&
            (minutesToStart <= 60 || isStarted || lessonRems.length > 0 || claimablePrevCount > 0);
          const slotDesc = `${lesson.slotTitle} - ${formatHourHumanPt(lesson.horarioInicio)} às ${formatHourHumanPt(lesson.horarioFim)}`;
          const rowExamType =
            lessonSess && lessonSess.avaliacaoTipo !== 'NENHUMA'
              ? lessonSess.avaliacaoTipo
              : lesson.avaliacaoTipo;

          return (
            <tr
              key={lesson.key}
              className={`hover:bg-slate-950/50 transition ${
                activeLessonKey === lesson.key
                  ? 'bg-amber-500/10'
                  : lessonSess?.status === 'ABERTA'
                    ? 'bg-emerald-500/[0.05]'
                    : pendingSignCount > 0 || claimablePrevCount > 0
                      ? 'bg-amber-500/[0.04]'
                      : isPastDay
                        ? 'opacity-85'
                        : ''
              }`}
            >
              <td className="px-4 py-3 font-mono font-bold text-slate-100 tabular-nums whitespace-nowrap">
                {lesson.brDate}
              </td>
              <td className="px-4 py-3 font-mono text-amber-300 tabular-nums whitespace-nowrap">
                {slotDesc}
              </td>
              <td className="px-4 py-3 whitespace-nowrap">
                <div className="font-bold text-slate-200">Turma {formatCftpTurmaDisplay(lesson.turmaLabel, lesson.cursoId)}</div>
                {showCftpBadge && (
                  <div className="text-[10px] font-mono text-amber-300/90 mt-0.5 truncate max-w-[180px]" title={lesson.cursoNome}>
                    {lesson.cursoNome}
                  </div>
                )}
              </td>
              <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{lesson.sala || '—'}</td>
              <td className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="font-semibold text-slate-100">
                    Aula {lesson.aulaNumero} ({lesson.sigla})
                    {lesson.tituloAula && lesson.tituloAula !== `Aula ${lesson.aulaNumero}`
                      ? ` — ${lesson.tituloAula}`
                      : ''}
                  </p>
                  {isPastDay && lesson.wasPresentConfirmed && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                      <CheckCircle2 className="w-3 h-3" /> Ministrada • Presente
                    </span>
                  )}
                  {!isPastDay && filterScope === 'todas' && !isStarted && !isClosed && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold">
                      <CalendarDays className="w-3 h-3" /> Prevista
                    </span>
                  )}
                  {rowExamType === 'PROVA_TIRO' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/45 text-amber-300 text-[10px] font-bold">
                      <Award className="w-3 h-3" /> Prova de Tiro
                    </span>
                  )}
                  {rowExamType === 'RECUPERACAO' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/20 border border-purple-500/45 text-purple-300 text-[10px] font-bold">
                      <Award className="w-3 h-3" /> Recuperação
                    </span>
                  )}
                  {lessonSess?.status === 'ABERTA' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/45 text-emerald-300 text-[10px] font-bold">
                      <ClipboardList className="w-3 h-3" />
                      Aula Aberta ({lessonSess.alunos.length} alunos)
                    </span>
                  )}
                  {hasReciboPendente && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/20 border border-red-500/50 text-red-200 text-[10px] font-extrabold">
                      <AlertTriangle className="w-3 h-3" /> Recibo Pendente
                    </span>
                  )}
                  {(pendingSignCount > 0 || claimablePrevCount > 0) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/45 text-amber-300 text-[10px] font-bold">
                      <ShieldCheck className="w-3 h-3" />
                      {pendingSignCount > 0
                        ? `Recebimento pendente (${pendingSignCount})`
                        : `Material disponível (${claimablePrevCount})`}
                      {pendingHasArmas && pendingHasMun
                        ? ' • Mat. + Mun.'
                        : pendingHasArmas
                          ? ' • Armas/Mat.'
                          : pendingHasMun
                            ? ' • Munições'
                            : ''}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 truncate max-w-sm">
                  {lesson.professores.length > 0
                    ? `Prof.: ${lesson.professores.map((p) => p.nome).join(', ')}`
                    : lesson.cursoNome}
                </p>
              </td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                {isClosed ? (
                  <div className="inline-flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                        hasReciboPendente
                          ? 'bg-red-500/15 border-red-500/45 text-red-200'
                          : hasPendingMeafReturn
                            ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                            : isPastDay && lessonRems.length === 0 && !lessonSess
                              ? 'bg-slate-800/80 border-slate-700 text-slate-400'
                              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                      }`}
                    >
                      {hasReciboPendente
                        ? 'Recibo Pendente'
                        : hasPendingMeafReturn
                          ? 'Aguardando MEAF'
                          : 'Encerrada'}
                    </span>
                    {lessonSess && (
                      <button
                        type="button"
                        onClick={() => openLessonWorkspace(lesson, true)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <ClipboardList className="w-3 h-3" />
                        {rowExamType !== 'NENHUMA' ? 'Chamada / Notas' : 'Chamada'}
                      </button>
                    )}
                    {lessonRems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPrintRemessas(lessonRems)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Printer className="w-3 h-3" /> Recibos
                      </button>
                    )}
                  </div>
                ) : canStartNow ? (
                  <button
                    type="button"
                    onClick={() =>
                      openLessonWorkspace(
                        lesson,
                        false,
                        !isStarted && (pendingSignCount > 0 || claimablePrevCount > 0)
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold text-xs whitespace-nowrap transition ${
                      pendingSignCount > 0 || (!isStarted && claimablePrevCount > 0)
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : isStarted
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    }`}
                  >
                    {pendingSignCount > 0 || (!isStarted && claimablePrevCount > 0) ? (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    ) : isStarted ? (
                      <ClipboardList className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {pendingSignCount > 0 || (!isStarted && claimablePrevCount > 0)
                        ? isStarted
                          ? 'Assinar Recibo Pendente'
                          : 'Receber Materiais / Iniciar'
                        : isStarted
                          ? rowExamType !== 'NENHUMA'
                            ? 'Acessar Aula / Notas'
                            : 'Acessar Aula / Alunos'
                          : 'Iniciar Aula'}
                    </span>
                  </button>
                ) : isToday ? (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openLessonWorkspace(lesson)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-bold text-xs whitespace-nowrap transition"
                    >
                      <Package className="w-3.5 h-3.5 text-amber-400" />
                      <span>Abrir / Gerir Aula</span>
                    </button>
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                      Inicia às {lesson.horarioInicio}
                    </span>
                  </div>
                ) : (
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {msToEnd < 0
                      ? 'Encerrada'
                      : `Libera 1h antes (${lesson.horarioInicio})`}
                  </span>
                )}
              </td>
            </tr>
          );
        };

        const renderTableHeader = (showCftpHeader: boolean) => (
          <thead className="bg-slate-950/90 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
            <tr>
              <th className="px-4 py-3">Data</th>
              <th className="px-4 py-3">Horário</th>
              <th className="px-4 py-3">{showCftpHeader ? 'Turma / CFTP' : 'Turma'}</th>
              <th className="px-4 py-3">Sala / Local</th>
              <th className="px-4 py-3">Disciplina / Professores</th>
              <th className="px-4 py-3 text-right">Materiais / Ação</th>
            </tr>
          </thead>
        );

        if (filteredLessons.length === 0) {
          return (
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-8 text-center">
              <Clock className="w-8 h-8 text-slate-500 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-200">
                {filterScope === 'hoje'
                  ? `Você não possui aulas designadas para hoje (${formatBr(todayIso)}).`
                  : filterScope === 'proximas'
                    ? 'Você não possui aulas previstas a partir de hoje em nenhum CFTP.'
                    : 'Nenhuma aula encontrada para os filtros selecionados.'}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {filterScope === 'todas'
                  ? 'Em "Todas" são exibidas aulas ministradas em que você esteve presente e futuras aulas previstas para ministrar.'
                  : 'Alterne para "Hoje e Próximas" ou "Todas" para consultar seu cronograma nos Cursos de Formação.'}
              </p>
            </div>
          );
        }

        // Guia "Hoje e Próximas": separada por CFTP
        if (filterScope === 'proximas') {
          return (
            <div className="space-y-4">
              {groupedUpcomingByCftp.map((group) => (
                <div
                  key={group.cursoId}
                  className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden"
                >
                  <div className="px-4 py-3 bg-slate-950/85 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <GraduationCap className="w-4 h-4 text-amber-400 shrink-0" />
                      <h4 className="text-xs font-extrabold text-slate-100">
                        {group.cursoNome}
                      </h4>
                      {group.cursoCodigo && (
                        <span className="text-[10px] font-mono text-slate-400 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-md">
                          {group.cursoCodigo}
                        </span>
                      )}
                      {group.cursoPortariaNome && (
                        <span className="text-[10px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded-md">
                          Portaria: {group.cursoPortariaNome}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
                      {group.cursoStartDate && group.cursoEndDate && (
                        <span>
                          {formatBr(group.cursoStartDate)} a {formatBr(group.cursoEndDate)}
                        </span>
                      )}
                      <span className="text-amber-300 font-bold">
                        {group.lessons.length} aula(s) • {group.lessons.length * 2}H
                      </span>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      {renderTableHeader(false)}
                      <tbody className="divide-y divide-slate-800/70">
                        {group.lessons.map((lesson) => renderLessonRow(lesson, false))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          );
        }

        // Guias "Hoje" (independente de CFTP) e "Todas" (com filtros de CFTP e Turma)
        return (
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                {renderTableHeader(true)}
                <tbody className="divide-y divide-slate-800/70">
                  {filteredLessons.map((lesson) => renderLessonRow(lesson, true))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* MODAL REPORTAR PANE / DEFEITO DE ARMA */}
      {showPaneModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleRegistrarPane}
            className="bg-slate-900 border border-red-500/40 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <div className="border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-red-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                Reportar Defeito / Pane de Armamento em Aula
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Informe o número de série da arma. O sistema identificará a caixa automaticamente, retirará a arma da caixa e registrará a observação oficial no recibo.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Número de série da arma *
              </label>
              <input
                type="text"
                required
                value={paneSerial}
                onChange={(e) => setPaneSerial(e.target.value)}
                placeholder="Digite ou selecione o número de série abaixo"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:border-red-500 focus:outline-none"
              />
              {activeWeaponSerials.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2 max-h-24 overflow-y-auto">
                  {activeWeaponSerials.map((w) => (
                    <button
                      key={w.serial}
                      type="button"
                      onClick={() => setPaneSerial(w.serial)}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-mono transition ${
                        paneSerial === w.serial
                          ? 'bg-red-500/20 border-red-500 text-red-200'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {w.serial} <span className="text-slate-500">({w.caixaNome})</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Tipo de Defeito *
                </label>
                <select
                  value={paneDefeito}
                  onChange={(e) => setPaneDefeito(e.target.value as GestaoCursosDefeitoTipo)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
                >
                  {DEFEITOS_LISTA.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-amber-300 mb-1">
                  Tiros aprox. antes da pane *
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={paneTirosAulaInput}
                  onChange={(e) => setPaneTirosAulaInput(e.target.value)}
                  placeholder="Ex.: 25"
                  className="w-full bg-slate-950 border border-amber-500/45 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 tabular-nums focus:border-red-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-300">
                  Descrição opcional do defeito
                </label>
                <span className="text-[10px] font-mono text-slate-500">{paneDesc.length}/200</span>
              </div>
              <textarea
                rows={2}
                maxLength={200}
                value={paneDesc}
                onChange={(e) => setPaneDesc(e.target.value.slice(0, 200))}
                placeholder="Detalhes adicionais (máx. 200 caracteres)..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowPaneModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={paneSubmitting}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                {paneSubmitting ? 'Registrando...' : 'Retirar Arma da Caixa & Registrar Pane'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL ENCERRAR AULA (PANES + ARMAS/MATERIAIS + SOBRA DE MUNIÇÕES POR LOTE + TIROS ACUMULADOS) */}
      {showCloseModal && activeLesson && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <form
            onSubmit={handleConfirmCloseClass}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl my-auto"
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-100">
                  Encerrar Aula — Turma {formatCftpTurmaDisplay(activeLesson.turmaLabel, activeLesson.cursoId)} (Aula {activeLesson.aulaNumero})
                </h3>
                <p className="text-xs text-slate-400">
                  Defina a devolução de armas, materiais, munições e eventuais armas com PANE para gerar as guias oficiais.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCloseModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {isActiveUltimaAulaDoDia && (
                <div className="rounded-xl bg-amber-500/15 border border-amber-500/45 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Última aula do dia:</strong> todos os materiais, armas e sobras de munições (inclusive repassados de aulas anteriores ao longo do dia) devem ser devolvidos obrigatoriamente ao <strong>Setor MEAF</strong>.
                  </span>
                </div>
              )}

              {/* Seção PANE: Armas já registradas durante a aula + opção de marcar PANE no encerramento */}
              {(() => {
                const alreadyPanes = panes.filter((p) =>
                  activeLessonRemessas.some((r) => r.id === p.remessaId)
                );
                const availWeaponsForPane = activeWeaponSerials.filter(
                  (w) => !closePanesDraft.some((d) => d.weaponKey === w.weaponKey)
                );
                if (alreadyPanes.length === 0 && activeWeaponSerials.length === 0) return null;
                return (
                  <div className="bg-red-950/20 border border-red-500/40 rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-red-300 flex items-center gap-1.5">
                        <Wrench className="w-4 h-4" /> Armas com PANE / Manutenção (Recibo Separado → Setor MEAF)
                      </h4>
                      <span className="text-[10px] font-mono text-red-200/80">
                        Separadas da caixa automaticamente
                      </span>
                    </div>

                    {alreadyPanes.length > 0 && (
                      <div className="space-y-1">
                        {alreadyPanes.map((p) => (
                          <div
                            key={p.id}
                            className="text-xs bg-slate-950/80 border border-red-500/30 rounded-lg px-3 py-1.5 text-red-200 font-mono"
                          >
                            Registrada na aula: S/N <strong>{p.numeroSerieArma}</strong> • {p.defeitoTipo} (~{p.tirosAulaPane} tiros antes da pane)
                          </div>
                        ))}
                      </div>
                    )}

                    {closePanesDraft.length > 0 && (
                      <div className="space-y-1">
                        {closePanesDraft.map((p) => (
                          <div
                            key={p.weaponKey}
                            className="flex items-center justify-between gap-2 text-xs bg-slate-950/90 border border-red-500/45 rounded-lg px-3 py-1.5 text-red-200"
                          >
                            <span className="font-mono">
                              S/N <strong>{p.serial}</strong> • {p.defeitoTipo} (~{p.tirosNaAula} tiros antes da pane)
                              {p.defeitoDescricao ? ` — ${p.defeitoDescricao}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setClosePanesDraft((prev) => prev.filter((x) => x.weaponKey !== p.weaponKey))
                              }
                              className="text-slate-400 hover:text-red-400"
                              title="Remover da lista de PANE"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {availWeaponsForPane.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-red-500/20">
                        <p className="text-[11px] text-slate-300">
                          Acrescentar arma com PANE no encerramento (separa da caixa e envia para manutenção com recibo separado ao MEAF):
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select
                            value={closePaneWeaponKey}
                            onChange={(e) => setClosePaneWeaponKey(e.target.value)}
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100"
                          >
                            <option value="">Selecionar S/N da arma...</option>
                            {availWeaponsForPane.map((w) => (
                              <option key={w.weaponKey} value={w.weaponKey}>
                                S/N {w.serial} — {w.label} ({w.caixaNome})
                              </option>
                            ))}
                          </select>
                          <select
                            value={closePaneDefeito}
                            onChange={(e) => setClosePaneDefeito(e.target.value as GestaoCursosDefeitoTipo)}
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100"
                          >
                            {DEFEITOS_LISTA.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={0}
                            value={closePaneTirosInput}
                            onChange={(e) => setClosePaneTirosInput(e.target.value)}
                            placeholder="Tiros aprox. antes *"
                            className="bg-slate-950 border border-amber-500/45 rounded-lg px-2.5 py-2 text-xs font-mono text-slate-100 tabular-nums"
                          />
                        </div>
                        {closePaneWeaponKey && (
                          <div className="flex gap-2">
                            <input
                              type="text"
                              maxLength={200}
                              value={closePaneDesc}
                              onChange={(e) => setClosePaneDesc(e.target.value)}
                              placeholder="Descrição da pane (opcional)..."
                              className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={handleAddClosePaneDesktop}
                              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold shrink-0"
                            >
                              + Adicionar PANE
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 1. Destino das Armas e Materiais */}
              {activeWeaponRemessa && (activeWeaponRemessa.caixas || []).some((c) => !c.devolvida) && (
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                      <Crosshair className="w-4 h-4" /> 1. Destino das Armas e Materiais
                    </h4>
                    <div className="flex items-center gap-2 text-xs">
                      <label className="text-slate-400">Tiros/arma nesta aula:</label>
                      <input
                        type="number"
                        min={0}
                        value={closeTirosPorArma}
                        onChange={(e) => setCloseTirosPorArma(Math.max(0, Math.trunc(Number(e.target.value || 0))))}
                        className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-right font-mono text-slate-100 tabular-nums"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-400">
                    Tiros acumulados das aulas anteriores nesta cadeia:{' '}
                    <strong className="font-mono text-slate-200">{activeWeaponRemessa.tirosAcumuladosLinha || 0}</strong>{' '}
                    → Total acumulado ao fechar:{' '}
                    <strong className="font-mono text-amber-300">
                      {(activeWeaponRemessa.tirosAcumuladosLinha || 0) + closeTirosPorArma} tiros/arma
                    </strong>{' '}
                    (somados automaticamente ao acervo quando retornarem ao cofre MEAF).
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isActiveUltimaAulaDoDia}
                      onClick={() => setCloseDestinoArmas('PROXIMO_PROFESSOR')}
                      className={`p-3 rounded-xl border text-left text-xs transition disabled:opacity-40 disabled:cursor-not-allowed ${
                        !isActiveUltimaAulaDoDia && closeDestinoArmas === 'PROXIMO_PROFESSOR'
                          ? 'bg-amber-500/15 border-amber-500 text-slate-100'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <span className="font-bold block">Professor da Próxima Aula</span>
                      <span className="text-[11px] opacity-80">
                        {isActiveUltimaAulaDoDia
                          ? 'Indisponível na última aula do dia'
                          : 'Cofre do Estande ou Em Mãos'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCloseDestinoArmas('SETOR_MEAF')}
                      className={`p-3 rounded-xl border text-left text-xs transition ${
                        isActiveUltimaAulaDoDia || closeDestinoArmas === 'SETOR_MEAF'
                          ? 'bg-emerald-500/15 border-emerald-500 text-slate-100'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <span className="font-bold block">Devolver no Setor MEAF</span>
                      <span className="text-[11px] opacity-80">Recebido por usuário MEAF (retorna ao cofre)</span>
                    </button>
                  </div>

                  {!isActiveUltimaAulaDoDia && closeDestinoArmas === 'PROXIMO_PROFESSOR' && (
                    <div className="space-y-3 pt-2 border-t border-slate-800">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCloseLocalArmas('COFRE_ESTANDE')}
                          className={`py-2 px-3 rounded-lg border text-xs font-bold ${
                            closeLocalArmas === 'COFRE_ESTANDE'
                              ? 'bg-amber-500 text-slate-950 border-amber-400'
                              : 'bg-slate-900 text-slate-300 border-slate-700'
                          }`}
                        >
                          Deixar no Cofre do Estande
                        </button>
                        <button
                          type="button"
                          onClick={() => setCloseLocalArmas('EM_MAOS')}
                          className={`py-2 px-3 rounded-lg border text-xs font-bold ${
                            closeLocalArmas === 'EM_MAOS'
                              ? 'bg-amber-500 text-slate-950 border-amber-400'
                              : 'bg-slate-900 text-slate-300 border-slate-700'
                          }`}
                        >
                          Entregar Em Mãos
                        </button>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Professor da Próxima Aula *
                        </label>
                        <select
                          required
                          value={closeNextProfArmasId}
                          onChange={(e) => setCloseNextProfArmasId(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
                        >
                          <option value="">Selecione o próximo professor...</option>
                          {activeLesson.nextLesson && activeLesson.nextLesson.professores.length > 0 && (
                            <optgroup label="Professores da Próxima Aula">
                              {activeLesson.nextLesson.professores
                                .filter((p) => p.id)
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.nome}
                                  </option>
                                ))}
                            </optgroup>
                          )}
                          <optgroup label="Todos os Usuários">
                            {allUsers.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({formatMasp(u.masp)})
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </div>

                      {closeLocalArmas === 'COFRE_ESTANDE' ? (
                        <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5">
                          O recibo será emitido com indicação <strong>&quot;COFRE DO ESTANDE&quot;</strong>. A carga permanece sob sua responsabilidade até que o próximo professor faça login na própria conta e assine ao abrir a aula dele.
                        </p>
                      ) : (
                        <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5">
                          O recibo será emitido com indicação <strong>&quot;EM MÃOS&quot;</strong>. O próximo professor deverá logar no sistema com a própria conta para assinar o recebimento em <strong>Minhas Aulas</strong>.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 2. Sobras de Munições (destino independente por lote — inclusive sobras herdadas de aulas anteriores!) */}
              {activeAmmoRemessas.length > 0 && (
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h4 className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                    <Disc className="w-4 h-4" /> 2. Prestação de Contas e Sobras de Munições (por Lote)
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Você pode definir independentemente para cada lote de sobra (inclusive sobras trazidas da aula anterior) se será devolvido ao <strong>Setor MEAF</strong> (Provisório CFTP) ou entregue <strong>Em Mãos</strong> ao próximo professor.
                  </p>

                  <div className="space-y-2.5">
                    {activeAmmoRemessas.flatMap((r) =>
                      (r.municoes || []).map((m) => {
                        const faltososCount = (activeSession?.alunos || []).filter((a) => !a.presente).length;
                        const isCarriedOver = r.tipoRecibo === 'SOBRA_MUNICOES';
                        const calc = computeSuggestedAmmoReturn(m, activeLesson, faltososCount);
                        const sobraVal = Math.max(0, Math.trunc(Number(sobraByRmId[m.id] || 0)));
                        const lotDest = isActiveUltimaAulaDoDia
                          ? 'SETOR_MEAF'
                          : closeDestinoByRmId[m.id] || 'SETOR_MEAF';
                        return (
                          <div
                            key={m.id}
                            className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2.5 text-xs space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-100">{m.calibreNome}</span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    isCarriedOver
                                      ? 'bg-cyan-500/15 border border-cyan-500/35 text-cyan-300'
                                      : 'bg-slate-800 text-slate-300'
                                  }`}
                                >
                                  {isCarriedOver ? 'Sobra herdada de aula anterior' : 'Munição desta aula'}
                                </span>
                                <span className="text-slate-400 font-mono text-[11px]">
                                  Recebido: {m.quantidadeEnviada} un. ({r.protocolo})
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <label className="text-slate-400">Devolução / Sobra:</label>
                                <input
                                  type="number"
                                  min={0}
                                  max={m.quantidadeEnviada}
                                  value={sobraByRmId[m.id] ?? 0}
                                  onChange={(e) =>
                                    setSobraByRmId((prev) => ({
                                      ...prev,
                                      [m.id]: Math.max(
                                        0,
                                        Math.min(m.quantidadeEnviada, Math.trunc(Number(e.target.value || 0)))
                                      )
                                    }))
                                  }
                                  className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-right font-mono font-bold text-emerald-300 tabular-nums"
                                />
                              </div>
                            </div>

                            {!isCarriedOver && (
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 bg-slate-950/70 border border-slate-800/80 rounded-md px-2.5 py-1.5 font-mono">
                                <span>
                                  Sugerido:{' '}
                                  <strong className="text-emerald-300">{calc.suggested} un.</strong> = (
                                  {calc.tirosPorAluno} tiros × {calc.faltososCount} falta(s) = {calc.faltososTiros}) + 10% (
                                  {calc.margem10Pct}) + arred. ({calc.qtdArredondada}) + seg. MEAF ({calc.margemExtraMeaf})
                                </span>
                                {(sobraByRmId[m.id] ?? 0) !== calc.suggested && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSobraByRmId((prev) => ({ ...prev, [m.id]: calc.suggested }))
                                    }
                                    className="text-amber-300 hover:text-amber-200 underline font-sans font-bold"
                                  >
                                    Usar sugestão
                                  </button>
                                )}
                              </div>
                            )}

                            {sobraVal > 0 && (
                              <div className="grid grid-cols-2 gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCloseDestinoByRmId((prev) => ({ ...prev, [m.id]: 'SETOR_MEAF' }))
                                  }
                                  className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-bold transition ${
                                    lotDest === 'SETOR_MEAF'
                                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-200'
                                      : 'bg-slate-950 border-slate-800 text-slate-400'
                                  }`}
                                >
                                  Devolver ao Setor MEAF (Provisório CFTP)
                                </button>
                                <button
                                  type="button"
                                  disabled={isActiveUltimaAulaDoDia}
                                  onClick={() =>
                                    setCloseDestinoByRmId((prev) => ({ ...prev, [m.id]: 'PROXIMO_PROFESSOR' }))
                                  }
                                  className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-bold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                                    lotDest === 'PROXIMO_PROFESSOR'
                                      ? 'bg-amber-500/15 border-amber-500 text-amber-200'
                                      : 'bg-slate-950 border-slate-800 text-slate-400'
                                  }`}
                                >
                                  Repassar ao Próximo Professor (Em Mãos)
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {anyDesktopAmmoToNextProf && (
                    <div className="space-y-2.5 pt-2 border-t border-slate-800">
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Próximo Professor que receberá a sobra repassada (Em Mãos) *
                        </label>
                        <select
                          required
                          value={closeNextProfSobraId}
                          onChange={(e) => setCloseNextProfSobraId(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
                        >
                          <option value="">Selecione o professor...</option>
                          {activeLesson.nextLesson && activeLesson.nextLesson.professores.length > 0 && (
                            <optgroup label="Professores da Próxima Aula">
                              {activeLesson.nextLesson.professores
                                .filter((p) => p.id)
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.nome}
                                  </option>
                                ))}
                            </optgroup>
                          )}
                          <optgroup label="Todos os Usuários">
                            {allUsers.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({formatMasp(u.masp)})
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </div>
                      <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5">
                        Será gerado recibo separado de sobra de munições (<strong>Em Mãos</strong>). Os lotes marcados para o Setor MEAF gerarão devolução própria ao <strong>Provisório CFTP</strong>.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* 3. Encaminhamento para o Setor MEAF (sem senha de outro usuário — MEAF loga para assinar) */}
              {(isActiveUltimaAulaDoDia ||
                closeDestinoArmas === 'SETOR_MEAF' ||
                anyDesktopAmmoToMeaf ||
                closePanesDraft.length > 0) && (
                <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 space-y-3">
                  <h4 className="text-xs font-bold text-emerald-300">
                    Devolução no Setor Físico MEAF (Assinatura no login do usuário MEAF)
                  </h4>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Usuário MEAF Sugerido (opcional)
                    </label>
                    <select
                      value={closeMeafUserId}
                      onChange={(e) => setCloseMeafUserId(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
                    >
                      <option value="">Qualquer usuário vinculado à unidade MEAF</option>
                      {meafUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({formatMasp(u.masp)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="text-[11px] text-emerald-200/90 leading-relaxed">
                    Ao encerrar a aula com a sua própria senha, a guia de devolução (e eventual recibo separado de armamento com PANE) ficará pendente até que um usuário vinculado à unidade <strong>MEAF</strong> confirme o recebimento.
                  </p>
                </div>
              )}

              {/* Observações & Assinatura do Professor que encerra */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Observações do encerramento (opcional)
                  </label>
                  <input
                    type="text"
                    value={closeObs}
                    onChange={(e) => setCloseObs(e.target.value)}
                    placeholder="Ex.: Todas as armas conferidas e desmuniciadas..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-amber-300 mb-1">
                    Sua Senha ({currentUser.name}) para assinar a guia e encerrar a aula *
                  </label>
                  <input
                    type="password"
                    required
                    value={closeOutgoingPassword}
                    onChange={(e) => setCloseOutgoingPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-amber-500/40 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-800 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCloseModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={closingClass}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold"
              >
                {closingClass ? 'Encerrando Aula...' : 'Gerar Guia e Encerrar Aula'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL DE ASSINATURA DIRETA DE RECEBIMENTO PENDENTE (SENHA DO PRÓPRIO USUÁRIO LOGADO) */}
      {directSignRemessa && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmDirectSign}
            className="bg-slate-900 border border-amber-500/50 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase text-amber-400 font-bold">
                  Assinatura de Recebimento
                </span>
                <h3 className="text-sm font-bold text-slate-100 mt-0.5">
                  Protocolo {directSignRemessa.protocolo}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDirectSignRemessa(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs space-y-1">
              <p>
                <span className="text-slate-400">Turma / Aula:</span>{' '}
                <strong className="text-slate-100">
                  Turma {formatCftpTurmaDisplay(directSignRemessa.turmaCodigo, directSignRemessa.cursoId)} • Aula {directSignRemessa.numeroAula}
                </strong>
              </p>
              <p>
                <span className="text-slate-400">Remetente:</span>{' '}
                <strong className="text-slate-100">{directSignRemessa.remetenteNome}</strong>
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-amber-300 mb-1">
                Sua Senha ({currentUser.name}) *
              </label>
              <input
                type="password"
                required
                autoFocus
                value={directSignPassword}
                onChange={(e) => setDirectSignPassword(e.target.value)}
                placeholder="Digite sua própria senha para confirmar o recebimento"
                className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setDirectSignRemessa(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={directSigning}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold"
              >
                {directSigning ? 'Assinando...' : 'Assinar Recebimento'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO PARA ENCERRAR AULA SEM REMESSA DE MATERIAL */}
      {showCloseSessionOnlyModal && activeLesson && activeSession && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100">
                  Encerrar Aula {activeLesson.aulaNumero} — Turma {formatCftpTurmaDisplay(activeLesson.turmaLabel, activeLesson.cursoId)}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Confirme o encerramento da chamada
                  {activeSession.avaliacaoTipo !== 'NENHUMA' ? ' e das notas lançadas' : ''}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCloseSessionOnlyModal(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs space-y-1.5">
              <p className="text-slate-300">
                Total de alunos: <strong className="text-white">{activeSession.alunos.length}</strong>
              </p>
              <p className="text-emerald-300">
                Presentes: <strong>{activeSession.alunos.filter((a) => a.presente).length}</strong>
              </p>
              <p className="text-red-300">
                Faltosos: <strong>{activeSession.alunos.filter((a) => !a.presente).length}</strong>
              </p>
              {activeSession.avaliacaoTipo !== 'NENHUMA' && (
                <p className="text-amber-300">
                  Notas lançadas:{' '}
                  <strong>
                    {activeSession.alunos.filter((a) => a.notaProva !== null && a.notaProva !== undefined).length}/
                    {activeSession.alunos.length}
                  </strong>
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowCloseSessionOnlyModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={closingSessionOnly}
                onClick={handleConfirmCloseSessionOnly}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold"
              >
                {closingSessionOnly ? 'Encerrando...' : 'Confirmar Encerramento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE LANÇAMENTO DE NOTAS TIRO A TIRO (PROVA DE TIRO / RECUPERAÇÃO) */}
      {gradingAlunoId && activeSession && activeLesson && (() => {
        const gradingAluno = activeSession.alunos.find((a) => a.alunoId === gradingAlunoId);
        const modalShotsConfig =
          activeSession.provaTirosConfig && activeSession.provaTirosConfig.length > 0
            ? activeSession.provaTirosConfig
            : activeLesson.provaTirosConfig || [];
        if (!gradingAluno || modalShotsConfig.length === 0) return null;

        const isPastDayModal = activeLesson.isoDate < todayIso;
        const modalNotaLockedByOther = Boolean(
          gradingAluno.notaPorUserId && gradingAluno.notaPorUserId !== currentUser.id
        );
        const modalFaltaLockedByOther = Boolean(
          !gradingAluno.presente &&
            gradingAluno.presencaPorUserId &&
            gradingAluno.presencaPorUserId !== currentUser.id
        );
        const canEditModal =
          activeSession.status === 'ABERTA' &&
          !isPastDayModal &&
          !modalNotaLockedByOther &&
          !modalFaltaLockedByOther;
        const modalExamType: LessonExamType =
          activeSession.avaliacaoTipo !== 'NENHUMA'
            ? activeSession.avaliacaoTipo
            : activeLesson.avaliacaoTipo;
        const modalNotaMin = activeSession.notaMinima ?? activeLesson.notaMinimaAprovacao;
        const modalNotaMax =
          Math.round(modalShotsConfig.reduce((acc, s) => acc + s.notaMaxima, 0) * 100) / 100;

        let liveTotal = 0;
        let allFilled = true;
        const perShotPreview = modalShotsConfig.map((spec, idx) => {
          const d = gradingShotsDraft[idx] || {
            numeroTiro: spec.numeroTiro,
            notaInformada: '',
            tempoStatus: '' as const
          };
          const rawStr = d.notaInformada.trim();
          const parsed = rawStr !== '' ? Number(rawStr.replace(',', '.')) : NaN;
          const validScore =
            Number.isFinite(parsed) && parsed >= spec.notaMinima && parsed <= spec.notaMaxima;
          const hasTime = d.tempoStatus === 'ABAIXO' || d.tempoStatus === 'ACIMA';
          if (!validScore || !hasTime) allFilled = false;
          const inTime = hasTime && d.tempoStatus === spec.tempoRegra;
          const computed = validScore && inTime ? Math.round(parsed * 100) / 100 : 0;
          liveTotal = Math.round((liveTotal + computed) * 100) / 100;
          return { spec, d, validScore, hasTime, inTime, computed, rawStr };
        });

        const predictedApproved =
          modalNotaMin !== null ? liveTotal >= modalNotaMin : null;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-amber-500/45 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
              {/* Cabeçalho */}
              <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3 shrink-0">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                        modalExamType === 'RECUPERACAO'
                          ? 'bg-purple-500/20 border border-purple-500/50 text-purple-200'
                          : 'bg-amber-500/20 border border-amber-500/50 text-amber-300'
                      }`}
                    >
                      {modalExamType === 'RECUPERACAO' ? 'Recuperação' : 'Prova de Tiro'} •{' '}
                      {modalShotsConfig.length} Tiros
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      Turma {formatCftpTurmaDisplay(activeLesson.turmaLabel, activeLesson.cursoId)} • Aula {activeLesson.aulaNumero}
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-slate-100 mt-1">
                    {gradingAluno.alunoNome}
                  </h3>
                  {gradingAluno.alunoMasp && (
                    <p className="text-[11px] font-mono text-slate-400">
                      MASP: {formatMasp(gradingAluno.alunoMasp)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setGradingAlunoId(null)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                  aria-label="Fechar lançamento de tiros"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Corpo rolável com os tiros */}
              <div className="p-5 overflow-y-auto space-y-3.5 flex-1">
                {(modalNotaLockedByOther || modalFaltaLockedByOther) && (
                  <div className="rounded-xl bg-red-500/15 border border-red-500/45 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-red-400 shrink-0" />
                    <span>
                      {modalNotaLockedByOther
                        ? `As notas deste aluno já foram lançadas por ${gradingAluno.notaPorNome || 'outro professor'}. Visualização somente leitura para evitar duplicidade.`
                        : `Este aluno foi marcado com falta por ${gradingAluno.presencaPorNome || 'outro professor'}. Não é permitido lançar nota sobre registro de outro usuário.`}
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/80 border border-slate-800 rounded-xl px-3.5 py-2.5 text-[11px]">
                  <span className="text-slate-300">
                    Informe a <strong className="text-amber-300">nota</strong> de cada tiro e marque se ficou{' '}
                    <strong className="text-cyan-300">Abaixo</strong> ou{' '}
                    <strong className="text-cyan-300">Acima</strong> do tempo. Tiros fora do tempo recebem{' '}
                    <strong className="text-red-300">0 pts</strong>.
                  </span>
                  {canEditModal && (
                    <button
                      type="button"
                      onClick={() =>
                        setGradingShotsDraft((prev) =>
                          modalShotsConfig.map((spec, idx) => ({
                            numeroTiro: spec.numeroTiro,
                            notaInformada: prev[idx]?.notaInformada ?? '',
                            tempoStatus: spec.tempoRegra
                          }))
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-[10px] font-bold shrink-0"
                    >
                      Marcar todos dentro do tempo
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {perShotPreview.map(({ spec, d, validScore, hasTime, inTime, computed, rawStr }, idx) => (
                    <div
                      key={spec.numeroTiro}
                      className={`rounded-xl border p-3 transition ${
                        hasTime && !inTime
                          ? 'bg-red-500/[0.07] border-red-500/35'
                          : hasTime && inTime && validScore
                            ? 'bg-emerald-500/[0.06] border-emerald-500/30'
                            : 'bg-slate-950/70 border-slate-800'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        {/* Identificação e Regra do Tiro */}
                        <div className="space-y-0.5 min-w-[165px]">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-slate-100">
                              {spec.numeroTiro}º Tiro
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                              Nota: {spec.notaMinima} a {spec.notaMaxima}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 flex items-center gap-1">
                            <Timer className="w-3 h-3 text-cyan-400 shrink-0" />
                            <span>
                              Regra:{' '}
                              <strong className="text-cyan-300">
                                {spec.tempoRegra === 'ABAIXO' ? 'Abaixo' : 'Acima'} de {spec.tempoSegundos}s
                              </strong>
                            </span>
                          </p>
                        </div>

                        {/* Controles: Nota + Abaixo/Acima */}
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex flex-col">
                            <input
                              type="number"
                              step="0.1"
                              min={spec.notaMinima}
                              max={spec.notaMaxima}
                              disabled={!canEditModal || savingGradingModal}
                              value={d.notaInformada}
                              onChange={(e) =>
                                setGradingShotsDraft((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, notaInformada: e.target.value } : row
                                  )
                                )
                              }
                              placeholder={`${spec.notaMinima}–${spec.notaMaxima}`}
                              className={`w-24 bg-slate-900 border rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-amber-200 tabular-nums focus:outline-none disabled:opacity-60 ${
                                rawStr !== '' && !validScore
                                  ? 'border-red-500 text-red-200'
                                  : 'border-amber-500/40 focus:border-amber-400'
                              }`}
                            />
                          </div>

                          <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
                            {(
                              [
                                ['ABAIXO', `Abaixo (${spec.tempoSegundos}s)`],
                                ['ACIMA', `Acima (${spec.tempoSegundos}s)`]
                              ] as const
                            ).map(([ruleVal, ruleLabel]) => {
                              const selected = d.tempoStatus === ruleVal;
                              const isPassingChoice = ruleVal === spec.tempoRegra;
                              return (
                                <button
                                  key={ruleVal}
                                  type="button"
                                  disabled={!canEditModal || savingGradingModal}
                                  onClick={() =>
                                    setGradingShotsDraft((prev) =>
                                      prev.map((row, i) =>
                                        i === idx ? { ...row, tempoStatus: ruleVal } : row
                                      )
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition disabled:opacity-60 ${
                                    selected
                                      ? isPassingChoice
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-red-600 text-white'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {ruleLabel}
                                </button>
                              );
                            })}
                          </div>

                          {/* Resultado computado deste tiro */}
                          <div className="min-w-[110px] text-right">
                            {!hasTime ? (
                              <span className="text-[10px] text-slate-500 font-semibold">
                                Selecione o tempo
                              </span>
                            ) : !inTime ? (
                              <span className="text-[10px] font-bold text-red-300">
                                Fora do tempo • 0 pts
                              </span>
                            ) : validScore ? (
                              <span className="text-[11px] font-mono font-extrabold text-emerald-300">
                                +{computed} pts
                              </span>
                            ) : (
                              <span className="text-[10px] text-amber-300 font-semibold">
                                Informe a nota
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Campo oculto de observação também acessível dentro do modal */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setGradingObsOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-bold transition ${
                      gradingObsOpen || gradingObsDraft.trim()
                        ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-cyan-300'
                    }`}
                  >
                    {gradingObsDraft.trim() ? (
                      <MessageSquareText className="w-3.5 h-3.5" />
                    ) : (
                      <MessageSquare className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {gradingObsOpen
                        ? 'Ocultar observação da aula'
                        : gradingObsDraft.trim()
                          ? 'Ver / editar observação da aula'
                          : 'Adicionar observação da aula (opcional)'}
                    </span>
                  </button>

                  {gradingObsOpen && (
                    <textarea
                      rows={2}
                      disabled={!canEditModal || savingGradingModal}
                      value={gradingObsDraft}
                      onChange={(e) => setGradingObsDraft(e.target.value.slice(0, 500))}
                      placeholder="Observação do professor sobre o desempenho do aluno na prova..."
                      className="mt-2 w-full bg-slate-950 border border-cyan-500/40 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none disabled:opacity-60"
                    />
                  )}
                </div>
              </div>

              {/* Rodapé com soma ao vivo + resultado + salvar */}
              <div className="px-5 py-4 border-t border-slate-800 bg-slate-950/90 space-y-3 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3 font-mono">
                    <span className="text-slate-300">
                      Total Computado:{' '}
                      <strong className="text-base text-amber-300 tabular-nums">
                        {liveTotal}
                      </strong>
                      <span className="text-slate-500"> / {modalNotaMax}</span>
                    </span>
                    {modalNotaMin !== null && (
                      <span className="text-slate-400">
                        Mínimo: <strong className="text-slate-200">{modalNotaMin}</strong>
                      </span>
                    )}
                  </div>

                  {predictedApproved !== null && (
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase border ${
                        predictedApproved
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                          : 'bg-purple-500/20 border-purple-500/50 text-purple-200'
                      }`}
                    >
                      {predictedApproved ? 'Aprovado' : 'Em Recuperação'}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <p className="text-[11px] text-emerald-300/90">
                    {canEditModal
                      ? 'Ao salvar, a presença deste aluno na aula será confirmada automaticamente.'
                      : 'Aula encerrada — visualização somente leitura.'}
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setGradingAlunoId(null)}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
                    >
                      {canEditModal ? 'Cancelar' : 'Fechar'}
                    </button>
                    {canEditModal && (
                      <button
                        type="button"
                        disabled={savingGradingModal || !allFilled}
                        onClick={() =>
                          handleSaveShotGrading(gradingAluno, modalShotsConfig, modalNotaMin)
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold transition"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>
                          {savingGradingModal
                            ? 'Salvando...'
                            : 'Salvar Notas e Confirmar Presença'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL DE RECIBO DE RECEBIMENTO AO TENTAR INICIAR AULA */}
      {showStartReceiptModal && activeLesson && (() => {
        const pendingRems = activeLessonRemessas.filter(
          (r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR'
        );
        const claimableRems = activeClaimablePreviousRemessas;
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-amber-500/45 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3 shrink-0">
                <div>
                  <div className="flex items-center gap-2 text-amber-400 text-xs font-extrabold uppercase tracking-wider">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Recibo de Recebimento de Materiais da Aula</span>
                  </div>
                  <h3 className="text-base font-extrabold text-slate-100 mt-1">
                    Turma {formatCftpTurmaDisplay(activeLesson.turmaLabel, activeLesson.cursoId)} • Aula {activeLesson.aulaNumero} ({activeLesson.sigla})
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {activeLesson.brDate} • {activeLesson.horarioInicio} às {activeLesson.horarioFim}
                    {activeLesson.sala ? ` • Sala/Local: ${activeLesson.sala}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowStartReceiptModal(false)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmReceiptModalAndStart} className="flex flex-col flex-1 overflow-hidden">
                <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3 text-amber-200/95">
                    Para iniciar esta aula, confira e assine o recebimento de todos os armamentos, materiais e munições listados abaixo.
                  </div>

                  {/* 1) Remessas destinadas diretamente a esta aula */}
                  {pendingRems.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="font-bold text-slate-200 uppercase text-[11px] tracking-wide">
                        Materiais e Munições Destinados a Esta Aula ({pendingRems.length})
                      </p>
                      {pendingRems.map((rem) => (
                        <div
                          key={rem.id}
                          className="rounded-xl bg-slate-950/90 border border-slate-800 p-3.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                            <span className="font-mono font-bold text-amber-300">{rem.protocolo}</span>
                            <span className="text-[11px] text-slate-400">
                              Remetente: <strong className="text-slate-200">{rem.remetenteNome}</strong>
                            </span>
                          </div>
                          {(rem.caixas || []).map((cx) => (
                            <div key={cx.id} className="space-y-1">
                              <p className="font-bold text-slate-100 flex items-center gap-1.5">
                                <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                                {cx.caixaNome} ({cx.tipoCaixa})
                              </p>
                              <ul className="pl-5 space-y-0.5 text-[11px] text-slate-300 list-disc">
                                {(cx.itensSnapshot || [])
                                  .filter((it: any) => !it.retiradaPane)
                                  .map((it: any, idx: number) => (
                                    <li key={idx}>
                                      {it.tipoItem === 'ARMA'
                                        ? `${it.weaponType || 'Arma'} ${it.weaponModel || ''} — S/N ${it.weaponSerialNumber || 'N/I'} (${it.weaponCaliber || ''})`
                                        : `${it.materialNome || 'Material'} — Qtd: ${it.quantidade || 1}`}
                                    </li>
                                  ))}
                              </ul>
                            </div>
                          ))}
                          {(rem.municoes || []).map((m) => (
                            <div
                              key={m.id}
                              className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2"
                            >
                              <span className="text-slate-200 flex items-center gap-1.5">
                                <Disc className="w-3.5 h-3.5 text-emerald-400" />
                                <strong>{m.calibreNome}</strong>
                                {m.lote ? <span className="text-slate-400">• Lote {m.lote}</span> : null}
                              </span>
                              <span className="font-mono font-extrabold text-emerald-300">
                                {m.quantidadeEnviada} un.
                              </span>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 2) Cargas de aulas anteriores encerradas sem recibo emitido */}
                  {claimableRems.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="font-bold text-amber-300 uppercase text-[11px] tracking-wide">
                        Armas / Materiais Disponíveis de Aula Anterior Encerrada (Sem Recibo Emitido)
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Ao receber este material abaixo, você poderá abrir sua aula normalmente e a remessa anterior constará como{' '}
                        <strong className="text-red-300">Recibo Pendente</strong> até a regularização do professor anterior.
                      </p>
                      {claimableRems.map((rem) => {
                        const checked = selectedClaimRemIds.includes(rem.id);
                        return (
                          <label
                            key={rem.id}
                            className={`block rounded-xl border p-3.5 space-y-2 cursor-pointer transition ${
                              checked
                                ? 'bg-amber-500/10 border-amber-500/50'
                                : 'bg-slate-950/70 border-slate-800 opacity-70'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedClaimRemIds((prev) =>
                                        prev.includes(rem.id) ? prev : [...prev, rem.id]
                                      );
                                    } else {
                                      setSelectedClaimRemIds((prev) => prev.filter((id) => id !== rem.id));
                                    }
                                  }}
                                  className="rounded border-slate-600 text-amber-500 focus:ring-amber-500"
                                />
                                <span className="font-mono font-bold text-amber-300">{rem.protocolo}</span>
                                <span className="text-slate-200 font-semibold">
                                  Turma {formatCftpTurmaDisplay(rem.turmaCodigo, rem.cursoId)} • Aula {rem.numeroAula}
                                </span>
                              </div>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-red-200">
                                Prof. anterior: {rem.professorNome} (Recibo Pendente)
                              </span>
                            </div>
                            {(rem.caixas || [])
                              .filter((cx) => !cx.devolvida)
                              .map((cx) => (
                                <div key={cx.id} className="pl-6 space-y-1">
                                  <p className="font-bold text-slate-100">
                                    {cx.caixaNome} ({cx.tipoCaixa})
                                  </p>
                                  <ul className="pl-4 space-y-0.5 text-[11px] text-slate-300 list-disc">
                                    {(cx.itensSnapshot || [])
                                      .filter((it: any) => !it.retiradaPane)
                                      .map((it: any, idx: number) => (
                                        <li key={idx}>
                                          {it.tipoItem === 'ARMA'
                                            ? `${it.weaponType || 'Arma'} ${it.weaponModel || ''} — S/N ${it.weaponSerialNumber || 'N/I'} (${it.weaponCaliber || ''})`
                                            : `${it.materialNome || 'Material'} — Qtd: ${it.quantidade || 1}`}
                                        </li>
                                      ))}
                                  </ul>
                                </div>
                              ))}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="px-5 py-4 border-t border-slate-800 bg-slate-950/90 space-y-3 shrink-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex-1">
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        Assinatura Eletrônica do Professor ({currentUser.name})
                      </label>
                      <div className="relative">
                        <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          required
                          autoFocus
                          value={receiptModalPassword}
                          onChange={(e) => setReceiptModalPassword(e.target.value)}
                          placeholder="Digite sua senha para assinar o recibo e iniciar a aula"
                          className="w-full bg-slate-900 border border-amber-500/45 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 sm:pt-5">
                      <button
                        type="button"
                        onClick={() => setShowStartReceiptModal(false)}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={receiptModalSubmitting}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold transition"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {receiptModalSubmitting ? 'Assinando e Abrindo...' : 'Assinar Recibo e Iniciar Aula'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* MODAL DE REGULARIZAÇÃO DE RECIBO PENDENTE */}
      {regularizeRemessa && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-red-500/45 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-red-300 text-xs font-extrabold uppercase">
                <AlertTriangle className="w-4 h-4" />
                <span>Regularizar Recibo Pendente</span>
              </div>
              <button
                type="button"
                onClick={() => setRegularizeRemessa(null)}
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmRegularizeReceipt} className="p-5 space-y-4 text-xs">
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1">
                <p className="font-mono font-bold text-amber-300">{regularizeRemessa.protocolo}</p>
                <p className="text-slate-200 font-semibold">
                  Turma {formatCftpTurmaDisplay(regularizeRemessa.turmaCodigo, regularizeRemessa.cursoId)} • Aula {regularizeRemessa.numeroAula}
                </p>
                <p className="text-[11px] text-slate-400">
                  {regularizeRemessa.observacoesDevolucao ||
                    'Confirme com sua assinatura eletrônica a regularização da entrega/repasse desta remessa.'}
                </p>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Observação (opcional)
                </label>
                <input
                  type="text"
                  value={regularizeObs}
                  onChange={(e) => setRegularizeObs(e.target.value.slice(0, 350))}
                  placeholder="Ex.: Conferido e repassado ao próximo turno"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Sua Senha ({currentUser.name})
                </label>
                <input
                  type="password"
                  required
                  value={regularizePassword}
                  onChange={(e) => setRegularizePassword(e.target.value)}
                  placeholder="Digite sua senha para regularizar"
                  className="w-full bg-slate-950 border border-red-500/45 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-red-400 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRegularizeRemessa(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={regularizing}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold"
                >
                  {regularizing ? 'Regularizando...' : 'Assinar e Regularizar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE RECIBOS */}
      {printRemessas && (
        <ModalRecibosMovimentacaoAula
          remessas={printRemessas}
          allPanes={panes}
          logoUrl={DEFAULT_SYSTEM_LOGO}
          onClose={() => setPrintRemessas(null)}
        />
      )}
    </div>
  );
};
