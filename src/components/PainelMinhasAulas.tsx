import React, { useEffect, useMemo, useState } from 'react';
import {
  User,
  AcademyCourse,
  LessonPlan,
  EquipeProfessoresCursoFormacao,
  DesignacaoEquipeTurmaCftp,
  TurmaCftp,
  GestaoCursosRemessa,
  GestaoCursosDefeitoTipo,
  DEFAULT_SYSTEM_LOGO
} from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import { showTopAlert } from './TopLayerAlert';
import { ModalRecibosMovimentacaoAula, buildPaneReceiptSentence } from './ModalRecibosMovimentacaoAula';
import {
  normCftpTurmaKey,
  normPersonName,
  formatHourHumanPt,
  resolveLessonPlanForCourseSubject,
  roundSuggestedCourseAmmo
} from '../utils/cftpScheduleFormat';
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
  ArrowRight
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
  isoDate: string;
  brDate: string;
  slotId: 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5';
  slotOrder: number;
  slotTitle: string;
  horarioInicio: string;
  horarioFim: string;
  startDateObj: Date;
  endDateObj: Date;
  turmaKey: string;
  turmaLabel: string;
  sigla: string;
  disciplina: string;
  sala: string;
  aulaNumero: number;
  tituloAula: string;
  classificacaoAula: string;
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
  const [activeLessonKey, setActiveLessonKey] = useState<string | null>(null);

  // Estado de confirmação / edição de professores ao Iniciar Aula
  const [confirmedProfNames, setConfirmedProfNames] = useState<string[]>([]);
  const [addProfUserId, setAddProfUserId] = useState<string>('');
  const [startSignPassword, setStartSignPassword] = useState<string>('');
  const [startingClass, setStartingClass] = useState<boolean>(false);

  // Modal de Pane / Defeito
  const [showPaneModal, setShowPaneModal] = useState<boolean>(false);
  const [paneSerial, setPaneSerial] = useState<string>('');
  const [paneDefeito, setPaneDefeito] = useState<GestaoCursosDefeitoTipo>('Ejeção');
  const [paneDesc, setPaneDesc] = useState<string>('');
  const [paneTirosAula, setPaneTirosAula] = useState<number>(0);
  const [paneSubmitting, setPaneSubmitting] = useState<boolean>(false);

  // Modal de Fechar Aula (somente assinatura do professor logado — recebedor assina na própria conta)
  const [showCloseModal, setShowCloseModal] = useState<boolean>(false);
  const [closeTirosPorArma, setCloseTirosPorArma] = useState<number>(0);
  const [closeDestinoArmas, setCloseDestinoArmas] = useState<'PROXIMO_PROFESSOR' | 'SETOR_MEAF' | 'NENHUM'>('SETOR_MEAF');
  const [closeLocalArmas, setCloseLocalArmas] = useState<'COFRE_ESTANDE' | 'EM_MAOS'>('COFRE_ESTANDE');
  const [closeNextProfArmasId, setCloseNextProfArmasId] = useState<string>('');
  const [closeDestinoSobra, setCloseDestinoSobra] = useState<'PROXIMO_PROFESSOR' | 'SETOR_MEAF' | 'SEM_SOBRA'>('SEM_SOBRA');
  const [closeNextProfSobraId, setCloseNextProfSobraId] = useState<string>('');
  const [closeMeafUserId, setCloseMeafUserId] = useState<string>('');
  const [closeOutgoingPassword, setCloseOutgoingPassword] = useState<string>('');
  const [closeObs, setCloseObs] = useState<string>('');
  const [sobraByRmId, setSobraByRmId] = useState<Record<string, number>>({});
  const [closingClass, setClosingClass] = useState<boolean>(false);

  // Modal de assinatura de repasse/remessa pendente destinada diretamente ao usuário logado
  const [directSignRemessa, setDirectSignRemessa] = useState<GestaoCursosRemessa | null>(null);
  const [directSignPassword, setDirectSignPassword] = useState<string>('');
  const [directSigning, setDirectSigning] = useState<boolean>(false);

  // Modal de recibos gerados
  const [printRemessas, setPrintRemessas] = useState<GestaoCursosRemessa[] | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const allUsers = storage.getAllUsers();
  const units = storage.getAllUnits();
  const lessonPlans = storage.getLessonPlans();
  const alunosTurmaCftp = storage.getAlunosTurmaCftp();
  const remessas = storage.getGestaoCursosRemessas();
  const panes = storage.getGestaoCursosPanes();

  const unitNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of units) m.set(u.id, u.name);
    return m;
  }, [units]);

  const meafUsers = useMemo(
    () => allUsers.filter((u) => isMeafUnit(u.unitId, unitNameById.get(u.unitId || ''))),
    [allUsers, unitNameById]
  );

  // Montar todas as aulas do usuário logado em ordem cronológica + detectar próxima aula consecutiva
  const myLessons = useMemo<UserLessonRow[]>(() => {
    const uid = String(currentUser.id || '').trim();
    const uNameNorm = normPersonName(currentUser.name);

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
        const aulaNum = (seqCounter.get(seqKey) || 0) + 1;
        seqCounter.set(seqKey, aulaNum);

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
        let isMine = false;
        for (const d of matchedDesigs) {
          const eq = equipesCftpList.find((e) => e.id === d.equipeId);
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
              (cleanNome
                ? allUsers.find((u) => normPersonName(u.name) === normPersonName(cleanNome))
                : undefined);
            const resolvedName = mu?.name || cleanNome;
            const resolvedId = mu?.id || s.id;
            if (
              (uid && resolvedId && String(resolvedId).trim() === uid) ||
              (uNameNorm && resolvedName && normPersonName(resolvedName) === uNameNorm)
            ) {
              isMine = true;
            }
            if (
              resolvedName &&
              !profs.some((p) => normPersonName(p.nome) === normPersonName(resolvedName))
            ) {
              profs.push({ id: resolvedId, nome: resolvedName, masp: mu?.masp });
            }
          }
        }

        // Também considerar minha se houver remessa atribuída diretamente ao usuário logado ou à equipe confirmada
        const hasDirectRemessa = remessas.some((rem) => {
          if (rem.status === 'CANCELADA') return false;
          const sameDate = !rem.dataAula || String(rem.dataAula).slice(0, 10) === item.iso;
          if (!sameDate) return false;
          if (normKey(rem.turmaCodigo) !== item.turmaKey) return false;
          if (Number(rem.numeroAula) !== aulaNum) return false;
          const sameSigla =
            !rem.siglaDisciplina ||
            String(rem.siglaDisciplina).trim().toUpperCase() === item.sigla;
          if (!sameSigla) return false;
          if (uid && rem.professorUserId === uid) return true;
          if (uNameNorm && normPersonName(rem.professorNome) === uNameNorm) return true;
          const equipeJoined = normPersonName(
            `${rem.professoresConfirmados || ''} ${rem.professoresEquipeNomes || ''}`
          );
          if (uNameNorm && equipeJoined.includes(uNameNorm)) return true;
          return false;
        });
        if (hasDirectRemessa) isMine = true;

        const slotMeta = SLOT_DEF[item.slotId];
        // Adota SOMENTE o Mapa/Plano de Aula pertencente exclusivamente à matéria desta aula
        const plan: LessonPlan | undefined = resolveLessonPlanForCourseSubject(
          course,
          lessonPlans,
          item.sigla,
          String(item.r.disciplina || '')
        );
        const planLesson = plan?.lessonsData?.find((l) => Number(l.lessonNumber) === aulaNum);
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
          cursoNome: course.name,
          isoDate: item.iso,
          brDate: formatBr(item.iso),
          slotId: item.slotId,
          slotOrder: slotMeta.order,
          slotTitle: slotMeta.title,
          horarioInicio: slotMeta.start,
          horarioFim: slotMeta.end,
          startDateObj: buildLocalDate(item.iso, slotMeta.start),
          endDateObj: buildLocalDate(item.iso, slotMeta.end),
          turmaKey: item.turmaKey,
          turmaLabel,
          sigla: item.sigla,
          disciplina: String(item.r.disciplina || item.sigla).trim(),
          sala: String(item.r.sala || '').trim(),
          aulaNumero: aulaNum,
          tituloAula: planLesson?.title || `Aula ${aulaNum}`,
          classificacaoAula: planLesson?.classification || (munPrev > 0 ? 'TIRO' : 'TEORICA'),
          tirosPorAluno: shotsStudent,
          municaoPrevista: munPrev,
          municaoSugerida10Pct: munSugerida10,
          professores: profs,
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
    remessas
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

  const todayIso = useMemo(() => {
    const d = new Date(nowTs);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }, [nowTs]);

  const filteredLessons = useMemo(() => {
    if (filterScope === 'hoje') return myLessons.filter((l) => l.isoDate === todayIso);
    if (filterScope === 'proximas') return myLessons.filter((l) => l.isoDate >= todayIso);
    return myLessons;
  }, [myLessons, filterScope, todayIso]);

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

  const activeLesson = useMemo(
    () => myLessons.find((l) => l.key === activeLessonKey) || null,
    [myLessons, activeLessonKey]
  );

  const activeLessonRemessas = useMemo(
    () => (activeLesson ? getRemessasForLesson(activeLesson) : []),
    [activeLesson, remessas]
  );

  const activeWeaponRemessa = useMemo(
    () =>
      activeLessonRemessas.find(
        (r) =>
          (r.caixas && r.caixas.length > 0) ||
          r.tipoRecibo === 'ARMAS_MATERIAIS' ||
          r.tipoRecibo === 'COMPLETO'
      ) || activeLessonRemessas[0] || null,
    [activeLessonRemessas]
  );

  const activeAmmoRemessas = useMemo(
    () => activeLessonRemessas.filter((r) => (r.municoes || []).length > 0),
    [activeLessonRemessas]
  );

  const activeWeaponSerials = useMemo(() => {
    const list: Array<{ serial: string; label: string; caixaNome: string }> = [];
    for (const r of activeLessonRemessas) {
      for (const cx of r.caixas || []) {
        for (const it of cx.itensSnapshot || []) {
          if (it.tipoItem === 'ARMA' && it.weaponSerialNumber && !(it as any).retiradaPane) {
            list.push({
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

  const openLessonWorkspace = (lesson: UserLessonRow) => {
    if (lesson.isoDate < todayIso) {
      showTopAlert('Aulas de dias anteriores já constam como encerradas e não podem ser abertas.', 'warning');
      return;
    }
    setActiveLessonKey(lesson.key);
    const rems = getRemessasForLesson(lesson);
    const existingConfirmed = rems.find((r) => r.professoresConfirmados)?.professoresConfirmados;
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

    const pendingRems = activeLessonRemessas.filter(
      (r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR'
    );
    if (pendingRems.length > 0 && !startSignPassword.trim()) {
      showTopAlert(
        'Há materiais/munições aguardando assinatura de recebimento (incluindo cofre do estande). Informe sua senha para assinar e receber ao iniciar a aula.',
        'warning'
      );
      return;
    }

    const primaryRem = activeLessonRemessas[0];
    if (!primaryRem) {
      showTopAlert(
        `Professores confirmados (${confirmedProfNames.join(', ')}). Nenhum recibo de material/munição vinculado ainda — aula acompanhada pelo cronômetro oficial.`,
        'success'
      );
      return;
    }

    setStartingClass(true);
    try {
      const res = await storage.iniciarAulaRemessa(primaryRem.id, {
        professoresConfirmados: confirmedProfNames.join(', '),
        siblingRemessaIds: activeLessonRemessas.slice(1).map((r) => r.id),
        professorPassword: startSignPassword || undefined
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao iniciar aula.', 'error');
        return;
      }
      showTopAlert(
        pendingRems.length > 0
          ? 'Recebimento assinado, professores confirmados e aula iniciada com sucesso!'
          : 'Professores confirmados e aula iniciada!',
        'success'
      );
      setStartSignPassword('');
      await onRefresh();
    } finally {
      setStartingClass(false);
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
    setPaneSubmitting(true);
    try {
      const res = await storage.registrarPaneArmaRemessa(activeWeaponRemessa.id, {
        numeroSerie: paneSerial.trim(),
        defeitoTipo: paneDefeito,
        defeitoDescricao: paneDesc.trim().slice(0, 200) || undefined,
        tirosNaAula: Math.max(0, Math.trunc(Number(paneTirosAula || 0)))
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao registrar pane na arma.', 'error');
        return;
      }
      showTopAlert(
        `${res.fraseRecibo} (Caixa "${res.caixaNome}" identificada automaticamente; ${res.tirosAcumuladosTotal} tiros acumulados para cômputo pós-manutenção MEAF).`,
        'success'
      );
      setShowPaneModal(false);
      setPaneSerial('');
      setPaneDesc('');
      setPaneTirosAula(0);
      await onRefresh();
    } finally {
      setPaneSubmitting(false);
    }
  };

  const openCloseClassModal = () => {
    if (!activeLesson) return;
    setCloseTirosPorArma(activeLesson.tirosPorAluno || 0);
    const hasBoxes = activeLessonRemessas.some((r) => (r.caixas || []).length > 0);
    const hasNext = Boolean(activeLesson.nextLesson);
    const nextProfId = activeLesson.nextLesson?.professores.find((p) => p.id)?.id || '';

    setCloseDestinoArmas(hasBoxes ? (hasNext ? 'PROXIMO_PROFESSOR' : 'SETOR_MEAF') : 'NENHUM');
    setCloseLocalArmas('COFRE_ESTANDE');
    setCloseNextProfArmasId(nextProfId);

    const initSobras: Record<string, number> = {};
    for (const r of activeAmmoRemessas) {
      for (const m of r.municoes || []) {
        initSobras[m.id] = 0;
      }
    }
    setSobraByRmId(initSobras);
    setCloseDestinoSobra('SEM_SOBRA');
    setCloseNextProfSobraId(nextProfId);
    setCloseMeafUserId('');
    setCloseOutgoingPassword('');
    setCloseObs('');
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

  const handleConfirmCloseClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLesson) return;
    const primaryRem = activeWeaponRemessa || activeLessonRemessas[0];
    if (!primaryRem) {
      showTopAlert('Não há remessa ativa vinculada a esta aula para encerrar.', 'warning');
      return;
    }
    if (!closeOutgoingPassword.trim()) {
      showTopAlert('Informe sua senha para assinar o fechamento da aula.', 'warning');
      return;
    }

    const sobrasPayload: Array<{ remessaMunicaoId: string; quantidadeUtilizada: number; quantidadeSobra: number }> = [];
    for (const r of activeAmmoRemessas) {
      for (const m of r.municoes || []) {
        const sobra = Math.min(Number(m.quantidadeEnviada || 0), Math.max(0, Math.trunc(Number(sobraByRmId[m.id] || 0))));
        sobrasPayload.push({
          remessaMunicaoId: m.id,
          quantidadeUtilizada: Math.max(0, Number(m.quantidadeEnviada || 0) - sobra),
          quantidadeSobra: sobra
        });
      }
    }

    const effectiveDestinoSobra = totalSobraInformada > 0 ? closeDestinoSobra : 'SEM_SOBRA';
    if (totalSobraInformada > 0 && effectiveDestinoSobra === 'SEM_SOBRA') {
      showTopAlert(
        'Você informou sobra de munições! Escolha se a sobra será entregue EM MÃOS ao próximo professor ou devolvida ao Setor MEAF (Provisório CFTP).',
        'warning'
      );
      return;
    }

    setClosingClass(true);
    try {
      const res = await storage.fecharAulaRemessa(primaryRem.id, {
        professorPassword: closeOutgoingPassword,
        tirosNaAulaPorArma: Math.max(0, Math.trunc(Number(closeTirosPorArma || 0))),
        weaponRemessaId: activeWeaponRemessa?.id,
        ammoRemessaIds: activeAmmoRemessas.map((r) => r.id),
        destinoArmas: closeDestinoArmas,
        localEntregaArmas: closeLocalArmas,
        proximoProfessorArmasId: closeNextProfArmasId || undefined,
        proximaAulaInfo: activeLesson.nextLesson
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
        proximoProfessorSobraId: closeNextProfSobraId || undefined,
        observacoesDevolucao: closeObs.trim() || undefined
      });

      if (!res.success) {
        showTopAlert(res.error || 'Erro ao fechar aula.', 'error');
        return;
      }

      await onRefresh();
      setShowCloseModal(false);

      const updatedRemessas = storage.getGestaoCursosRemessas();
      const generated = updatedRemessas.filter((r) => (res.generatedRemessaIds || []).includes(r.id));
      const notes: string[] = [];
      if (res.pendingNextProfReceipt) {
        notes.push('O próximo professor deve logar na própria conta para assinar o recebimento.');
      }
      if (res.pendingMeafReceipt) {
        notes.push('A devolução aguarda login e assinatura de um usuário vinculado à unidade MEAF.');
      }
      showTopAlert(`Aula fechada com sucesso!${notes.length > 0 ? ' ' + notes.join(' ') : ''}`, 'success');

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
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-100">
            Minhas Aulas — {currentUser.name}
          </h3>
          <p className="text-xs text-slate-400">
            Aulas de hoje ({formatBr(todayIso)}) em que você consta como professor no CFTP — gerencie materiais, armas e munições de cada aula.
          </p>
        </div>

        <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-bold shrink-0">
          {(
            [
              ['hoje', `Hoje (${myLessons.filter((l) => l.isoDate === todayIso).length})`],
              ['proximas', 'Hoje e Próximas'],
              ['todas', `Todas (${myLessons.length})`]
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
                    Turma {rem.turmaCodigo} • Aula {rem.numeroAula} ({rem.tipoRecibo === 'SOBRA_MUNICOES' ? 'Sobra de Munições' : 'Armamento/Materiais'})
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

      {/* PAINEL DA AULA ATIVA / INICIAR AULA (QUANDO SELECIONADA) */}
      {activeLesson && (() => {
        const isPastDay = activeLesson.isoDate < todayIso;
        const msToStart = activeLesson.startDateObj.getTime() - nowTs;
        const msToEnd = activeLesson.endDateObj.getTime() - nowTs;
        const within30MinOfEnd = msToEnd <= 30 * 60 * 1000;
        const isStarted = activeLessonRemessas.some((r) => r.status === 'AULA_INICIADA' || Boolean(r.aulaIniciadaEm));
        const isClosed =
          isPastDay ||
          (activeLessonRemessas.length > 0 &&
            activeLessonRemessas.every(
              (r) =>
                r.status === 'DEVOLVIDA' ||
                r.status === 'AULA_ENCERRADA' ||
                r.status === 'AGUARDANDO_RECEBIMENTO_MEAF'
            ));
        const pendingSignRems = activeLessonRemessas.filter((r) => r.status === 'AGUARDANDO_ASSINATURA_PROFESSOR');
        const activePanes = panes.filter((p) =>
          activeLessonRemessas.some((r) => r.id === p.remessaId)
        );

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
                    Turma {activeLesson.turmaLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300">
                    {activeLesson.sala || 'Sala / Estande'}
                  </span>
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
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span>1. Confirmar ou Alterar Professores da Aula</span>
                </div>
                {isStarted && (
                  <span className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Aula Iniciada
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {confirmedProfNames.map((name) => (
                  <span
                    key={name}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-100"
                  >
                    <span>{name}</span>
                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => setConfirmedProfNames((prev) => prev.filter((p) => p !== name))}
                        className="text-slate-400 hover:text-red-400"
                        title="Remover professor"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              {!isClosed && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={addProfUserId}
                    onChange={(e) => setAddProfUserId(e.target.value)}
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none min-w-[220px]"
                  >
                    <option value="">Adicionar / substituir professor...</option>
                    {allUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({formatMasp(u.masp)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const u = allUsers.find((x) => x.id === addProfUserId);
                      if (u && !confirmedProfNames.includes(u.name)) {
                        setConfirmedProfNames((prev) => [...prev, u.name]);
                        setAddProfUserId('');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar
                  </button>
                </div>
              )}
            </div>

            {/* 2. Materiais, Armas e Munições Adquiridos para esta Aula */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                  <Package className="w-4 h-4 text-cyan-400" />
                  <span>2. Materiais, Armamento e Munições da Aula</span>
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
                <p className="text-xs text-slate-400">
                  {activeLesson.municaoSugerida10Pct > 0 ? (
                    <>
                      Nenhum material ou munição foi despachado ainda para esta aula (sugestão de munição com +10%:{' '}
                      <strong className="font-mono text-emerald-400">{activeLesson.municaoSugerida10Pct} un.</strong>).
                    </>
                  ) : (
                    'Nenhum material ou munição vinculado a esta aula.'
                  )}
                </p>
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
                            <span className="font-bold text-slate-100">
                              {rem.tipoRecibo === 'ARMAS_MATERIAIS'
                                ? 'Armas e Materiais'
                                : rem.tipoRecibo === 'SOBRA_MUNICOES'
                                  ? 'Sobra de Munições (Em Mãos)'
                                  : rem.tipoRecibo === 'MUNICOES'
                                    ? 'Munições da Aula'
                                    : 'Remessa Completa'}
                            </span>
                            {rem.localEntrega === 'COFRE_ESTANDE' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-amber-300 text-[10px] font-bold">
                                <MapPin className="w-3 h-3" /> Cofre do Estande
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

              {/* Assinatura / Confirmação de Início */}
              {!isClosed && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    {pendingSignRems.length > 0 && (
                      <div className="relative">
                        <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          placeholder="Sua senha p/ assinar recebimento"
                          value={startSignPassword}
                          onChange={(e) => setStartSignPassword(e.target.value)}
                          className="bg-slate-900 border border-amber-500/40 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none min-w-[230px]"
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={startingClass}
                      onClick={handleConfirmStartClass}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs whitespace-nowrap transition"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>
                        {startingClass
                          ? 'Confirmando...'
                          : pendingSignRems.length > 0
                            ? 'Confirmar Professores, Assinar Recebimento e Iniciar'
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
                          setPaneTirosAula(0);
                          setShowPaneModal(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 font-bold text-xs whitespace-nowrap transition"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Reportar Pane / Defeito</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={openCloseClassModal}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap transition"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Fechar Aula</span>
                    </button>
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
                    Turma <strong>{activeLesson.nextLesson.turmaLabel}</strong> • Aula {activeLesson.nextLesson.aulaNumero} ({activeLesson.nextLesson.sala || activeLesson.sala})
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
      {filteredLessons.length === 0 ? (
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-8 text-center">
          <Clock className="w-8 h-8 text-slate-500 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-200">
            {filterScope === 'hoje'
              ? `Você não possui aulas designadas para hoje (${formatBr(todayIso)}).`
              : 'Nenhuma aula encontrada neste filtro.'}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Alterne para &quot;Hoje e Próximas&quot; ou &quot;Todas&quot; para consultar todo o seu cronograma no Curso de Formação.
          </p>
        </div>
      ) : (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/90 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Horário</th>
                  <th className="px-4 py-3">Turma</th>
                  <th className="px-4 py-3">Sala / Local</th>
                  <th className="px-4 py-3">Disciplina / Professores</th>
                  <th className="px-4 py-3 text-right">Materiais / Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredLessons.map((lesson) => {
                  const msToStart = lesson.startDateObj.getTime() - nowTs;
                  const msToEnd = lesson.endDateObj.getTime() - nowTs;
                  const minutesToStart = msToStart / 60000;
                  const isToday = lesson.isoDate === todayIso;
                  const isPastDay = lesson.isoDate < todayIso;
                  const lessonRems = getRemessasForLesson(lesson);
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
                  const isStarted = lessonRems.some((r) => r.status === 'AULA_INICIADA' || Boolean(r.aulaIniciadaEm));
                  const hasPendingMeafReturn = lessonRems.some((r) => r.status === 'AGUARDANDO_RECEBIMENTO_MEAF');
                  const isClosed =
                    isPastDay ||
                    (lessonRems.length > 0 &&
                      lessonRems.every(
                        (r) =>
                          r.status === 'DEVOLVIDA' ||
                          r.status === 'AULA_ENCERRADA' ||
                          r.status === 'AGUARDANDO_RECEBIMENTO_MEAF'
                      ));
                  // Aulas de dias anteriores constam como encerradas e nunca podem ser abertas.
                  // Para hoje/futuras, libera "Iniciar Aula" faltando <= 1h para o início (ou se já estiver ativa/com material recebido/pendente).
                  const canStartNow =
                    !isClosed && !isPastDay && (minutesToStart <= 60 || isStarted || lessonRems.length > 0);
                  const slotDesc = `${lesson.slotTitle} - ${formatHourHumanPt(lesson.horarioInicio)} às ${formatHourHumanPt(lesson.horarioFim)}`;

                  return (
                    <tr
                      key={lesson.key}
                      className={`hover:bg-slate-950/50 transition ${
                        activeLessonKey === lesson.key
                          ? 'bg-amber-500/10'
                          : pendingSignCount > 0
                            ? 'bg-amber-500/[0.04]'
                            : isPastDay
                              ? 'opacity-75'
                              : ''
                      }`}
                    >
                      <td className="px-4 py-3 font-mono font-bold text-slate-100 tabular-nums whitespace-nowrap">
                        {lesson.brDate}
                      </td>
                      <td className="px-4 py-3 font-mono text-amber-300 tabular-nums whitespace-nowrap">
                        {slotDesc}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-200 whitespace-nowrap">
                        Turma {lesson.turmaLabel}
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
                          {pendingSignCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/45 text-amber-300 text-[10px] font-bold">
                              <ShieldCheck className="w-3 h-3" />
                              Recibo pendente ({pendingSignCount})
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
                                hasPendingMeafReturn
                                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                                  : isPastDay && lessonRems.length === 0
                                    ? 'bg-slate-800/80 border-slate-700 text-slate-400'
                                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                              }`}
                            >
                              {hasPendingMeafReturn ? 'Aguardando MEAF' : 'Encerrada'}
                            </span>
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
                            onClick={() => openLessonWorkspace(lesson)}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold text-xs whitespace-nowrap transition ${
                              pendingSignCount > 0
                                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                : isStarted
                                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            }`}
                          >
                            {pendingSignCount > 0 ? (
                              <ShieldCheck className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {pendingSignCount > 0
                                ? isStarted
                                  ? 'Assinar Recibo Pendente'
                                  : 'Receber Materiais / Iniciar'
                                : isStarted
                                  ? 'Gerir Aula / Materiais'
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
                              <span>Gerir Materiais</span>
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
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Tiros aprox. nesta aula (até a pane)
                </label>
                <input
                  type="number"
                  min={0}
                  value={paneTirosAula}
                  onChange={(e) => setPaneTirosAula(Math.max(0, Math.trunc(Number(e.target.value || 0))))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 tabular-nums focus:border-red-500 focus:outline-none"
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

      {/* MODAL FECHAR AULA (ARMAS/MATERIAIS + SOBRA DE MUNIÇÕES + TIROS ACUMULADOS) */}
      {showCloseModal && activeLesson && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <form
            onSubmit={handleConfirmCloseClass}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl my-auto"
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-100">
                  Fechar Aula — Turma {activeLesson.turmaLabel} (Aula {activeLesson.aulaNumero})
                </h3>
                <p className="text-xs text-slate-400">
                  Informe o destino das armas/materiais e das sobras de munições para gerar os recibos oficiais.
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
              {/* Tiros por arma nesta aula (para acúmulo automático até retorno ao cofre) */}
              {activeWeaponRemessa && (activeWeaponRemessa.caixas || []).length > 0 && (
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
                      onClick={() => setCloseDestinoArmas('PROXIMO_PROFESSOR')}
                      className={`p-3 rounded-xl border text-left text-xs transition ${
                        closeDestinoArmas === 'PROXIMO_PROFESSOR'
                          ? 'bg-amber-500/15 border-amber-500 text-slate-100'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <span className="font-bold block">Professor da Próxima Aula</span>
                      <span className="text-[11px] opacity-80">Cofre do Estande ou Em Mãos</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCloseDestinoArmas('SETOR_MEAF')}
                      className={`p-3 rounded-xl border text-left text-xs transition ${
                        closeDestinoArmas === 'SETOR_MEAF'
                          ? 'bg-emerald-500/15 border-emerald-500 text-slate-100'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <span className="font-bold block">Devolver no Setor MEAF</span>
                      <span className="text-[11px] opacity-80">Recebido por usuário MEAF (retorna ao cofre)</span>
                    </button>
                  </div>

                  {closeDestinoArmas === 'PROXIMO_PROFESSOR' && (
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
                          O recibo será emitido com indicação <strong>&quot;EM MÃOS&quot;</strong>. Você não informa a senha de outro usuário — o próximo professor deverá logar no sistema com a própria conta para assinar o recebimento em <strong>Minhas Aulas</strong>.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 2. Sobras de Munições (NÃO podem ficar no cofre do estande!) */}
              {activeAmmoRemessas.length > 0 && (
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h4 className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                    <Disc className="w-4 h-4" /> 2. Prestação de Contas e Sobras de Munições
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Munições de sobra <strong>NÃO podem ser deixadas no cofre do estande</strong>: devem ser entregues <strong>Em Mãos</strong> ao professor da aula imediatamente posterior ou devolvidas ao setor físico MEAF (entra em <strong>Provisório CFTP</strong>).
                  </p>

                  <div className="space-y-2">
                    {activeAmmoRemessas.flatMap((r) =>
                      (r.municoes || []).map((m) => (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-bold text-slate-100">{m.calibreNome}</span>
                            <span className="text-slate-400 ml-2 font-mono">
                              Entregue: {m.quantidadeEnviada} un.
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="text-slate-400">Sobra:</label>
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
                      ))
                    )}
                  </div>

                  {totalSobraInformada > 0 && (
                    <div className="space-y-3 pt-2 border-t border-slate-800">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCloseDestinoSobra('PROXIMO_PROFESSOR')}
                          className={`p-3 rounded-xl border text-left text-xs ${
                            closeDestinoSobra === 'PROXIMO_PROFESSOR'
                              ? 'bg-amber-500/15 border-amber-500 text-slate-100'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          <span className="font-bold block">Próximo Professor (Somente Em Mãos)</span>
                          <span className="text-[11px] opacity-80">Gera recibo separado de sobra (assinatura obrigatória)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCloseDestinoSobra('SETOR_MEAF')}
                          className={`p-3 rounded-xl border text-left text-xs ${
                            closeDestinoSobra === 'SETOR_MEAF'
                              ? 'bg-emerald-500/15 border-emerald-500 text-slate-100'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          <span className="font-bold block">Devolver no Setor MEAF</span>
                          <span className="text-[11px] opacity-80">Entra automaticamente no cofre Provisório CFTP</span>
                        </button>
                      </div>

                      {closeDestinoSobra === 'PROXIMO_PROFESSOR' && (
                        <div className="space-y-2.5">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">
                              Próximo Professor (Recebe Em Mãos) *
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
                            Será gerado um recibo separado de sobra de munições (<strong>Em Mãos</strong>). O próximo professor deverá logar no sistema com a própria conta para assinar o recebimento em <strong>Minhas Aulas</strong>.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 3. Encaminhamento para o Setor MEAF (sem senha de outro usuário — MEAF loga para assinar) */}
              {(closeDestinoArmas === 'SETOR_MEAF' ||
                (totalSobraInformada > 0 && closeDestinoSobra === 'SETOR_MEAF')) && (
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
                    Você não precisa informar a senha do servidor MEAF. Ao fechar a aula com a sua própria senha, a devolução ficará pendente até que um usuário vinculado à unidade <strong>MEAF</strong> faça login no sistema e confirme o recebimento (retornando armas/materiais ao cofre e alocando sobras no <strong>Provisório CFTP</strong>).
                  </p>
                </div>
              )}

              {/* Observações & Assinatura do Professor que fecha */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Observações do fechamento (opcional)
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
                    Sua Senha ({currentUser.name}) para assinar o fechamento da aula *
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
                {closingClass ? 'Fechando Aula...' : 'Confirmar Fechamento & Gerar Recibo'}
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
                  Turma {directSignRemessa.turmaCodigo} • Aula {directSignRemessa.numeroAula}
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
