import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  AcademyCourse,
  LessonPlan,
  LessonPlanItem,
  LessonExamType,
  LessonExamShotSpec,
  LessonExamTimeRule,
  GestaoCursosRemessa,
  GestaoCursosRemessaMunicao,
  GestaoCursosAulaSessao,
  GestaoCursosAulaAlunoRegistro,
  GestaoCursosAlunoTiroResultado,
  GestaoCursosDefeitoTipo,
  DEFAULT_SYSTEM_LOGO
} from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import { showTopAlert } from './TopLayerAlert';
import { ModalRecibosMovimentacaoAula } from './ModalRecibosMovimentacaoAula';
import {
  normCftpTurmaKey,
  normPersonName,
  normalizeSubjectCode,
  resolveLessonPlanForCourseSubject,
  roundSuggestedCourseAmmo
} from '../utils/cftpScheduleFormat';
import {
  extractLessonMaterialRequirements,
  evaluateRemessasForLessonRequirements,
  type LessonMaterialRequirements
} from '../utils/lessonMaterialRequirements';
import {
  Fingerprint,
  LogOut,
  RefreshCw,
  ChevronLeft,
  Check,
  X,
  MessageSquare,
  Award,
  FileCheck2,
  Package,
  Play,
  Square,
  Search,
  Lock,
  Clock,
  ShieldCheck,
  Loader2,
  KeyRound,
  Users,
  ArrowLeftRight,
  Plus,
  AlertTriangle,
  Wrench,
  Trash2
} from 'lucide-react';

interface PortalAulaMobileQrProps {
  onExitToMainApp?: () => void;
}

interface MobileLessonItem {
  key: string;
  cursoId: string;
  cursoNome: string;
  isoDate: string;
  brDate: string;
  slotId: 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5';
  slotOrder: number;
  horarioInicio: string;
  horarioFim: string;
  startMs: number;
  endMs: number;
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
  quantidadeAlunos: number;
  planoAulaId?: string;
  planoAulaNome?: string;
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

const DEFEITOS_PANE_OPCOES: GestaoCursosDefeitoTipo[] = [
  'Ejeção',
  'Extração',
  'Percussão',
  'Parada de Cano',
  'Desconhecido',
  'Outros'
];

const SLOT_DEF: Record<
  'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5',
  { order: number; start: string; end: string }
> = {
  slot1: { order: 1, start: '08:00', end: '09:40' },
  slot2: { order: 2, start: '10:00', end: '11:40' },
  slot3: { order: 3, start: '14:00', end: '15:40' },
  slot4: { order: 4, start: '16:00', end: '17:40' },
  slot5: { order: 5, start: '18:00', end: '19:40' }
};

function normalizeSlot(rawHora: unknown): 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' {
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

function buildLocalMs(isoDate: string, hhmm: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0).getTime();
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

function resolveExamMeta(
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
  const descricaoMapa = rawParts.filter((p, i, arr) => arr.findIndex((x) => x.toLowerCase() === p.toLowerCase()) === i).join('\n');

  let avaliacaoTipo: LessonExamType = 'NENHUMA';
  if (planLesson?.avaliacaoTipo === 'PROVA_TIRO' || planLesson?.avaliacaoTipo === 'RECUPERACAO') {
    avaliacaoTipo = planLesson.avaliacaoTipo;
  } else {
    const searchable = [planLesson?.name, planLesson?.title, planLesson?.description, planLesson?.classification]
      .filter(Boolean)
      .join(' ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    if (/\bRECUPERACAO\b|\bREAVALIACAO\b|\bSEGUNDA\s+CHAMADA\b/.test(searchable)) {
      avaliacaoTipo = 'RECUPERACAO';
    } else if (/\bPROVA\b|\bAVALIACAO\s+DE\s+TIRO\b|\bEXAME\s+DE\s+TIRO\b/.test(searchable)) {
      avaliacaoTipo = 'PROVA_TIRO';
    }
  }

  const extractShots = (item?: LessonPlanItem): LessonExamShotSpec[] | null => {
    if (!item || !Array.isArray(item.provaTirosConfig) || item.provaTirosConfig.length === 0) return null;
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

  let provaTirosConfig = extractShots(planLesson);
  const fallbackProva =
    avaliacaoTipo === 'RECUPERACAO' && Array.isArray(allPlanLessons)
      ? allPlanLessons.find((l) => l.avaliacaoTipo === 'PROVA_TIRO' && Array.isArray(l.provaTirosConfig) && l.provaTirosConfig.length > 0) ||
        allPlanLessons.find((l) => l.avaliacaoTipo === 'PROVA_TIRO')
      : undefined;
  if (!provaTirosConfig && fallbackProva) {
    provaTirosConfig = extractShots(fallbackProva);
  }

  const computedMax =
    provaTirosConfig && provaTirosConfig.length > 0
      ? Math.round(provaTirosConfig.reduce((acc, s) => acc + s.notaMaxima, 0) * 100) / 100
      : null;
  const rawNotaMax = planLesson?.notaMaximaProva ?? fallbackProva?.notaMaximaProva ?? null;
  const notaMaximaProva =
    computedMax && computedMax > 0
      ? computedMax
      : rawNotaMax != null && Number.isFinite(Number(rawNotaMax)) && Number(rawNotaMax) > 0
        ? Number(rawNotaMax)
        : null;

  const rawNotaMin = planLesson?.notaMinimaAprovacao ?? fallbackProva?.notaMinimaAprovacao ?? null;
  const notaMinimaAprovacao =
    rawNotaMin != null && Number.isFinite(Number(rawNotaMin)) && Number(rawNotaMin) >= 0
      ? Number(rawNotaMin)
      : null;

  return { avaliacaoTipo, notaMaximaProva, notaMinimaAprovacao, provaTirosConfig, descricaoMapa };
}

function computeSuggestedAmmoReturn(
  m: GestaoCursosRemessaMunicao,
  lesson: MobileLessonItem,
  faltososCount: number
): number {
  const tirosPorAluno = Math.max(0, Math.trunc(Number(lesson.tirosPorAluno || 0)));
  const faltas = Math.max(0, Math.trunc(Number(faltososCount || 0)));
  const faltososTiros = tirosPorAluno * faltas;
  const enviada = Math.max(0, Math.trunc(Number(m.quantidadeEnviada || 0)));
  const prevista = Math.max(0, Math.trunc(Number(m.quantidadePrevista || lesson.municaoPrevista || 0)));

  let margem10Pct = Math.max(0, Math.trunc(Number(m.margem10Pct || 0)));
  let qtdArredondada = Math.max(0, Math.trunc(Number(m.qtdArredondada || 0)));
  let margemExtraMeaf = Math.max(0, Math.trunc(Number(m.margemExtraMeaf || 0)));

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

  return Math.min(enviada, Math.max(0, faltososTiros + margemExtraMeaf + margem10Pct + qtdArredondada));
}

function shortName(fullName?: string): string {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 2) return parts.join(' ');
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

export const PortalAulaMobileQr: React.FC<PortalAulaMobileQrProps> = ({ onExitToMainApp }) => {
  const [user, setUser] = useState<User | null>(() => storage.getCurrentUser());
  const [syncTick, setSyncTick] = useState(0);
  const [loadingInitial, setLoadingInitial] = useState<boolean>(() => Boolean(storage.getCurrentUser()));
  const [refreshing, setRefreshing] = useState(false);

  // Login + Biometria
  const [maspInput, setMaspInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [bioSupported, setBioSupported] = useState(false);
  const [bioHint, setBioHint] = useState(() => storage.getSavedBiometricHint());
  const [bioBusy, setBioBusy] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(() => !storage.getSavedBiometricHint());
  const [bioBannerDismissed, setBioBannerDismissed] = useState(false);
  const [bioEnrollBusy, setBioEnrollBusy] = useState(false);
  const autoBioAttemptedRef = useRef(false);

  // Relógio (atualiza a cada 30s para manter aula atual/próxima precisa)
  const [nowTs, setNowTs] = useState(() => Date.now());

  // Navegação: lista limpa (atual + próxima) vs sala de aula aberta
  const [openedLessonKey, setOpenedLessonKey] = useState<string | null>(null);

  // Chamada, comentários e notas (tempo real)
  const [studentSearch, setStudentSearch] = useState('');
  const [studentFilter, setStudentFilter] = useState<'todos' | 'presentes' | 'faltas' | 'sem_nota'>('todos');
  const [savingAlunoIds, setSavingAlunoIds] = useState<Record<string, boolean>>({});
  const [expandedCommentId, setExpandedCommentId] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  // Bottom sheet de Pontuação / Nota
  const [gradingAlunoId, setGradingAlunoId] = useState<string | null>(null);
  const [shotDrafts, setShotDrafts] = useState<
    Array<{ numeroTiro: number; notaInformada: string; tempoStatus: LessonExamTimeRule }>
  >([]);
  const [simpleScoreDraft, setSimpleScoreDraft] = useState('');
  const [gradingObsDraft, setGradingObsDraft] = useState('');
  const [savingGrade, setSavingGrade] = useState(false);

  // Bottom sheet de Recibo Eletrônico ao Abrir Aula
  const [receiptLessonKey, setReceiptLessonKey] = useState<string | null>(null);
  const [selectedClaimIds, setSelectedClaimIds] = useState<string[]>([]);
  const [receiptPassword, setReceiptPassword] = useState('');
  const [openingLessonBusy, setOpeningLessonBusy] = useState(false);

  // Bottom sheet de Encerrar Aula (Devolução de Materiais, Armas, Munições e Panes)
  const [showReturnSheet, setShowReturnSheet] = useState(false);
  const [returnDestinoArmas, setReturnDestinoArmas] = useState<'PROXIMO_PROFESSOR' | 'SETOR_MEAF' | 'NENHUM'>('SETOR_MEAF');
  const [returnLocalArmas, setReturnLocalArmas] = useState<'COFRE_ESTANDE' | 'EM_MAOS'>('COFRE_ESTANDE');
  const [returnNextProfId, setReturnNextProfId] = useState('');
  const [returnDestinoByRmId, setReturnDestinoByRmId] = useState<Record<string, 'SETOR_MEAF' | 'PROXIMO_PROFESSOR'>>({});
  const [returnNextProfSobraId, setReturnNextProfSobraId] = useState('');
  const [returnSobraByRmId, setReturnSobraByRmId] = useState<Record<string, number>>({});
  const [returnPassword, setReturnPassword] = useState('');
  const [returnObs, setReturnObs] = useState('');
  const [closingBusy, setClosingBusy] = useState(false);

  // Registro de PANE durante a aula (sem encerrar)
  const [showPaneSheet, setShowPaneSheet] = useState(false);
  const [paneSelectedWeaponKey, setPaneSelectedWeaponKey] = useState('');
  const [paneDefeitoTipo, setPaneDefeitoTipo] = useState<GestaoCursosDefeitoTipo>('Ejeção');
  const [paneDefeitoDesc, setPaneDefeitoDesc] = useState('');
  const [paneTirosAprox, setPaneTirosAprox] = useState('');
  const [savingPane, setSavingPane] = useState(false);

  // Panes acrescentadas no encerramento da aula
  const [closePanesDraft, setClosePanesDraft] = useState<
    Array<{
      weaponKey: string;
      remessaId: string;
      caixaId: string;
      weaponId: string;
      serialNumber: string;
      weaponLabel: string;
      defeitoTipo: GestaoCursosDefeitoTipo;
      defeitoDescricao: string;
      tirosNaAula: number;
    }>
  >([]);
  const [closePaneWeaponKey, setClosePaneWeaponKey] = useState('');
  const [closePaneDefeito, setClosePaneDefeito] = useState<GestaoCursosDefeitoTipo>('Ejeção');
  const [closePaneDesc, setClosePaneDesc] = useState('');
  const [closePaneTiros, setClosePaneTiros] = useState('');

  // Visualização do Recibo Eletrônico (recebimento ou devolução)
  const [receiptViewRemessas, setReceiptViewRemessas] = useState<GestaoCursosRemessa[] | null>(null);

  // Professores presentes (começa com previstos; usuário logado não pode ser substituído)
  const [preOpenTeachersByKey, setPreOpenTeachersByKey] = useState<Record<string, string[]>>({});
  const [teacherPickerTarget, setTeacherPickerTarget] = useState<{
    lessonKey: string;
    mode: 'replace' | 'add';
    replaceIndex?: number;
    replaceName?: string;
    isOpenSession: boolean;
  } | null>(null);
  const [teacherPickerSearch, setTeacherPickerSearch] = useState('');
  const [savingTeachers, setSavingTeachers] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowTs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    storage.isBiometricSupported().then((ok) => {
      if (active) setBioSupported(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  // Subscrição em tempo real (SSE -> storage.subscribe)
  useEffect(() => {
    const unsub = storage.subscribe(() => {
      setSyncTick((t) => t + 1);
      const latestUser = storage.getCurrentUser();
      setUser(latestUser);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!user?.id) {
      storage.stopRealtimeSync();
      return;
    }
    let mounted = true;
    storage.startRealtimeSync(user.id);
    setLoadingInitial(true);
    storage
      .refreshLessonPortalFast()
      .finally(() => {
        if (mounted) setLoadingInitial(false);
      });
    return () => {
      mounted = false;
    };
  }, [user?.id]);

  // Se o celular já possui biometria vinculada e o usuário não está logado, oferece/aciona uma vez de forma limpa
  useEffect(() => {
    if (user || !bioSupported || !bioHint || autoBioAttemptedRef.current) return;
    autoBioAttemptedRef.current = true;
    void handleBiometricLogin(true);
  }, [user, bioSupported, bioHint]);

  const handleBiometricLogin = async (isAuto = false) => {
    if (bioBusy) return;
    setLoginError('');
    setBioBusy(true);
    try {
      const res = await storage.loginWithDeviceBiometrics(undefined, true);
      if (res.success && res.user) {
        setUser(res.user);
        setBioHint(storage.getSavedBiometricHint());
        showTopAlert(`Bem-vindo(a), ${shortName(res.user.name)}.`, 'success');
      } else {
        setBioHint(storage.getSavedBiometricHint());
        if (!isAuto && res.error) {
          setLoginError(res.error);
        }
        setShowPasswordForm(true);
      }
    } finally {
      setBioBusy(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const digits = maspInput.replace(/\D/g, '');
    if (!digits || !passwordInput.trim()) {
      setLoginError('Informe seu MASP e sua senha.');
      return;
    }
    setLoginBusy(true);
    try {
      const res = await storage.login(digits, passwordInput, undefined, { fastLessonMode: true });
      if (!res.success || !res.user) {
        setLoginError(res.error || 'MASP ou senha incorretos.');
        return;
      }
      setUser(res.user);
      setPasswordInput('');
      setBioBannerDismissed(false);
    } finally {
      setLoginBusy(false);
    }
  };

  const handleEnrollBiometrics = async () => {
    if (bioEnrollBusy) return;
    setBioEnrollBusy(true);
    try {
      const res = await storage.registerDeviceBiometrics();
      if (!res.success) {
        showTopAlert(res.error || 'Não foi possível ativar a biometria.', 'warning');
        return;
      }
      setBioHint(storage.getSavedBiometricHint());
      setBioBannerDismissed(true);
      showTopAlert('Biometria ativada! Nos próximos acessos basta usar a digital ou rosto.', 'success');
    } finally {
      setBioEnrollBusy(false);
    }
  };

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await storage.refreshLessonPortalFast();
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = () => {
    storage.stopRealtimeSync();
    storage.logout();
    setUser(null);
    setOpenedLessonKey(null);
    setShowPasswordForm(!storage.getSavedBiometricHint());
    autoBioAttemptedRef.current = true;
  };

  // --- Dados leves em memória (atualizados em tempo real pelo syncTick) ---
  void syncTick;
  const allUsers = storage.getAllUsers();
  const cftpCourses = useMemo(
    () => (storage.getAcademyCourses() || []).filter((c) => c.type === 'Formação'),
    [syncTick]
  );
  const lessonPlans = storage.getLessonPlans();
  const turmasCftp = storage.getTurmasCftp();
  const alunosTurmaCftp = storage.getAlunosTurmaCftp();
  const designacoesCftp = storage.getDesignacoesEquipeCftp();
  const equipesCftp = storage.getEquipesProfessoresCftp();
  const remessas = storage.getGestaoCursosRemessas();
  const panes = storage.getGestaoCursosPanes();
  const aulasSessoes = storage.getGestaoCursosAulasSessoes();
  const permutas = storage.getGestaoCursosPermutas();

  // --- Montar todas as aulas vinculadas ao professor logado ---
  const myLessons = useMemo<MobileLessonItem[]>(() => {
    if (!user) return [];
    const uid = String(user.id || '').trim();
    const uNameNorm = normPersonName(user.name);

    const allScheduled: Array<MobileLessonItem & { isMine: boolean }> = [];
    const seen = new Set<string>();

    for (const course of cftpCourses) {
      const rawRows = Array.isArray(course.moduleSchedule) ? course.moduleSchedule : [];
      const sortedRows = rawRows
        .map((r) => ({
          r,
          iso: normalizeIso(r.data),
          slotId: normalizeSlot(r.horario),
          turmaKey: normCftpTurmaKey(r.turma),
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

        const turmaObj = turmasCftp.find(
          (t) => t.cursoId === course.id && normCftpTurmaKey(t.turma) === item.turmaKey
        );
        const turmaLabel = turmaObj?.turma || String(item.r.turma || '').trim();
        const alunosCount =
          alunosTurmaCftp.filter(
            (a) =>
              (turmaObj && a.turmaCftpId === turmaObj.id) ||
              (a.cursoId === course.id && normCftpTurmaKey(a.turma) === item.turmaKey)
          ).length || 30;

        const matchedDesigs = designacoesCftp.filter((d) => {
          if (d.cursoId !== course.id) return false;
          if (normCftpTurmaKey(d.turma) !== item.turmaKey) return false;
          if (String(d.materia || '').trim().toUpperCase() !== item.sigla) return false;
          const p = normalizeIso(d.primeiraAula || '');
          const u = normalizeIso(d.ultimaAula || '');
          if (p && item.iso < p) return false;
          if (u && item.iso > u) return false;
          return true;
        });

        const profs: Array<{ id?: string; nome: string; masp?: string }> = [];
        let isMine = false;
        for (const d of matchedDesigs) {
          const eq = equipesCftp.find((e) => e.id === d.equipeId);
          const slots = [
            { id: eq?.equipe01Id, nome: d.equipe01 || eq?.equipe01 },
            { id: eq?.equipe02Id, nome: d.equipe02 || eq?.equipe02 },
            { id: eq?.equipe03Id, nome: d.equipe03 || eq?.equipe03 },
            { id: eq?.equipe04Id, nome: d.equipe04 || eq?.equipe04 },
            { id: eq?.equipe05Id, nome: d.equipe05 || eq?.equipe05 },
            { id: eq?.equipe06Id, nome: d.equipe06 || eq?.equipe06 }
          ];
          for (const s of slots) {
            const cleanNome = String(s.nome || '').trim();
            if (!cleanNome && !s.id) continue;
            const mu =
              (s.id ? allUsers.find((u) => u.id === s.id) : undefined) ||
              (cleanNome ? allUsers.find((u) => normPersonName(u.name) === normPersonName(cleanNome)) : undefined);
            const resolvedName = mu?.name || cleanNome;
            const resolvedId = mu?.id || s.id;
            if (
              (uid && resolvedId && String(resolvedId).trim() === uid) ||
              (uNameNorm && resolvedName && normPersonName(resolvedName) === uNameNorm)
            ) {
              isMine = true;
            }
            if (resolvedName && !profs.some((p) => normPersonName(p.nome) === normPersonName(resolvedName))) {
              profs.push({ id: resolvedId, nome: resolvedName, masp: mu?.masp });
            }
          }
        }

        // Aplica permutas DEFERIDAS para esta aula específica (sem alterar a equipe)
        const approvedPermutas = permutas.filter((perm) => {
          if (perm.status !== 'DEFERIDA') return false;
          if (perm.aulaChave && perm.aulaChave === dedupKey) return true;
          const sameDate = perm.dataAula === item.iso;
          const sameTurma = normCftpTurmaKey(perm.turmaCodigo) === item.turmaKey;
          const sameNum = Number(perm.numeroAula) === aulaNum;
          const sameSigla = !perm.siglaDisciplina || String(perm.siglaDisciplina).trim().toUpperCase() === item.sigla;
          const sameCurso = !perm.cursoId || perm.cursoId === course.id;
          return sameDate && sameTurma && sameNum && sameSigla && sameCurso;
        });
        for (const perm of approvedPermutas) {
          const solId = String(perm.solicitanteUserId || '').trim();
          const solNorm = normPersonName(perm.solicitanteNome);
          const subId = String(perm.substitutoUserId || '').trim();
          const subUser =
            (subId ? allUsers.find((u) => u.id === subId) : undefined) ||
            allUsers.find((u) => normPersonName(u.name) === normPersonName(perm.substitutoNome));
          const subName = subUser?.name || perm.substitutoNome;
          for (let pi = profs.length - 1; pi >= 0; pi--) {
            const pItem = profs[pi];
            if (
              (solId && pItem.id && String(pItem.id).trim() === solId) ||
              (solNorm && normPersonName(pItem.nome) === solNorm)
            ) {
              profs.splice(pi, 1);
            }
          }
          if (subName && !profs.some((p) => normPersonName(p.nome) === normPersonName(subName))) {
            profs.push({ id: subUser?.id || subId || undefined, nome: subName, masp: subUser?.masp || perm.substitutoMasp || undefined });
          }
        }
        isMine = profs.some(
          (p) =>
            (uid && p.id && String(p.id).trim() === uid) ||
            (uNameNorm && normPersonName(p.nome) === uNameNorm)
        );

        // Vinculação direta por remessa
        const hasRem = remessas.some((rem) => {
          if (rem.status === 'CANCELADA') return false;
          const sameDate = !rem.dataAula || String(rem.dataAula).slice(0, 10) === item.iso;
          if (!sameDate) return false;
          if (normCftpTurmaKey(rem.turmaCodigo) !== item.turmaKey) return false;
          if (Number(rem.numeroAula) !== aulaNum) return false;
          const sameSigla = !rem.siglaDisciplina || String(rem.siglaDisciplina).trim().toUpperCase() === item.sigla;
          if (!sameSigla) return false;
          if (uid && rem.professorUserId === uid) return true;
          if (uNameNorm && normPersonName(rem.professorNome) === uNameNorm) return true;
          const eqJoined = normPersonName(`${rem.professoresConfirmados || ''} ${rem.professoresEquipeNomes || ''}`);
          return Boolean(uNameNorm && eqJoined.includes(uNameNorm));
        });
        if (hasRem) isMine = true;

        // Vinculação direta por sessão aberta
        const hasSess = aulasSessoes.some((sess) => {
          if (sess.dataAula !== item.iso) return false;
          if (normCftpTurmaKey(sess.turmaCodigo) !== item.turmaKey) return false;
          if (Number(sess.numeroAula) !== aulaNum) return false;
          const sameSigla = !sess.siglaDisciplina || String(sess.siglaDisciplina).trim().toUpperCase() === item.sigla;
          if (!sameSigla) return false;
          if (uid && sess.abertaPorUserId === uid) return true;
          return Boolean(uNameNorm && normPersonName(sess.professoresConfirmados || '').includes(uNameNorm));
        });
        if (hasSess) isMine = true;

        const slotMeta = SLOT_DEF[item.slotId];
        const plan: LessonPlan | undefined = resolveLessonPlanForCourseSubject(
          course,
          lessonPlans,
          item.sigla,
          String(item.r.disciplina || '')
        );
        const planLesson = plan?.lessonsData?.find((l) => Number(l.lessonNumber) === aulaNum);
        const examMeta = resolveExamMeta(planLesson, plan?.lessonsData);
        const shotsStudent = Number(planLesson?.shotsPerStudent || 0);
        const shotsProf =
          planLesson?.instructorShots != null
            ? Number(planLesson.instructorShots)
            : shotsStudent > 0
              ? Math.ceil(shotsStudent / 2)
              : 0;
        const munPrev = shotsStudent > 0 ? alunosCount * shotsStudent + Math.max(1, profs.length) * shotsProf : 0;

        allScheduled.push({
          key: dedupKey,
          cursoId: course.id,
          cursoNome: course.name,
          isoDate: item.iso,
          brDate: formatBr(item.iso),
          slotId: item.slotId,
          slotOrder: slotMeta.order,
          horarioInicio: slotMeta.start,
          horarioFim: slotMeta.end,
          startMs: buildLocalMs(item.iso, slotMeta.start),
          endMs: buildLocalMs(item.iso, slotMeta.end),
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
          quantidadeAlunos: alunosCount,
          planoAulaId: plan?.id,
          planoAulaNome: plan?.name,
          professores: profs,
          requisitos: extractLessonMaterialRequirements(planLesson, munPrev),
          isMine
        });
      }
    }

    const mineOnly = allScheduled
      .filter((x) => x.isMine)
      .map((lesson) => {
        const nextCandidate = allScheduled.find(
          (other) =>
            other.key !== lesson.key &&
            other.cursoId === lesson.cursoId &&
            other.isoDate === lesson.isoDate &&
            other.sigla === lesson.sigla &&
            other.slotOrder === lesson.slotOrder + 1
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
  }, [user, cftpCourses, lessonPlans, turmasCftp, alunosTurmaCftp, designacoesCftp, equipesCftp, allUsers, remessas, aulasSessoes, permutas]);

  const getRemessasForLesson = (lesson: MobileLessonItem): GestaoCursosRemessa[] => {
    return remessas.filter((r) => {
      if (r.status === 'CANCELADA') return false;
      const sameTurma = normCftpTurmaKey(r.turmaCodigo) === lesson.turmaKey;
      const sameAulaNum = Number(r.numeroAula) === lesson.aulaNumero;
      const sameDate = !r.dataAula || String(r.dataAula).slice(0, 10) === lesson.isoDate;
      const sameCourse = !r.cursoId || r.cursoId === lesson.cursoId;
      const sameSigla = !r.siglaDisciplina || String(r.siglaDisciplina).trim().toUpperCase() === lesson.sigla;
      return sameTurma && sameAulaNum && sameDate && sameCourse && sameSigla;
    });
  };

  const getSessionForLesson = (lesson: MobileLessonItem): GestaoCursosAulaSessao | null => {
    const exactKey = buildLessonSessionKey(lesson);
    const byKey = aulasSessoes.find((s) => s.aulaChave === exactKey);
    if (byKey) return byKey;
    return (
      aulasSessoes.find((s) => {
        if (s.dataAula !== lesson.isoDate) return false;
        if (normCftpTurmaKey(s.turmaCodigo) !== lesson.turmaKey) return false;
        if (Number(s.numeroAula) !== lesson.aulaNumero) return false;
        const sameCourse = !s.cursoId || s.cursoId === lesson.cursoId;
        const sameSigla = !s.siglaDisciplina || String(s.siglaDisciplina).trim().toUpperCase() === lesson.sigla;
        return sameCourse && sameSigla;
      }) || null
    );
  };

  const getClaimablePreviousRemessas = (lesson: MobileLessonItem): GestaoCursosRemessa[] => {
    const ownRems = getRemessasForLesson(lesson);
    const ownIds = new Set(ownRems.map((r) => r.id));
    const alreadyHasSignedBoxes = ownRems.some(
      (r) =>
        (r.caixas || []).some((c) => !c.devolvida) &&
        r.status !== 'AGUARDANDO_ASSINATURA_PROFESSOR' &&
        r.status !== 'CANCELADA'
    );
    if (alreadyHasSignedBoxes) return [];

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
      if (!(r.caixas || []).some((c) => !c.devolvida)) return false;

      const remDate = r.dataAula ? String(r.dataAula).slice(0, 10) : '';
      const sameDate = !remDate || remDate === lesson.isoDate;
      const sameCourse = !r.cursoId || !lesson.cursoId || r.cursoId === lesson.cursoId;
      const sameSigla = !r.siglaDisciplina || String(r.siglaDisciplina).trim().toUpperCase() === lesson.sigla;
      if (!sameDate || (!sameCourse && !sameSigla)) return false;

      if (r.status === 'AULA_ENCERRADA') return true;
      const remSessKey = `${r.cursoId || lesson.cursoId}|${remDate || lesson.isoDate}|${normCftpTurmaKey(r.turmaCodigo)}|${String(r.siglaDisciplina || lesson.sigla).toUpperCase()}|${r.numeroAula}`;
      if (closedSessionKeys.has(remSessKey)) return true;
      // Regra obrigatória: não permite puxar/repassar material de uma aula anterior que ainda não foi encerrada
      return false;
    });
  };

  const getEarlierOpenSessionForLesson = (lesson: MobileLessonItem): GestaoCursosAulaSessao | null => {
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
          normCftpTurmaKey(s.turmaCodigo) === lesson.turmaKey && Number(s.numeroAula) < lesson.aulaNumero;
        return earlierTime || earlierSameTurma;
      }) || null
    );
  };

  // --- ESCOPO ESTRITO: EXCLUSIVAMENTE AULAS DO DIA (ATUAL EM ANDAMENTO E PRÓXIMA DE HOJE) ---
  const { currentLesson, nextLesson, activeOpenLesson } = useMemo(() => {
    const graceBeforeMs = 15 * 60 * 1000;
    const todayDate = new Date(nowTs);
    const pad = (n: number) => String(n).padStart(2, '0');
    const todayIso = `${todayDate.getFullYear()}-${pad(todayDate.getMonth() + 1)}-${pad(todayDate.getDate())}`;

    // Exclusivamente aulas do dia de hoje vinculadas ao usuário
    const todayLessons = myLessons.filter((l) => l.isoDate === todayIso);

    // Verifica se o usuário já possui alguma aula aberta hoje
    const openToday = todayLessons.find((l) => getSessionForLesson(l)?.status === 'ABERTA') || null;

    // 1. Aula em andamento: prioridade para sessão ABERTA hoje, depois faixa horária atual de hoje
    let current: MobileLessonItem | null = openToday;
    if (!current) {
      current =
        todayLessons.find((l) => {
          const sess = getSessionForLesson(l);
          if (sess?.status === 'ENCERRADA') return false;
          return nowTs >= l.startMs - graceBeforeMs && nowTs <= l.endMs;
        }) || null;
    }

    // 2. Próxima aula prevista de HOJE: primeira aula do dia cronologicamente posterior à atual (ou posterior ao agora)
    let next: MobileLessonItem | null = null;
    if (current) {
      const idx = todayLessons.findIndex((l) => l.key === current!.key);
      for (let i = idx + 1; i < todayLessons.length; i++) {
        const cand = todayLessons[i];
        const sess = getSessionForLesson(cand);
        if (sess?.status === 'ENCERRADA') continue;
        if (cand.endMs < nowTs && sess?.status !== 'ABERTA') continue;
        next = cand;
        break;
      }
    } else {
      next =
        todayLessons.find((l) => {
          const sess = getSessionForLesson(l);
          if (sess?.status === 'ENCERRADA') return false;
          return l.endMs >= nowTs;
        }) || null;
    }

    return { currentLesson: current, nextLesson: next, activeOpenLesson: openToday };
  }, [myLessons, aulasSessoes, nowTs]);

  const visibleLessons = useMemo(() => {
    const list: Array<{ lesson: MobileLessonItem; role: 'ATUAL' | 'PROXIMA' }> = [];
    if (currentLesson) list.push({ lesson: currentLesson, role: 'ATUAL' });
    if (nextLesson && nextLesson.key !== currentLesson?.key) {
      list.push({ lesson: nextLesson, role: 'PROXIMA' });
    }
    return list;
  }, [currentLesson, nextLesson]);

  const openedLesson = useMemo(
    () => myLessons.find((l) => l.key === openedLessonKey) || null,
    [myLessons, openedLessonKey]
  );
  const openedSession = useMemo(
    () => (openedLesson ? getSessionForLesson(openedLesson) : null),
    [openedLesson, aulasSessoes]
  );
  const openedRemessas = useMemo(
    () => (openedLesson ? getRemessasForLesson(openedLesson) : []),
    [openedLesson, remessas]
  );

  // --- Professores Presentes (previstos + substituição por professor da academia vinculado à matéria) ---
  const isLoggedInTeacherName = (teacherName: string): boolean => {
    if (!user) return false;
    return normPersonName(teacherName) === normPersonName(user.name);
  };

  const getPresentTeachersForLesson = (lesson: MobileLessonItem): string[] => {
    const sess = getSessionForLesson(lesson);
    const list: string[] = [];
    const seen = new Set<string>();
    const pushUnique = (name?: string | null) => {
      const clean = String(name || '').trim();
      if (!clean) return;
      const k = normPersonName(clean);
      if (!k || seen.has(k)) return;
      seen.add(k);
      list.push(clean);
    };

    if (sess?.professoresConfirmados && sess.professoresConfirmados.trim()) {
      for (const n of sess.professoresConfirmados.split(',')) {
        pushUnique(n);
      }
    } else if (preOpenTeachersByKey[lesson.key] && preOpenTeachersByKey[lesson.key].length > 0) {
      for (const n of preOpenTeachersByKey[lesson.key]) {
        pushUnique(n);
      }
    } else {
      for (const p of lesson.professores) {
        pushUnique(p.nome);
      }
    }

    // Garante que o usuário logado esteja sempre presente e fixo na lista
    if (user?.name) {
      pushUnique(user.name);
    }
    return list;
  };

  const getEligibleSubjectTeachers = (
    lesson: MobileLessonItem,
    currentNames: string[]
  ): User[] => {
    const targetSubj = normalizeSubjectCode(user?.teacherSubject || lesson.sigla, lesson.disciplina);
    const currentSet = new Set(currentNames.map((n) => normPersonName(n)));
    return allUsers
      .filter((u) => {
        if (!u.isTeacher) return false;
        if (user && (u.id === user.id || normPersonName(u.name) === normPersonName(user.name))) {
          return false;
        }
        if (currentSet.has(normPersonName(u.name))) return false;
        if (targetSubj) {
          const uSubj = normalizeSubjectCode(u.teacherSubject, u.teacherSubject);
          if (uSubj !== targetSubj) return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  };

  const applyPresentTeachersUpdate = async (
    lesson: MobileLessonItem,
    nextList: string[],
    novoProfessorUserId?: string,
    substituidoNome?: string
  ) => {
    if (!user) return;
    // Garante que o usuário logado nunca seja removido ou substituído
    const loggedNorm = normPersonName(user.name);
    if (!nextList.some((n) => normPersonName(n) === loggedNorm)) {
      showTopAlert('O usuário logado não pode ser substituído ou removido.', 'warning');
      return;
    }

    const sess = getSessionForLesson(lesson);
    if (sess && sess.status === 'ABERTA') {
      setSavingTeachers(true);
      try {
        const res = await storage.atualizarProfessoresAulaSessao(
          sess.id,
          nextList,
          novoProfessorUserId,
          {
            substituidoNome,
            professoresPrevistos: lesson.professores.map((p) => p.nome)
          }
        );
        if (!res.success) {
          showTopAlert(res.error || 'Erro ao atualizar professores presentes.', 'error');
          return;
        }
        showTopAlert('Professores presentes atualizados (sem alterar a equipe).', 'success');
      } finally {
        setSavingTeachers(false);
      }
    } else {
      setPreOpenTeachersByKey((prev) => ({ ...prev, [lesson.key]: nextList }));
    }
  };

  const handleSelectReplacementTeacher = async (selectedUser: User) => {
    if (!teacherPickerTarget) return;
    const lesson = myLessons.find((l) => l.key === teacherPickerTarget.lessonKey);
    if (!lesson) {
      setTeacherPickerTarget(null);
      return;
    }

    const currentList = getPresentTeachersForLesson(lesson);
    let nextList: string[];
    let replacedName: string | undefined;
    if (
      teacherPickerTarget.mode === 'replace' &&
      teacherPickerTarget.replaceIndex !== undefined &&
      teacherPickerTarget.replaceIndex >= 0 &&
      teacherPickerTarget.replaceIndex < currentList.length
    ) {
      const targetName = currentList[teacherPickerTarget.replaceIndex];
      if (isLoggedInTeacherName(targetName)) {
        showTopAlert('O usuário logado não pode ser substituído.', 'warning');
        setTeacherPickerTarget(null);
        return;
      }
      replacedName = targetName;
      nextList = currentList.map((n, idx) =>
        idx === teacherPickerTarget.replaceIndex ? selectedUser.name : n
      );
    } else {
      nextList = [...currentList, selectedUser.name];
    }

    setTeacherPickerTarget(null);
    setTeacherPickerSearch('');
    await applyPresentTeachersUpdate(lesson, nextList, selectedUser.id, replacedName);
  };

  const handleRemoveTeacher = async (lesson: MobileLessonItem, teacherName: string) => {
    if (isLoggedInTeacherName(teacherName)) {
      showTopAlert('O usuário logado não pode ser removido.', 'warning');
      return;
    }
    const currentList = getPresentTeachersForLesson(lesson);
    const nextList = currentList.filter((n) => normPersonName(n) !== normPersonName(teacherName));
    await applyPresentTeachersUpdate(lesson, nextList);
  };

  // --- Ações de Recebimento de Material & Abertura da Aula ---
  const handleStartOrEnterLesson = async (lesson: MobileLessonItem) => {
    const existingSess = getSessionForLesson(lesson);
    if (existingSess?.status === 'ABERTA') {
      setOpenedLessonKey(lesson.key);
      setStudentSearch('');
      setStudentFilter('todos');
      return;
    }

    // Regra obrigatória: somente pode abrir uma aula após finalizar a aula atualmente aberta
    if (activeOpenLesson && activeOpenLesson.key !== lesson.key) {
      showTopAlert(
        `Finalize a Aula ${activeOpenLesson.aulaNumero} (Turma ${activeOpenLesson.turmaLabel}) antes de abrir outra aula.`,
        'warning'
      );
      return;
    }

    // Regra obrigatória: a próxima aula só pode ser aberta quando a aula anterior for fechada
    const earlierOpen = getEarlierOpenSessionForLesson(lesson);
    if (earlierOpen) {
      showTopAlert(
        `A aula anterior (Turma ${earlierOpen.turmaCodigo} · Aula ${earlierOpen.numeroAula}) ainda está aberta. A próxima aula só poderá ser iniciada após o encerramento da aula anterior.`,
        'warning'
      );
      return;
    }

    const lessonRems = getRemessasForLesson(lesson);
    const pendingRems = lessonRems.filter((r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR');
    const receivedRems = lessonRems.filter((r) => r.status === 'EM_AULA' || r.status === 'AULA_INICIADA');
    const claimableRems = getClaimablePreviousRemessas(lesson);

    if (pendingRems.length > 0 || claimableRems.length > 0) {
      setSelectedClaimIds(claimableRems.map((r) => r.id));
      setReceiptPassword('');
      setReceiptLessonKey(lesson.key);
      return;
    }

    if (receivedRems.length === 0) {
      await storage.refreshLessonPortalFast();
      showTopAlert(
        'A aula só pode ser iniciada após o recebimento (recibo eletrônico) do material, arma e munição destinado à aula.',
        'warning'
      );
      return;
    }

    const reqCheck = evaluateRemessasForLessonRequirements(receivedRems, lesson.requisitos);
    if (!reqCheck.ok) {
      await storage.refreshLessonPortalFast();
      showTopAlert(
        `Requisitos obrigatórios não atendidos para iniciar a aula: ${reqCheck.missing.join(' | ')}.`,
        'warning'
      );
      return;
    }

    await openSessionDirect(lesson, receivedRems);
  };

  const openSessionDirect = async (lesson: MobileLessonItem, lessonRems: GestaoCursosRemessa[]) => {
    if (!user) return;
    if (activeOpenLesson && activeOpenLesson.key !== lesson.key) {
      showTopAlert(
        `Finalize a Aula ${activeOpenLesson.aulaNumero} (Turma ${activeOpenLesson.turmaLabel}) antes de abrir outra aula.`,
        'warning'
      );
      return;
    }
    const earlierOpen = getEarlierOpenSessionForLesson(lesson);
    if (earlierOpen) {
      showTopAlert(
        `A aula anterior (Turma ${earlierOpen.turmaCodigo} · Aula ${earlierOpen.numeroAula}) ainda está aberta. Encerre-a antes de iniciar esta aula.`,
        'warning'
      );
      return;
    }
    setOpeningLessonBusy(true);
    try {
      const presentList = getPresentTeachersForLesson(lesson);
      const profNames = presentList.length > 0 ? presentList.join(', ') : user.name;
      const sessRes = await storage.abrirAulaSessao({
        aulaChave: buildLessonSessionKey(lesson),
        cursoId: lesson.cursoId,
        cursoNome: lesson.cursoNome,
        turmaId: lesson.turmaId,
        turmaCodigo: lesson.turmaLabel,
        siglaDisciplina: lesson.sigla,
        numeroAula: lesson.aulaNumero,
        dataAula: lesson.isoDate,
        slotId: lesson.slotId,
        horarioInicio: lesson.horarioInicio,
        horarioFim: lesson.horarioFim,
        salaAula: lesson.sala,
        avaliacaoTipo: lesson.avaliacaoTipo,
        notaMaxima: lesson.notaMaximaProva,
        notaMinima: lesson.notaMinimaAprovacao,
        provaTirosConfig: lesson.provaTirosConfig,
        descricaoMapa: lesson.descricaoMapa,
        tituloMapa: lesson.tituloAula,
        professoresConfirmados: profNames,
        professoresPrevistos: lesson.professores.map((p) => p.nome),
        requisitosPrevistos: {
          requiresWeapon: lesson.requisitos.requiresWeapon,
          weaponSummaryLabel: lesson.requisitos.weaponSummaryLabel,
          requiresAdditionalMagazines: lesson.requisitos.requiresAdditionalMagazines,
          requiredMagazinesCount: lesson.requisitos.requiredMagazinesCount,
          requiresAmmo: lesson.requisitos.requiresAmmo,
          municaoPrevista: lesson.requisitos.municaoPrevista
        }
      });

      if (!sessRes.success) {
        if (sessRes.code === 'MATERIAL_PENDENTE_RECEBIMENTO') {
          await storage.refreshLessonPortalFast();
          setReceiptPassword('');
          setReceiptLessonKey(lesson.key);
        }
        showTopAlert(sessRes.error || 'Não foi possível abrir a aula.', 'warning');
        return;
      }

      if (lessonRems[0]) {
        await storage.iniciarAulaRemessa(lessonRems[0].id, {
          professoresConfirmados: profNames,
          siblingRemessaIds: lessonRems.slice(1).map((r) => r.id)
        });
      }

      setOpenedLessonKey(lesson.key);
      setStudentSearch('');
      setStudentFilter('todos');
      showTopAlert(`Aula aberta — Turma ${lesson.turmaLabel}.`, 'success');
    } finally {
      setOpeningLessonBusy(false);
    }
  };

  const receiptLesson = useMemo(
    () => myLessons.find((l) => l.key === receiptLessonKey) || null,
    [myLessons, receiptLessonKey]
  );

  const handleConfirmReceiptAndOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptLesson || !user) return;

    const earlierOpen = getEarlierOpenSessionForLesson(receiptLesson);
    if (earlierOpen) {
      showTopAlert(
        `A aula anterior (Turma ${earlierOpen.turmaCodigo} · Aula ${earlierOpen.numeroAula}) ainda está aberta. Encerre-a antes de iniciar esta aula.`,
        'warning'
      );
      return;
    }

    const lessonRems = getRemessasForLesson(receiptLesson);
    const pendingRems = lessonRems.filter((r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR');
    const receivedRems = lessonRems.filter((r) => r.status === 'EM_AULA' || r.status === 'AULA_INICIADA');
    const claimableRems = getClaimablePreviousRemessas(receiptLesson).filter((r) =>
      selectedClaimIds.includes(r.id)
    );

    if (pendingRems.length === 0 && claimableRems.length === 0) {
      setReceiptLessonKey(null);
      await openSessionDirect(receiptLesson, lessonRems);
      return;
    }

    const combinedCheck = evaluateRemessasForLessonRequirements(
      [...receivedRems, ...pendingRems, ...claimableRems],
      receiptLesson.requisitos
    );
    if (!combinedCheck.ok) {
      showTopAlert(
        `A aula não pode ser aberta sem receber todos os itens previstos: ${combinedCheck.missing.join(' | ')}.`,
        'warning'
      );
      return;
    }

    if (!receiptPassword.trim()) {
      showTopAlert('Digite sua senha para assinar o recibo eletrônico.', 'warning');
      return;
    }

    setOpeningLessonBusy(true);
    try {
      const presentList = getPresentTeachersForLesson(receiptLesson);
      const profNames = presentList.length > 0 ? presentList.join(', ') : user.name;

      const signRes = await storage.assumirMaterialEIniciarAula({
        password: receiptPassword,
        pendingRemessaIds: pendingRems.map((r) => r.id),
        claimFromRemessaIds: claimableRems.map((r) => r.id),
        aulaInfo: {
          tipoCurso: 'Formação',
          cursoId: receiptLesson.cursoId,
          cursoNome: receiptLesson.cursoNome,
          turmaId: receiptLesson.turmaId,
          turmaCodigo: receiptLesson.turmaLabel,
          siglaDisciplina: receiptLesson.sigla,
          numeroAula: receiptLesson.aulaNumero,
          tituloAula: receiptLesson.tituloAula,
          classificacaoAula: receiptLesson.classificacaoAula,
          dataAula: receiptLesson.isoDate,
          horarioInicio: receiptLesson.horarioInicio,
          horarioFim: receiptLesson.horarioFim,
          salaAula: receiptLesson.sala,
          professoresEquipeNomes: profNames,
          quantidadeAlunos: receiptLesson.quantidadeAlunos,
          planoAulaId: receiptLesson.planoAulaId,
          planoAulaNome: receiptLesson.planoAulaNome
        }
      });

      if (!signRes.success) {
        showTopAlert(signRes.error || 'Erro ao assinar recebimento.', 'error');
        return;
      }

      const sessRes = await storage.abrirAulaSessao({
        aulaChave: buildLessonSessionKey(receiptLesson),
        cursoId: receiptLesson.cursoId,
        cursoNome: receiptLesson.cursoNome,
        turmaId: receiptLesson.turmaId,
        turmaCodigo: receiptLesson.turmaLabel,
        siglaDisciplina: receiptLesson.sigla,
        numeroAula: receiptLesson.aulaNumero,
        dataAula: receiptLesson.isoDate,
        slotId: receiptLesson.slotId,
        horarioInicio: receiptLesson.horarioInicio,
        horarioFim: receiptLesson.horarioFim,
        salaAula: receiptLesson.sala,
        avaliacaoTipo: receiptLesson.avaliacaoTipo,
        notaMaxima: receiptLesson.notaMaximaProva,
        notaMinima: receiptLesson.notaMinimaAprovacao,
        provaTirosConfig: receiptLesson.provaTirosConfig,
        descricaoMapa: receiptLesson.descricaoMapa,
        tituloMapa: receiptLesson.tituloAula,
        professoresConfirmados: profNames,
        professoresPrevistos: receiptLesson.professores.map((p) => p.nome),
        requisitosPrevistos: {
          requiresWeapon: receiptLesson.requisitos.requiresWeapon,
          weaponSummaryLabel: receiptLesson.requisitos.weaponSummaryLabel,
          requiresAdditionalMagazines: receiptLesson.requisitos.requiresAdditionalMagazines,
          requiredMagazinesCount: receiptLesson.requisitos.requiredMagazinesCount,
          requiresAmmo: receiptLesson.requisitos.requiresAmmo,
          municaoPrevista: receiptLesson.requisitos.municaoPrevista
        }
      });

      if (!sessRes.success) {
        showTopAlert(sessRes.error || 'Material recebido, mas houve erro ao abrir a aula.', 'error');
        return;
      }

      setReceiptLessonKey(null);
      setReceiptPassword('');
      setOpenedLessonKey(receiptLesson.key);
      setStudentSearch('');
      setStudentFilter('todos');
      showTopAlert('Recibo eletrônico assinado e aula aberta!', 'success');
    } finally {
      setOpeningLessonBusy(false);
    }
  };

  // --- Frequência, Comentários e Pontuação em Tempo Real ---
  const handleSetPresence = async (aluno: GestaoCursosAulaAlunoRegistro, targetPresente: boolean) => {
    if (!openedSession || openedSession.status !== 'ABERTA' || !user) return;
    if (aluno.presente === targetPresente && aluno.presencaPorUserId) return;
    if (aluno.presencaPorUserId && aluno.presencaPorUserId !== user.id) {
      showTopAlert(`Já lançado por ${shortName(aluno.presencaPorNome || 'outro professor')}.`, 'warning');
      return;
    }
    setSavingAlunoIds((p) => ({ ...p, [aluno.alunoId]: true }));
    try {
      const res = await storage.atualizarAlunosAulaSessao(openedSession.id, [
        {
          alunoId: aluno.alunoId,
          expectedVersao: aluno.versao,
          presente: targetPresente,
          justificativaFalta: targetPresente ? null : aluno.justificativaFalta ?? null
        }
      ]);
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao atualizar frequência.', res.conflict ? 'warning' : 'error');
      }
    } finally {
      setSavingAlunoIds((p) => ({ ...p, [aluno.alunoId]: false }));
    }
  };

  const handleSaveComment = async (aluno: GestaoCursosAulaAlunoRegistro) => {
    if (!openedSession || openedSession.status !== 'ABERTA') return;
    const text = (commentDrafts[aluno.alunoId] ?? aluno.observacao ?? '').trim();
    if (text === (aluno.observacao || '').trim()) {
      setExpandedCommentId(null);
      return;
    }
    setSavingAlunoIds((p) => ({ ...p, [aluno.alunoId]: true }));
    try {
      const res = await storage.atualizarAlunosAulaSessao(openedSession.id, [
        {
          alunoId: aluno.alunoId,
          expectedVersao: aluno.versao,
          observacao: text || null
        }
      ]);
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao salvar comentário.', res.conflict ? 'warning' : 'error');
        return;
      }
      setExpandedCommentId(null);
      showTopAlert('Comentário salvo.', 'success');
    } finally {
      setSavingAlunoIds((p) => ({ ...p, [aluno.alunoId]: false }));
    }
  };

  const effectiveShotsConfig = useMemo<LessonExamShotSpec[] | null>(() => {
    if (openedSession?.provaTirosConfig && openedSession.provaTirosConfig.length > 0) {
      return openedSession.provaTirosConfig;
    }
    if (openedLesson?.provaTirosConfig && openedLesson.provaTirosConfig.length > 0) {
      return openedLesson.provaTirosConfig;
    }
    return null;
  }, [openedSession, openedLesson]);

  const openGradingSheet = (aluno: GestaoCursosAulaAlunoRegistro) => {
    if (!user) return;
    if (aluno.notaPorUserId && aluno.notaPorUserId !== user.id) {
      showTopAlert(`Nota já lançada por ${shortName(aluno.notaPorNome || 'outro professor')}.`, 'warning');
      return;
    }
    if (effectiveShotsConfig && effectiveShotsConfig.length > 0) {
      const existingByShot = new Map<number, GestaoCursosAlunoTiroResultado>();
      for (const t of aluno.tirosLancados || []) {
        existingByShot.set(Number(t.numeroTiro), t);
      }
      // Fator tempo SEMPRE começa como aprovado (dentro do previsto: spec.tempoRegra), podendo o professor alterar
      setShotDrafts(
        effectiveShotsConfig.map((spec) => {
          const saved = existingByShot.get(spec.numeroTiro);
          return {
            numeroTiro: spec.numeroTiro,
            notaInformada:
              saved && Number.isFinite(Number(saved.notaInformada)) ? String(saved.notaInformada) : '',
            tempoStatus:
              saved && (saved.tempoStatus === 'ABAIXO' || saved.tempoStatus === 'ACIMA')
                ? saved.tempoStatus
                : spec.tempoRegra
          };
        })
      );
    } else {
      setSimpleScoreDraft(
        aluno.notaProva !== null && aluno.notaProva !== undefined ? String(aluno.notaProva) : ''
      );
    }
    setGradingObsDraft((commentDrafts[aluno.alunoId] ?? aluno.observacao ?? '').trim());
    setGradingAlunoId(aluno.alunoId);
  };

  const gradingAluno = useMemo(
    () => (openedSession?.alunos || []).find((a) => a.alunoId === gradingAlunoId) || null,
    [openedSession, gradingAlunoId]
  );

  const handleSaveGradeSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openedSession || openedSession.status !== 'ABERTA' || !gradingAluno) return;

    setSavingGrade(true);
    try {
      if (effectiveShotsConfig && effectiveShotsConfig.length > 0) {
        const payloadShots: Array<{
          numeroTiro: number;
          notaInformada: number;
          tempoStatus: LessonExamTimeRule;
        }> = [];

        for (let i = 0; i < effectiveShotsConfig.length; i++) {
          const spec = effectiveShotsConfig[i];
          const draft = shotDrafts[i];
          if (!draft || draft.notaInformada.trim() === '') {
            showTopAlert(`Informe a pontuação do ${spec.numeroTiro}º tiro.`, 'warning');
            return;
          }
          const val = Number(draft.notaInformada.replace(',', '.'));
          if (!Number.isFinite(val) || val < spec.notaMinima || val > spec.notaMaxima) {
            showTopAlert(
              `${spec.numeroTiro}º tiro deve ficar entre ${spec.notaMinima} e ${spec.notaMaxima}.`,
              'warning'
            );
            return;
          }
          payloadShots.push({
            numeroTiro: spec.numeroTiro,
            notaInformada: Math.round(val * 100) / 100,
            tempoStatus: draft.tempoStatus
          });
        }

        const res = await storage.atualizarAlunosAulaSessao(openedSession.id, [
          {
            alunoId: gradingAluno.alunoId,
            expectedVersao: gradingAluno.versao,
            presente: true,
            justificativaFalta: null,
            tirosLancados: payloadShots,
            observacao: gradingObsDraft.trim() || null
          }
        ]);
        if (!res.success) {
          showTopAlert(res.error || 'Erro ao lançar pontuação.', res.conflict ? 'warning' : 'error');
          return;
        }
        showTopAlert(`Pontuação salva para ${shortName(gradingAluno.alunoNome)}.`, 'success');
        setGradingAlunoId(null);
      } else {
        const trimmed = simpleScoreDraft.trim();
        let parsed: number | null = null;
        if (trimmed !== '') {
          const n = Number(trimmed.replace(',', '.'));
          const maxAllowed = openedSession.notaMaxima ?? openedLesson?.notaMaximaProva ?? 1000;
          if (!Number.isFinite(n) || n < 0 || n > maxAllowed) {
            showTopAlert(`Pontuação deve ficar entre 0 e ${maxAllowed}.`, 'warning');
            return;
          }
          parsed = Math.round(n * 100) / 100;
        }
        const res = await storage.atualizarAlunosAulaSessao(openedSession.id, [
          {
            alunoId: gradingAluno.alunoId,
            expectedVersao: gradingAluno.versao,
            notaProva: parsed,
            ...(parsed !== null ? { presente: true, justificativaFalta: null } : {}),
            observacao: gradingObsDraft.trim() || null
          }
        ]);
        if (!res.success) {
          showTopAlert(res.error || 'Erro ao salvar pontuação.', res.conflict ? 'warning' : 'error');
          return;
        }
        showTopAlert(`Pontuação salva para ${shortName(gradingAluno.alunoNome)}.`, 'success');
        setGradingAlunoId(null);
      }
    } finally {
      setSavingGrade(false);
    }
  };

  // --- Armas ativas na aula, Registro de PANE e Encerramento da Aula ---
  const activeWeaponRemessa = useMemo(
    () =>
      openedRemessas.find(
        (r) =>
          r.tipoRecibo !== 'PANE_MANUTENCAO' &&
          ((r.caixas && r.caixas.length > 0) || r.tipoRecibo === 'ARMAS_MATERIAIS' || r.tipoRecibo === 'COMPLETO')
      ) ||
      openedRemessas.find((r) => r.tipoRecibo !== 'PANE_MANUTENCAO') ||
      null,
    [openedRemessas]
  );

  // Inclui munições da aula atual + sobras repassadas de aulas anteriores ainda sob custódia do professor no dia
  const activeAmmoRemessas = useMemo(() => {
    const base = openedRemessas.filter(
      (r) => r.tipoRecibo !== 'PANE_MANUTENCAO' && (r.municoes || []).length > 0
    );
    const seenIds = new Set(base.map((r) => r.id));
    if (openedLesson && user) {
      for (const r of remessas) {
        if (seenIds.has(r.id)) continue;
        if (r.tipoRecibo !== 'SOBRA_MUNICOES') continue;
        if (!['EM_AULA', 'AULA_INICIADA'].includes(r.status)) continue;
        if ((r.municoes || []).length === 0) continue;
        const sameDate = !r.dataAula || String(r.dataAula).slice(0, 10) === openedLesson.isoDate;
        const sameProf =
          r.professorUserId === user.id ||
          normPersonName(r.professorNome) === normPersonName(user.name);
        if (sameDate && sameProf) {
          seenIds.add(r.id);
          base.push(r);
        }
      }
    }
    return base;
  }, [openedRemessas, remessas, openedLesson, user]);

  const activeWeaponsInOpenedLesson = useMemo(() => {
    const list: Array<{
      weaponKey: string;
      remessaId: string;
      caixaId: string;
      caixaNome: string;
      weaponId: string;
      serialNumber: string;
      label: string;
    }> = [];
    for (const r of openedRemessas) {
      if (r.tipoRecibo === 'PANE_MANUTENCAO' || r.status === 'CANCELADA') continue;
      for (const cx of r.caixas || []) {
        if (cx.devolvida) continue;
        for (const it of cx.itensSnapshot || []) {
          if (it.tipoItem !== 'ARMA' || it.retiradaPane || !it.weaponId) continue;
          const sn = String(it.weaponSerialNumber || it.weaponId);
          const lbl = [it.weaponType, it.weaponModel, it.weaponCaliber].filter(Boolean).join(' ').trim() || 'Armamento';
          list.push({
            weaponKey: `${r.id}|${cx.caixaId}|${it.weaponId}`,
            remessaId: r.id,
            caixaId: cx.caixaId,
            caixaNome: cx.caixaNome,
            weaponId: it.weaponId,
            serialNumber: sn,
            label: `${lbl} — S/N ${sn} (${cx.caixaNome})`
          });
        }
      }
    }
    return list;
  }, [openedRemessas]);

  const panesInOpenedLesson = useMemo(() => {
    const remIds = new Set(openedRemessas.map((r) => r.id));
    return panes.filter((p) => remIds.has(p.remessaId));
  }, [panes, openedRemessas]);

  const isUltimaAulaDoDia = Boolean(openedLesson && !openedLesson.nextLesson);

  const openPaneBottomSheet = () => {
    if (activeWeaponsInOpenedLesson.length === 0) {
      showTopAlert('Nenhuma arma ativa encontrada nas caixas desta aula.', 'warning');
      return;
    }
    setPaneSelectedWeaponKey(activeWeaponsInOpenedLesson[0].weaponKey);
    setPaneDefeitoTipo('Ejeção');
    setPaneDefeitoDesc('');
    setPaneTirosAprox('');
    setShowPaneSheet(true);
  };

  const handleRegistrarPaneDuranteAula = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = activeWeaponsInOpenedLesson.find((w) => w.weaponKey === paneSelectedWeaponKey);
    if (!target) {
      showTopAlert('Selecione a arma pelo número de série.', 'warning');
      return;
    }
    const trimmedTiros = paneTirosAprox.trim();
    const parsedTiros = Number(trimmedTiros);
    if (!trimmedTiros || !Number.isFinite(parsedTiros) || parsedTiros < 0) {
      showTopAlert('Informe a quantidade de tiros aproximados antes da pane.', 'warning');
      return;
    }
    setSavingPane(true);
    try {
      const res = await storage.registrarPaneArmaRemessa(target.remessaId, {
        numeroSerie: target.serialNumber,
        defeitoTipo: paneDefeitoTipo,
        defeitoDescricao: paneDefeitoDesc.trim() || undefined,
        tirosNaAula: Math.trunc(parsedTiros)
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao registrar pane da arma.', 'error');
        return;
      }
      setShowPaneSheet(false);
      showTopAlert(
        `PANE registrada para S/N ${target.serialNumber} (${Math.trunc(parsedTiros)} tiros aprox.). Arma separada da caixa para manutenção; recibo separado ao MEAF será gerado ao encerrar a aula.`,
        'success'
      );
    } finally {
      setSavingPane(false);
    }
  };

  const handleAddClosePaneDraft = () => {
    const target = activeWeaponsInOpenedLesson.find((w) => w.weaponKey === closePaneWeaponKey);
    if (!target) {
      showTopAlert('Selecione a arma pelo número de série.', 'warning');
      return;
    }
    if (closePanesDraft.some((p) => p.weaponKey === target.weaponKey)) {
      showTopAlert('Esta arma já foi adicionada à lista de PANE no encerramento.', 'warning');
      return;
    }
    const trimmedTiros = closePaneTiros.trim();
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
        serialNumber: target.serialNumber,
        weaponLabel: target.label,
        defeitoTipo: closePaneDefeito,
        defeitoDescricao: closePaneDesc.trim(),
        tirosNaAula: Math.trunc(parsedTiros)
      }
    ]);
    setClosePaneWeaponKey('');
    setClosePaneDesc('');
    setClosePaneTiros('');
  };

  const openReturnBottomSheet = () => {
    if (!openedLesson) return;
    const hasBoxes = openedRemessas.some(
      (r) => r.tipoRecibo !== 'PANE_MANUTENCAO' && (r.caixas || []).some((c) => !c.devolvida)
    );
    const isLast = !openedLesson.nextLesson;
    const nextProfId = openedLesson.nextLesson?.professores.find((p) => p.id)?.id || '';

    setReturnDestinoArmas(hasBoxes ? (isLast ? 'SETOR_MEAF' : 'PROXIMO_PROFESSOR') : 'NENHUM');
    setReturnLocalArmas('COFRE_ESTANDE');
    setReturnNextProfId(isLast ? '' : nextProfId);

    const faltososCount = (openedSession?.alunos || []).filter((a) => !a.presente).length;
    const initSobras: Record<string, number> = {};
    const initDestByRm: Record<string, 'SETOR_MEAF' | 'PROXIMO_PROFESSOR'> = {};
    let totalSug = 0;
    for (const r of activeAmmoRemessas) {
      for (const m of r.municoes || []) {
        const sug =
          r.tipoRecibo === 'SOBRA_MUNICOES'
            ? Math.max(0, Math.trunc(Number(m.quantidadeEnviada || 0)))
            : computeSuggestedAmmoReturn(m, openedLesson, faltososCount);
        initSobras[m.id] = sug;
        initDestByRm[m.id] = isLast ? 'SETOR_MEAF' : 'PROXIMO_PROFESSOR';
        totalSug += sug;
      }
    }
    setReturnSobraByRmId(initSobras);
    setReturnDestinoByRmId(initDestByRm);
    setReturnNextProfSobraId(isLast ? '' : nextProfId);
    setClosePanesDraft([]);
    setClosePaneWeaponKey('');
    setClosePaneDefeito('Ejeção');
    setClosePaneDesc('');
    setClosePaneTiros('');
    setReturnPassword('');
    setReturnObs('');
    setShowReturnSheet(true);
  };

  const totalReturnSobra = useMemo(
    () =>
      (Object.values(returnSobraByRmId) as number[]).reduce(
        (acc, v) => acc + Math.max(0, Math.trunc(Number(v || 0))),
        0
      ),
    [returnSobraByRmId]
  );

  const anyAmmoLotToNextProf = useMemo(() => {
    if (isUltimaAulaDoDia) return false;
    return activeAmmoRemessas.some((r) =>
      (r.municoes || []).some((m) => {
        const qtd = Math.max(0, Math.trunc(Number(returnSobraByRmId[m.id] || 0)));
        return qtd > 0 && (returnDestinoByRmId[m.id] || 'SETOR_MEAF') === 'PROXIMO_PROFESSOR';
      })
    );
  }, [activeAmmoRemessas, returnSobraByRmId, returnDestinoByRmId, isUltimaAulaDoDia]);

  const handleConfirmReturnAndClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openedLesson) return;

    const primaryRem = activeWeaponRemessa || activeAmmoRemessas[0] || openedRemessas[0];
    setClosingBusy(true);
    try {
      if (primaryRem) {
        if (!returnPassword.trim()) {
          showTopAlert('Digite sua senha para assinar a guia/recibo de encerramento.', 'warning');
          return;
        }
        const hasBoxes = openedRemessas.some(
          (r) => r.tipoRecibo !== 'PANE_MANUTENCAO' && (r.caixas || []).some((c) => !c.devolvida)
        );
        const effDestinoArmas = isUltimaAulaDoDia
          ? hasBoxes
            ? 'SETOR_MEAF'
            : 'NENHUM'
          : hasBoxes
            ? returnDestinoArmas
            : 'NENHUM';

        if (hasBoxes && effDestinoArmas !== 'SETOR_MEAF' && effDestinoArmas !== 'PROXIMO_PROFESSOR') {
          showTopAlert('Escolha se o material/armamento será devolvido ao Setor MEAF ou transferido para outro professor.', 'warning');
          return;
        }
        if (hasBoxes && effDestinoArmas === 'PROXIMO_PROFESSOR' && !returnNextProfId) {
          showTopAlert('Selecione o professor que irá receber o material e armamento.', 'warning');
          return;
        }

        const sobrasPayload: Array<{
          remessaMunicaoId: string;
          quantidadeUtilizada: number;
          quantidadeSobra: number;
          destino?: 'PROXIMO_PROFESSOR' | 'SETOR_MEAF';
          proximoProfessorId?: string;
        }> = [];
        let hasAnyNextProfSobra = false;
        let hasAnyMeafSobra = false;
        for (const r of activeAmmoRemessas) {
          for (const m of r.municoes || []) {
            const sobra = Math.min(
              Number(m.quantidadeEnviada || 0),
              Math.max(0, Math.trunc(Number(returnSobraByRmId[m.id] || 0)))
            );
            const lotDest: 'SETOR_MEAF' | 'PROXIMO_PROFESSOR' = isUltimaAulaDoDia
              ? 'SETOR_MEAF'
              : returnDestinoByRmId[m.id] || 'SETOR_MEAF';
            if (sobra > 0) {
              if (lotDest === 'PROXIMO_PROFESSOR') hasAnyNextProfSobra = true;
              else hasAnyMeafSobra = true;
            }
            sobrasPayload.push({
              remessaMunicaoId: m.id,
              quantidadeUtilizada: Math.max(0, Number(m.quantidadeEnviada || 0) - sobra),
              quantidadeSobra: sobra,
              ...(sobra > 0
                ? {
                    destino: lotDest,
                    proximoProfessorId: lotDest === 'PROXIMO_PROFESSOR' ? returnNextProfSobraId || undefined : undefined
                  }
                : {})
            });
          }
        }

        if (hasAnyNextProfSobra && !returnNextProfSobraId) {
          showTopAlert('Selecione o professor que receberá a sobra de munição repassada.', 'warning');
          return;
        }

        const effDestinoSobra: 'PROXIMO_PROFESSOR' | 'SETOR_MEAF' | 'SEM_SOBRA' =
          totalReturnSobra <= 0
            ? 'SEM_SOBRA'
            : hasAnyNextProfSobra && !hasAnyMeafSobra
              ? 'PROXIMO_PROFESSOR'
              : 'SETOR_MEAF';

        const res = await storage.fecharAulaRemessa(primaryRem.id, {
          professorPassword: returnPassword,
          tirosNaAulaPorArma: Math.max(0, Math.trunc(Number(openedLesson.tirosPorAluno || 0))),
          isUltimaAulaDoDia,
          weaponRemessaId: activeWeaponRemessa?.id,
          ammoRemessaIds: activeAmmoRemessas.map((r) => r.id),
          destinoArmas: effDestinoArmas,
          localEntregaArmas: returnLocalArmas,
          proximoProfessorArmasId: effDestinoArmas === 'PROXIMO_PROFESSOR' ? returnNextProfId || undefined : undefined,
          proximaAulaInfo:
            !isUltimaAulaDoDia && openedLesson.nextLesson
              ? {
                  numeroAula: openedLesson.nextLesson.aulaNumero,
                  tituloAula: openedLesson.nextLesson.tituloAula,
                  dataAula: openedLesson.isoDate,
                  horarioInicio: openedLesson.nextLesson.horarioInicio,
                  horarioFim: openedLesson.nextLesson.horarioFim,
                  salaAula: openedLesson.nextLesson.sala,
                  turmaCodigo: openedLesson.nextLesson.turmaLabel,
                  professoresEquipeNomes: openedLesson.nextLesson.professores.map((p) => p.nome).join(', ')
                }
              : undefined,
          sobrasMunicoes: sobrasPayload,
          destinoSobra: effDestinoSobra,
          proximoProfessorSobraId: hasAnyNextProfSobra ? returnNextProfSobraId || undefined : undefined,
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
          observacoesDevolucao: returnObs.trim() || undefined
        });

        if (!res.success) {
          showTopAlert(res.error || 'Erro ao gerar guia e encerrar aula.', 'error');
          return;
        }

        if (openedSession && openedSession.status === 'ABERTA') {
          const closeSessRes = await storage.encerrarAulaSessao(openedSession.id);
          if (!closeSessRes.success) {
            await storage.refreshLessonPortalFast();
            showTopAlert(
              closeSessRes.error || 'Ainda há material ou pane pendente de guia/recibo antes de encerrar a aula.',
              'warning'
            );
            return;
          }
        }

        const updatedRems = storage.getGestaoCursosRemessas();
        const generated = updatedRems.filter((r) => (res.generatedRemessaIds || []).includes(r.id));
        const fallback = updatedRems.find((r) => r.id === primaryRem.id);
        setShowReturnSheet(false);
        setOpenedLessonKey(null);
        showTopAlert(
          res.paneRemessaId
            ? 'Aula encerrada! Guia de devolução e recibo separado de PANE destinado ao Setor MEAF gerados.'
            : 'Guia registrada com lastro completo e aula encerrada!',
          'success'
        );
        if (generated.length > 0) {
          setReceiptViewRemessas(generated);
        } else if (fallback) {
          setReceiptViewRemessas([fallback]);
        }
      } else if (openedSession) {
        const res = await storage.encerrarAulaSessao(openedSession.id);
        if (!res.success) {
          await storage.refreshLessonPortalFast();
          showTopAlert(res.error || 'A aula só pode ser encerrada após a devolução do material.', 'error');
          return;
        }
        setShowReturnSheet(false);
        setOpenedLessonKey(null);
        showTopAlert('Aula encerrada com sucesso!', 'success');
      }
    } finally {
      setClosingBusy(false);
    }
  };

  // --- Filtro de alunos na sala aberta ---
  const filteredAlunos = useMemo(() => {
    const list = openedSession?.alunos || [];
    const q = studentSearch
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    return list.filter((a) => {
      if (studentFilter === 'presentes' && !a.presente) return false;
      if (studentFilter === 'faltas' && a.presente) return false;
      if (studentFilter === 'sem_nota' && a.notaProva !== null && a.notaProva !== undefined) return false;
      if (!q) return true;
      const nameNorm = String(a.alunoNome || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      return nameNorm.includes(q) || String(a.alunoMasp || '').includes(q);
    });
  }, [openedSession, studentSearch, studentFilter]);

  const stats = useMemo(() => {
    const list = openedSession?.alunos || [];
    const total = list.length;
    const presentes = list.filter((a) => a.presente).length;
    const faltas = total - presentes;
    const comNota = list.filter((a) => a.notaProva !== null && a.notaProva !== undefined).length;
    return { total, presentes, faltas, comNota };
  }, [openedSession]);

  const isCurrentUserBiometricEnrolled = Boolean(
    user && bioHint && bioHint.masp.replace(/\D/g, '') === String(user.masp || '').replace(/\D/g, '')
  );

  // =========================================================================
  // TELA 1: LOGIN (MASP/SENHA + BIOMETRIA DO CELULAR)
  // =========================================================================
  if (!user) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex flex-col justify-center px-5 py-8 pb-[calc(2rem+env(safe-area-inset-bottom))] font-sans">
        <div className="w-full max-w-sm mx-auto space-y-7">
          <div className="text-center space-y-3">
            <img
              src={DEFAULT_SYSTEM_LOGO}
              alt="Polícia Civil de Minas Gerais"
              className="w-16 h-16 mx-auto object-contain"
            />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-100">Acesso às Aulas</h1>
              <p className="text-sm text-slate-400 mt-0.5">Polícia Civil · Gestão de Aulas</p>
            </div>
          </div>

          {bioSupported && bioHint && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="text-center space-y-1">
                <p className="text-sm font-semibold text-slate-100">{shortName(bioHint.userName)}</p>
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  MASP {formatMasp(bioHint.masp)}
                </p>
              </div>
              <button
                type="button"
                disabled={bioBusy}
                onClick={() => void handleBiometricLogin(false)}
                className="w-full min-h-[52px] rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 font-bold text-base flex items-center justify-center gap-2.5 transition disabled:opacity-60"
              >
                {bioBusy ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Fingerprint className="w-5 h-5" />
                )}
                <span>{bioBusy ? 'Verificando biometria...' : 'Entrar com Biometria'}</span>
              </button>

              {!showPasswordForm && (
                <button
                  type="button"
                  onClick={() => setShowPasswordForm(true)}
                  className="w-full min-h-[44px] text-sm text-slate-400 hover:text-slate-200 transition"
                >
                  Entrar com MASP e senha
                </button>
              )}
            </div>
          )}

          {(!bioHint || !bioSupported || showPasswordForm) && (
            <form onSubmit={handlePasswordLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400 block">MASP</label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="username"
                  placeholder="Digite seu MASP"
                  value={maspInput}
                  onChange={(e) => setMaspInput(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-slate-900 border border-slate-800 focus:border-amber-500 focus:outline-none text-base text-slate-100 placeholder:text-slate-600 tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400 block">Senha</label>
                <input
                  type="password"
                  autoComplete="current-password"
                  placeholder="Digite sua senha"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-slate-900 border border-slate-800 focus:border-amber-500 focus:outline-none text-base text-slate-100 placeholder:text-slate-600"
                />
              </div>

              {loginError && (
                <p className="text-sm text-rose-400 text-center">{loginError}</p>
              )}

              <button
                type="submit"
                disabled={loginBusy}
                className="w-full min-h-[50px] rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 font-bold text-base flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                {loginBusy ? <Loader2 className="w-5 h-5 animate-spin" /> : <KeyRound className="w-5 h-5" />}
                <span>{loginBusy ? 'Entrando...' : 'Entrar'}</span>
              </button>

              {bioSupported && !bioHint && (
                <p className="text-xs text-slate-500 text-center">
                  Após o primeiro acesso, você poderá ativar o login pela biometria do celular.
                </p>
              )}
            </form>
          )}

          {loginError && !showPasswordForm && (
            <p className="text-sm text-rose-400 text-center">{loginError}</p>
          )}

          {onExitToMainApp && (
            <button
              type="button"
              onClick={onExitToMainApp}
              className="w-full min-h-[44px] text-xs text-slate-500 hover:text-slate-300 transition"
            >
              Abrir sistema completo
            </button>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // TELA 2: SALA DE AULA ABERTA (ULTRA-LIMPA + TEMPO REAL)
  // =========================================================================
  if (openedLesson && openedSession) {
    const canEdit = openedSession.status === 'ABERTA';

    return (
      <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex flex-col font-sans pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        {/* Cabeçalho compacto */}
        <header className="sticky top-0 z-20 bg-slate-950/95 backdrop-blur border-b border-slate-800 px-3 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setOpenedLessonKey(null)}
            className="min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center text-slate-300 hover:text-white"
            aria-label="Voltar"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-bold text-slate-100 truncate">
              Turma {openedLesson.turmaLabel} · Aula {openedLesson.aulaNumero}
            </h1>
            <p className="text-xs text-slate-400 truncate">
              {openedLesson.disciplina} · {openedLesson.horarioInicio}–{openedLesson.horarioFim}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canEdit && activeWeaponsInOpenedLesson.length > 0 && (
              <button
                type="button"
                onClick={openPaneBottomSheet}
                className="min-h-[40px] px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1"
                title="Registrar PANE de armamento durante a aula"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>PANE</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={openReturnBottomSheet}
                className="min-h-[40px] px-3 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Encerrar aula</span>
              </button>
            )}
          </div>
        </header>

        {/* Prioridade #1: Lastro de Materiais, Armas e Munições da Aula */}
        {(() => {
          const totalBoxesOpen = openedRemessas.reduce((a, r) => a + (r.caixas?.length || 0), 0);
          const totalWeaponsOpen = activeWeaponsInOpenedLesson.length;
          const totalAmmoOpen = activeAmmoRemessas.reduce(
            (a, r) => a + (r.municoes || []).reduce((mAcc, m) => mAcc + Number(m.quantidadeEnviada || 0), 0),
            0
          );
          const custodianName = openedRemessas[0]?.professorNome || user.name;
          return (
            <section className="px-4 py-2.5 border-b border-emerald-500/20 bg-emerald-950/25 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Package className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 truncate">
                      Carga sob custódia · {[
                        totalBoxesOpen > 0 ? `${totalBoxesOpen} cx` : '',
                        totalWeaponsOpen > 0 ? `${totalWeaponsOpen} arma(s)` : '',
                        totalAmmoOpen > 0 ? `${totalAmmoOpen} mun.` : ''
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Recebida'}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      Responsável: {shortName(custodianName)} · {isUltimaAulaDoDia ? 'Última aula: devolver ao MEAF' : 'Encerre para gerar guia'}
                    </p>
                  </div>
                </div>
                {openedRemessas.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setReceiptViewRemessas(openedRemessas)}
                    className="text-xs font-semibold text-amber-400 hover:underline shrink-0"
                  >
                    Recibo
                  </button>
                )}
              </div>
              {panesInOpenedLesson.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {panesInOpenedLesson.map((p) => (
                    <span
                      key={p.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/15 border border-red-500/35 text-[10px] font-mono font-bold text-red-300"
                    >
                      <AlertTriangle className="w-3 h-3" />
                      PANE S/N {p.numeroSerieArma} ({p.defeitoTipo} · ~{p.tirosNaAula} tiros)
                    </span>
                  ))}
                </div>
              )}
            </section>
          );
        })()}

        {/* Topo da Aula: Professores Presentes (começa com previstos; usuário logado fixo) */}
        {(() => {
          const presentTeachers = getPresentTeachersForLesson(openedLesson);
          const eligibleToAdd = getEligibleSubjectTeachers(openedLesson, presentTeachers);
          const lessonSubjCode = normalizeSubjectCode(openedLesson.sigla, openedLesson.disciplina);
          return (
            <section className="px-4 pt-3 pb-3 border-b border-slate-800/80 bg-slate-900/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Users className="w-4 h-4 text-amber-400 shrink-0" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300 truncate">
                    Professores presentes ({presentTeachers.length})
                  </h2>
                </div>
                {canEdit && eligibleToAdd.length > 0 && (
                  <button
                    type="button"
                    disabled={savingTeachers}
                    onClick={() => {
                      setTeacherPickerSearch('');
                      setTeacherPickerTarget({
                        lessonKey: openedLesson.key,
                        mode: 'add',
                        isOpenSession: true
                      });
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-amber-400 hover:bg-slate-800 flex items-center gap-1 shrink-0 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar</span>
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-800/70 rounded-xl bg-slate-950/70 border border-slate-800/80">
                {presentTeachers.map((profName, idx) => {
                  const isSelf = isLoggedInTeacherName(profName);
                  return (
                    <div
                      key={`${profName}-${idx}`}
                      className="px-3 py-2 flex items-center justify-between gap-2 min-h-[44px]"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-100 truncate">
                          {shortName(profName)}
                        </span>
                        {isSelf && (
                          <span className="text-[11px] text-amber-400/90 font-medium flex items-center gap-1 shrink-0">
                            <Lock className="w-3 h-3" />
                            Você
                          </span>
                        )}
                      </div>

                      {canEdit && !isSelf && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={savingTeachers}
                            onClick={() => {
                              setTeacherPickerSearch('');
                              setTeacherPickerTarget({
                                lessonKey: openedLesson.key,
                                mode: 'replace',
                                replaceIndex: idx,
                                replaceName: profName,
                                isOpenSession: true
                              });
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-500/50 text-xs font-medium text-slate-200 flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400" />
                            <span>Substituir</span>
                          </button>
                          <button
                            type="button"
                            disabled={savingTeachers}
                            onClick={() => void handleRemoveTeacher(openedLesson, profName)}
                            className="min-h-[34px] min-w-[34px] rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-900 flex items-center justify-center disabled:opacity-50"
                            aria-label={`Remover ${profName}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {lessonSubjCode && (
                <p className="text-[11px] text-slate-500">
                  Substituição restrita a professores da academia vinculados a {lessonSubjCode}.
                </p>
              )}
            </section>
          );
        })()}

        {/* Resumo limpo + busca + filtros */}
        <div className="px-4 pt-3 pb-2 space-y-2.5 border-b border-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
            <span>
              <strong className="text-emerald-400">{stats.presentes}</strong> presentes ·{' '}
              <strong className="text-rose-400">{stats.faltas}</strong> faltas ·{' '}
              <strong className="text-amber-400">{stats.comNota}</strong>/{stats.total} notas
            </span>
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="p-1.5 text-slate-400 hover:text-slate-200"
              aria-label="Atualizar"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Buscar aluno ou MASP..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-slate-900 border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-4 gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800/80">
            {(
              [
                ['todos', 'Todos'],
                ['presentes', 'Presentes'],
                ['faltas', 'Faltas'],
                ['sem_nota', 'Sem nota']
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStudentFilter(id)}
                className={`min-h-[36px] rounded-lg text-xs font-medium transition ${
                  studentFilter === id
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Lista de alunos extremamente limpa */}
        <main className="flex-1 divide-y divide-slate-800/70">
          {filteredAlunos.length === 0 ? (
            <div className="py-12 px-4 text-center text-sm text-slate-500">
              Nenhum aluno encontrado.
            </div>
          ) : (
            filteredAlunos.map((aluno) => {
              const isSaving = Boolean(savingAlunoIds[aluno.alunoId]);
              const presencaLockedByOther = Boolean(
                aluno.presencaPorUserId && aluno.presencaPorUserId !== user.id
              );
              const notaLockedByOther = Boolean(
                aluno.notaPorUserId && aluno.notaPorUserId !== user.id
              );
              const isCommentOpen = expandedCommentId === aluno.alunoId;
              const hasComment = Boolean((aluno.observacao || '').trim());
              const hasScore = aluno.notaProva !== null && aluno.notaProva !== undefined;

              return (
                <div key={aluno.alunoId} className="px-4 py-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-slate-100 leading-snug">
                        {aluno.alunoNome}
                      </p>
                      <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                        {aluno.alunoMasp ? formatMasp(aluno.alunoMasp) : 'Sem MASP'}
                        {presencaLockedByOther && (
                          <span className="font-sans text-slate-500">
                            {' '}· Freq. por {shortName(aluno.presencaPorNome || '')}
                          </span>
                        )}
                      </p>
                      {hasComment && !isCommentOpen && (
                        <p className="text-xs text-amber-300/90 mt-1 leading-snug">
                          “{aluno.observacao}”
                        </p>
                      )}
                    </div>

                    {hasScore && (
                      <div className="text-right shrink-0 tabular-nums">
                        <span
                          className={`text-sm font-bold ${
                            aluno.aprovado === false
                              ? 'text-rose-400'
                              : aluno.aprovado === true
                                ? 'text-emerald-400'
                                : 'text-amber-400'
                          }`}
                        >
                          {String(aluno.notaProva).replace('.', ',')} pts
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Controles diretos de 1 toque */}
                  <div className="flex items-center gap-2">
                    {/* Presença / Falta */}
                    <div className="flex-1 grid grid-cols-2 rounded-xl bg-slate-900 border border-slate-800 p-0.5">
                      <button
                        type="button"
                        disabled={!canEdit || isSaving || presencaLockedByOther}
                        onClick={() => void handleSetPresence(aluno, true)}
                        className={`min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                          aluno.presente
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'text-slate-400 hover:text-slate-200'
                        } disabled:opacity-50`}
                      >
                        <Check className="w-4 h-4" />
                        <span>Presente</span>
                      </button>
                      <button
                        type="button"
                        disabled={!canEdit || isSaving || presencaLockedByOther}
                        onClick={() => void handleSetPresence(aluno, false)}
                        className={`min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                          !aluno.presente
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : 'text-slate-400 hover:text-slate-200'
                        } disabled:opacity-50`}
                      >
                        <X className="w-4 h-4" />
                        <span>Falta</span>
                      </button>
                    </div>

                    {/* Comentário */}
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => {
                        if (isCommentOpen) {
                          setExpandedCommentId(null);
                        } else {
                          setCommentDrafts((p) => ({
                            ...p,
                            [aluno.alunoId]: aluno.observacao || ''
                          }));
                          setExpandedCommentId(aluno.alunoId);
                        }
                      }}
                      className={`min-h-[44px] min-w-[44px] px-3 rounded-xl border flex items-center justify-center transition ${
                        hasComment || isCommentOpen
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                      } disabled:opacity-50`}
                      aria-label="Comentário do aluno"
                    >
                      <MessageSquare className="w-4 h-4" />
                    </button>

                    {/* Pontuação / Nota */}
                    <button
                      type="button"
                      disabled={!canEdit || notaLockedByOther}
                      onClick={() => openGradingSheet(aluno)}
                      className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition shrink-0 ${
                        hasScore
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                          : 'bg-slate-900 border-slate-800 text-slate-200 hover:border-slate-700'
                      } disabled:opacity-50`}
                    >
                      {notaLockedByOther ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <Award className="w-4 h-4" />
                      )}
                      <span>{hasScore ? 'Editar' : 'Nota'}</span>
                    </button>
                  </div>

                  {/* Input inline de comentário */}
                  {isCommentOpen && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        maxLength={300}
                        placeholder="Escreva um comentário sobre o aluno..."
                        value={commentDrafts[aluno.alunoId] ?? ''}
                        onChange={(e) =>
                          setCommentDrafts((p) => ({ ...p, [aluno.alunoId]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSaveComment(aluno);
                          }
                        }}
                        className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
                        autoFocus
                      />
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleSaveComment(aluno)}
                        className="min-h-[44px] px-4 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs shrink-0"
                      >
                        Salvar
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </main>

        {/* Bottom Sheet: Lançar Pontuação / Nota (com Fator Tempo já aprovado por padrão) */}
        {gradingAluno && (
          <div className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center">
            <form
              onSubmit={handleSaveGradeSheet}
              className="w-full max-w-md bg-slate-900 border-t sm:border border-slate-800 rounded-t-3xl sm:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-100">{gradingAluno.alunoNome}</h2>
                  <p className="text-xs text-slate-400">
                    {effectiveShotsConfig
                      ? 'Fator tempo já marcado como dentro do previsto — altere se necessário.'
                      : 'Informe a pontuação do aluno.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setGradingAlunoId(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {effectiveShotsConfig && effectiveShotsConfig.length > 0 ? (
                <div className="space-y-3">
                  {effectiveShotsConfig.map((spec, idx) => {
                    const draft = shotDrafts[idx] || {
                      numeroTiro: spec.numeroTiro,
                      notaInformada: '',
                      tempoStatus: spec.tempoRegra
                    };
                    const isWithinTime = draft.tempoStatus === spec.tempoRegra;
                    const altRule: LessonExamTimeRule = spec.tempoRegra === 'ABAIXO' ? 'ACIMA' : 'ABAIXO';

                    return (
                      <div
                        key={spec.numeroTiro}
                        className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-100">
                            {spec.numeroTiro}º Tiro
                          </span>
                          <span className="text-xs text-slate-400 tabular-nums">
                            {spec.notaMinima}–{spec.notaMaxima} pts · {spec.tempoSegundos}s (
                            {spec.tempoRegra === 'ABAIXO' ? '≤ tempo' : '≥ tempo'})
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="Pontos"
                            value={draft.notaInformada}
                            onChange={(e) => {
                              const val = e.target.value;
                              setShotDrafts((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, notaInformada: val } : item))
                              );
                            }}
                            className="w-28 min-h-[44px] px-3 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-500 focus:outline-none text-base font-bold text-slate-100 tabular-nums"
                          />

                          <button
                            type="button"
                            onClick={() => {
                              setShotDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, tempoStatus: isWithinTime ? altRule : spec.tempoRegra }
                                    : item
                                )
                              );
                            }}
                            className={`flex-1 min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                              isWithinTime
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                            }`}
                          >
                            {isWithinTime ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                            <span>{isWithinTime ? 'No tempo (Aprovado)' : 'Fora do tempo (Zero)'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* Prévia automática da pontuação */}
                  <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm tabular-nums">
                    <span className="text-slate-400">Total calculado</span>
                    <span className="font-bold text-amber-400">
                      {effectiveShotsConfig
                        .reduce((acc, spec, idx) => {
                          const d = shotDrafts[idx];
                          if (!d || d.tempoStatus !== spec.tempoRegra) return acc;
                          const n = Number(d.notaInformada.replace(',', '.'));
                          return acc + (Number.isFinite(n) ? n : 0);
                        }, 0)
                        .toFixed(1)
                        .replace('.0', '')
                        .replace('.', ',')}{' '}
                      pts
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-400 block">
                    Pontuação{' '}
                    {openedSession.notaMaxima ? `(0 a ${openedSession.notaMaxima})` : ''}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex.: 9,5"
                    value={simpleScoreDraft}
                    onChange={(e) => setSimpleScoreDraft(e.target.value)}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-500 focus:outline-none text-lg font-bold text-slate-100 tabular-nums"
                    autoFocus
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs text-slate-400 block">Comentário (opcional)</label>
                <input
                  type="text"
                  maxLength={300}
                  placeholder="Observação sobre o desempenho..."
                  value={gradingObsDraft}
                  onChange={(e) => setGradingObsDraft(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600"
                />
              </div>

              <button
                type="submit"
                disabled={savingGrade}
                className="w-full min-h-[50px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-base flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                {savingGrade ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}
                <span>{savingGrade ? 'Salvando...' : 'Salvar Pontuação'}</span>
              </button>
            </form>
          </div>
        )}

        {/* Bottom Sheet: Registrar PANE durante a aula (sem encerrar) */}
        {showPaneSheet && (
          <div className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center">
            <form
              onSubmit={handleRegistrarPaneDuranteAula}
              className="w-full max-w-md bg-slate-900 border-t sm:border border-red-500/40 rounded-t-3xl sm:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-red-300 flex items-center gap-2">
                    <Wrench className="w-4 h-4" />
                    Registrar PANE de Armamento
                  </h2>
                  <p className="text-xs text-slate-400">
                    A arma será separada da caixa para manutenção e terá recibo próprio ao Setor MEAF no encerramento da aula.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPaneSheet(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300 block">
                  Arma (Número de Série) *
                </label>
                <select
                  value={paneSelectedWeaponKey}
                  onChange={(e) => setPaneSelectedWeaponKey(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-100"
                >
                  {activeWeaponsInOpenedLesson.map((w) => (
                    <option key={w.weaponKey} value={w.weaponKey}>
                      {w.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-300 block">Tipo da Pane *</label>
                  <select
                    value={paneDefeitoTipo}
                    onChange={(e) => setPaneDefeitoTipo(e.target.value as GestaoCursosDefeitoTipo)}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-100"
                  >
                    {DEFEITOS_PANE_OPCOES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-amber-300 block">
                    Tiros aprox. antes da pane *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    inputMode="numeric"
                    value={paneTirosAprox}
                    onChange={(e) => setPaneTirosAprox(e.target.value)}
                    placeholder="Ex.: 25"
                    className="w-full min-h-[46px] px-3 rounded-xl bg-slate-950 border border-amber-500/40 text-sm font-bold text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300 block">
                  Descrição da pane
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={paneDefeitoDesc}
                  onChange={(e) => setPaneDefeitoDesc(e.target.value)}
                  placeholder="Descreva o ocorrido com a arma..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={savingPane}
                className="w-full min-h-[50px] rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-base flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                {savingPane ? <Loader2 className="w-5 h-5 animate-spin" /> : <Wrench className="w-5 h-5" />}
                <span>{savingPane ? 'Registrando...' : 'Separar Arma p/ Manutenção'}</span>
              </button>
            </form>
          </div>
        )}

        {/* Bottom Sheet: Encerrar Aula (Devolução de Materiais, Armas, Munições e Panes) */}
        {showReturnSheet && (
          <div className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center">
            <form
              onSubmit={handleConfirmReturnAndClose}
              className="w-full max-w-md bg-slate-900 border-t sm:border border-slate-800 rounded-t-3xl sm:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-100">Encerrar aula</h2>
                  <p className="text-xs text-slate-400">
                    Turma {openedLesson.turmaLabel} · Aula {openedLesson.aulaNumero}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReturnSheet(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {isUltimaAulaDoDia && (
                <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Última aula do dia:</strong> todos os materiais, armas e sobras de munições (inclusive repassados de aulas anteriores) devem ser devolvidos obrigatoriamente ao <strong>Setor MEAF</strong>.
                  </span>
                </div>
              )}

              {openedRemessas.length > 0 || activeAmmoRemessas.length > 0 ? (
                <>
                  {/* Seção de Armas com PANE (registradas durante a aula + opção de acrescentar no encerramento) */}
                  {(activeWeaponsInOpenedLesson.length > 0 || panesInOpenedLesson.length > 0) && (
                    <div className="rounded-xl bg-red-950/20 border border-red-500/35 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-red-300 flex items-center gap-1.5">
                          <Wrench className="w-3.5 h-3.5" />
                          Armas com PANE (Recibo separado p/ Setor MEAF)
                        </span>
                      </div>

                      {panesInOpenedLesson.length > 0 && (
                        <div className="space-y-1">
                          {panesInOpenedLesson.map((p) => (
                            <div
                              key={p.id}
                              className="text-[11px] bg-slate-950/80 border border-red-500/25 rounded-lg px-2.5 py-1.5 text-red-200 font-mono"
                            >
                              Registrada na aula: S/N <strong>{p.numeroSerieArma}</strong> · {p.defeitoTipo} (~{p.tirosNaAula} tiros)
                            </div>
                          ))}
                        </div>
                      )}

                      {closePanesDraft.length > 0 && (
                        <div className="space-y-1">
                          {closePanesDraft.map((p) => (
                            <div
                              key={p.weaponKey}
                              className="flex items-center justify-between gap-2 text-[11px] bg-slate-950/90 border border-red-500/40 rounded-lg px-2.5 py-1.5 text-red-200"
                            >
                              <span className="font-mono truncate">
                                S/N <strong>{p.serialNumber}</strong> · {p.defeitoTipo} (~{p.tirosNaAula} tiros)
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setClosePanesDraft((prev) => prev.filter((x) => x.weaponKey !== p.weaponKey))
                                }
                                className="text-slate-400 hover:text-red-400 shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {(() => {
                        const availableForClosePane = activeWeaponsInOpenedLesson.filter(
                          (w) => !closePanesDraft.some((p) => p.weaponKey === w.weaponKey)
                        );
                        if (availableForClosePane.length === 0) return null;
                        return (
                          <div className="space-y-2 pt-1 border-t border-red-500/20">
                            <p className="text-[11px] text-slate-300">
                              Alguma outra arma apresentou PANE? Separe-a da caixa aqui:
                            </p>
                            <select
                              value={closePaneWeaponKey}
                              onChange={(e) => setClosePaneWeaponKey(e.target.value)}
                              className="w-full min-h-[40px] px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                            >
                              <option value="">Selecionar arma por S/N (opcional)...</option>
                              {availableForClosePane.map((w) => (
                                <option key={w.weaponKey} value={w.weaponKey}>
                                  {w.label}
                                </option>
                              ))}
                            </select>
                            {closePaneWeaponKey && (
                              <div className="space-y-2">
                                <div className="grid grid-cols-2 gap-2">
                                  <select
                                    value={closePaneDefeito}
                                    onChange={(e) => setClosePaneDefeito(e.target.value as GestaoCursosDefeitoTipo)}
                                    className="min-h-[40px] px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                                  >
                                    {DEFEITOS_PANE_OPCOES.map((d) => (
                                      <option key={d} value={d}>
                                        {d}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="number"
                                    min={0}
                                    inputMode="numeric"
                                    value={closePaneTiros}
                                    onChange={(e) => setClosePaneTiros(e.target.value)}
                                    placeholder="Tiros aprox. antes *"
                                    className="min-h-[40px] px-2.5 rounded-lg bg-slate-950 border border-amber-500/45 text-xs text-slate-100 tabular-nums"
                                  />
                                </div>
                                <div className="flex gap-2">
                                  <input
                                    type="text"
                                    maxLength={250}
                                    value={closePaneDesc}
                                    onChange={(e) => setClosePaneDesc(e.target.value)}
                                    placeholder="Descrição da pane (opcional)"
                                    className="flex-1 min-h-[40px] px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                                  />
                                  <button
                                    type="button"
                                    onClick={handleAddClosePaneDraft}
                                    className="px-3 min-h-[40px] rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold shrink-0"
                                  >
                                    + PANE
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Destino das caixas/armas */}
                  {openedRemessas.some(
                    (r) => r.tipoRecibo !== 'PANE_MANUTENCAO' && (r.caixas || []).some((c) => !c.devolvida)
                  ) && (
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-slate-400 block">
                        Destino das armas / materiais
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setReturnDestinoArmas('SETOR_MEAF')}
                          className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold ${
                            isUltimaAulaDoDia || returnDestinoArmas === 'SETOR_MEAF'
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                              : 'bg-slate-950 border-slate-800 text-slate-400'
                          }`}
                        >
                          Devolver ao Setor MEAF
                        </button>
                        <button
                          type="button"
                          disabled={isUltimaAulaDoDia}
                          onClick={() => setReturnDestinoArmas('PROXIMO_PROFESSOR')}
                          className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed ${
                            !isUltimaAulaDoDia && returnDestinoArmas === 'PROXIMO_PROFESSOR'
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                              : 'bg-slate-950 border-slate-800 text-slate-400'
                          }`}
                        >
                          Outro Professor
                        </button>
                      </div>

                      {!isUltimaAulaDoDia && returnDestinoArmas === 'PROXIMO_PROFESSOR' && (
                        <div className="space-y-2 pt-1">
                          <select
                            value={returnNextProfId}
                            onChange={(e) => setReturnNextProfId(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100"
                          >
                            <option value="">Selecione o professor recebedor</option>
                            {[...allUsers]
                              .sort((a, b) => Number(Boolean(b.isTeacher)) - Number(Boolean(a.isTeacher)) || a.name.localeCompare(b.name))
                              .map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name} ({formatMasp(u.masp)}){u.isTeacher ? ' · Prof.' : ''}
                                </option>
                              ))}
                          </select>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setReturnLocalArmas('COFRE_ESTANDE')}
                              className={`min-h-[40px] rounded-xl border text-xs font-medium ${
                                returnLocalArmas === 'COFRE_ESTANDE'
                                  ? 'bg-slate-800 border-slate-600 text-slate-100'
                                  : 'bg-slate-950 border-slate-800 text-slate-400'
                              }`}
                            >
                              Cofre do Estande
                            </button>
                            <button
                              type="button"
                              onClick={() => setReturnLocalArmas('EM_MAOS')}
                              className={`min-h-[40px] rounded-xl border text-xs font-medium ${
                                returnLocalArmas === 'EM_MAOS'
                                  ? 'bg-slate-800 border-slate-600 text-slate-100'
                                  : 'bg-slate-950 border-slate-800 text-slate-400'
                              }`}
                            >
                              Em Mãos
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Sobra de munição por lote (permite devolver parte ao MEAF e repassar outra parte, ou tudo ao MEAF) */}
                  {activeAmmoRemessas.length > 0 && (
                    <div className="space-y-2.5">
                      <label className="text-xs font-medium text-slate-400 block">
                        Sobra de munições a devolver (defina destino por lote)
                      </label>
                      {activeAmmoRemessas.flatMap((r) =>
                        (r.municoes || []).map((m) => {
                          const sobraVal = Math.max(0, Math.trunc(Number(returnSobraByRmId[m.id] || 0)));
                          const lotDest = isUltimaAulaDoDia
                            ? 'SETOR_MEAF'
                            : returnDestinoByRmId[m.id] || 'SETOR_MEAF';
                          const isCarriedOver = r.tipoRecibo === 'SOBRA_MUNICOES';
                          return (
                            <div
                              key={m.id}
                              className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className="text-sm font-semibold text-slate-100 truncate">
                                      {m.calibreNome}
                                    </p>
                                    <span
                                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                        isCarriedOver
                                          ? 'bg-cyan-500/15 text-cyan-300'
                                          : 'bg-slate-800 text-slate-300'
                                      }`}
                                    >
                                      {isCarriedOver ? 'Sobra aula anterior' : 'Munição desta aula'}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-400 tabular-nums">
                                    Recebidas: {m.quantidadeEnviada} un. · {r.protocolo}
                                  </p>
                                </div>
                                <input
                                  type="number"
                                  min={0}
                                  max={m.quantidadeEnviada}
                                  value={returnSobraByRmId[m.id] ?? 0}
                                  onChange={(e) => {
                                    const val = Math.max(
                                      0,
                                      Math.min(Number(m.quantidadeEnviada || 0), Number(e.target.value || 0))
                                    );
                                    setReturnSobraByRmId((p) => ({ ...p, [m.id]: val }));
                                  }}
                                  className="w-24 min-h-[42px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-right font-bold text-slate-100 tabular-nums"
                                />
                              </div>

                              {sobraVal > 0 && (
                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReturnDestinoByRmId((prev) => ({ ...prev, [m.id]: 'SETOR_MEAF' }))
                                    }
                                    className={`min-h-[36px] rounded-lg border text-[11px] font-semibold ${
                                      lotDest === 'SETOR_MEAF'
                                        ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                                        : 'bg-slate-900 border-slate-800 text-slate-400'
                                    }`}
                                  >
                                    Devolver ao MEAF
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isUltimaAulaDoDia}
                                    onClick={() =>
                                      setReturnDestinoByRmId((prev) => ({ ...prev, [m.id]: 'PROXIMO_PROFESSOR' }))
                                    }
                                    className={`min-h-[36px] rounded-lg border text-[11px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed ${
                                      lotDest === 'PROXIMO_PROFESSOR'
                                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                                        : 'bg-slate-900 border-slate-800 text-slate-400'
                                    }`}
                                  >
                                    Repassar Prof.
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}

                      {anyAmmoLotToNextProf && (
                        <select
                          value={returnNextProfSobraId}
                          onChange={(e) => setReturnNextProfSobraId(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100"
                        >
                          <option value="">Professor que receberá a sobra repassada</option>
                          {allUsers.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({formatMasp(u.masp)})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs text-slate-400 block">Observação (opcional)</label>
                    <input
                      type="text"
                      value={returnObs}
                      onChange={(e) => setReturnObs(e.target.value)}
                      placeholder="Alguma ocorrência na devolução?"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100"
                    />
                  </div>

                  <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
                    Garantia de lastro: a aula só encerra após a emissão da guia de devolução/repasse{panesInOpenedLesson.length + closePanesDraft.length > 0 ? ' e do recibo separado de PANE destinado ao Setor MEAF' : ''}.
                  </p>

                  <div className="space-y-1.5">
                    <label className="text-xs text-slate-400 block">
                      Sua senha (assinatura eletrônica da guia)
                    </label>
                    <input
                      type="password"
                      value={returnPassword}
                      onChange={(e) => setReturnPassword(e.target.value)}
                      placeholder="Digite sua senha"
                      className="w-full min-h-[48px] px-4 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-500 focus:outline-none text-base text-slate-100"
                    />
                  </div>
                </>
              ) : (
                <p className="text-sm text-slate-300">
                  Todo o material da aula já possui destino registrado. Confirma o encerramento da sessão?
                </p>
              )}

              <button
                type="submit"
                disabled={closingBusy}
                className="w-full min-h-[50px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-base flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                {closingBusy ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileCheck2 className="w-5 h-5" />}
                <span>
                  {closingBusy
                    ? 'Processando...'
                    : openedRemessas.length > 0 || activeAmmoRemessas.length > 0
                      ? 'Gerar Guia e Encerrar Aula'
                      : 'Encerrar Aula'}
                </span>
              </button>
            </form>
          </div>
        )}

        {receiptViewRemessas && (
          <ModalRecibosMovimentacaoAula
            remessas={receiptViewRemessas}
            allPanes={panes}
            logoUrl={DEFAULT_SYSTEM_LOGO}
            tituloModal="Recibo Eletrônico da Aula"
            onClose={() => setReceiptViewRemessas(null)}
          />
        )}

        {/* Bottom Sheet: Substituir / Adicionar Professor Presente (somente professores da academia da matéria) */}
        {teacherPickerTarget && (() => {
          const targetLesson = myLessons.find((l) => l.key === teacherPickerTarget.lessonKey);
          if (!targetLesson) return null;
          const currentNames = getPresentTeachersForLesson(targetLesson);
          const eligible = getEligibleSubjectTeachers(targetLesson, currentNames);
          const q = teacherPickerSearch
            .trim()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();
          const filteredTeachers = eligible.filter((u) => {
            if (!q) return true;
            const nNorm = u.name
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase();
            return nNorm.includes(q) || String(u.masp || '').includes(q);
          });
          const subjLabel = normalizeSubjectCode(targetLesson.sigla, targetLesson.disciplina) || targetLesson.disciplina;

          return (
            <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center">
              <div className="w-full max-w-md bg-slate-900 border-t sm:border border-slate-800 rounded-t-3xl sm:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[85dvh] flex flex-col gap-3.5">
                <div className="flex items-start justify-between gap-3 shrink-0">
                  <div>
                    <h2 className="text-base font-bold text-slate-100">
                      {teacherPickerTarget.mode === 'replace'
                        ? `Substituir ${shortName(teacherPickerTarget.replaceName || '')}`
                        : 'Adicionar professor presente'}
                    </h2>
                    <p className="text-xs text-slate-400">
                      Professores da academia vinculados a {subjLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTeacherPickerTarget(null)}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-200"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="relative shrink-0">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={teacherPickerSearch}
                    onChange={(e) => setTeacherPickerSearch(e.target.value)}
                    placeholder="Buscar professor ou MASP..."
                    className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-slate-950 border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
                    autoFocus
                  />
                </div>

                <div className="overflow-y-auto divide-y divide-slate-800/70 -mx-1 px-1">
                  {filteredTeachers.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      Nenhum outro professor da academia vinculado a {subjLabel} disponível.
                    </p>
                  ) : (
                    filteredTeachers.map((prof) => (
                      <button
                        key={prof.id}
                        type="button"
                        onClick={() => void handleSelectReplacementTeacher(prof)}
                        className="w-full min-h-[52px] py-2.5 px-2 text-left flex items-center justify-between gap-3 hover:bg-slate-800/60 rounded-xl transition"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-100 truncate">
                            {prof.name}
                          </p>
                          <p className="text-xs text-slate-400 font-mono tabular-nums">
                            MASP {formatMasp(prof.masp)}
                            {prof.professorSigla ? ` · ${prof.professorSigla}` : ''}
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-amber-400 shrink-0">
                          Selecionar
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  // =========================================================================
  // TELA 3: MINHAS AULAS (SOMENTE ATUAL EM ANDAMENTO E PRÓXIMA AULA)
  // =========================================================================
  return (
    <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex flex-col font-sans pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-20 bg-slate-950/95 backdrop-blur border-b border-slate-800 px-4 h-14 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src={DEFAULT_SYSTEM_LOGO} alt="PCMG" className="w-7 h-7 object-contain shrink-0" />
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-slate-100 truncate">Minhas Aulas</h1>
            <p className="text-xs text-slate-400 truncate">{shortName(user.name)}</p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-100"
            aria-label="Atualizar"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-rose-400"
            aria-label="Sair"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 px-4 py-5 max-w-md w-full mx-auto space-y-5">
        {/* Convite limpo de 1 toque para ativar biometria neste celular */}
        {bioSupported && !isCurrentUserBiometricEnrolled && !bioBannerDismissed && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Fingerprint className="w-6 h-6 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-100">Ativar biometria</p>
                <p className="text-xs text-slate-400">Entre mais rápido no próximo acesso</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={bioEnrollBusy}
                onClick={handleEnrollBiometrics}
                className="min-h-[40px] px-3.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-1"
              >
                {bioEnrollBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                <span>Ativar</span>
              </button>
              <button
                type="button"
                onClick={() => setBioBannerDismissed(true)}
                className="min-h-[40px] min-w-[36px] flex items-center justify-center text-slate-500 hover:text-slate-300"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {loadingInitial ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
            <p className="text-sm">Carregando sua aula...</p>
          </div>
        ) : visibleLessons.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
            <Clock className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-base font-semibold text-slate-200">Nenhuma aula prevista para hoje</p>
            <p className="text-sm text-slate-400">
              Apenas a aula atual e a próxima aula do dia vinculadas ao seu usuário ficam visíveis aqui.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {visibleLessons.map(({ lesson, role }) => {
              const sess = getSessionForLesson(lesson);
              const lessonRems = getRemessasForLesson(lesson);
              const pendingRems = lessonRems.filter((r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR');
              const receivedRems = lessonRems.filter((r) => r.status === 'EM_AULA' || r.status === 'AULA_INICIADA');
              const returningMeafRems = lessonRems.filter((r) => r.status === 'AGUARDANDO_RECEBIMENTO_MEAF');
              const claimableRems = getClaimablePreviousRemessas(lesson);
              const earlierOpen = getEarlierOpenSessionForLesson(lesson);
              const isOpen = sess?.status === 'ABERTA';
              const blockedByOtherOpen = Boolean(
                !isOpen && ((activeOpenLesson && activeOpenLesson.key !== lesson.key) || earlierOpen)
              );
              const needsReceipt = !isOpen && (pendingRems.length > 0 || claimableRems.length > 0);
              const hasReceivedMaterial = receivedRems.length > 0;
              const reqStatus = evaluateRemessasForLessonRequirements(
                hasReceivedMaterial ? receivedRems : [...receivedRems, ...pendingRems, ...claimableRems],
                lesson.requisitos
              );
              const blockedByNoMaterial =
                !isOpen &&
                ((!needsReceipt && !hasReceivedMaterial) || (!needsReceipt && hasReceivedMaterial && !reqStatus.ok));
              const totalBoxes = lessonRems.reduce((a, r) => a + (r.caixas?.length || 0), 0);
              const totalWeapons = lessonRems.reduce(
                (a, r) =>
                  a +
                  (r.caixas || []).reduce(
                    (cAcc, cx) =>
                      cAcc +
                      (cx.itensSnapshot || []).filter(
                        (it) => it.tipoItem === 'ARMA' && !(it as { retiradaPane?: boolean }).retiradaPane
                      ).length,
                    0
                  ),
                0
              );
              const totalAmmo = lessonRems.reduce(
                (a, r) => a + (r.municoes || []).reduce((mAcc, m) => mAcc + Number(m.quantidadeEnviada || 0), 0),
                0
              );

              return (
                <section
                  key={lesson.key}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4"
                >
                  <div className="space-y-1">
                    <p
                      className={`text-xs font-bold uppercase tracking-wider ${
                        role === 'ATUAL' ? 'text-amber-400' : 'text-slate-400'
                      }`}
                    >
                      {isOpen
                        ? 'Aula aberta em andamento'
                        : role === 'ATUAL'
                          ? 'Aula atual'
                          : 'Próxima aula'}
                    </p>
                    <h2 className="text-xl font-bold text-slate-100 tracking-tight">
                      Turma {lesson.turmaLabel} · Aula {lesson.aulaNumero}
                    </h2>
                    <p className="text-sm text-slate-300">
                      {lesson.disciplina}
                      {lesson.tituloAula && lesson.tituloAula !== `Aula ${lesson.aulaNumero}`
                        ? ` — ${lesson.tituloAula}`
                        : ''}
                    </p>
                    <p className="text-xs text-slate-400 tabular-nums pt-0.5">
                      {lesson.brDate} · {lesson.horarioInicio}–{lesson.horarioFim}
                      {lesson.sala ? ` · ${lesson.sala}` : ''}
                    </p>
                  </div>

                  {/* PRIORIDADE #1: Material, Arma e Munição (Lastro Obrigatório) */}
                  <div
                    className={`rounded-xl border p-3 space-y-1.5 ${
                      hasReceivedMaterial
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : needsReceipt
                          ? 'bg-amber-500/10 border-amber-500/35'
                          : returningMeafRems.length > 0
                            ? 'bg-sky-500/10 border-sky-500/30'
                            : 'bg-rose-500/10 border-rose-500/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                          hasReceivedMaterial
                            ? 'text-emerald-300'
                            : needsReceipt
                              ? 'text-amber-300'
                              : returningMeafRems.length > 0
                                ? 'text-sky-300'
                                : 'text-rose-300'
                        }`}
                      >
                        <Package className="w-3.5 h-3.5 shrink-0" />
                        {hasReceivedMaterial
                          ? 'Material Recebido (Custódia Ativa)'
                          : needsReceipt
                            ? 'Recibo Eletrônico Pendente'
                            : returningMeafRems.length > 0
                              ? 'Devolução Aguardando Conferência MEAF'
                              : 'Aguardando Material / Arma / Munição'}
                      </span>
                      {hasReceivedMaterial && (
                        <button
                          type="button"
                          onClick={() => setReceiptViewRemessas(receivedRems)}
                          className="text-xs font-semibold text-amber-400 hover:underline shrink-0"
                        >
                          Ver recibo
                        </button>
                      )}
                      {blockedByNoMaterial && (
                        <button
                          type="button"
                          onClick={handleManualRefresh}
                          disabled={refreshing}
                          className="text-xs font-semibold text-amber-300 hover:underline shrink-0 flex items-center gap-1"
                        >
                          <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
                          Atualizar
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-300">
                      {hasReceivedMaterial
                        ? `${[
                            totalBoxes > 0 ? `${totalBoxes} caixa(s)` : '',
                            totalWeapons > 0 ? `${totalWeapons} arma(s)` : '',
                            totalAmmo > 0 ? `${totalAmmo} munições` : ''
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Carga recebida'} · Responsável: ${shortName(
                            receivedRems[0]?.professorNome || user.name
                          )}`
                        : needsReceipt
                          ? pendingRems.length > 0
                            ? `Assine o recibo eletrônico (${pendingRems.length} remessa(s)) para assumir o lastro e iniciar a aula.`
                            : 'Receba o material repassado da aula anterior mediante recibo eletrônico para iniciar.'
                          : returningMeafRems.length > 0
                            ? `Material devolvido por ${shortName(
                                returningMeafRems[0]?.devolvidoPorNome || ''
                              )} aguardando conferência do Setor MEAF.`
                            : 'A aula só pode ser iniciada após o recebimento (recibo eletrônico) do material, arma e munição destinado à aula.'}
                    </p>
                    {(reqStatus.details.weaponRequired ||
                      reqStatus.details.magazinesRequired > 0 ||
                      reqStatus.details.ammoRequired > 0) && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {reqStatus.details.weaponRequired && (
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                              reqStatus.details.weaponOk
                                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                            }`}
                          >
                            {reqStatus.details.weaponOk ? '✓' : '!'} Arma: {lesson.requisitos.weaponSummaryLabel || 'Prevista'}
                          </span>
                        )}
                        {reqStatus.details.magazinesRequired > 0 && (
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                              reqStatus.details.magazinesOk
                                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            }`}
                          >
                            {reqStatus.details.magazinesOk ? '✓' : '!'} Carregadores: {reqStatus.details.magazinesReceived}/{reqStatus.details.magazinesRequired}
                          </span>
                        )}
                        {reqStatus.details.ammoRequired > 0 && (
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                              reqStatus.details.ammoOk
                                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            }`}
                          >
                            {reqStatus.details.ammoOk ? '✓' : '!'} Munição: {reqStatus.details.ammoReceived}/{reqStatus.details.ammoRequired}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Professores presentes previstos (ajustáveis antes ou ao abrir a aula; usuário logado fixo) */}
                  {(() => {
                    const cardTeachers = getPresentTeachersForLesson(lesson);
                    const eligibleForCard = getEligibleSubjectTeachers(lesson, cardTeachers);
                    return (
                      <div className="pt-3 border-t border-slate-800/80 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-amber-400" />
                            Professores presentes ({cardTeachers.length})
                          </span>
                          {!isOpen && eligibleForCard.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setTeacherPickerSearch('');
                                setTeacherPickerTarget({
                                  lessonKey: lesson.key,
                                  mode: 'add',
                                  isOpenSession: false
                                });
                              }}
                              className="text-xs font-semibold text-amber-400 hover:underline flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Adicionar
                            </button>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          {cardTeachers.map((profName, idx) => {
                            const isSelf = isLoggedInTeacherName(profName);
                            return (
                              <div
                                key={`${profName}-${idx}`}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-slate-200 truncate flex items-center gap-1.5">
                                  {shortName(profName)}
                                  {isSelf && (
                                    <span className="text-[11px] text-amber-400/90 inline-flex items-center gap-0.5">
                                      <Lock className="w-3 h-3" /> Você
                                    </span>
                                  )}
                                </span>
                                {!isOpen && !isSelf && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTeacherPickerSearch('');
                                      setTeacherPickerTarget({
                                        lessonKey: lesson.key,
                                        mode: 'replace',
                                        replaceIndex: idx,
                                        replaceName: profName,
                                        isOpenSession: false
                                      });
                                    }}
                                    className="text-amber-400 font-semibold shrink-0 hover:underline flex items-center gap-1"
                                  >
                                    <ArrowLeftRight className="w-3 h-3" />
                                    Substituir
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {blockedByOtherOpen && (activeOpenLesson || earlierOpen) && (
                    <p className="text-xs text-amber-300/90 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {activeOpenLesson
                          ? `Finalize a Aula ${activeOpenLesson.aulaNumero} (Turma ${activeOpenLesson.turmaLabel}) para abrir esta aula.`
                          : earlierOpen
                            ? `Aguardando encerramento da aula anterior (Turma ${earlierOpen.turmaCodigo} · Aula ${earlierOpen.numeroAula}) para iniciar.`
                            : 'Finalize a aula anterior primeiro.'}
                      </span>
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={openingLessonBusy || blockedByOtherOpen || blockedByNoMaterial}
                    onClick={() => void handleStartOrEnterLesson(lesson)}
                    className={`w-full min-h-[50px] rounded-xl font-bold text-base flex items-center justify-center gap-2 transition active:scale-[0.99] disabled:opacity-50 ${
                      blockedByOtherOpen || blockedByNoMaterial
                        ? 'bg-slate-800 text-slate-400 cursor-not-allowed'
                        : role === 'ATUAL' || isOpen || needsReceipt
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                    }`}
                  >
                    {openingLessonBusy ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : blockedByOtherOpen || blockedByNoMaterial ? (
                      <Lock className="w-4 h-4" />
                    ) : needsReceipt ? (
                      <FileCheck2 className="w-5 h-5" />
                    ) : (
                      <Play className="w-5 h-5" />
                    )}
                    <span>
                      {isOpen
                        ? 'Entrar na Aula'
                        : blockedByOtherOpen
                          ? 'Finalize a aula atual primeiro'
                          : blockedByNoMaterial
                            ? 'Aguardando Material para Iniciar'
                            : needsReceipt
                              ? 'Dar Recibo e Abrir Aula'
                              : 'Abrir Aula'}
                    </span>
                  </button>
                </section>
              );
            })}
          </div>
        )}
      </main>

      {/* Bottom Sheet: Recibo Eletrônico de Recebimento de Material */}
      {receiptLesson && (
        <div className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center">
          <form
            onSubmit={handleConfirmReceiptAndOpen}
            className="w-full max-w-md bg-slate-900 border-t sm:border border-slate-800 rounded-t-3xl sm:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-100">Recibo Eletrônico</h2>
                <p className="text-xs text-slate-400">
                  Turma {receiptLesson.turmaLabel} · Aula {receiptLesson.aulaNumero}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptLessonKey(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {getRemessasForLesson(receiptLesson)
                .filter((r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR')
                .map((rem) => (
                  <div key={rem.id} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                    <p className="text-xs font-mono text-amber-400">{rem.protocolo}</p>
                    {(rem.caixas || []).map((cx) => {
                      const armasQtd = (cx.itensSnapshot || []).filter((it) => it.tipoItem === 'ARMA').length;
                      const totalItens = (cx.itensSnapshot || []).length;
                      return (
                        <p key={cx.id} className="text-sm text-slate-200">
                          {cx.caixaNome}{' '}
                          {armasQtd > 0 ? `(${armasQtd} armas)` : totalItens > 0 ? `(${totalItens} itens)` : ''}
                        </p>
                      );
                    })}
                    {(rem.municoes || []).map((m) => (
                      <p key={m.id} className="text-sm text-slate-200 tabular-nums">
                        {m.calibreNome}: {m.quantidadeEnviada} un.
                      </p>
                    ))}
                  </div>
                ))}

              {getClaimablePreviousRemessas(receiptLesson).map((rem) => {
                const checked = selectedClaimIds.includes(rem.id);
                return (
                  <label
                    key={rem.id}
                    className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setSelectedClaimIds((prev) =>
                          e.target.checked ? [...prev, rem.id] : prev.filter((id) => id !== rem.id)
                        );
                      }}
                      className="mt-1 w-4 h-4 accent-amber-500"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs text-amber-400 font-medium">
                        Disponível da aula anterior ({rem.protocolo})
                      </p>
                      {(rem.caixas || [])
                        .filter((c) => !c.devolvida)
                        .map((cx) => {
                          const armasQtd = (cx.itensSnapshot || []).filter((it) => it.tipoItem === 'ARMA').length;
                          const totalItens = (cx.itensSnapshot || []).length;
                          return (
                            <p key={cx.id} className="text-sm text-slate-200">
                              {cx.caixaNome}{' '}
                              {armasQtd > 0 ? `(${armasQtd} armas)` : totalItens > 0 ? `(${totalItens} itens)` : ''}
                            </p>
                          );
                        })}
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-slate-400 block">
                Sua senha para assinar o recebimento
              </label>
              <input
                type="password"
                value={receiptPassword}
                onChange={(e) => setReceiptPassword(e.target.value)}
                placeholder="Digite sua senha"
                className="w-full min-h-[48px] px-4 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-500 focus:outline-none text-base text-slate-100"
                autoFocus
              />
            </div>

            <button
              type="submit"
              disabled={openingLessonBusy}
              className="w-full min-h-[50px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-base flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {openingLessonBusy ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
              <span>{openingLessonBusy ? 'Assinando e abrindo...' : 'Assinar Recibo e Abrir Aula'}</span>
            </button>
          </form>
        </div>
      )}

      {receiptViewRemessas && (
        <ModalRecibosMovimentacaoAula
          remessas={receiptViewRemessas}
          allPanes={panes}
          logoUrl={DEFAULT_SYSTEM_LOGO}
          tituloModal="Recibo Eletrônico da Aula"
          onClose={() => setReceiptViewRemessas(null)}
        />
      )}

      {/* Bottom Sheet: Substituir / Adicionar Professor Presente (antes de abrir a aula) */}
      {teacherPickerTarget && (() => {
        const targetLesson = myLessons.find((l) => l.key === teacherPickerTarget.lessonKey);
        if (!targetLesson) return null;
        const currentNames = getPresentTeachersForLesson(targetLesson);
        const eligible = getEligibleSubjectTeachers(targetLesson, currentNames);
        const q = teacherPickerSearch
          .trim()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();
        const filteredTeachers = eligible.filter((u) => {
          if (!q) return true;
          const nNorm = u.name
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();
          return nNorm.includes(q) || String(u.masp || '').includes(q);
        });
        const subjLabel = normalizeSubjectCode(targetLesson.sigla, targetLesson.disciplina) || targetLesson.disciplina;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center">
            <div className="w-full max-w-md bg-slate-900 border-t sm:border border-slate-800 rounded-t-3xl sm:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[85dvh] flex flex-col gap-3.5">
              <div className="flex items-start justify-between gap-3 shrink-0">
                <div>
                  <h2 className="text-base font-bold text-slate-100">
                    {teacherPickerTarget.mode === 'replace'
                      ? `Substituir ${shortName(teacherPickerTarget.replaceName || '')}`
                      : 'Adicionar professor presente'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Professores da academia vinculados a {subjLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTeacherPickerTarget(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="relative shrink-0">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={teacherPickerSearch}
                  onChange={(e) => setTeacherPickerSearch(e.target.value)}
                  placeholder="Buscar professor ou MASP..."
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-slate-950 border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
                  autoFocus
                />
              </div>

              <div className="overflow-y-auto divide-y divide-slate-800/70 -mx-1 px-1">
                {filteredTeachers.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    Nenhum outro professor da academia vinculado a {subjLabel} disponível.
                  </p>
                ) : (
                  filteredTeachers.map((prof) => (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => void handleSelectReplacementTeacher(prof)}
                      className="w-full min-h-[52px] py-2.5 px-2 text-left flex items-center justify-between gap-3 hover:bg-slate-800/60 rounded-xl transition"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-100 truncate">
                          {prof.name}
                        </p>
                        <p className="text-xs text-slate-400 font-mono tabular-nums">
                          MASP {formatMasp(prof.masp)}
                          {prof.professorSigla ? ` · ${prof.professorSigla}` : ''}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-amber-400 shrink-0">
                        Selecionar
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
