import React, { useEffect, useMemo, useState } from 'react';
import {
  User,
  AcademyCourse,
  EquipeProfessoresCursoFormacao,
  DesignacaoEquipeTurmaCftp,
  TurmaCftp,
  GestaoCursosPermuta,
  isMeafUnitObj
} from '../types';
import { storage } from '../services/storage';
import { formatMasp, formatTimestamp } from '../utils/masks';
import {
  normCftpTurmaKey,
  normPersonName,
  normalizeSubjectCode,
  formatIsoToBrDate
} from '../utils/cftpScheduleFormat';
import { showTopAlert } from './TopLayerAlert';
import {
  ArrowLeftRight,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  KeyRound,
  History,
  UserCheck,
  Users,
  Filter,
  Search,
  Send,
  X,
  Calendar,
  FileCheck2
} from 'lucide-react';

export interface PainelPermutasAulasProps {
  currentUser: User;
  cftpCourses: AcademyCourse[];
  equipesCftpList: EquipeProfessoresCursoFormacao[];
  designacoesCftpList: DesignacaoEquipeTurmaCftp[];
  turmasCftpList: TurmaCftp[];
  initialTab?: 'solicitar' | 'assinaturas' | 'historico';
  onRefresh?: () => Promise<void> | void;
}

const SLOT_DEF: Record<string, { order: number; title: string; start: string; end: string }> = {
  slot1: { order: 1, title: '1º Horário', start: '08:00', end: '09:40' },
  slot2: { order: 2, title: '2º Horário', start: '10:00', end: '11:40' },
  slot3: { order: 3, title: '3º Horário', start: '14:00', end: '15:40' },
  slot4: { order: 4, title: '4º Horário', start: '16:00', end: '17:40' },
  slot5: { order: 5, title: '5º Horário', start: '18:00', end: '19:40' }
};

function normalizeIso(raw?: string | null): string {
  const s = String(raw || '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

function normalizeSlotId(raw?: string | null): 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' {
  const s = String(raw || '').toLowerCase().trim();
  if (s.includes('08') || s.includes('1º') || s === 'slot1') return 'slot1';
  if (s.includes('10') || s.includes('2º') || s === 'slot2') return 'slot2';
  if (s.includes('14') || s.includes('3º') || s === 'slot3') return 'slot3';
  if (s.includes('16') || s.includes('4º') || s === 'slot4') return 'slot4';
  if (s.includes('18') || s.includes('5º') || s === 'slot5') return 'slot5';
  return 'slot1';
}

export function canUserViewHistoricoPermutas(user: User | null | undefined): boolean {
  if (!user) return false;
  const active = String(user.activeRole || user.role || '');
  if (active === 'Armeiro' || active === 'Administrador' || active === 'Geral') return true;
  if (Array.isArray(user.roles)) {
    return user.roles.some((r) => r === 'Armeiro' || r === 'Administrador' || r === 'Geral');
  }
  return false;
}

interface ScheduledSwappableLesson {
  key: string;
  aulaChave: string;
  cursoId: string;
  cursoNome: string;
  cursoModulo: string;
  cursoAno: number;
  turmaId?: string;
  turmaCodigo: string;
  turmaKey: string;
  sigla: string;
  disciplina: string;
  numeroAula: number;
  isoDate: string;
  brDate: string;
  slotId: string;
  slotOrder: number;
  horarioInicio: string;
  horarioFim: string;
  sala: string;
}

export const PainelPermutasAulas: React.FC<PainelPermutasAulasProps> = ({
  currentUser,
  cftpCourses,
  equipesCftpList,
  designacoesCftpList,
  turmasCftpList,
  initialTab = 'solicitar',
  onRefresh
}) => {
  const [syncTick, setSyncTick] = useState(0);
  useEffect(() => {
    const unsub = storage.subscribe(() => setSyncTick((t) => t + 1));
    return unsub;
  }, []);
  void syncTick;

  const allUsers = storage.getAllUsers();
  const units = storage.getAllUnits();
  const permutas = storage.getGestaoCursosPermutas();

  const canViewHistorico = canUserViewHistoricoPermutas(currentUser);
  const currentUserUnit = units.find((u) => u.id === currentUser.unitId);
  const isMeafUser =
    currentUser.unitId === 'unit-acad-meaf' ||
    isMeafUnitObj(currentUserUnit);

  const [activeTab, setActiveTab] = useState<'solicitar' | 'assinaturas' | 'historico'>(
    initialTab === 'historico' && !canViewHistorico ? 'solicitar' : initialTab
  );

  useEffect(() => {
    if (initialTab === 'historico' && !canViewHistorico) {
      setActiveTab('solicitar');
    } else {
      setActiveTab(initialTab);
    }
  }, [initialTab, canViewHistorico]);

  // --- Estado: Solicitar Permuta ---
  const [reqCourseId, setReqCourseId] = useState<string>('TODOS');
  const [reqSearch, setReqSearch] = useState<string>('');
  const [selectedLessonKey, setSelectedLessonKey] = useState<string>('');
  const [selectedSubstituteId, setSelectedSubstituteId] = useState<string>('');
  const [reqMotivo, setReqMotivo] = useState<string>('');
  const [reqPassword, setReqPassword] = useState<string>('');
  const [submittingReq, setSubmittingReq] = useState<boolean>(false);

  // --- Estado: Modal Assinar / Indeferir ---
  const [actionModal, setActionModal] = useState<{
    permuta: GestaoCursosPermuta;
    acao: 'ASSINAR' | 'INDEFERIR';
  } | null>(null);
  const [actionPassword, setActionPassword] = useState<string>('');
  const [actionMotivoIndef, setActionMotivoIndef] = useState<string>('');
  const [submittingAction, setSubmittingAction] = useState<boolean>(false);

  // --- Estado: Histórico de Permutas (Armeiro & Admin) ---
  const [histFilterMode, setHistFilterMode] = useState<'USUARIO' | 'TURMA'>('USUARIO');
  const [histUserId, setHistUserId] = useState<string>('TODOS');
  const [histAno, setHistAno] = useState<string>('TODOS');
  const [histModulo, setHistModulo] = useState<string>('TODOS');
  const [histTurma, setHistTurma] = useState<string>('TODAS');
  const [histStatus, setHistStatus] = useState<'TODOS' | 'DEFERIDA' | 'PENDENTE' | 'INDEFERIDA'>('TODOS');

  // --- Aulas em que o usuário logado está escalado (incluindo aulas assumidas por permuta deferida) ---
  const mySwappableLessons = useMemo<ScheduledSwappableLesson[]>(() => {
    const uid = String(currentUser.id || '').trim();
    const uNameNorm = normPersonName(currentUser.name);
    const list: ScheduledSwappableLesson[] = [];
    const seen = new Set<string>();

    for (const course of cftpCourses) {
      const rawRows = Array.isArray(course.moduleSchedule) ? course.moduleSchedule : [];
      const courseAno =
        Number((course.startDate || '').slice(0, 4)) ||
        new Date().getFullYear();
      const courseModulo = String(course.module || course.name || '').trim();

      const sortedRows = rawRows
        .map((r) => ({
          r,
          iso: normalizeIso(r.data),
          slotId: normalizeSlotId(r.horario),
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
        const aulaNum = (seqCounter.get(seqKey) || 0) + 1;
        seqCounter.set(seqKey, aulaNum);

        const dedupKey = `${course.id}|${item.iso}|${item.slotId}|${item.turmaKey}|${item.sigla}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const turmaObj = turmasCftpList.find(
          (t) => t.cursoId === course.id && normCftpTurmaKey(t.turma) === item.turmaKey
        );
        const turmaCodigo = turmaObj?.turma || String(item.r.turma || '').trim();

        const matchedDesigs = designacoesCftpList.filter((d) => {
          if (d.cursoId !== course.id) return false;
          if (normCftpTurmaKey(d.turma) !== item.turmaKey) return false;
          if (String(d.materia || '').trim().toUpperCase() !== item.sigla) return false;
          const p = normalizeIso(d.primeiraAula || '');
          const u = normalizeIso(d.ultimaAula || '');
          if (p && item.iso < p) return false;
          if (u && item.iso > u) return false;
          return true;
        });

        let assignedToMe = matchedDesigs.some((d) => {
          const eq = equipesCftpList.find((e) => e.id === d.equipeId);
          const slots = [
            { id: eq?.equipe01Id, nome: d.equipe01 || eq?.equipe01 },
            { id: eq?.equipe02Id, nome: d.equipe02 || eq?.equipe02 },
            { id: eq?.equipe03Id, nome: d.equipe03 || eq?.equipe03 },
            { id: eq?.equipe04Id, nome: d.equipe04 || eq?.equipe04 },
            { id: eq?.equipe05Id, nome: d.equipe05 || eq?.equipe05 },
            { id: eq?.equipe06Id, nome: d.equipe06 || eq?.equipe06 }
          ];
          return slots.some(
            (s) =>
              (uid && s.id && String(s.id).trim() === uid) ||
              (uNameNorm && s.nome && normPersonName(s.nome) === uNameNorm)
          );
        });

        // Aplica permutas deferidas para saber se o usuário cedeu ou assumiu esta aula
        const approvedForLesson = permutas.filter((p) => {
          if (p.status !== 'DEFERIDA') return false;
          if (p.aulaChave === dedupKey) return true;
          return (
            p.dataAula === item.iso &&
            normCftpTurmaKey(p.turmaCodigo) === item.turmaKey &&
            Number(p.numeroAula) === aulaNum &&
            (!p.siglaDisciplina || String(p.siglaDisciplina).trim().toUpperCase() === item.sigla) &&
            (!p.cursoId || p.cursoId === course.id)
          );
        });

        for (const perm of approvedForLesson) {
          const isSol =
            (uid && perm.solicitanteUserId === uid) ||
            (uNameNorm && normPersonName(perm.solicitanteNome) === uNameNorm);
          const isSub =
            (uid && perm.substitutoUserId === uid) ||
            (uNameNorm && normPersonName(perm.substitutoNome) === uNameNorm);
          if (isSol) assignedToMe = false;
          if (isSub) assignedToMe = true;
        }

        if (!assignedToMe) continue;

        const slotMeta = SLOT_DEF[item.slotId];
        list.push({
          key: dedupKey,
          aulaChave: dedupKey,
          cursoId: course.id,
          cursoNome: course.name,
          cursoModulo: courseModulo,
          cursoAno: Number(item.iso.slice(0, 4)) || courseAno,
          turmaId: turmaObj?.id,
          turmaCodigo,
          turmaKey: item.turmaKey,
          sigla: item.sigla,
          disciplina: String(item.r.disciplina || item.sigla).trim(),
          numeroAula: aulaNum,
          isoDate: item.iso,
          brDate: formatIsoToBrDate(item.iso),
          slotId: item.slotId,
          slotOrder: slotMeta.order,
          horarioInicio: slotMeta.start,
          horarioFim: slotMeta.end,
          sala: String(item.r.sala || '').trim()
        });
      }
    }

    return list.sort(
      (a, b) =>
        a.isoDate.localeCompare(b.isoDate) ||
        a.slotOrder - b.slotOrder ||
        a.turmaCodigo.localeCompare(b.turmaCodigo, 'pt-BR', { numeric: true })
    );
  }, [currentUser, cftpCourses, designacoesCftpList, equipesCftpList, turmasCftpList, permutas]);

  const filteredMyLessons = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return mySwappableLessons.filter((l) => {
      if (reqCourseId !== 'TODOS' && l.cursoId !== reqCourseId) return false;
      if (q) {
        const hay = `${l.brDate} ${l.turmaCodigo} aula ${l.numeroAula} ${l.sigla} ${l.cursoNome}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mySwappableLessons, reqCourseId, reqSearch]);

  const selectedLesson = useMemo(
    () => mySwappableLessons.find((l) => l.key === selectedLessonKey) || null,
    [mySwappableLessons, selectedLessonKey]
  );

  // Professores elegíveis para substituição: todos os usuários do sistema que são professores da Acadepol
  // vinculados à matéria do usuário que está criando a permuta (excluindo ele mesmo)
  const requesterSubjectCode = useMemo(
    () =>
      normalizeSubjectCode(
        currentUser.teacherSubject || selectedLesson?.sigla || '',
        selectedLesson?.disciplina || ''
      ),
    [currentUser.teacherSubject, selectedLesson]
  );

  const eligibleSubstitutes = useMemo(() => {
    const uid = String(currentUser.id || '').trim();
    const uNameNorm = normPersonName(currentUser.name);
    return allUsers
      .filter((u) => {
        if (!u.isTeacher) return false;
        if (u.id === uid || normPersonName(u.name) === uNameNorm) return false;
        if (requesterSubjectCode) {
          const uSubj = normalizeSubjectCode(u.teacherSubject, u.teacherSubject);
          if (uSubj !== requesterSubjectCode) return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [allUsers, currentUser, requesterSubjectCode]);

  // --- Permutas pendentes de assinatura para o usuário logado ---
  const pendingToSignList = useMemo(() => {
    const uid = String(currentUser.id || '').trim();
    return permutas.filter((p) => {
      if (p.status !== 'PENDENTE') return false;
      const needsSubSign = p.substitutoUserId === uid && !p.assinaturaSubstitutoHash;
      const needsMeafSign =
        isMeafUser &&
        !p.assinaturaMeafHash &&
        p.solicitanteUserId !== uid &&
        (p.substitutoUserId !== uid || Boolean(p.assinaturaSubstitutoHash));
      return needsSubSign || needsMeafSign;
    });
  }, [permutas, currentUser.id, isMeafUser]);

  const myOwnPendingList = useMemo(() => {
    const uid = String(currentUser.id || '').trim();
    const uNameNorm = normPersonName(currentUser.name);
    return permutas.filter((p) => {
      if (p.status !== 'PENDENTE') return false;
      const isInvolved =
        p.solicitanteUserId === uid ||
        p.substitutoUserId === uid ||
        normPersonName(p.solicitanteNome) === uNameNorm ||
        normPersonName(p.substitutoNome) === uNameNorm;
      return isInvolved && !pendingToSignList.some((x) => x.id === p.id);
    });
  }, [permutas, currentUser, pendingToSignList]);

  // --- Histórico de Permutas (filtros Armeiro / Admin) ---
  const historicoYears = useMemo(() => {
    const ys = new Set<number>();
    for (const c of cftpCourses) {
      const y = Number((c.startDate || '').slice(0, 4));
      if (y >= 2000) ys.add(y);
    }
    for (const p of permutas) {
      const y = p.cursoAno || Number((p.dataAula || '').slice(0, 4));
      if (y >= 2000) ys.add(y);
    }
    return Array.from(ys).sort((a, b) => b - a);
  }, [cftpCourses, permutas]);

  const historicoModulos = useMemo(() => {
    const mods = new Set<string>();
    for (const c of cftpCourses) {
      const y = Number((c.startDate || '').slice(0, 4));
      if (histAno !== 'TODOS' && y && String(y) !== histAno) continue;
      const label = String(c.module || c.name || '').trim();
      if (label) mods.add(label);
    }
    for (const p of permutas) {
      const y = p.cursoAno || Number((p.dataAula || '').slice(0, 4));
      if (histAno !== 'TODOS' && y && String(y) !== histAno) continue;
      const label = String(p.cursoModulo || p.cursoNome || '').trim();
      if (label) mods.add(label);
    }
    return Array.from(mods).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }, [cftpCourses, permutas, histAno]);

  const historicoTurmas = useMemo(() => {
    const turmasSet = new Set<string>();
    for (const t of turmasCftpList) {
      const crs = cftpCourses.find((c) => c.id === t.cursoId);
      const y = Number((crs?.startDate || '').slice(0, 4));
      const mod = String(crs?.module || crs?.name || '').trim();
      if (histAno !== 'TODOS' && y && String(y) !== histAno) continue;
      if (histModulo !== 'TODOS' && mod !== histModulo) continue;
      if (t.turma) turmasSet.add(t.turma.trim());
    }
    for (const p of permutas) {
      const y = p.cursoAno || Number((p.dataAula || '').slice(0, 4));
      const mod = String(p.cursoModulo || p.cursoNome || '').trim();
      if (histAno !== 'TODOS' && y && String(y) !== histAno) continue;
      if (histModulo !== 'TODOS' && mod !== histModulo) continue;
      if (p.turmaCodigo) turmasSet.add(p.turmaCodigo.trim());
    }
    return Array.from(turmasSet).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }, [turmasCftpList, cftpCourses, permutas, histAno, histModulo]);

  const historicoUsersOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; masp?: string }>();
    for (const u of allUsers) {
      if (u.isTeacher) {
        map.set(u.id, { id: u.id, name: u.name, masp: u.masp });
      }
    }
    for (const p of permutas) {
      if (p.solicitanteUserId && !map.has(p.solicitanteUserId)) {
        map.set(p.solicitanteUserId, {
          id: p.solicitanteUserId,
          name: p.solicitanteNome,
          masp: p.solicitanteMasp || undefined
        });
      }
      if (p.substitutoUserId && !map.has(p.substitutoUserId)) {
        map.set(p.substitutoUserId, {
          id: p.substitutoUserId,
          name: p.substitutoNome,
          masp: p.substitutoMasp || undefined
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [allUsers, permutas]);

  const filteredHistorico = useMemo(() => {
    return permutas.filter((p) => {
      if (histStatus !== 'TODOS' && p.status !== histStatus) return false;
      if (histFilterMode === 'USUARIO') {
        if (histUserId !== 'TODOS') {
          const target = historicoUsersOptions.find((u) => u.id === histUserId);
          const targetNorm = target ? normPersonName(target.name) : '';
          const matchSol =
            p.solicitanteUserId === histUserId ||
            (targetNorm && normPersonName(p.solicitanteNome) === targetNorm);
          const matchSub =
            p.substitutoUserId === histUserId ||
            (targetNorm && normPersonName(p.substitutoNome) === targetNorm);
          if (!matchSol && !matchSub) return false;
        }
      } else {
        const y = p.cursoAno || Number((p.dataAula || '').slice(0, 4));
        const mod = String(p.cursoModulo || p.cursoNome || '').trim();
        if (histAno !== 'TODOS' && String(y) !== histAno) return false;
        if (histModulo !== 'TODOS' && mod !== histModulo) return false;
        if (histTurma !== 'TODAS' && normCftpTurmaKey(p.turmaCodigo) !== normCftpTurmaKey(histTurma)) {
          return false;
        }
      }
      return true;
    });
  }, [permutas, histStatus, histFilterMode, histUserId, historicoUsersOptions, histAno, histModulo, histTurma]);

  // --- Handlers ---
  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLesson) {
      showTopAlert('Selecione a aula que deseja permutar.', 'warning');
      return;
    }
    if (!selectedSubstituteId) {
      showTopAlert('Selecione o professor substituto que assumirá a aula.', 'warning');
      return;
    }
    if (!reqPassword.trim()) {
      showTopAlert('Informe sua senha eletrônica para confirmar a solicitação.', 'warning');
      return;
    }

    setSubmittingReq(true);
    try {
      const res = await storage.criarPermutaAula({
        password: reqPassword,
        substitutoUserId: selectedSubstituteId,
        cursoId: selectedLesson.cursoId,
        cursoNome: selectedLesson.cursoNome,
        cursoModulo: selectedLesson.cursoModulo,
        cursoAno: selectedLesson.cursoAno,
        turmaId: selectedLesson.turmaId,
        turmaCodigo: selectedLesson.turmaCodigo,
        siglaDisciplina: selectedLesson.sigla,
        disciplinaNome: selectedLesson.disciplina,
        numeroAula: selectedLesson.numeroAula,
        dataAula: selectedLesson.isoDate,
        slotId: selectedLesson.slotId,
        horarioInicio: selectedLesson.horarioInicio,
        horarioFim: selectedLesson.horarioFim,
        salaAula: selectedLesson.sala,
        aulaChave: selectedLesson.aulaChave,
        motivo: reqMotivo.trim() || undefined
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao solicitar permuta.', 'error');
        return;
      }
      showTopAlert(
        `Solicitação de permuta ${res.permuta?.protocolo || ''} registrada! Aguardando assinatura eletrônica do substituto e do setor MEAF.`,
        'success'
      );
      setSelectedLessonKey('');
      setSelectedSubstituteId('');
      setReqMotivo('');
      setReqPassword('');
      setActiveTab('assinaturas');
      if (onRefresh) await onRefresh();
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    if (!actionPassword.trim()) {
      showTopAlert('Informe sua senha eletrônica para confirmar.', 'warning');
      return;
    }
    if (actionModal.acao === 'INDEFERIR' && !actionMotivoIndef.trim()) {
      showTopAlert('Informe o motivo do indeferimento.', 'warning');
      return;
    }

    setSubmittingAction(true);
    try {
      const res = await storage.assinarOuIndeferirPermuta(actionModal.permuta.id, {
        password: actionPassword,
        acao: actionModal.acao,
        motivoIndeferimento: actionModal.acao === 'INDEFERIR' ? actionMotivoIndef.trim() : undefined
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao processar assinatura da permuta.', 'error');
        return;
      }
      const st = res.permuta?.status;
      showTopAlert(
        st === 'DEFERIDA'
          ? `Permuta ${res.permuta?.protocolo} DEFERIDA! A carga horária e a escala da aula foram atualizadas automaticamente.`
          : st === 'INDEFERIDA'
            ? `Permuta ${res.permuta?.protocolo} indeferida com registro em histórico.`
            : `Assinatura registrada na permuta ${res.permuta?.protocolo}. Aguardando a outra assinatura obrigatória.`,
        'success'
      );
      setActionModal(null);
      setActionPassword('');
      setActionMotivoIndef('');
      if (onRefresh) await onRefresh();
    } finally {
      setSubmittingAction(false);
    }
  };

  const renderStatusBadge = (status: GestaoCursosPermuta['status']) => {
    if (status === 'DEFERIDA') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
          <CheckCircle2 className="w-3 h-3" /> Deferida
        </span>
      );
    }
    if (status === 'INDEFERIDA') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-red-500/15 border border-red-500/40 text-red-300 text-[11px] font-bold">
          <XCircle className="w-3 h-3" /> Indeferida
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold">
        <Clock className="w-3 h-3" /> Pendente
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho e Navegação Interna */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <ArrowLeftRight className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">
                Permutas e Trocas de Professores
              </h3>
              <p className="text-xs text-slate-400">
                Solicite substituições com assinatura eletrônica dupla (Professor Substituto + Setor MEAF) e consulte o histórico.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setActiveTab('solicitar')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeTab === 'solicitar'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Solicitar Permuta</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('assinaturas')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeTab === 'assinaturas'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Assinaturas Pendentes</span>
              {pendingToSignList.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-black font-mono ${
                    activeTab === 'assinaturas'
                      ? 'bg-slate-950 text-amber-400'
                      : 'bg-amber-500 text-slate-950'
                  }`}
                >
                  {pendingToSignList.length}
                </span>
              )}
            </button>

            {canViewHistorico && (
              <button
                type="button"
                onClick={() => setActiveTab('historico')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                  activeTab === 'historico'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Histórico de Permutas</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* TAB 1: SOLICITAR PERMUTA */}
      {activeTab === 'solicitar' && (
        <form
          onSubmit={handleSubmitRequest}
          className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-5"
        >
          <div className="border-b border-slate-800 pb-3">
            <h4 className="text-sm font-extrabold text-slate-100">
              1. Escolha a aula prevista que deseja permutar
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">
              A troca vale somente para a aula selecionada e depende da assinatura eletrônica do substituto e de um usuário do setor MEAF.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Filtrar por Curso CFTP
              </label>
              <select
                value={reqCourseId}
                onChange={(e) => setReqCourseId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="TODOS">Todos os Cursos CFTP</option>
                {cftpCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.module || c.name} — {c.code}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-7">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Buscar por data, turma ou aula
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
                  placeholder="Ex.: 15/04/2026, IP-01, Aula 3..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {filteredMyLessons.length === 0 ? (
            <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-6 text-center text-xs text-slate-400">
              Nenhuma aula encontrada para <strong className="text-slate-200">{currentUser.name}</strong> com os filtros atuais.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[300px] overflow-y-auto pr-1">
              {filteredMyLessons.map((lesson) => {
                const isSelected = selectedLessonKey === lesson.key;
                const hasPending = permutas.some(
                  (p) =>
                    p.status === 'PENDENTE' &&
                    p.aulaChave === lesson.aulaChave &&
                    p.solicitanteUserId === currentUser.id
                );
                return (
                  <button
                    key={lesson.key}
                    type="button"
                    disabled={hasPending}
                    onClick={() => setSelectedLessonKey(lesson.key)}
                    className={`text-left rounded-2xl border p-3 transition space-y-1 ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-400 text-white'
                        : hasPending
                          ? 'bg-slate-950/40 border-slate-800/80 text-slate-500 opacity-60 cursor-not-allowed'
                          : 'bg-slate-950/80 border-slate-800 text-slate-200 hover:border-amber-500/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-extrabold text-amber-300">
                        {lesson.brDate} • {lesson.horarioInicio}–{lesson.horarioFim}
                      </span>
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                        {lesson.sigla}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white">
                      Turma {lesson.turmaCodigo} — Aula {lesson.numeroAula}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {lesson.cursoModulo || lesson.cursoNome}
                      {lesson.sala ? ` • ${lesson.sala}` : ''}
                    </div>
                    {hasPending && (
                      <div className="text-[10px] font-bold text-amber-400">
                        Permuta já solicitada (pendente)
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Passo 2: Escolher Professor Substituto + Assinatura Eletrônica */}
          <div className="border-t border-slate-800 pt-4 space-y-4">
            <h4 className="text-sm font-extrabold text-slate-100">
              2. Indicar Professor Substituto e Assinar Solicitação
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Professor que irá para a aula no meu lugar{' '}
                  {requesterSubjectCode ? `(${requesterSubjectCode} — Acadepol)` : ''}
                </label>
                <select
                  value={selectedSubstituteId}
                  onChange={(e) => setSelectedSubstituteId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                  required
                >
                  <option value="">
                    {eligibleSubstitutes.length > 0
                      ? 'Selecione o professor substituto...'
                      : `Nenhum outro professor da Acadepol vinculado à matéria ${requesterSubjectCode || 'selecionada'}`}
                  </option>
                  {eligibleSubstitutes.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({formatMasp(u.masp)}) — {u.teacherSubject || requesterSubjectCode}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Lista todos os usuários do sistema cadastrados como professores da Academia de Polícia vinculados à sua matéria.
                </p>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Sua Senha Eletrônica (Assinatura do Solicitante)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={reqPassword}
                    onChange={(e) => setReqPassword(e.target.value)}
                    placeholder="Digite sua senha de acesso ao sistema"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Motivo / Observação (Opcional)
                </label>
                <input
                  type="text"
                  value={reqMotivo}
                  onChange={(e) => setReqMotivo(e.target.value)}
                  placeholder="Ex.: Serviço operacional / ajuste de escala com o professor substituto..."
                  maxLength={500}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="text-xs text-slate-400">
                {selectedLesson ? (
                  <span>
                    Selecionada:{' '}
                    <strong className="text-amber-300">
                      {selectedLesson.brDate} ({selectedLesson.horarioInicio}–{selectedLesson.horarioFim}) — Turma{' '}
                      {selectedLesson.turmaCodigo}, Aula {selectedLesson.numeroAula}
                    </strong>
                  </span>
                ) : (
                  <span>Selecione uma aula acima para habilitar o envio.</span>
                )}
              </div>
              <button
                type="submit"
                disabled={submittingReq || !selectedLesson || !selectedSubstituteId || !reqPassword.trim()}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-xs inline-flex items-center gap-2 transition"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{submittingReq ? 'Registrando...' : 'Assinar e Solicitar Permuta'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 2: ASSINATURAS PENDENTES */}
      {activeTab === 'assinaturas' && (
        <div className="space-y-4">
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h4 className="text-sm font-extrabold text-white">
                  Permutas Aguardando Sua Assinatura Eletrônica
                </h4>
                <p className="text-xs text-slate-400">
                  {isMeafUser
                    ? 'Como integrante do setor MEAF, você visualiza também todas as permutas pendentes de validação pelo MEAF.'
                    : 'Permutas em que você foi indicado como professor substituto.'}
                </p>
              </div>
              <span className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-mono font-bold">
                {pendingToSignList.length} pendente(s)
              </span>
            </div>

            {pendingToSignList.length === 0 ? (
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-6 text-center text-xs text-slate-400">
                Nenhuma permuta aguardando sua assinatura eletrônica no momento.
              </div>
            ) : (
              <div className="space-y-3">
                {pendingToSignList.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl bg-slate-950/80 border border-amber-500/35 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-amber-300">{p.protocolo}</span>
                        {renderStatusBadge(p.status)}
                        <span className="text-slate-400 font-mono">
                          {formatIsoToBrDate(p.dataAula)}
                          {p.horarioInicio ? ` • ${p.horarioInicio}–${p.horarioFim || ''}` : ''}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-white">
                        Turma {p.turmaCodigo} — Aula {p.numeroAula} ({p.siglaDisciplina || 'CFTP'})
                        {p.cursoModulo ? ` • ${p.cursoModulo}` : ''}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-slate-300">
                        <span>
                          Sai: <strong className="text-red-300">{p.solicitanteNome}</strong>
                        </span>
                        <span className="text-slate-500">→</span>
                        <span>
                          Assume: <strong className="text-emerald-300">{p.substitutoNome}</strong>
                        </span>
                      </div>
                      {p.motivo && (
                        <p className="text-[11px] text-slate-400">Motivo: {p.motivo}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                        <span
                          className={
                            p.assinaturaSubstitutoHash ? 'text-emerald-400 font-bold' : 'text-amber-300 font-semibold'
                          }
                        >
                          {p.assinaturaSubstitutoHash
                            ? `✓ Substituto assinou (${formatTimestamp(p.assinaturaSubstitutoEm || '')})`
                            : '⏳ Aguardando assinatura do Substituto'}
                        </span>
                        <span
                          className={
                            p.assinaturaMeafHash ? 'text-emerald-400 font-bold' : 'text-amber-300 font-semibold'
                          }
                        >
                          {p.assinaturaMeafHash
                            ? `✓ Setor MEAF assinou (${p.assinaturaMeafNome})`
                            : '⏳ Aguardando assinatura do Setor MEAF'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setActionModal({ permuta: p, acao: 'ASSINAR' });
                          setActionPassword('');
                          setActionMotivoIndef('');
                        }}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1.5 transition"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>Assinar Eletronicamente</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionModal({ permuta: p, acao: 'INDEFERIR' });
                          setActionPassword('');
                          setActionMotivoIndef('');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 font-bold text-xs inline-flex items-center gap-1.5 transition"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Indeferir</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {myOwnPendingList.length > 0 && (
            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-3">
              <h4 className="text-xs font-extrabold text-slate-200 uppercase tracking-wider">
                Minhas Solicitações em Andamento (Aguardando Demais Assinaturas)
              </h4>
              <div className="space-y-2.5">
                {myOwnPendingList.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl bg-slate-950/70 border border-slate-800 p-3.5 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-amber-300">{p.protocolo}</span>
                        {renderStatusBadge(p.status)}
                      </div>
                      <span className="font-mono text-slate-400">
                        {formatIsoToBrDate(p.dataAula)} • Turma {p.turmaCodigo} (Aula {p.numeroAula})
                      </span>
                    </div>
                    <div className="text-slate-200">
                      {p.solicitanteNome} → <strong className="text-emerald-300">{p.substitutoNome}</strong>
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px]">
                      <span className={p.assinaturaSubstitutoHash ? 'text-emerald-400' : 'text-amber-300'}>
                        {p.assinaturaSubstitutoHash ? '✓ Substituto assinou' : '⏳ Pendente: Substituto'}
                      </span>
                      <span className={p.assinaturaMeafHash ? 'text-emerald-400' : 'text-amber-300'}>
                        {p.assinaturaMeafHash ? `✓ MEAF assinou (${p.assinaturaMeafNome})` : '⏳ Pendente: Setor MEAF'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: HISTÓRICO DE PERMUTAS (SOMENTE ARMEIRO E ADMINISTRADOR) */}
      {activeTab === 'historico' && canViewHistorico && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-amber-400" />
                <span>Histórico Completo de Permutas e Trocas de Professores</span>
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Exibe todas as permutas formais e trocas pontuais feitas em &ldquo;Confirmar Professores&rdquo;.
              </p>
            </div>

            {/* Alternar filtro por Usuário ou por Turma do CFTP */}
            <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1 self-start">
              <button
                type="button"
                onClick={() => setHistFilterMode('USUARIO')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                  histFilterMode === 'USUARIO'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Por Usuário</span>
              </button>
              <button
                type="button"
                onClick={() => setHistFilterMode('TURMA')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                  histFilterMode === 'TURMA'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Por Turma (CFTP)</span>
              </button>
            </div>
          </div>

          {/* Barra de Filtros */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            {histFilterMode === 'USUARIO' ? (
              <div className="lg:col-span-8">
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Filtrar por Professor / Usuário
                </label>
                <select
                  value={histUserId}
                  onChange={(e) => setHistUserId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                >
                  <option value="TODOS">Todos os Professores ({historicoUsersOptions.length})</option>
                  {historicoUsersOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} {u.masp ? `(${formatMasp(u.masp)})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Ano do CFTP
                  </label>
                  <select
                    value={histAno}
                    onChange={(e) => {
                      setHistAno(e.target.value);
                      setHistModulo('TODOS');
                      setHistTurma('TODAS');
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold focus:border-amber-500 focus:outline-none"
                  >
                    <option value="TODOS">Todos os Anos</option>
                    {historicoYears.map((y) => (
                      <option key={y} value={String(y)}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-4">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Módulo do CFTP
                  </label>
                  <select
                    value={histModulo}
                    onChange={(e) => {
                      setHistModulo(e.target.value);
                      setHistTurma('TODAS');
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                  >
                    <option value="TODOS">Todos os Módulos</option>
                    {historicoModulos.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Turma do Curso de Formação
                  </label>
                  <select
                    value={histTurma}
                    onChange={(e) => setHistTurma(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                  >
                    <option value="TODAS">Todas as Turmas</option>
                    {historicoTurmas.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div className={histFilterMode === 'USUARIO' ? 'lg:col-span-4' : 'lg:col-span-3'}>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1">
                <Filter className="w-3 h-3" /> Status
              </label>
              <select
                value={histStatus}
                onChange={(e) => setHistStatus(e.target.value as any)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="TODOS">Todos ({permutas.length})</option>
                <option value="DEFERIDA">Deferidas</option>
                <option value="PENDENTE">Pendentes</option>
                <option value="INDEFERIDA">Indeferidas</option>
              </select>
            </div>
          </div>

          {/* Lista / Tabela do Histórico */}
          {filteredHistorico.length === 0 ? (
            <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-8 text-center text-xs text-slate-400">
              Nenhum registro de permuta ou troca de professor encontrado para os filtros selecionados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400 font-mono">
                    <th className="py-2.5 px-3">Protocolo / Tipo</th>
                    <th className="py-2.5 px-3">Data &amp; Horário</th>
                    <th className="py-2.5 px-3">CFTP / Turma / Aula</th>
                    <th className="py-2.5 px-3">Troca (Sai → Assume)</th>
                    <th className="py-2.5 px-3">Assinaturas</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredHistorico.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-950/60 align-top">
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-amber-300">{p.protocolo}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {p.tipo === 'TROCA_AULA' ? 'Troca em Aula' : 'Permuta Formal'}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-100 flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-500" />
                          {formatIsoToBrDate(p.dataAula)}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {p.horarioInicio ? `${p.horarioInicio}–${p.horarioFim || ''}` : '—'}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-white">
                          Turma {p.turmaCodigo} • Aula {p.numeroAula}{' '}
                          <span className="font-mono text-cyan-300">({p.siglaDisciplina || 'CFTP'})</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {p.cursoModulo || p.cursoNome || 'CFTP'}
                          {p.cursoAno ? ` • ${p.cursoAno}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-red-300 font-semibold">Sai: {p.solicitanteNome}</div>
                        <div className="text-emerald-300 font-semibold">Assume: {p.substitutoNome}</div>
                        {p.motivo && (
                          <div className="text-[10px] text-slate-400 mt-0.5 max-w-xs">{p.motivo}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-[11px] space-y-0.5">
                        {p.tipo === 'TROCA_AULA' ? (
                          <div className="text-emerald-400">Confirmada ao iniciar/atualizar aula</div>
                        ) : (
                          <>
                            <div className={p.assinaturaSubstitutoHash ? 'text-emerald-400' : 'text-amber-300'}>
                              Substituto: {p.assinaturaSubstitutoHash ? '✓ Assinado' : 'Pendente'}
                            </div>
                            <div className={p.assinaturaMeafHash ? 'text-emerald-400' : 'text-amber-300'}>
                              MEAF: {p.assinaturaMeafHash ? `✓ ${p.assinaturaMeafNome || 'Assinado'}` : 'Pendente'}
                            </div>
                          </>
                        )}
                        {p.status === 'INDEFERIDA' && p.indeferidaMotivo && (
                          <div className="text-red-300">
                            Indeferida por {p.indeferidaPorNome}: {p.indeferidaMotivo}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">{renderStatusBadge(p.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL DE ASSINATURA ELETRÔNICA / INDEFERIMENTO */}
      {actionModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmAction}
            className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold text-white">
                  {actionModal.acao === 'ASSINAR'
                    ? 'Assinar Permuta Eletronicamente'
                    : 'Indeferir Solicitação de Permuta'}
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Protocolo <strong className="font-mono text-amber-300">{actionModal.permuta.protocolo}</strong> — Turma{' '}
                  {actionModal.permuta.turmaCodigo} ({formatIsoToBrDate(actionModal.permuta.dataAula)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs space-y-1">
              <div>
                Solicitante (sai): <strong className="text-red-300">{actionModal.permuta.solicitanteNome}</strong>
              </div>
              <div>
                Substituto (assume): <strong className="text-emerald-300">{actionModal.permuta.substitutoNome}</strong>
              </div>
              {actionModal.permuta.motivo && (
                <div className="text-slate-400 pt-1">Motivo: {actionModal.permuta.motivo}</div>
              )}
            </div>

            {actionModal.acao === 'INDEFERIR' && (
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Motivo do Indeferimento *
                </label>
                <textarea
                  value={actionMotivoIndef}
                  onChange={(e) => setActionMotivoIndef(e.target.value)}
                  rows={3}
                  required
                  placeholder="Informe o motivo do indeferimento..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-red-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Sua Senha Eletrônica *
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={actionPassword}
                  onChange={(e) => setActionPassword(e.target.value)}
                  required
                  autoFocus
                  placeholder="Digite sua senha de acesso"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingAction}
                className={`px-4 py-2 rounded-xl text-xs font-black transition inline-flex items-center gap-1.5 ${
                  actionModal.acao === 'ASSINAR'
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-red-600 hover:bg-red-500 text-white'
                }`}
              >
                {actionModal.acao === 'ASSINAR' ? (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>{submittingAction ? 'Assinando...' : 'Confirmar Assinatura'}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4" />
                    <span>{submittingAction ? 'Indeferindo...' : 'Confirmar Indeferimento'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
