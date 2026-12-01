import React, { useMemo, useState } from 'react';
import {
  User,
  AcademyCourse,
  LessonPlan,
  EquipeProfessoresCursoFormacao,
  DesignacaoEquipeTurmaCftp,
  TurmaCftp,
  GestaoCursosRemessa,
  GestaoCursosPaneArma,
  DEFAULT_SYSTEM_LOGO
} from '../types';
import { storage } from '../services/storage';
import { formatMasp, formatTimestamp } from '../utils/masks';
import { showTopAlert } from './TopLayerAlert';
import { ModalRecibosMovimentacaoAula, buildPaneReceiptSentence } from './ModalRecibosMovimentacaoAula';
import {
  normCftpTurmaKey,
  normPersonName,
  formatIsoToBrDate,
  formatHourHumanPt
} from '../utils/cftpScheduleFormat';
import {
  CalendarDays,
  Printer,
  Crosshair,
  Disc,
  Package,
  AlertTriangle,
  Wrench,
  ArrowRightLeft,
  CheckCircle2,
  Lock,
  ShieldCheck,
  Search
} from 'lucide-react';

type AllowedMateriaCode = 'MEAF' | 'TAP' | 'DP';

function resolveAllowedMateria(siglaRaw: string, disciplinaRaw?: string): AllowedMateriaCode | null {
  const clean = (v?: string) =>
    String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .trim();
  const sig = clean(siglaRaw);
  const disc = clean(disciplinaRaw);
  if (sig === 'MEAF' || /\bMEAF\b/.test(sig) || disc === 'MEAF' || /\bMEAF\b/.test(disc)) {
    return 'MEAF';
  }
  if (sig === 'TAP' || /\bTAP\b/.test(sig) || disc === 'TAP' || /\bTAP\b/.test(disc)) {
    return 'TAP';
  }
  if (sig === 'DP' || /\bDP\b/.test(sig) || disc === 'DP') {
    return 'DP';
  }
  return null;
}

export interface ScheduledDayLesson {
  key: string;
  cursoId: string;
  cursoNome: string;
  planoAulaId?: string;
  planoAulaNome?: string;
  isoDate: string;
  slotId: 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5';
  slotOrder: number;
  slotTitle: string;
  horarioInicio: string;
  horarioFim: string;
  turmaKey: string;
  turmaLabel: string;
  quantidadeAlunos: number;
  sigla: string;
  materiaCode: AllowedMateriaCode;
  disciplina: string;
  sala: string;
  aulaNumero: number;
  tituloAula: string;
  classificacaoAula: string;
  tirosPorAluno: number;
  tirosPorProfessor: number;
  municaoPrevista: number;
  municaoSugerida10Pct: number;
  professores: Array<{ id?: string; nome: string; masp?: string }>;
  primeiroProfessorUserId: string;
  equipeApelido?: string;
}

interface PainelAulasDoDiaMeafProps {
  currentUser: User;
  cftpCourses: AcademyCourse[];
  equipesCftpList: EquipeProfessoresCursoFormacao[];
  designacoesCftpList: DesignacaoEquipeTurmaCftp[];
  turmasCftpList: TurmaCftp[];
  onRefresh: () => Promise<void>;
}

const SLOT_TIMES: Record<'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5', { order: number; title: string; start: string; end: string }> = {
  slot1: { order: 1, title: '1º Horário', start: '08:00', end: '09:40' },
  slot2: { order: 2, title: '2º Horário', start: '10:00', end: '11:40' },
  slot3: { order: 3, title: '3º Horário', start: '14:00', end: '15:40' },
  slot4: { order: 4, title: '4º Horário', start: '16:00', end: '17:40' },
  slot5: { order: 5, title: '5º Horário', start: '18:00', end: '19:40' }
};

function normalizeSlotKey(rawHora: any): 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' {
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

function normalizeDateIso(raw: string): string {
  const t = String(raw || '').trim();
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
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

function getTodayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const PainelAulasDoDiaMeaf: React.FC<PainelAulasDoDiaMeafProps> = ({
  currentUser,
  cftpCourses,
  equipesCftpList,
  designacoesCftpList,
  turmasCftpList,
  onRefresh
}) => {
  const selectedDate = getTodayIso();
  const [activeSubTab, setActiveSubTab] = useState<'lote' | 'provisorio' | 'panes'>('lote');
  const [selectedMaterias, setSelectedMaterias] = useState<Record<AllowedMateriaCode, boolean>>({
    MEAF: true,
    TAP: false,
    DP: false
  });

  // Form states para emissão em lote
  const [selectedWeaponLessonKey, setSelectedWeaponLessonKey] = useState<string>('');
  const [selectedBoxIds, setSelectedBoxIds] = useState<string[]>([]);
  const [receiverByLessonKey, setReceiverByLessonKey] = useState<Record<string, string>>({});
  const [ammoConfigByLessonKey, setAmmoConfigByLessonKey] = useState<
    Record<string, { included: boolean; estoqueMunicaoId: string; quantidade: number }>
  >({});
  const [meafPassword, setMeafPassword] = useState<string>('');
  const [submittingBatch, setSubmittingBatch] = useState<boolean>(false);

  // Recibos preview modal
  const [printRemessas, setPrintRemessas] = useState<GestaoCursosRemessa[] | null>(null);

  // Realocação Provisório CFTP
  const [reallocVaultByStockId, setReallocVaultByStockId] = useState<Record<string, string>>({});
  const [reallocQtyByStockId, setReallocQtyByStockId] = useState<Record<string, number>>({});
  const [reallocLoadingId, setReallocLoadingId] = useState<string | null>(null);

  // Manutenção de panes
  const [activePaneModal, setActivePaneModal] = useState<GestaoCursosPaneArma | null>(null);
  const [manutDesc, setManutDesc] = useState<string>('');
  const [manutCofreId, setManutCofreId] = useState<string>('');
  const [manutPass, setManutPass] = useState<string>('');
  const [manutSubmitting, setManutSubmitting] = useState<boolean>(false);
  const [paneSearch, setPaneSearch] = useState<string>('');

  const allUsers = storage.getAllUsers();
  const units = storage.getAllUnits();
  const vaultSpaces = storage.getVaultSpaces();
  const calibers = storage.getCalibers();
  const ammoStocks = storage.getAmmoStocks();
  const lessonPlans = storage.getLessonPlans();
  const alunosTurmaCftp = storage.getAlunosTurmaCftp();
  const caixas = storage.getGestaoCursosCaixas();
  const remessas = storage.getGestaoCursosRemessas();
  const panes = storage.getGestaoCursosPanes();

  const unitNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of units) m.set(u.id, u.name);
    return m;
  }, [units]);

  const caliberNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of calibers) m.set(c.id, c.name);
    return m;
  }, [calibers]);

  const vaultById = useMemo(() => {
    const m = new Map<string, { code: string; type: string; unitId?: string }>();
    for (const v of vaultSpaces) {
      m.set(v.id, { code: v.code, type: v.type, unitId: v.unitId });
    }
    return m;
  }, [vaultSpaces]);

  // Caixas disponíveis no cofre MEAF
  const caixasDisponiveis = useMemo(
    () => caixas.filter((c) => c.status === 'No Cofre'),
    [caixas]
  );

  // Estoques de munição MEAF (excluindo Provisório CFTP para entrega de aulas)
  const meafAmmoStocksRegular = useMemo(() => {
    return ammoStocks.filter((st) => {
      if (Number(st.quantity || 0) <= 0) return false;
      const uName = unitNameById.get(st.unitId || '') || '';
      if (!isMeafUnit(st.unitId, uName)) return false;
      const v = vaultById.get(st.vaultSpaceId || '');
      if (v && normKey(v.code) === 'PROVISORIOCFTP') return false;
      return true;
    });
  }, [ammoStocks, unitNameById, vaultById]);

  // Estoques no cofre Provisório CFTP
  const provisorioCftpStocks = useMemo(() => {
    return ammoStocks.filter((st) => {
      if (Number(st.quantity || 0) <= 0) return false;
      const v = vaultById.get(st.vaultSpaceId || '');
      return Boolean(v && normKey(v.code) === 'PROVISORIOCFTP');
    });
  }, [ammoStocks, vaultById]);

  // Cofres definitivos de Munição MEAF
  const meafAmmoVaultsDefinitivos = useMemo(() => {
    return vaultSpaces.filter((v) => {
      const uName = unitNameById.get(v.unitId || '') || '';
      if (!isMeafUnit(v.unitId, uName)) return false;
      const tNorm = normKey(v.type);
      if (!tNorm.includes('MUNIC')) return false;
      return normKey(v.code) !== 'PROVISORIOCFTP';
    });
  }, [vaultSpaces, unitNameById]);

  // Cofres de Armas MEAF (para retorno pós-manutenção)
  const meafWeaponVaults = useMemo(() => {
    return vaultSpaces.filter((v) => {
      const uName = unitNameById.get(v.unitId || '') || '';
      if (!isMeafUnit(v.unitId, uName)) return false;
      return normKey(v.type).includes('ARMA');
    });
  }, [vaultSpaces, unitNameById]);

  // Calcular todas as aulas do dia atual das matérias MEAF, TAP e DP em todos os cursos CFTP
  const allAllowedLessonsOfDay = useMemo<ScheduledDayLesson[]>(() => {
    const out: ScheduledDayLesson[] = [];
    const seen = new Set<string>();

    for (const course of cftpCourses) {
      const rows = Array.isArray(course.moduleSchedule) ? course.moduleSchedule : [];
      const plan: LessonPlan | undefined = course.lessonPlanId
        ? lessonPlans.find((p) => p.id === course.lessonPlanId)
        : undefined;

      // Contagem sequencial de aulas por turma + sigla no curso
      const orderedCourseRows = rows
        .map((r) => ({
          r,
          iso: normalizeDateIso(r.data),
          slotId: normalizeSlotKey(r.horario),
          turmaKey: normKey(r.turma),
          sigla: String(r.sigla || '').trim().toUpperCase()
        }))
        .filter((x) => x.iso && x.turmaKey && x.sigla)
        .sort(
          (a, b) =>
            a.iso.localeCompare(b.iso) ||
            SLOT_TIMES[a.slotId].order - SLOT_TIMES[b.slotId].order ||
            a.turmaKey.localeCompare(b.turmaKey)
        );

      const seqCounter = new Map<string, number>();

      for (const item of orderedCourseRows) {
        const seqKey = `${item.turmaKey}|${item.sigla}`;
        const aulaNum = (seqCounter.get(seqKey) || 0) + 1;
        seqCounter.set(seqKey, aulaNum);

        if (item.iso !== selectedDate) continue;
        const materiaCode = resolveAllowedMateria(item.sigla, String(item.r.disciplina || ''));
        if (!materiaCode) continue;

        const dedupKey = `${course.id}|${item.iso}|${item.slotId}|${item.turmaKey}|${item.sigla}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const slotMeta = SLOT_TIMES[item.slotId];
        const turmaObj = turmasCftpList.find(
          (t) => t.cursoId === course.id && normKey(t.turma) === item.turmaKey
        );
        const turmaLabel = turmaObj?.turma || String(item.r.turma || '').trim();

        const alunosCount = alunosTurmaCftp.filter(
          (a) =>
            (turmaObj && a.turmaCftpId === turmaObj.id) ||
            (a.cursoId === course.id && normKey(a.turma) === item.turmaKey)
        ).length;
        const qtdAlunos = alunosCount > 0 ? alunosCount : 30;

        // Encontrar equipe designada
        const matchedDesigs = designacoesCftpList.filter((d) => {
          if (d.cursoId !== course.id) return false;
          if (normKey(d.turma) !== item.turmaKey) return false;
          if (String(d.materia || '').trim().toUpperCase() !== item.sigla) return false;
          const p = normalizeDateIso(d.primeiraAula || '');
          const u = normalizeDateIso(d.ultimaAula || '');
          if (p && item.iso < p) return false;
          if (u && item.iso > u) return false;
          return true;
        });

        const profs: Array<{ id?: string; nome: string; masp?: string }> = [];
        let equipeApelido: string | undefined;
        for (const d of matchedDesigs) {
          const eq = equipesCftpList.find((e) => e.id === d.equipeId);
          if (!equipeApelido) equipeApelido = d.apelidoEquipe || eq?.apelidoEquipe;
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
            const matchedUser =
              (s.id ? allUsers.find((u) => u.id === s.id) : undefined) ||
              (cleanNome
                ? allUsers.find((u) => normPersonName(u.name) === normPersonName(cleanNome))
                : undefined);
            const resolvedName = matchedUser?.name || cleanNome;
            if (
              resolvedName &&
              !profs.some((p) => normPersonName(p.nome) === normPersonName(resolvedName))
            ) {
              profs.push({
                id: matchedUser?.id || s.id,
                nome: resolvedName,
                masp: matchedUser?.masp
              });
            }
          }
        }

        const firstProfId = profs.find((p) => p.id)?.id || allUsers[0]?.id || '';

        // Cruzar com plano de aula
        const planLesson = plan?.lessonsData?.find((l) => Number(l.lessonNumber) === aulaNum);
        const shotsStudent = Number(planLesson?.shotsPerStudent || 0);
        const shotsProf =
          planLesson?.instructorShots != null
            ? Number(planLesson.instructorShots)
            : shotsStudent > 0
              ? Math.ceil(shotsStudent / 2)
              : 0;
        const profCount = Math.max(1, profs.length);
        const munPrevista = shotsStudent > 0 ? qtdAlunos * shotsStudent + profCount * shotsProf : 0;
        const munSugerida10 = munPrevista > 0 ? Math.ceil(munPrevista * 1.1) : 0;
        const classificacao =
          planLesson?.classification || (munPrevista > 0 ? 'TIRO' : 'TEORICA');

        out.push({
          key: dedupKey,
          cursoId: course.id,
          cursoNome: course.name,
          planoAulaId: plan?.id,
          planoAulaNome: plan?.name,
          isoDate: item.iso,
          slotId: item.slotId,
          slotOrder: slotMeta.order,
          slotTitle: slotMeta.title,
          horarioInicio: slotMeta.start,
          horarioFim: slotMeta.end,
          turmaKey: item.turmaKey,
          turmaLabel,
          quantidadeAlunos: qtdAlunos,
          sigla: item.sigla,
          materiaCode,
          disciplina: String(item.r.disciplina || item.sigla).trim(),
          sala: String(item.r.sala || '').trim(),
          aulaNumero: aulaNum,
          tituloAula: planLesson?.title || planLesson?.description?.slice(0, 60) || `Aula ${aulaNum}`,
          classificacaoAula: classificacao,
          tirosPorAluno: shotsStudent,
          tirosPorProfessor: shotsProf,
          municaoPrevista: munPrevista,
          municaoSugerida10Pct: munSugerida10,
          professores: profs,
          primeiroProfessorUserId: firstProfId,
          equipeApelido
        });
      }
    }

    return out.sort(
      (a, b) =>
        a.slotOrder - b.slotOrder ||
        a.turmaLabel.localeCompare(b.turmaLabel, 'pt-BR', { numeric: true })
    );
  }, [cftpCourses, selectedDate, lessonPlans, turmasCftpList, alunosTurmaCftp, designacoesCftpList, equipesCftpList, allUsers]);

  const materiaCountsToday = useMemo(() => {
    const counts: Record<AllowedMateriaCode, number> = { MEAF: 0, TAP: 0, DP: 0 };
    for (const l of allAllowedLessonsOfDay) {
      counts[l.materiaCode] = (counts[l.materiaCode] || 0) + 1;
    }
    return counts;
  }, [allAllowedLessonsOfDay]);

  const lessonsOfDay = useMemo<ScheduledDayLesson[]>(() => {
    return allAllowedLessonsOfDay.filter((l) => selectedMaterias[l.materiaCode]);
  }, [allAllowedLessonsOfDay, selectedMaterias]);

  const toggleMateria = (code: AllowedMateriaCode) => {
    setSelectedMaterias((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  // Remessas já emitidas para a data selecionada
  const remessasDoDia = useMemo(() => {
    return remessas.filter(
      (r) =>
        r.status !== 'CANCELADA' &&
        (String(r.dataAula || '').slice(0, 10) === selectedDate ||
          String(r.createdAt || '').slice(0, 10) === selectedDate)
    );
  }, [remessas, selectedDate]);

  // Panes pendentes de recebimento / manutenção MEAF
  const panesPendentes = useMemo(
    () =>
      panes.filter((p) => {
        if (p.statusPane === 'MANUTENCAO_CONCLUIDA') return false;
        if (!paneSearch.trim()) return true;
        const q = paneSearch.toLowerCase();
        return (
          p.numeroSerieArma.toLowerCase().includes(q) ||
          (p.defeitoTipo || '').toLowerCase().includes(q) ||
          (p.professorRelatoNome || '').toLowerCase().includes(q)
        );
      }),
    [panes, paneSearch]
  );

  const panesConcluidas = useMemo(
    () => panes.filter((p) => p.statusPane === 'MANUTENCAO_CONCLUIDA').slice(0, 15),
    [panes]
  );

  const effectiveWeaponLesson = useMemo(() => {
    if (selectedWeaponLessonKey) {
      const found = allAllowedLessonsOfDay.find((l) => l.key === selectedWeaponLessonKey);
      if (found) return found;
    }
    return (
      allAllowedLessonsOfDay.find((l) => l.materiaCode === 'MEAF') ||
      allAllowedLessonsOfDay[0] ||
      null
    );
  }, [allAllowedLessonsOfDay, selectedWeaponLessonKey]);

  const getReceiverForLesson = (lesson: ScheduledDayLesson) =>
    receiverByLessonKey[lesson.key] || lesson.primeiroProfessorUserId || '';

  const getAmmoCfgForLesson = (lesson: ScheduledDayLesson) => {
    const existing = ammoConfigByLessonKey[lesson.key];
    if (existing) return existing;
    const defaultStock = meafAmmoStocksRegular[0];
    return {
      included: lesson.municaoSugerida10Pct > 0 && Boolean(defaultStock),
      estoqueMunicaoId: defaultStock?.id || '',
      quantidade: lesson.municaoSugerida10Pct > 0 ? lesson.municaoSugerida10Pct : 0
    };
  };

  const toggleBox = (boxId: string) => {
    setSelectedBoxIds((prev) =>
      prev.includes(boxId) ? prev.filter((x) => x !== boxId) : [...prev, boxId]
    );
  };

  const handleEmitirLoteDia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meafPassword.trim()) {
      showTopAlert('Digite sua senha MEAF para assinar como remetente dos recibos do dia.', 'warning');
      return;
    }

    const remessaArmasMateriais =
      effectiveWeaponLesson && selectedBoxIds.length > 0
        ? {
            cursoId: effectiveWeaponLesson.cursoId,
            cursoNome: effectiveWeaponLesson.cursoNome,
            turmaCodigo: effectiveWeaponLesson.turmaLabel,
            quantidadeAlunos: effectiveWeaponLesson.quantidadeAlunos,
            planoAulaId: effectiveWeaponLesson.planoAulaId,
            planoAulaNome: effectiveWeaponLesson.planoAulaNome,
            numeroAula: effectiveWeaponLesson.aulaNumero,
            tituloAula: effectiveWeaponLesson.tituloAula,
            classificacaoAula: effectiveWeaponLesson.classificacaoAula,
            horarioInicio: effectiveWeaponLesson.horarioInicio,
            horarioFim: effectiveWeaponLesson.horarioFim,
            salaAula: effectiveWeaponLesson.sala,
            siglaDisciplina: effectiveWeaponLesson.sigla,
            professorUserId: getReceiverForLesson(effectiveWeaponLesson),
            professoresEquipeNomes: effectiveWeaponLesson.professores.map((p) => p.nome).join(', '),
            caixaIds: selectedBoxIds,
            observacoes: `Recibo único de armas e materiais emitido via Aulas do Dia (${selectedDate}).`
          }
        : null;

    const remessasMunicoes = lessonsOfDay
      .map((lesson) => {
        const cfg = getAmmoCfgForLesson(lesson);
        if (!cfg.included || !cfg.estoqueMunicaoId || cfg.quantidade <= 0) return null;
        return {
          cursoId: lesson.cursoId,
          cursoNome: lesson.cursoNome,
          turmaCodigo: lesson.turmaLabel,
          quantidadeAlunos: lesson.quantidadeAlunos,
          planoAulaId: lesson.planoAulaId,
          planoAulaNome: lesson.planoAulaNome,
          numeroAula: lesson.aulaNumero,
          tituloAula: lesson.tituloAula,
          classificacaoAula: lesson.classificacaoAula,
          horarioInicio: lesson.horarioInicio,
          horarioFim: lesson.horarioFim,
          salaAula: lesson.sala,
          siglaDisciplina: lesson.sigla,
          professorUserId: getReceiverForLesson(lesson),
          professoresEquipeNomes: lesson.professores.map((p) => p.nome).join(', '),
          municoes: [
            {
              estoqueMunicaoId: cfg.estoqueMunicaoId,
              quantidadeEnviada: Math.trunc(Number(cfg.quantidade)),
              quantidadePrevista: lesson.municaoPrevista || Math.trunc(Number(cfg.quantidade))
            }
          ],
          observacoes: `Recibo individual de munições (sugestão +10%: ${lesson.municaoSugerida10Pct} un. para ${lesson.municaoPrevista} previstas).`
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (!remessaArmasMateriais && remessasMunicoes.length === 0) {
      showTopAlert('Selecione ao menos uma caixa de armas/materiais ou habilite a munição de ao menos uma aula.', 'warning');
      return;
    }

    setSubmittingBatch(true);
    try {
      const res = await storage.emitirLoteAulasDoDiaMeaf({
        dataAula: selectedDate,
        remetentePassword: meafPassword,
        remessaArmasMateriais,
        remessasMunicoes
      });

      if (!res.success) {
        showTopAlert(res.error || 'Erro ao emitir recibos do dia.', 'error');
        return;
      }

      await onRefresh();
      setMeafPassword('');
      setSelectedBoxIds([]);

      const updatedRemessas = storage.getGestaoCursosRemessas();
      const created = updatedRemessas.filter((r) => (res.remessaIds || []).includes(r.id));
      showTopAlert(
        `${created.length} recibo(s) emitido(s) com sucesso! Abrindo visualização separada por folha para impressão.`,
        'success'
      );
      if (created.length > 0) {
        setPrintRemessas(created);
      }
    } finally {
      setSubmittingBatch(false);
    }
  };

  const handleRealocarProvisorio = async (stockId: string, maxQty: number) => {
    const destId = reallocVaultByStockId[stockId] || meafAmmoVaultsDefinitivos[0]?.id || '';
    const qty = Math.min(maxQty, Math.max(1, Math.trunc(Number(reallocQtyByStockId[stockId] ?? maxQty))));
    if (!destId) {
      showTopAlert('Selecione um cofre definitivo de munições da MEAF.', 'warning');
      return;
    }
    setReallocLoadingId(stockId);
    try {
      const res = await storage.realocarMunicaoProvisorioCftp({
        estoqueOrigemId: stockId,
        cofreDestinoId: destId,
        quantidade: qty
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao realocar munição.', 'error');
        return;
      }
      showTopAlert(`Realocadas ${qty} munições para o cofre ${res.destinoCodigo}.`, 'success');
      await onRefresh();
    } finally {
      setReallocLoadingId(null);
    }
  };

  const handleConcluirManutencaoPane = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePaneModal) return;
    if (!manutDesc.trim()) {
      showTopAlert('Descreva a manutenção realizada na arma.', 'warning');
      return;
    }
    if (!manutPass.trim()) {
      showTopAlert('Digite sua senha MEAF para registrar a manutenção e retornar a arma ao cofre.', 'warning');
      return;
    }
    setManutSubmitting(true);
    try {
      const res = await storage.receberManutencaoPaneMeaf(activePaneModal.id, {
        manutencaoDescricao: manutDesc.trim(),
        cofreDestinoId: manutCofreId || undefined,
        meafPassword: manutPass
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao concluir manutenção.', 'error');
        return;
      }
      showTopAlert(
        `Manutenção registrada no histórico da arma S/N ${activePaneModal.numeroSerieArma}! +${res.tirosAdicionados || 0} tiros acumulados foram somados (total: ${res.totalShotsAfter || 0}). A arma voltou ao Cofre e só voltará a uma caixa quando você a incluir manualmente.`,
        'success'
      );
      setActivePaneModal(null);
      setManutDesc('');
      setManutPass('');
      await onRefresh();
    } finally {
      setManutSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation MEAF */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSubTab('lote')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition ${
              activeSubTab === 'lote'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Aulas do Dia &amp; Recibos</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('provisorio')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition ${
              activeSubTab === 'provisorio'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Provisório CFTP ({provisorioCftpStocks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('panes')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition ${
              activeSubTab === 'panes'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Armas com Pane ({panesPendentes.length})</span>
          </button>
        </div>

        {activeSubTab === 'lote' && (
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-mono font-bold text-amber-300 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 tabular-nums">
              Dia Atual: {formatIsoToBrDate(selectedDate)}
            </span>
            {remessasDoDia.length > 0 && (
              <button
                type="button"
                onClick={() => setPrintRemessas(remessasDoDia)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold whitespace-nowrap shrink-0 transition"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir Recibos do Dia ({remessasDoDia.length})</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* TAB 1: AULAS DO DIA & EMISSÃO SEPARADA POR FOLHA */}
      {activeSubTab === 'lote' && (
        <form onSubmit={handleEmitirLoteDia} className="space-y-5">
          {allAllowedLessonsOfDay.length === 0 ? (
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
              <CalendarDays className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-sm font-bold text-slate-200">
                Nenhuma aula de MEAF, TAP ou DP agendada no Calendário CFTP para hoje ({formatIsoToBrDate(selectedDate)}).
              </p>
              <p className="text-xs text-slate-400">
                Esta tela exibe exclusivamente as aulas programadas para a data atual das matérias <strong>MEAF</strong>, <strong>TAP</strong> e <strong>DP</strong>.
              </p>
            </div>
          ) : (
            <>
              {/* Bloco 1: 1 Recibo Único de Armas e Materiais */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <Crosshair className="w-4 h-4 text-amber-400 shrink-0" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-100">
                        1. Recibo Único de Armamento e Materiais (Folha Separada)
                      </h3>
                      <p className="text-xs text-slate-400">
                        Selecione uma aula de <strong>MEAF</strong>, <strong>TAP</strong> ou <strong>DP</strong> do dia — o recebedor padrão é o primeiro professor listado (editável).
                      </p>
                    </div>
                  </div>
                  <select
                    value={effectiveWeaponLesson?.key || ''}
                    onChange={(e) => setSelectedWeaponLessonKey(e.target.value)}
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                  >
                    {(['MEAF', 'TAP', 'DP'] as AllowedMateriaCode[]).map((code) => {
                      const groupLessons = allAllowedLessonsOfDay.filter((l) => l.materiaCode === code);
                      if (groupLessons.length === 0) return null;
                      return (
                        <optgroup key={code} label={`Matéria ${code} (${groupLessons.length})`}>
                          {groupLessons.map((l) => (
                            <option key={l.key} value={l.key}>
                              {l.horarioInicio} • Turma {l.turmaLabel} • Aula {l.aulaNumero} ({l.materiaCode})
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                </div>

                {caixasDisponiveis.length === 0 ? (
                  <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3.5 py-2.5">
                    Não há caixas com status &quot;No Cofre&quot; disponíveis no momento (verifique Gestão de Cursos).
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {caixasDisponiveis.map((box) => {
                      const checked = selectedBoxIds.includes(box.id);
                      return (
                        <button
                          key={box.id}
                          type="button"
                          onClick={() => toggleBox(box.id)}
                          className={`text-left rounded-xl border p-3 transition ${
                            checked
                              ? 'bg-amber-500/15 border-amber-500/60 text-slate-100'
                              : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold truncate">{box.nome}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 shrink-0">
                              {box.tipoCaixa === 'ARMAS' ? 'ARMAS' : 'MATERIAIS'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                            {box.itens.length} item(ns) no cofre
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Bloco 2: 1 Recibo de Munições por Aula (+10% sugerido) */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <Disc className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-100">
                        2. Recibos Individuais de Munições por Aula ({lessonsOfDay.length} aula(s) no dia)
                      </h3>
                      <p className="text-xs text-slate-400">
                        Exibindo aulas de <strong>MEAF</strong> por padrão — selecione também <strong>TAP</strong> ou <strong>DP</strong> quando necessário. Sugestão automática de <strong>+10%</strong> sobre a previsão da aula.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono uppercase text-slate-400 mr-1">Matérias:</span>
                    {(['MEAF', 'TAP', 'DP'] as AllowedMateriaCode[]).map((code) => {
                      const active = selectedMaterias[code];
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => toggleMateria(code)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition whitespace-nowrap ${
                            active
                              ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                              : 'bg-slate-950 border-slate-700 text-slate-400 hover:border-amber-500/50 hover:text-slate-100'
                          }`}
                        >
                          <span>{active ? '✓' : '+'} {code}</span>
                          <span className="font-mono text-[10px] opacity-80">({materiaCountsToday[code]})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-950/80 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="px-2.5 py-2.5 text-center w-10">Inc.</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Data</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Horário</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Turma</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Sala</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Professor Recebedor</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Lote Cofre Munições</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">Previsto / +10%</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">QTD Entrega</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {lessonsOfDay.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-6 text-center text-xs text-slate-400">
                            Nenhuma aula encontrada para as matérias marcadas acima hoje. Selecione <strong>MEAF</strong>, <strong>TAP</strong> ou <strong>DP</strong> nos botões do cabeçalho para listar as aulas correspondentes.
                          </td>
                        </tr>
                      ) : lessonsOfDay.map((lesson) => {
                        const cfg = getAmmoCfgForLesson(lesson);
                        const receiverId = getReceiverForLesson(lesson);
                        const horarioDesc = `${lesson.slotTitle} - ${formatHourHumanPt(lesson.horarioInicio)} às ${formatHourHumanPt(lesson.horarioFim)}`;
                        return (
                          <tr key={lesson.key} className="hover:bg-slate-950/50">
                            <td className="px-2.5 py-3 text-center">
                              <input
                                type="checkbox"
                                checked={cfg.included}
                                onChange={(e) =>
                                  setAmmoConfigByLessonKey((prev) => ({
                                    ...prev,
                                    [lesson.key]: { ...cfg, included: e.target.checked }
                                  }))
                                }
                                className="w-4 h-4 accent-amber-500 rounded"
                                aria-label={`Incluir Aula ${lesson.aulaNumero} da Turma ${lesson.turmaLabel}`}
                              />
                            </td>
                            <td className="px-3 py-3 font-mono font-bold text-slate-100 tabular-nums whitespace-nowrap">
                              {formatIsoToBrDate(lesson.isoDate)}
                            </td>
                            <td className="px-3 py-3 font-mono text-amber-300 tabular-nums whitespace-nowrap">
                              {horarioDesc}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <p className="font-bold text-slate-100">Turma {lesson.turmaLabel}</p>
                              <p className="text-[11px] text-slate-400">
                                Aula {lesson.aulaNumero} ({lesson.sigla}) • {lesson.quantidadeAlunos} al.
                              </p>
                            </td>
                            <td className="px-3 py-3 text-slate-200 whitespace-nowrap">
                              {lesson.sala || '—'}
                            </td>
                            <td className="px-3 py-3 min-w-[190px]">
                              <select
                                value={receiverId}
                                onChange={(e) =>
                                  setReceiverByLessonKey((prev) => ({
                                    ...prev,
                                    [lesson.key]: e.target.value
                                  }))
                                }
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                              >
                                {lesson.professores.length > 0 && (
                                  <optgroup label="Professores da Aula">
                                    {lesson.professores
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
                            </td>
                            <td className="px-3 py-3 min-w-[200px]">
                              <select
                                disabled={!cfg.included}
                                value={cfg.estoqueMunicaoId}
                                onChange={(e) =>
                                  setAmmoConfigByLessonKey((prev) => ({
                                    ...prev,
                                    [lesson.key]: { ...cfg, estoqueMunicaoId: e.target.value }
                                  }))
                                }
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 disabled:opacity-40 focus:border-amber-500 focus:outline-none"
                              >
                                <option value="">Selecione o lote...</option>
                                {meafAmmoStocksRegular.map((st) => {
                                  const calName = caliberNameById.get(st.caliberId) || st.caliberId;
                                  const vCode = vaultById.get(st.vaultSpaceId || '')?.code || 'Cofre';
                                  return (
                                    <option key={st.id} value={st.id}>
                                      {calName} • {vCode} (Saldo: {st.quantity})
                                    </option>
                                  );
                                })}
                              </select>
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                              <span className="text-slate-400 block">{lesson.municaoPrevista} prev.</span>
                              <span className="text-emerald-400 font-bold">{lesson.municaoSugerida10Pct} (+10%)</span>
                            </td>
                            <td className="px-3 py-3 text-right whitespace-nowrap">
                              <input
                                type="number"
                                min={0}
                                disabled={!cfg.included}
                                value={cfg.quantidade}
                                onChange={(e) =>
                                  setAmmoConfigByLessonKey((prev) => ({
                                    ...prev,
                                    [lesson.key]: {
                                      ...cfg,
                                      quantidade: Math.max(0, Math.trunc(Number(e.target.value || 0)))
                                    }
                                  }))
                                }
                                className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-right font-mono font-bold text-slate-100 tabular-nums disabled:opacity-40 focus:border-amber-500 focus:outline-none"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Assinatura do Remetente MEAF */}
              <div className="bg-slate-900/90 border border-amber-500/30 rounded-2xl p-4 flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Assinatura Eletrônica do Remetente (MEAF)</span>
                  </div>
                  <p className="text-xs text-slate-300">
                    <strong>{currentUser.name}</strong> • MASP {formatMasp(currentUser.masp)}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Ao confirmar, serão gerados recibos separados (1 folha de Armas/Materiais + 1 folha de Munições por aula).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      placeholder="Sua senha MEAF"
                      value={meafPassword}
                      onChange={(e) => setMeafPassword(e.target.value)}
                      className="bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingBatch}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 transition"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{submittingBatch ? 'Gerando Recibos...' : 'Emitir e Imprimir Recibos do Dia'}</span>
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Lista de recibos já emitidos hoje */}
          {remessasDoDia.length > 0 && (
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Recibos já emitidos em {selectedDate.split('-').reverse().join('/')} ({remessasDoDia.length})
                </h4>
                <button
                  type="button"
                  onClick={() => setPrintRemessas(remessasDoDia)}
                  className="text-xs font-bold text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimir lote completo (1 por folha)
                </button>
              </div>
              <div className="divide-y divide-slate-800/70">
                {remessasDoDia.map((r) => (
                  <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-amber-400">{r.protocolo}</span>
                      <span className="text-slate-400 mx-2">•</span>
                      <span className="font-semibold text-slate-100">
                        {r.tipoRecibo === 'ARMAS_MATERIAIS'
                          ? 'Armas/Materiais'
                          : r.tipoRecibo === 'SOBRA_MUNICOES'
                            ? 'Sobra Munições'
                            : 'Munições'}
                      </span>
                      <span className="text-slate-400 mx-2">•</span>
                      <span className="text-slate-300">
                        Turma {r.turmaCodigo} (Aula {r.numeroAula}) — Prof. {r.professorNome}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintRemessas([r])}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-[11px] flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3" /> Recibo
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      )}

      {/* TAB 2: COFRE PROVISÓRIO CFTP */}
      {activeSubTab === 'provisorio' && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Package className="w-4 h-4 text-amber-400" />
              Cofre &quot;Provisório CFTP&quot; — Sobras de Munições Devolvidas ao Setor MEAF
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Todas as sobras de munições recebidas por usuários MEAF entram automaticamente aqui até que você escolha para qual cofre definitivo retornarão.
            </p>
          </div>

          {provisorioCftpStocks.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Nenhuma munição aguardando realocação no cofre <strong>Provisório CFTP</strong>.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/80 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-3 py-2.5">Calibre / Especificação</th>
                    <th className="px-3 py-2.5 text-right">Saldo Provisório</th>
                    <th className="px-3 py-2.5">Cofre Definitivo MEAF</th>
                    <th className="px-3 py-2.5 text-right">Qtd. Mover</th>
                    <th className="px-3 py-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {provisorioCftpStocks.map((st) => {
                    const calName = caliberNameById.get(st.caliberId) || st.caliberId;
                    const maxQty = Number(st.quantity || 0);
                    const chosenDest = reallocVaultByStockId[st.id] || meafAmmoVaultsDefinitivos[0]?.id || '';
                    const chosenQty = reallocQtyByStockId[st.id] ?? maxQty;
                    return (
                      <tr key={st.id} className="hover:bg-slate-950/40">
                        <td className="px-3 py-3">
                          <p className="font-bold text-slate-100">{calName}</p>
                          <p className="text-[11px] text-slate-400">
                            {[st.fabricante, st.tipoMunicao, st.lote ? `Lote ${st.lote}` : ''].filter(Boolean).join(' • ') || '—'}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold text-amber-400 tabular-nums">
                          {maxQty} un.
                        </td>
                        <td className="px-3 py-3">
                          <select
                            value={chosenDest}
                            onChange={(e) =>
                              setReallocVaultByStockId((prev) => ({ ...prev, [st.id]: e.target.value }))
                            }
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                          >
                            {meafAmmoVaultsDefinitivos.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.code} {v.shortDescription ? `— ${v.shortDescription}` : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <input
                            type="number"
                            min={1}
                            max={maxQty}
                            value={chosenQty}
                            onChange={(e) =>
                              setReallocQtyByStockId((prev) => ({
                                ...prev,
                                [st.id]: Math.max(1, Math.min(maxQty, Math.trunc(Number(e.target.value || 1))))
                              }))
                            }
                            className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-right font-mono text-slate-100 tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-3 text-right">
                          <button
                            type="button"
                            disabled={reallocLoadingId === st.id}
                            onClick={() => handleRealocarProvisorio(st.id, maxQty)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs whitespace-nowrap transition"
                          >
                            {reallocLoadingId === st.id ? 'Movendo...' : 'Transferir p/ Cofre'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ARMAS COM PANE AGUARDANDO RECEBIMENTO / MANUTENÇÃO MEAF */}
      {activeSubTab === 'panes' && (
        <div className="space-y-4">
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400" />
                  Armas Retiradas de Caixa por Defeito — Recebimento e Manutenção MEAF
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ao concluir a manutenção, o registro é gravado no histórico da arma, os tiros acumulados são somados automaticamente e a arma retorna ao Cofre (fora da caixa até inclusão manual).
                </p>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar série, defeito..."
                  value={paneSearch}
                  onChange={(e) => setPaneSearch(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {panesPendentes.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nenhuma arma com defeito pendente de manutenção no setor MEAF.
              </div>
            ) : (
              <div className="space-y-2.5">
                {panesPendentes.map((p) => (
                  <div
                    key={p.id}
                    className="bg-slate-950/70 border border-red-500/30 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-100">
                          {p.tipoArma} {p.modeloArma} • S/N <span className="font-mono text-amber-300">{p.numeroSerieArma}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-red-300 text-[10px] font-bold">
                          Defeito: {p.defeitoTipo}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-mono tabular-nums">
                          +{p.tirosAcumuladosTotal} tiros acumulados p/ computar
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">{buildPaneReceiptSentence(p)}</p>
                      {p.defeitoDescricao && (
                        <p className="text-[11px] text-slate-400">Observação do professor: {p.defeitoDescricao}</p>
                      )}
                      <p className="text-[11px] text-slate-500 font-mono">
                        Caixa de origem: {p.caixaNome || 'N/I'} • Relatado em {formatTimestamp(p.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePaneModal(p);
                        setManutDesc('');
                        setManutCofreId(meafWeaponVaults[0]?.id || '');
                        setManutPass('');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 transition"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>Receber &amp; Registrar Manutenção</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {panesConcluidas.length > 0 && (
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Manutenções de Pane Concluídas Recentemente
              </h4>
              <div className="divide-y divide-slate-800/70">
                {panesConcluidas.map((p) => (
                  <div key={p.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-emerald-400">S/N {p.numeroSerieArma}</span>
                      <span className="text-slate-400 mx-1.5">•</span>
                      <span className="text-slate-200">{p.defeitoTipo}</span>
                      <span className="text-slate-400 mx-1.5">•</span>
                      <span className="text-slate-400">{p.manutencaoDescricao}</span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 inline mr-1" />
                      {p.recebidaMeafPorNome} • +{p.tirosAcumuladosTotal} tiros computados
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL RECEBIMENTO & MANUTENÇÃO DE ARMA COM PANE */}
      {activePaneModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConcluirManutencaoPane}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <div className="border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-100">
                Receber Arma com Pane &amp; Registrar Manutenção MEAF
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {activePaneModal.tipoArma} {activePaneModal.modeloArma} • S/N{' '}
                <strong className="text-amber-300 font-mono">{activePaneModal.numeroSerieArma}</strong> • Defeito:{' '}
                <strong className="text-red-300">{activePaneModal.defeitoTipo}</strong>
              </p>
            </div>

            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 text-xs space-y-1">
              <p className="text-slate-300">
                Tiros acumulados que serão somados automaticamente ao histórico da arma ao concluir:{' '}
                <strong className="font-mono text-amber-400">{activePaneModal.tirosAcumuladosTotal} disparos</strong>
              </p>
              <p className="text-[11px] text-slate-400">
                A arma voltará para status <strong>No Cofre</strong> e não retornará automaticamente à caixa até ser movida por um usuário MEAF.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Descrição da manutenção executada *
              </label>
              <textarea
                rows={3}
                required
                value={manutDesc}
                onChange={(e) => setManutDesc(e.target.value)}
                placeholder="Ex.: Substituição da mola do extrator, limpeza de câmara e teste funcional aprovado."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Cofre de Armas de Destino (MEAF)
              </label>
              <select
                value={manutCofreId}
                onChange={(e) => setManutCofreId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="">Cofre de origem original da arma</option>
                {meafWeaponVaults.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.code} {v.shortDescription ? `— ${v.shortDescription}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Sua Senha (Usuário MEAF: {currentUser.name}) *
              </label>
              <input
                type="password"
                required
                value={manutPass}
                onChange={(e) => setManutPass(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setActivePaneModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={manutSubmitting}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                {manutSubmitting ? 'Salvando...' : 'Concluir Manutenção & Retornar ao Cofre'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL DE RECIBOS SEPARADOS POR FOLHA */}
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
