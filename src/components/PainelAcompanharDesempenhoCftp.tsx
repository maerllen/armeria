import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  User,
  AcademyCourse,
  EquipeProfessoresCursoFormacao,
  DesignacaoEquipeTurmaCftp,
  TurmaCftp,
  AlunoTurmaCftp,
  GestaoCursosAulaSessao,
  GestaoCursosAulaAlunoRegistro,
  DEFAULT_SYSTEM_LOGO,
  getUserTeacherSubjects
} from '../types';
import { storage } from '../services/storage';
import { normCftpTurmaKey, normalizeSubjectCode, normPersonName } from '../utils/cftpScheduleFormat';
import { formatMasp } from '../utils/masks';
import {
  buildStandardDocumentTitle,
  escapeHtmlText,
  printDocumentInPage
} from '../utils/printHelper';
import { showTopAlert } from './TopLayerAlert';
import { formatCftpTurmaDisplay } from '../utils/cftpTurmaDisplay';
import {
  BarChart3,
  FileText,
  Printer,
  FileSpreadsheet,
  Search,
  X,
  CheckSquare,
  Square,
  Users,
  GraduationCap,
  Building2,
  User as UserIcon
} from 'lucide-react';

interface PainelAcompanharDesempenhoCftpProps {
  currentUser: User;
  cftpCourses: AcademyCourse[];
  equipesCftpList: EquipeProfessoresCursoFormacao[];
  designacoesCftpList: DesignacaoEquipeTurmaCftp[];
  turmasCftpList: TurmaCftp[];
  lockedSubject?: string;
}

interface EnrichedSession {
  sessao: GestaoCursosAulaSessao;
  cursoId: string;
  cursoNome: string;
  turmaKey: string;
  turmaLabel: string;
  salaLabel: string;
  sigla: string;
  equipeKey: string;
  equipeNome: string;
  equipeProfessores: string;
}

interface PerformanceMetrics {
  baseAlunos: number;
  provaFeita: number;
  provaFeitaPct: number;
  provaAprovados: number;
  provaAprovadosPct: number;
  provaReprovados: number;
  provaReprovadosPct: number;
  provaFaltosos: number;
  recupFeita: number;
  recupAprovados: number;
  recupAprovadosPct: number;
  recupReprovados: number;
  recupReprovadosPct: number;
  aulasChamada: number;
  aulasProva: number;
  aulasRecup: number;
}

interface BreakdownRow {
  key: string;
  title: string;
  subtitle: string;
  metrics: PerformanceMetrics;
  cursoId?: string;
  turmaKey?: string;
  equipeKey?: string;
}

type BreakdownTab = 'curso' | 'sala' | 'equipe';
type ReportScopeMode = 'sala' | 'aluno' | 'equipe';

function formatIsoBr(iso?: string | null): string {
  const s = String(iso || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s || '—';
}

function normalizeIsoDate(raw?: string | null): string {
  const t = String(raw || '').trim();
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

function fmtPct(value: number): string {
  if (!Number.isFinite(value)) return '0,0%';
  return `${value.toFixed(1).replace('.', ',')}%`;
}

function isStudentApproved(
  aluno: GestaoCursosAulaAlunoRegistro,
  notaMinima?: number | null
): boolean | null {
  if (aluno.notaProva === null || aluno.notaProva === undefined) return null;
  if (typeof aluno.aprovado === 'boolean') return aluno.aprovado;
  if (notaMinima !== null && notaMinima !== undefined && Number.isFinite(Number(notaMinima))) {
    return Number(aluno.notaProva) >= Number(notaMinima);
  }
  return null;
}

function computeMetricsForSessions(
  sessions: EnrichedSession[],
  enrolledCountFallback: number
): PerformanceMetrics {
  // Deduplicação por aluno dentro do par (curso, turma, disciplina) mantendo o registro mais recente
  const provaByStudent = new Map<
    string,
    { feito: boolean; aprovado: boolean | null; faltoso: boolean }
  >();
  const recupByStudent = new Map<
    string,
    { feito: boolean; aprovado: boolean | null }
  >();
  const seenStudents = new Set<string>();

  let aulasChamada = 0;
  let aulasProva = 0;
  let aulasRecup = 0;

  // Ordenar cronologicamente para que o último lançamento prevaleça se houver mais de uma sessão
  const sorted = [...sessions].sort(
    (a, b) =>
      String(a.sessao.dataAula || '').localeCompare(String(b.sessao.dataAula || '')) ||
      Number(a.sessao.numeroAula || 0) - Number(b.sessao.numeroAula || 0)
  );

  for (const item of sorted) {
    const { sessao } = item;
    if (sessao.avaliacaoTipo === 'PROVA_TIRO') aulasProva += 1;
    else if (sessao.avaliacaoTipo === 'RECUPERACAO') aulasRecup += 1;
    else aulasChamada += 1;

    for (const al of sessao.alunos || []) {
      const studentScopeKey = `${item.cursoId}|${item.turmaKey}|${item.sigla}|${al.alunoId}`;
      seenStudents.add(`${item.cursoId}|${item.turmaKey}|${al.alunoId}`);

      if (sessao.avaliacaoTipo === 'PROVA_TIRO') {
        const hasGrade = al.notaProva !== null && al.notaProva !== undefined;
        const apr = isStudentApproved(al, sessao.notaMinima);
        provaByStudent.set(studentScopeKey, {
          feito: hasGrade,
          aprovado: apr,
          faltoso: !hasGrade && !al.presente
        });
      } else if (sessao.avaliacaoTipo === 'RECUPERACAO') {
        const hasGrade = al.notaProva !== null && al.notaProva !== undefined;
        const apr = isStudentApproved(al, sessao.notaMinima);
        recupByStudent.set(studentScopeKey, {
          feito: hasGrade,
          aprovado: apr
        });
      }
    }
  }

  let provaFeita = 0;
  let provaAprovados = 0;
  let provaReprovados = 0;
  let provaFaltosos = 0;
  for (const st of provaByStudent.values()) {
    if (st.feito) {
      provaFeita += 1;
      if (st.aprovado === true) provaAprovados += 1;
      else if (st.aprovado === false) provaReprovados += 1;
    } else if (st.faltoso) {
      provaFaltosos += 1;
    }
  }

  let recupFeita = 0;
  let recupAprovados = 0;
  let recupReprovados = 0;
  for (const st of recupByStudent.values()) {
    if (st.feito) {
      recupFeita += 1;
      if (st.aprovado === true) recupAprovados += 1;
      else if (st.aprovado === false) recupReprovados += 1;
    }
  }

  const baseAlunos = Math.max(enrolledCountFallback, seenStudents.size, provaByStudent.size);

  return {
    baseAlunos,
    provaFeita,
    provaFeitaPct: baseAlunos > 0 ? (provaFeita / baseAlunos) * 100 : 0,
    provaAprovados,
    provaAprovadosPct: provaFeita > 0 ? (provaAprovados / provaFeita) * 100 : 0,
    provaReprovados,
    provaReprovadosPct: provaFeita > 0 ? (provaReprovados / provaFeita) * 100 : 0,
    provaFaltosos,
    recupFeita,
    recupAprovados,
    recupAprovadosPct: recupFeita > 0 ? (recupAprovados / recupFeita) * 100 : 0,
    recupReprovados,
    recupReprovadosPct: recupFeita > 0 ? (recupReprovados / recupFeita) * 100 : 0,
    aulasChamada,
    aulasProva,
    aulasRecup
  };
}

function formatShotsSummary(al: GestaoCursosAulaAlunoRegistro): string {
  if (!Array.isArray(al.tirosLancados) || al.tirosLancados.length === 0) return '—';
  return al.tirosLancados
    .map(
      (t) =>
        `${t.numeroTiro}º: ${t.notaInformada} (${t.tempoStatus === 'ABAIXO' ? 'Abaixo' : 'Acima'}${
          t.tempoValido ? '' : ' • 0 pts'
        })`
    )
    .join(' | ');
}

export const PainelAcompanharDesempenhoCftp: React.FC<PainelAcompanharDesempenhoCftpProps> = ({
  currentUser,
  cftpCourses,
  equipesCftpList,
  designacoesCftpList,
  turmasCftpList,
  lockedSubject
}) => {
  const aulasSessoes = storage.getGestaoCursosAulasSessoes();
  const alunosTurmaCftp = storage.getAlunosTurmaCftp();

  const effectiveRole = currentUser?.activeRole || currentUser?.role;
  const isPolicialTeamScoped = effectiveRole === 'Policial';

  const normalizedAllowedSubjects = useMemo(() => {
    const set = new Set<string>();
    if (lockedSubject) {
      const raw = String(lockedSubject).trim();
      if (raw) set.add(normalizeSubjectCode(raw, raw));
    }
    if (isPolicialTeamScoped && currentUser?.isTeacher) {
      for (const s of getUserTeacherSubjects(currentUser)) {
        const clean = String(s || '').trim();
        if (clean) set.add(normalizeSubjectCode(clean, clean));
      }
    }
    return Array.from(set);
  }, [lockedSubject, isPolicialTeamScoped, currentUser]);

  const normalizedLockedSubject = useMemo(() => {
    if (normalizedAllowedSubjects.length === 1) return normalizedAllowedSubjects[0];
    if (!isPolicialTeamScoped && lockedSubject) {
      const raw = String(lockedSubject).trim();
      return raw ? normalizeSubjectCode(raw, raw) : '';
    }
    return '';
  }, [normalizedAllowedSubjects, isPolicialTeamScoped, lockedSubject]);

  // Filtros do painel de acompanhamento
  const [selectedCourseId, setSelectedCourseId] = useState<string>('TODOS');
  const [selectedSubject, setSelectedSubject] = useState<string>(normalizedLockedSubject || 'TODAS');
  const [activeBreakdown, setActiveBreakdown] = useState<BreakdownTab>('curso');
  const [tableSearch, setTableSearch] = useState<string>('');

  // Modal de Emissão de Relatório de Aulas
  const [showReportModal, setShowReportModal] = useState<boolean>(false);
  const [reportScope, setReportScope] = useState<ReportScopeMode>('sala');
  const [reportCourseId, setReportCourseId] = useState<string>('TODOS');
  const [reportSubject, setReportSubject] = useState<string>(normalizedLockedSubject || 'TODAS');
  const [reportTargetKey, setReportTargetKey] = useState<string>('TODOS');
  const [reportStudentSearch, setReportStudentSearch] = useState<string>('');
  const [reportDateStart, setReportDateStart] = useState<string>('');
  const [reportDateEnd, setReportDateEnd] = useState<string>('');
  const [includeChamada, setIncludeChamada] = useState<boolean>(true);
  const [includeProva, setIncludeProva] = useState<boolean>(true);
  const [includeRecup, setIncludeRecup] = useState<boolean>(true);
  const [includeObs, setIncludeObs] = useState<boolean>(true);

  useEffect(() => {
    if (normalizedLockedSubject) {
      setSelectedSubject(normalizedLockedSubject);
      setReportSubject(normalizedLockedSubject);
    }
  }, [normalizedLockedSubject]);

  const courseById = useMemo(() => {
    const map = new Map<string, AcademyCourse>();
    for (const c of cftpCourses) map.set(c.id, c);
    return map;
  }, [cftpCourses]);

  // Escopo estrito para usuários com perfil Policial: apenas equipes e turmas das quais faz parte
  const policialScope = useMemo(() => {
    const myTeamIds = new Set<string>();
    const myTeamTurmaKeys = new Set<string>();
    const myTeamTurmaSubjectKeys = new Set<string>();
    const myCourseIds = new Set<string>();

    if (!isPolicialTeamScoped) {
      return { myTeamIds, myTeamTurmaKeys, myTeamTurmaSubjectKeys, myCourseIds };
    }

    const uid = String(currentUser?.id || '').trim();
    const uNameNorm = normPersonName(currentUser?.name || '');
    const allowedSubjSet = new Set(normalizedAllowedSubjects);

    const matchesSubjectAllowance = (rawSubject?: string | null): boolean => {
      if (allowedSubjSet.size === 0) return true;
      const raw = String(rawSubject || '').trim().toUpperCase();
      if (!raw || raw === 'GERAL') return true;
      const norm = normalizeSubjectCode(raw, raw);
      return allowedSubjSet.has(raw) || allowedSubjSet.has(norm);
    };

    const matchesNameInListText = (rawText?: string | null): boolean => {
      if (!uNameNorm) return false;
      const text = String(rawText || '').trim();
      if (!text) return false;
      const parts = text.split(/[,;/\n]+/).map((p) => p.replace(/^\s*\d{1,2}\s*[-–:.]\s*/, '').trim());
      return parts.some((p) => p && normPersonName(p) === uNameNorm);
    };

    const isUserInEquipe = (eq?: EquipeProfessoresCursoFormacao): boolean => {
      if (!eq) return false;
      const idSlots = [
        eq.equipe01Id,
        eq.equipe02Id,
        eq.equipe03Id,
        eq.equipe04Id,
        eq.equipe05Id,
        eq.equipe06Id
      ];
      if (uid && idSlots.some((slotId) => String(slotId || '').trim() === uid)) {
        return true;
      }
      const nameSlots = [
        eq.equipe01,
        eq.equipe02,
        eq.equipe03,
        eq.equipe04,
        eq.equipe05,
        eq.equipe06
      ];
      if (uNameNorm && nameSlots.some((slotName) => slotName && normPersonName(slotName) === uNameNorm)) {
        return true;
      }
      return false;
    };

    const equipeById = new Map<string, EquipeProfessoresCursoFormacao>();
    for (const eq of equipesCftpList) {
      equipeById.set(eq.id, eq);
      if (matchesSubjectAllowance(eq.materia) && isUserInEquipe(eq)) {
        myTeamIds.add(eq.id);
      }
    }

    for (const d of designacoesCftpList) {
      if (!matchesSubjectAllowance(d.materia)) continue;
      const linkedEq = d.equipeId ? equipeById.get(d.equipeId) : undefined;
      const desigNameSlots = [d.equipe01, d.equipe02, d.equipe03, d.equipe04, d.equipe05, d.equipe06];
      const inDesig =
        (d.equipeId && myTeamIds.has(d.equipeId)) ||
        isUserInEquipe(linkedEq) ||
        (uNameNorm !== '' && desigNameSlots.some((slotName) => slotName && normPersonName(slotName) === uNameNorm));

      if (!inDesig) continue;
      if (d.equipeId) myTeamIds.add(d.equipeId);
      const tk = normCftpTurmaKey(d.turma);
      if (d.cursoId && tk) {
        myCourseIds.add(d.cursoId);
        myTeamTurmaKeys.add(`${d.cursoId}|${tk}`);
        const sigNorm = normalizeSubjectCode(String(d.materia || ''), String(d.materia || ''));
        if (sigNorm) {
          myTeamTurmaSubjectKeys.add(`${d.cursoId}|${tk}|${sigNorm}`);
        }
      }
    }

    // Incluir também turmas de sessões em que o policial atuou diretamente (ex.: abertura ou permuta)
    for (const sess of aulasSessoes) {
      const siglaRaw = String(sess.siglaDisciplina || '').trim().toUpperCase() || 'GERAL';
      if (!matchesSubjectAllowance(siglaRaw)) continue;
      const actedInSess =
        (uid !== '' && String(sess.abertaPorUserId || '').trim() === uid) ||
        (uNameNorm !== '' && normPersonName(sess.abertaPorNome || '') === uNameNorm) ||
        matchesNameInListText(sess.professoresConfirmados);
      if (!actedInSess) continue;
      const cursoId = sess.cursoId || `curso:${sess.cursoNome || 'geral'}`;
      const tk = normCftpTurmaKey(sess.turmaCodigo);
      if (cursoId && tk) {
        myCourseIds.add(cursoId);
        myTeamTurmaKeys.add(`${cursoId}|${tk}`);
        const sigNorm = normalizeSubjectCode(siglaRaw, siglaRaw);
        if (sigNorm) {
          myTeamTurmaSubjectKeys.add(`${cursoId}|${tk}|${sigNorm}`);
        }
      }
    }

    return { myTeamIds, myTeamTurmaKeys, myTeamTurmaSubjectKeys, myCourseIds };
  }, [isPolicialTeamScoped, currentUser, normalizedAllowedSubjects, equipesCftpList, designacoesCftpList, aulasSessoes]);

  const scopedCftpCourses = useMemo(() => {
    if (!isPolicialTeamScoped) return cftpCourses;
    return cftpCourses.filter((c) => policialScope.myCourseIds.has(c.id));
  }, [isPolicialTeamScoped, cftpCourses, policialScope]);

  const scopedTurmasCftp = useMemo(() => {
    if (!isPolicialTeamScoped) return turmasCftpList;
    return turmasCftpList.filter((t) =>
      policialScope.myTeamTurmaKeys.has(`${t.cursoId}|${normCftpTurmaKey(t.turma)}`)
    );
  }, [isPolicialTeamScoped, turmasCftpList, policialScope]);

  const scopedAlunosTurmaCftp = useMemo(() => {
    if (!isPolicialTeamScoped) return alunosTurmaCftp;
    return alunosTurmaCftp.filter((a) =>
      policialScope.myTeamTurmaKeys.has(`${a.cursoId}|${normCftpTurmaKey(a.turma)}`)
    );
  }, [isPolicialTeamScoped, alunosTurmaCftp, policialScope]);

  const scopedEquipesCftp = useMemo(() => {
    if (!isPolicialTeamScoped) return equipesCftpList;
    return equipesCftpList.filter((eq) => policialScope.myTeamIds.has(eq.id));
  }, [isPolicialTeamScoped, equipesCftpList, policialScope]);

  useEffect(() => {
    if (
      selectedCourseId !== 'TODOS' &&
      !scopedCftpCourses.some((c) => c.id === selectedCourseId)
    ) {
      setSelectedCourseId('TODOS');
    }
  }, [selectedCourseId, scopedCftpCourses]);

  useEffect(() => {
    if (
      reportCourseId !== 'TODOS' &&
      !scopedCftpCourses.some((c) => c.id === reportCourseId)
    ) {
      setReportCourseId('TODOS');
    }
  }, [reportCourseId, scopedCftpCourses]);

  // Resolver metadados completos (Curso, Sala/Turma e Equipe de Professores) para cada sessão gravada
  const enrichedSessions = useMemo<EnrichedSession[]>(() => {
    const allowedSubjSet = new Set(normalizedAllowedSubjects);

    return aulasSessoes.map((sess) => {
      const course = sess.cursoId ? courseById.get(sess.cursoId) : undefined;
      const cursoId = sess.cursoId || course?.id || `curso:${sess.cursoNome || 'geral'}`;
      const cursoNome =
        course?.name ||
        (course?.module ? `${course.module} (${course.code})` : '') ||
        sess.cursoNome ||
        'Curso não identificado';
      const turmaKey = normCftpTurmaKey(sess.turmaCodigo);
      const turmaObj = turmasCftpList.find(
        (t) =>
          (sess.turmaId && t.id === sess.turmaId) ||
          (t.cursoId === cursoId && normCftpTurmaKey(t.turma) === turmaKey)
      );
      const turmaLabel = turmaObj?.turma || sess.turmaCodigo || 'Sem Turma';
      const salaLabel = String(sess.salaAula || '').trim();
      const sigla = String(sess.siglaDisciplina || '').trim().toUpperCase() || 'GERAL';

      // Buscar designação de equipe correspondente para esta turma/matéria/data
      const sessIso = normalizeIsoDate(sess.dataAula);
      const candidates = designacoesCftpList.filter((d) => {
        if (sess.cursoId && d.cursoId !== sess.cursoId) return false;
        if (normCftpTurmaKey(d.turma) !== turmaKey) return false;
        if (sigla !== 'GERAL') {
          const dMat = String(d.materia || '').trim().toUpperCase();
          const dMatNorm = normalizeSubjectCode(dMat, dMat);
          const sigNorm = normalizeSubjectCode(sigla, sigla);
          if (dMat !== sigla && dMatNorm !== sigNorm) {
            return false;
          }
        }
        return true;
      });
      const dateMatched =
        candidates.find((d) => {
          const p = normalizeIsoDate(d.primeiraAula);
          const u = normalizeIsoDate(d.ultimaAula);
          if (p && sessIso && sessIso < p) return false;
          if (u && sessIso && sessIso > u) return false;
          return true;
        }) || candidates[0];

      const matchedEquipe = dateMatched
        ? equipesCftpList.find((e) => e.id === dateMatched.equipeId)
        : undefined;

      let equipeKey = '';
      let equipeNome = '';
      let equipeProfessores = '';

      if (matchedEquipe || dateMatched) {
        const apelido =
          matchedEquipe?.apelidoEquipe ||
          dateMatched?.apelidoEquipe ||
          'Equipe designada';
        equipeKey = `eq:${matchedEquipe?.id || dateMatched?.equipeId || normPersonName(apelido)}`;
        equipeNome = apelido;
        const members = [
          dateMatched?.equipe01 || matchedEquipe?.equipe01,
          dateMatched?.equipe02 || matchedEquipe?.equipe02,
          dateMatched?.equipe03 || matchedEquipe?.equipe03,
          dateMatched?.equipe04 || matchedEquipe?.equipe04,
          dateMatched?.equipe05 || matchedEquipe?.equipe05,
          dateMatched?.equipe06 || matchedEquipe?.equipe06
        ]
          .map((m) => String(m || '').trim())
          .filter(Boolean);
        equipeProfessores =
          members.length > 0
            ? members.join(', ')
            : String(sess.professoresConfirmados || sess.abertaPorNome || '').trim();
      } else {
        // Fallback: professores confirmados na sessão ou professor que abriu
        const profsClean = String(sess.professoresConfirmados || sess.abertaPorNome || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (profsClean.length > 0) {
          const sortedKey = profsClean
            .map((p) => normPersonName(p))
            .sort()
            .join('|');
          equipeKey = `prof:${sortedKey}`;
          equipeNome =
            profsClean.length === 1
              ? `Prof. ${profsClean[0]}`
              : `Equipe (${profsClean[0]} +${profsClean.length - 1})`;
          equipeProfessores = profsClean.join(', ');
        } else {
          equipeKey = 'eq:sem-equipe';
          equipeNome = 'Sem equipe vinculada';
          equipeProfessores = '—';
        }
      }

      return {
        sessao: sess,
        cursoId,
        cursoNome,
        turmaKey,
        turmaLabel,
        salaLabel,
        sigla,
        equipeKey,
        equipeNome,
        equipeProfessores
      };
    }).filter((item) => {
      const normItemSig = normalizeSubjectCode(item.sigla, item.sigla);
      if (allowedSubjSet.size > 0 && item.sigla !== 'GERAL') {
        if (!allowedSubjSet.has(item.sigla) && !allowedSubjSet.has(normItemSig)) {
          return false;
        }
      }

      if (isPolicialTeamScoped) {
        const gk = `${item.cursoId}|${item.turmaKey}`;
        const gkSubj = `${item.cursoId}|${item.turmaKey}|${normItemSig}`;
        const eqIdFromKey = item.equipeKey.startsWith('eq:') ? item.equipeKey.slice(3) : '';
        if (eqIdFromKey && policialScope.myTeamIds.has(eqIdFromKey)) {
          return true;
        }
        if (policialScope.myTeamTurmaSubjectKeys.has(gkSubj)) {
          return true;
        }
        if (item.sigla === 'GERAL' && policialScope.myTeamTurmaKeys.has(gk)) {
          return true;
        }
        return false;
      }

      if (!normalizedLockedSubject) return true;
      return normItemSig === normalizedLockedSubject || item.sigla === normalizedLockedSubject;
    });
  }, [
    aulasSessoes,
    courseById,
    turmasCftpList,
    designacoesCftpList,
    equipesCftpList,
    normalizedLockedSubject,
    normalizedAllowedSubjects,
    isPolicialTeamScoped,
    policialScope
  ]);

  // Lista de disciplinas disponíveis para filtro
  const availableSubjects = useMemo(() => {
    if (normalizedLockedSubject) return [normalizedLockedSubject];
    const set = new Set<string>();
    for (const s of normalizedAllowedSubjects) {
      if (s && s !== 'GERAL') set.add(s);
    }
    for (const s of enrichedSessions) {
      if (s.sigla && s.sigla !== 'GERAL') set.add(s.sigla);
    }
    return Array.from(set).sort();
  }, [enrichedSessions, normalizedLockedSubject, normalizedAllowedSubjects]);

  // Sessões filtradas pelo cabeçalho do painel
  const filteredSessions = useMemo(() => {
    return enrichedSessions.filter((item) => {
      if (selectedCourseId !== 'TODOS' && item.cursoId !== selectedCourseId) return false;
      if (selectedSubject !== 'TODAS') {
        const normItemSig = normalizeSubjectCode(item.sigla, item.sigla);
        if (item.sigla !== selectedSubject && normItemSig !== selectedSubject) return false;
      }
      return true;
    });
  }, [enrichedSessions, selectedCourseId, selectedSubject]);

  // Contagem de matriculados filtrada pelo curso selecionado (e apenas das turmas da equipe para Policial)
  const totalEnrolledInScope = useMemo(() => {
    if (selectedCourseId === 'TODOS') {
      const relevantCourseIds = new Set(scopedCftpCourses.map((c) => c.id));
      if (isPolicialTeamScoped && relevantCourseIds.size === 0) return 0;
      return scopedAlunosTurmaCftp.filter(
        (a) => relevantCourseIds.size === 0 || relevantCourseIds.has(a.cursoId)
      ).length;
    }
    return scopedAlunosTurmaCftp.filter((a) => a.cursoId === selectedCourseId).length;
  }, [scopedAlunosTurmaCftp, scopedCftpCourses, selectedCourseId, isPolicialTeamScoped]);

  // Métricas gerais do cabeçalho
  const overallMetrics = useMemo(
    () => computeMetricsForSessions(filteredSessions, totalEnrolledInScope),
    [filteredSessions, totalEnrolledInScope]
  );

  // Agrupamento: POR CURSO DE FORMAÇÃO
  const rowsByCourse = useMemo<BreakdownRow[]>(() => {
    const courseIds = new Map<string, { name: string; code?: string }>();
    for (const c of scopedCftpCourses) {
      if (selectedCourseId !== 'TODOS' && c.id !== selectedCourseId) continue;
      courseIds.set(c.id, { name: c.name || c.module, code: c.code });
    }
    for (const s of filteredSessions) {
      if (!courseIds.has(s.cursoId)) {
        courseIds.set(s.cursoId, { name: s.cursoNome });
      }
    }

    const list: BreakdownRow[] = [];
    for (const [cid, info] of courseIds.entries()) {
      const sessForCourse = filteredSessions.filter((s) => s.cursoId === cid);
      const enrolled = scopedAlunosTurmaCftp.filter((a) => a.cursoId === cid).length;
      const turmasCount = scopedTurmasCftp.filter((t) => t.cursoId === cid).length;
      list.push({
        key: cid,
        title: info.name,
        subtitle: [
          info.code ? `Código ${info.code}` : null,
          turmasCount > 0 ? `${turmasCount} turma(s)` : null,
          `${sessForCourse.length} aula(s) registrada(s)`
        ]
          .filter(Boolean)
          .join(' · '),
        metrics: computeMetricsForSessions(sessForCourse, enrolled),
        cursoId: cid
      });
    }
    return list.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  }, [scopedCftpCourses, filteredSessions, scopedAlunosTurmaCftp, scopedTurmasCftp, selectedCourseId]);

  // Agrupamento: POR SALA / TURMA
  const rowsBySala = useMemo<BreakdownRow[]>(() => {
    const groups = new Map<
      string,
      {
        cursoId: string;
        cursoNome: string;
        turmaKey: string;
        turmaLabel: string;
        salas: Set<string>;
        sessions: EnrichedSession[];
      }
    >();

    // Incluir também turmas cadastradas no escopo filtrado (mesmo antes de abrir prova)
    for (const t of scopedTurmasCftp) {
      if (selectedCourseId !== 'TODOS' && t.cursoId !== selectedCourseId) continue;
      const tk = normCftpTurmaKey(t.turma);
      const gk = `${t.cursoId}|${tk}`;
      const c = courseById.get(t.cursoId);
      groups.set(gk, {
        cursoId: t.cursoId,
        cursoNome: c?.name || t.cftp || 'Curso',
        turmaKey: tk,
        turmaLabel: t.turma,
        salas: new Set<string>(),
        sessions: []
      });
    }

    for (const s of filteredSessions) {
      const gk = `${s.cursoId}|${s.turmaKey}`;
      let g = groups.get(gk);
      if (!g) {
        g = {
          cursoId: s.cursoId,
          cursoNome: s.cursoNome,
          turmaKey: s.turmaKey,
          turmaLabel: s.turmaLabel,
          salas: new Set<string>(),
          sessions: []
        };
        groups.set(gk, g);
      }
      if (s.salaLabel) g.salas.add(s.salaLabel);
      g.sessions.push(s);
    }

    const list: BreakdownRow[] = [];
    for (const [gk, g] of groups.entries()) {
      const enrolled = scopedAlunosTurmaCftp.filter(
        (a) => a.cursoId === g.cursoId && normCftpTurmaKey(a.turma) === g.turmaKey
      ).length;
      const salasText = Array.from(g.salas).join(', ');
      list.push({
        key: gk,
        title: `Turma ${formatCftpTurmaDisplay(g.turmaLabel, g.cursoId)}${salasText ? ` — ${salasText}` : ''}`,
        subtitle: `${g.cursoNome} · ${g.sessions.length} aula(s) registrada(s)`,
        metrics: computeMetricsForSessions(g.sessions, enrolled),
        cursoId: g.cursoId,
        turmaKey: gk
      });
    }
    return list.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR', { numeric: true }));
  }, [scopedTurmasCftp, filteredSessions, scopedAlunosTurmaCftp, courseById, selectedCourseId]);

  // Agrupamento: POR EQUIPE DE PROFESSORES
  const rowsByEquipe = useMemo<BreakdownRow[]>(() => {
    const groups = new Map<
      string,
      {
        equipeNome: string;
        professores: string;
        cursos: Set<string>;
        turmaKeys: Set<string>;
        sessions: EnrichedSession[];
      }
    >();

    // Incluir equipes cadastradas no escopo selecionado
    for (const eq of scopedEquipesCftp) {
      if (selectedCourseId !== 'TODOS' && eq.cursoId !== selectedCourseId) continue;
      const eqMat = String(eq.materia || '').toUpperCase();
      const eqMatNorm = normalizeSubjectCode(eqMat, eqMat);
      if (selectedSubject !== 'TODAS' && eqMat !== selectedSubject && eqMatNorm !== selectedSubject) continue;
      const key = `eq:${eq.id}`;
      const members = [eq.equipe01, eq.equipe02, eq.equipe03, eq.equipe04, eq.equipe05, eq.equipe06]
        .map((m) => String(m || '').trim())
        .filter(Boolean)
        .join(', ');
      const c = courseById.get(eq.cursoId);
      const assignedTurmaKeys = new Set<string>();
      for (const d of designacoesCftpList) {
        if (d.equipeId !== eq.id) continue;
        if (selectedCourseId !== 'TODOS' && d.cursoId !== selectedCourseId) continue;
        const tk = normCftpTurmaKey(d.turma);
        if (d.cursoId && tk) assignedTurmaKeys.add(`${d.cursoId}|${tk}`);
      }
      groups.set(key, {
        equipeNome: eq.apelidoEquipe || 'Equipe',
        professores: members || 'Sem professores cadastrados',
        cursos: new Set(c?.name ? [c.name] : []),
        turmaKeys: assignedTurmaKeys,
        sessions: []
      });
    }

    for (const s of filteredSessions) {
      let g = groups.get(s.equipeKey);
      if (!g) {
        g = {
          equipeNome: s.equipeNome,
          professores: s.equipeProfessores,
          cursos: new Set<string>(),
          turmaKeys: new Set<string>(),
          sessions: []
        };
        groups.set(s.equipeKey, g);
      }
      if (s.cursoNome) g.cursos.add(s.cursoNome);
      g.turmaKeys.add(`${s.cursoId}|${s.turmaKey}`);
      g.sessions.push(s);
    }

    const list: BreakdownRow[] = [];
    for (const [ek, g] of groups.entries()) {
      // Base de alunos das turmas atendidas por esta equipe
      let enrolled = 0;
      if (g.turmaKeys.size > 0) {
        enrolled = scopedAlunosTurmaCftp.filter((a) =>
          g.turmaKeys.has(`${a.cursoId}|${normCftpTurmaKey(a.turma)}`)
        ).length;
      }
      list.push({
        key: ek,
        title: g.equipeNome,
        subtitle: `${g.professores} · ${g.sessions.length} aula(s)`,
        metrics: computeMetricsForSessions(g.sessions, enrolled),
        equipeKey: ek
      });
    }
    return list.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR', { numeric: true }));
  }, [scopedEquipesCftp, designacoesCftpList, filteredSessions, scopedAlunosTurmaCftp, courseById, selectedCourseId, selectedSubject]);

  const activeRows = useMemo(() => {
    const raw =
      activeBreakdown === 'curso'
        ? rowsByCourse
        : activeBreakdown === 'sala'
          ? rowsBySala
          : rowsByEquipe;
    const q = tableSearch.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter(
      (r) => r.title.toLowerCase().includes(q) || r.subtitle.toLowerCase().includes(q)
    );
  }, [activeBreakdown, rowsByCourse, rowsBySala, rowsByEquipe, tableSearch]);

  // Opções para o Modal de Emissão de Relatório de Aulas
  const reportSalaOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rowsBySala) {
      if (reportCourseId !== 'TODOS' && r.cursoId !== reportCourseId) continue;
      map.set(r.key, r.title);
    }
    for (const t of scopedTurmasCftp) {
      if (reportCourseId !== 'TODOS' && t.cursoId !== reportCourseId) continue;
      const tk = normCftpTurmaKey(t.turma);
      const gk = `${t.cursoId}|${tk}`;
      if (!map.has(gk)) {
        map.set(gk, `Turma ${formatCftpTurmaDisplay(t.turma, t.cursoId)}`);
      }
    }
    for (const s of enrichedSessions) {
      if (reportCourseId !== 'TODOS' && s.cursoId !== reportCourseId) continue;
      const gk = `${s.cursoId}|${s.turmaKey}`;
      if (!map.has(gk)) {
        map.set(gk, `Turma ${formatCftpTurmaDisplay(s.turmaLabel, s.cursoId)}${s.salaLabel ? ` — ${s.salaLabel}` : ''}`);
      }
    }
    return Array.from(map.entries()).sort((a, b) =>
      a[1].localeCompare(b[1], 'pt-BR', { numeric: true })
    );
  }, [rowsBySala, scopedTurmasCftp, enrichedSessions, reportCourseId]);

  const reportEquipeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const eq of scopedEquipesCftp) {
      if (reportCourseId !== 'TODOS' && eq.cursoId !== reportCourseId) continue;
      if (normalizedLockedSubject) {
        const eqMat = String(eq.materia || '').toUpperCase();
        const eqMatNorm = normalizeSubjectCode(eqMat, eqMat);
        if (eqMat !== normalizedLockedSubject && eqMatNorm !== normalizedLockedSubject) continue;
      }
      map.set(`eq:${eq.id}`, `${eq.apelidoEquipe} (${eq.materia})`);
    }
    for (const s of enrichedSessions) {
      if (reportCourseId !== 'TODOS' && s.cursoId !== reportCourseId) continue;
      if (!map.has(s.equipeKey)) {
        map.set(s.equipeKey, s.equipeNome);
      }
    }
    return Array.from(map.entries()).sort((a, b) =>
      a[1].localeCompare(b[1], 'pt-BR', { numeric: true })
    );
  }, [scopedEquipesCftp, enrichedSessions, reportCourseId, normalizedLockedSubject]);

  const reportAlunoOptions = useMemo(() => {
    const map = new Map<string, { id: string; nome: string; masp: string; turma: string; cursoId?: string }>();
    for (const a of scopedAlunosTurmaCftp) {
      if (reportCourseId !== 'TODOS' && a.cursoId !== reportCourseId) continue;
      map.set(a.id, {
        id: a.id,
        nome: a.nomeCompleto,
        masp: a.masp || '',
        turma: a.turma || '',
        cursoId: a.cursoId
      });
    }
    for (const s of enrichedSessions) {
      if (reportCourseId !== 'TODOS' && s.cursoId !== reportCourseId) continue;
      for (const al of s.sessao.alunos || []) {
        if (!map.has(al.alunoId)) {
          map.set(al.alunoId, {
            id: al.alunoId,
            nome: al.alunoNome,
            masp: al.alunoMasp || '',
            turma: s.turmaLabel,
            cursoId: s.cursoId
          });
        }
      }
    }
    const q = reportStudentSearch.trim().toLowerCase();
    return Array.from(map.values())
      .filter((a) => {
        if (!q) return true;
        return (
          a.nome.toLowerCase().includes(q) ||
          a.masp.toLowerCase().includes(q) ||
          a.turma.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [scopedAlunosTurmaCftp, enrichedSessions, reportCourseId, reportStudentSearch]);

  // Dados filtrados para o Relatório de Aulas
  const reportFilteredEntries = useMemo(() => {
    const entries: Array<{
      item: EnrichedSession;
      alunos: GestaoCursosAulaAlunoRegistro[];
    }> = [];

    for (const item of enrichedSessions) {
      const { sessao } = item;
      if (reportCourseId !== 'TODOS' && item.cursoId !== reportCourseId) continue;
      if (reportSubject !== 'TODAS') {
        const normItemSig = normalizeSubjectCode(item.sigla, item.sigla);
        if (item.sigla !== reportSubject && normItemSig !== reportSubject) continue;
      }
      if (reportDateStart && sessao.dataAula < reportDateStart) continue;
      if (reportDateEnd && sessao.dataAula > reportDateEnd) continue;

      const isChamada = sessao.avaliacaoTipo === 'NENHUMA';
      const isProva = sessao.avaliacaoTipo === 'PROVA_TIRO';
      const isRecup = sessao.avaliacaoTipo === 'RECUPERACAO';

      if (isChamada && !includeChamada) continue;
      if (isProva && !includeProva && !includeChamada) continue;
      if (isRecup && !includeRecup && !includeChamada) continue;

      if (reportScope === 'sala' && reportTargetKey !== 'TODOS') {
        if (`${item.cursoId}|${item.turmaKey}` !== reportTargetKey) continue;
      }
      if (reportScope === 'equipe' && reportTargetKey !== 'TODOS') {
        if (item.equipeKey !== reportTargetKey) continue;
      }

      let alunosList = sessao.alunos || [];
      if (reportScope === 'aluno' && reportTargetKey !== 'TODOS') {
        alunosList = alunosList.filter((a) => a.alunoId === reportTargetKey);
        if (alunosList.length === 0) continue;
      }

      entries.push({ item, alunos: alunosList });
    }

    return entries.sort(
      (a, b) =>
        String(a.item.sessao.dataAula || '').localeCompare(String(b.item.sessao.dataAula || '')) ||
        String(a.item.sessao.horarioInicio || '').localeCompare(String(b.item.sessao.horarioInicio || '')) ||
        a.item.turmaLabel.localeCompare(b.item.turmaLabel, 'pt-BR', { numeric: true }) ||
        Number(a.item.sessao.numeroAula || 0) - Number(b.item.sessao.numeroAula || 0)
    );
  }, [
    enrichedSessions,
    reportCourseId,
    reportSubject,
    reportDateStart,
    reportDateEnd,
    includeChamada,
    includeProva,
    includeRecup,
    reportScope,
    reportTargetKey
  ]);

  const reportTotalStudentRows = useMemo(
    () => reportFilteredEntries.reduce((acc, e) => acc + e.alunos.length, 0),
    [reportFilteredEntries]
  );

  const openReportModalPreset = (preset?: {
    scope: ReportScopeMode;
    targetKey?: string;
    courseId?: string;
  }) => {
    setReportScope(preset?.scope || 'sala');
    setReportCourseId(preset?.courseId || selectedCourseId);
    setReportSubject(normalizedLockedSubject || selectedSubject);
    setReportTargetKey(preset?.targetKey || 'TODOS');
    setReportStudentSearch('');
    setShowReportModal(true);
  };

  const handleEmitReportPdf = () => {
    if (!includeChamada && !includeProva && !includeRecup) {
      showTopAlert('Selecione ao menos um tipo de lançamento (Chamada, Prova ou Recuperação).', 'warning');
      return;
    }
    if (reportFilteredEntries.length === 0) {
      showTopAlert('Nenhum lançamento de aula encontrado para os filtros selecionados.', 'warning');
      return;
    }

    const scopeLabel =
      reportScope === 'sala'
        ? 'Por Sala / Turma'
        : reportScope === 'aluno'
          ? 'Por Aluno'
          : 'Por Equipe de Professores';

    const targetLabel = (() => {
      if (reportTargetKey === 'TODOS') {
        return reportScope === 'sala'
          ? 'Todas as Salas / Turmas'
          : reportScope === 'aluno'
            ? 'Todos os Alunos'
            : 'Todas as Equipes';
      }
      if (reportScope === 'sala') {
        return reportSalaOptions.find(([k]) => k === reportTargetKey)?.[1] || reportTargetKey;
      }
      if (reportScope === 'equipe') {
        return reportEquipeOptions.find(([k]) => k === reportTargetKey)?.[1] || reportTargetKey;
      }
      const foundAl = reportAlunoOptions.find((a) => a.id === reportTargetKey);
      return foundAl
        ? `${foundAl.nome}${foundAl.masp ? ` (MASP ${formatMasp(foundAl.masp)})` : ''}`
        : reportTargetKey;
    })();

    const selectedItemsLabels = [
      includeChamada ? 'Chamada (Frequência)' : null,
      includeProva ? 'Provas de Tiro' : null,
      includeRecup ? 'Recuperação' : null,
      includeObs ? 'Observações de Aula' : null
    ]
      .filter(Boolean)
      .join(' · ');

    const courseHeaderLabel =
      reportCourseId === 'TODOS'
        ? 'Todos os Cursos'
        : courseById.get(reportCourseId)?.name || reportCourseId;

    const periodLabel =
      reportDateStart || reportDateEnd
        ? `${reportDateStart ? formatIsoBr(reportDateStart) : 'Início'} a ${
            reportDateEnd ? formatIsoBr(reportDateEnd) : 'Atual'
          }`
        : 'Todo o período';

    const reportSessionsOnly = reportFilteredEntries.map((e) => e.item);
    const summaryMetrics = computeMetricsForSessions(reportSessionsOnly, 0);

    // Construção do corpo do relatório conforme agrupamento selecionado
    let sectionsHtml = '';

    if (reportScope === 'aluno') {
      // Agrupar cronologicamente por Aluno
      const byStudent = new Map<
        string,
        {
          nome: string;
          masp: string;
          rows: Array<{ item: EnrichedSession; al: GestaoCursosAulaAlunoRegistro }>;
        }
      >();

      for (const entry of reportFilteredEntries) {
        for (const al of entry.alunos) {
          let st = byStudent.get(al.alunoId);
          if (!st) {
            st = { nome: al.alunoNome, masp: al.alunoMasp || '', rows: [] };
            byStudent.set(al.alunoId, st);
          }
          st.rows.push({ item: entry.item, al });
        }
      }

      const sortedStudents = Array.from(byStudent.values()).sort((a, b) =>
        a.nome.localeCompare(b.nome, 'pt-BR')
      );

      sectionsHtml = sortedStudents
        .map((st) => {
          const presencas = st.rows.filter((r) => r.al.presente).length;
          const faltas = st.rows.filter((r) => !r.al.presente).length;
          const rowsHtml = st.rows
            .map(({ item, al }) => {
              const s = item.sessao;
              const tipoLabel =
                s.avaliacaoTipo === 'PROVA_TIRO'
                  ? 'Prova de Tiro'
                  : s.avaliacaoTipo === 'RECUPERACAO'
                    ? 'Recuperação'
                    : 'Aula Normal';
              const showScore =
                (s.avaliacaoTipo === 'PROVA_TIRO' && includeProva) ||
                (s.avaliacaoTipo === 'RECUPERACAO' && includeRecup);
              const apr = isStudentApproved(al, s.notaMinima);
              const statusNota =
                !showScore
                  ? '—'
                  : al.notaProva !== null && al.notaProva !== undefined
                    ? `${al.notaProva}${s.notaMaxima ? `/${s.notaMaxima}` : ''} (${
                        apr === true ? 'Aprovado' : apr === false ? 'Em Recuperação' : 'Lançada'
                      })`
                    : !al.presente
                      ? 'Falta'
                      : 'Sem nota';
              const tirosTxt = showScore ? formatShotsSummary(al) : '—';
              const freqTxt = al.presente
                ? 'Presente'
                : `Faltoso${al.justificativaFalta ? ` (${al.justificativaFalta})` : ''}`;

              return `
                <tr>
                  <td>${escapeHtmlText(formatIsoBr(s.dataAula))}<br/><span class="muted">${escapeHtmlText(s.horarioInicio || '')}${s.horarioFim ? `–${escapeHtmlText(s.horarioFim)}` : ''}</span></td>
                  <td><strong>${escapeHtmlText(formatCftpTurmaDisplay(item.turmaLabel, item.cursoId))}</strong>${item.salaLabel ? `<br/><span class="muted">${escapeHtmlText(item.salaLabel)}</span>` : ''}</td>
                  <td>Aula ${escapeHtmlText(s.numeroAula)} (${escapeHtmlText(item.sigla)})<br/><span class="muted">${escapeHtmlText(tipoLabel)} · ${escapeHtmlText(item.equipeNome)}</span></td>
                  <td class="${al.presente ? 'ok' : 'bad'}">${escapeHtmlText(freqTxt)}</td>
                  ${includeProva || includeRecup ? `<td><strong>${escapeHtmlText(statusNota)}</strong>${tirosTxt !== '—' ? `<br/><span class="muted">${escapeHtmlText(tirosTxt)}</span>` : ''}</td>` : ''}
                  ${includeObs ? `<td>${escapeHtmlText(al.observacao || '—')}</td>` : ''}
                </tr>
              `;
            })
            .join('');

          return `
            <div class="section-block">
              <div class="section-header">
                <div>
                  <strong>${escapeHtmlText(st.nome)}</strong>
                  ${st.masp ? `<span class="muted"> · MASP: ${escapeHtmlText(formatMasp(st.masp))}</span>` : ''}
                </div>
                <div class="muted">Aulas: ${st.rows.length} · Presente: ${presencas} · Faltas: ${faltas}</div>
              </div>
              <table>
                <thead>
                  <tr>
                    <th style="width:12%">Data / Hora</th>
                    <th style="width:14%">Sala / Turma</th>
                    <th style="width:22%">Aula / Equipe</th>
                    <th style="width:14%">Frequência</th>
                    ${includeProva || includeRecup ? '<th style="width:22%">Prova / Recuperação</th>' : ''}
                    ${includeObs ? '<th>Observação</th>' : ''}
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          `;
        })
        .join('');
    } else {
      // Por Sala/Turma ou Por Equipe: listar cada sessão de aula com sua pauta completa
      sectionsHtml = reportFilteredEntries
        .map(({ item, alunos }) => {
          const s = item.sessao;
          const tipoLabel =
            s.avaliacaoTipo === 'PROVA_TIRO'
              ? 'Prova de Tiro'
              : s.avaliacaoTipo === 'RECUPERACAO'
                ? 'Recuperação'
                : 'Aula Normal (Chamada)';
          const showScore =
            (s.avaliacaoTipo === 'PROVA_TIRO' && includeProva) ||
            (s.avaliacaoTipo === 'RECUPERACAO' && includeRecup);
          const presentes = alunos.filter((a) => a.presente).length;
          const faltosos = alunos.filter((a) => !a.presente).length;

          const rowsHtml = alunos
            .map((al, i) => {
              const apr = isStudentApproved(al, s.notaMinima);
              const freqTxt = al.presente
                ? 'Presente'
                : `Faltoso${al.justificativaFalta ? ` (${al.justificativaFalta})` : ''}`;
              const notaTxt =
                al.notaProva !== null && al.notaProva !== undefined
                  ? `${al.notaProva}${s.notaMaxima ? `/${s.notaMaxima}` : ''}`
                  : '—';
              const resTxt =
                al.notaProva !== null && al.notaProva !== undefined
                  ? apr === true
                    ? 'Aprovado'
                    : apr === false
                      ? 'Em Recuperação'
                      : 'Lançada'
                  : !al.presente
                    ? 'Faltoso'
                    : 'Pendente';

              return `
                <tr>
                  <td style="text-align:center;">${i + 1}</td>
                  <td><strong>${escapeHtmlText(al.alunoNome)}</strong>${al.alunoMasp ? ` <span class="muted">(${escapeHtmlText(formatMasp(al.alunoMasp))})</span>` : ''}</td>
                  <td class="${al.presente ? 'ok' : 'bad'}">${escapeHtmlText(freqTxt)}</td>
                  ${
                    showScore
                      ? `<td style="text-align:right;font-family:monospace;font-weight:700;">${escapeHtmlText(notaTxt)}</td>
                         <td class="${apr === true ? 'ok' : apr === false ? 'bad' : ''}">${escapeHtmlText(resTxt)}</td>
                         <td class="muted">${escapeHtmlText(formatShotsSummary(al))}</td>`
                      : ''
                  }
                  ${includeObs ? `<td>${escapeHtmlText(al.observacao || '—')}</td>` : ''}
                </tr>
              `;
            })
            .join('');

          return `
            <div class="section-block">
              <div class="section-header">
                <div>
                  <strong>${escapeHtmlText(formatIsoBr(s.dataAula))} · ${escapeHtmlText(s.horarioInicio || '')}${s.horarioFim ? `–${escapeHtmlText(s.horarioFim)}` : ''} · Turma ${escapeHtmlText(formatCftpTurmaDisplay(item.turmaLabel, item.cursoId))}${item.salaLabel ? ` (${escapeHtmlText(item.salaLabel)})` : ''}</strong>
                  <div class="muted">
                    ${escapeHtmlText(item.cursoNome)} · Aula ${escapeHtmlText(s.numeroAula)} (${escapeHtmlText(item.sigla)}) — ${escapeHtmlText(tipoLabel)}
                    ${s.notaMinima !== null && s.notaMinima !== undefined && showScore ? ` · Mínimo: ${escapeHtmlText(s.notaMinima)}` : ''}
                  </div>
                  <div class="muted">
                    Equipe: ${escapeHtmlText(item.equipeNome)} (${escapeHtmlText(item.equipeProfessores)}) · Aberta por: ${escapeHtmlText(s.abertaPorNome)}
                  </div>
                </div>
                <div class="muted" style="text-align:right;">
                  Total: ${alunos.length}<br/>Presentes: ${presentes} · Faltosos: ${faltosos}
                </div>
              </div>
              <table>
                <thead>
                  <tr>
                    <th style="width:4%;text-align:center;">#</th>
                    <th style="width:26%">Aluno / MASP</th>
                    <th style="width:16%">Frequência</th>
                    ${
                      showScore
                        ? '<th style="width:9%;text-align:right;">Nota</th><th style="width:12%">Resultado</th><th style="width:19%">Detalhamento dos Tiros</th>'
                        : ''
                    }
                    ${includeObs ? '<th>Observação</th>' : ''}
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          `;
        })
        .join('');
    }

    const docTitle = buildStandardDocumentTitle(
      `Relatório de Aulas CFTP (${scopeLabel})`,
      targetLabel,
      currentUser.name
    );

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlText(docTitle)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 10px; line-height: 1.35; }
    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; }
    .header-left { display: flex; align-items: center; gap: 10px; }
    .header-left img { width: 42px; height: 42px; object-fit: contain; }
    .header h1 { font-size: 13px; margin: 0; text-transform: uppercase; letter-spacing: 0.4px; }
    .header p { margin: 2px 0 0; font-size: 9.5px; color: #475569; }
    .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; background: #f8fafc; border: 1px solid #cbd5e1; padding: 7px 10px; margin-bottom: 10px; }
    .meta-item strong { display: block; font-size: 8.5px; text-transform: uppercase; color: #475569; }
    .meta-item span { font-size: 10px; font-weight: 700; color: #0f172a; }
    .kpi-strip { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 12px; }
    .kpi-box { border: 1px solid #cbd5e1; padding: 6px 8px; background: #ffffff; }
    .kpi-box .k-label { font-size: 8.5px; color: #475569; text-transform: uppercase; font-weight: 700; }
    .kpi-box .k-val { font-size: 13px; font-weight: 800; font-family: "Courier New", monospace; margin-top: 2px; }
    .kpi-box .k-pct { font-size: 9px; color: #334155; font-family: "Courier New", monospace; }
    .section-block { margin-bottom: 12px; page-break-inside: avoid; }
    .section-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; background: #f1f5f9; border: 1px solid #cbd5e1; border-bottom: none; padding: 6px 8px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 4px 6px; vertical-align: top; text-align: left; }
    th { background: #e2e8f0; font-size: 8.5px; text-transform: uppercase; color: #1e293b; }
    .muted { color: #475569; font-size: 8.5px; }
    .ok { color: #166534; font-weight: 700; }
    .bad { color: #991b1b; font-weight: 700; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      <img src="${escapeHtmlText(DEFAULT_SYSTEM_LOGO)}" alt="PCMG" />
      <div>
        <h1>Relatório de Aulas, Chamadas, Provas e Recuperação — CFTP</h1>
        <p>Polícia Civil de Minas Gerais · ACADEPOL / MEAF · Emitido por ${escapeHtmlText(currentUser.name)} (MASP ${escapeHtmlText(formatMasp(currentUser.masp))})</p>
      </div>
    </div>
    <div style="text-align:right;font-size:9px;color:#475569;">
      <strong>Agrupamento:</strong> ${escapeHtmlText(scopeLabel)}<br/>
      <strong>Sessões:</strong> ${reportFilteredEntries.length} · <strong>Registros:</strong> ${reportTotalStudentRows}
    </div>
  </div>

  <div class="meta-grid">
    <div class="meta-item"><strong>Filtro Aplicado (${escapeHtmlText(scopeLabel)})</strong><span>${escapeHtmlText(targetLabel)}</span></div>
    <div class="meta-item"><strong>Curso de Formação</strong><span>${escapeHtmlText(courseHeaderLabel)}</span></div>
    <div class="meta-item"><strong>Disciplina / Período</strong><span>${escapeHtmlText(reportSubject)} · ${escapeHtmlText(periodLabel)}</span></div>
    <div class="meta-item"><strong>Itens Selecionados</strong><span>${escapeHtmlText(selectedItemsLabels)}</span></div>
  </div>

  ${
    includeProva || includeRecup
      ? `<div class="kpi-strip">
          <div class="kpi-box"><div class="k-label">Fizeram a Prova</div><div class="k-val">${summaryMetrics.provaFeita}</div><div class="k-pct">${escapeHtmlText(fmtPct(summaryMetrics.provaFeitaPct))} da base</div></div>
          <div class="kpi-box"><div class="k-label">Passaram na Prova</div><div class="k-val ok">${summaryMetrics.provaAprovados}</div><div class="k-pct">${escapeHtmlText(fmtPct(summaryMetrics.provaAprovadosPct))} das provas</div></div>
          <div class="kpi-box"><div class="k-label">Reprovaram na Prova</div><div class="k-val bad">${summaryMetrics.provaReprovados}</div><div class="k-pct">${escapeHtmlText(fmtPct(summaryMetrics.provaReprovadosPct))} das provas</div></div>
          <div class="kpi-box"><div class="k-label">Passaram Recuperação</div><div class="k-val ok">${summaryMetrics.recupAprovados}</div><div class="k-pct">${escapeHtmlText(fmtPct(summaryMetrics.recupAprovadosPct))} da recup.</div></div>
          <div class="kpi-box"><div class="k-label">Reprovaram Recuperação</div><div class="k-val bad">${summaryMetrics.recupReprovados}</div><div class="k-pct">${escapeHtmlText(fmtPct(summaryMetrics.recupReprovadosPct))} da recup.</div></div>
        </div>`
      : ''
  }

  ${sectionsHtml}
</body>
</html>`;

    printDocumentInPage(html, docTitle);
  };

  const handleExportReportExcel = () => {
    if (!includeChamada && !includeProva && !includeRecup) {
      showTopAlert('Selecione ao menos um tipo de lançamento para exportar.', 'warning');
      return;
    }
    if (reportFilteredEntries.length === 0) {
      showTopAlert('Nenhum lançamento encontrado para os filtros selecionados.', 'warning');
      return;
    }

    const rows: Array<Record<string, string | number>> = [];
    for (const { item, alunos } of reportFilteredEntries) {
      const s = item.sessao;
      const tipoLabel =
        s.avaliacaoTipo === 'PROVA_TIRO'
          ? 'Prova de Tiro'
          : s.avaliacaoTipo === 'RECUPERACAO'
            ? 'Recuperação'
            : 'Aula Normal';
      const showScore =
        (s.avaliacaoTipo === 'PROVA_TIRO' && includeProva) ||
        (s.avaliacaoTipo === 'RECUPERACAO' && includeRecup);

      for (const al of alunos) {
        const apr = isStudentApproved(al, s.notaMinima);
        const row: Record<string, string | number> = {
          Data: formatIsoBr(s.dataAula),
          Horario: `${s.horarioInicio || ''}${s.horarioFim ? ` - ${s.horarioFim}` : ''}`,
          Curso: item.cursoNome,
          Turma: item.turmaLabel,
          Sala: item.salaLabel || '—',
          Disciplina: item.sigla,
          Aula: s.numeroAula,
          Tipo: tipoLabel,
          Equipe: item.equipeNome,
          Professores: item.equipeProfessores,
          Aluno: al.alunoNome,
          MASP: al.alunoMasp ? formatMasp(al.alunoMasp) : '',
          Frequencia: al.presente ? 'Presente' : 'Faltoso',
          JustificativaFalta: al.justificativaFalta || ''
        };
        if (includeProva || includeRecup) {
          row['Nota'] =
            showScore && al.notaProva !== null && al.notaProva !== undefined ? al.notaProva : '';
          row['NotaMinima'] = showScore && s.notaMinima != null ? s.notaMinima : '';
          row['Resultado'] = !showScore
            ? '—'
            : al.notaProva !== null && al.notaProva !== undefined
              ? apr === true
                ? 'Aprovado'
                : apr === false
                  ? 'Em Recuperação'
                  : 'Lançada'
              : !al.presente
                ? 'Faltoso'
                : 'Pendente';
          row['Tiros'] = showScore ? formatShotsSummary(al) : '';
        }
        if (includeObs) {
          row['Observacao'] = al.observacao || '';
        }
        row['RegistradoPor'] = al.atualizadoPorNome || s.abertaPorNome || '';
        rows.push(row);
      }
    }

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Relatorio_Aulas');
    const filename = `Relatorio_Aulas_CFTP_${reportScope}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    XLSX.writeFile(wb, filename);
    showTopAlert(`Planilha "${filename}" exportada com ${rows.length} registro(s).`, 'success');
  };

  const kpiCards = [
    {
      label: 'Fizeram a Prova',
      count: overallMetrics.provaFeita,
      pct: overallMetrics.provaFeitaPct,
      sub: `de ${overallMetrics.baseAlunos} aluno(s) na base`,
      accentText: 'text-amber-300',
      barColor: 'bg-amber-400'
    },
    {
      label: 'Passaram na Prova',
      count: overallMetrics.provaAprovados,
      pct: overallMetrics.provaAprovadosPct,
      sub: 'dos que fizeram a prova',
      accentText: 'text-emerald-400',
      barColor: 'bg-emerald-500'
    },
    {
      label: 'Reprovaram na Prova',
      count: overallMetrics.provaReprovados,
      pct: overallMetrics.provaReprovadosPct,
      sub:
        overallMetrics.provaFaltosos > 0
          ? `dos que fizeram · ${overallMetrics.provaFaltosos} faltoso(s)`
          : 'dos que fizeram a prova',
      accentText: 'text-rose-400',
      barColor: 'bg-rose-500'
    },
    {
      label: 'Passaram na Recuperação',
      count: overallMetrics.recupAprovados,
      pct: overallMetrics.recupAprovadosPct,
      sub: `de ${overallMetrics.recupFeita} na recuperação`,
      accentText: 'text-emerald-300',
      barColor: 'bg-emerald-400'
    },
    {
      label: 'Reprovaram na Recuperação',
      count: overallMetrics.recupReprovados,
      pct: overallMetrics.recupReprovadosPct,
      sub: `de ${overallMetrics.recupFeita} na recuperação`,
      accentText: 'text-red-400',
      barColor: 'bg-red-500'
    }
  ];

  return (
    <div className="space-y-6">
      {/* Barra de controles e emissão de relatório */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-amber-400 shrink-0" />
            <h3 className="text-base font-bold text-slate-100">
              Acompanhar Desempenho — Cursos de Formação
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            {isPolicialTeamScoped
              ? 'Exibindo apenas os dados das turmas em que você faz parte da equipe (provas, aprovações, reprovações e recuperação).'
              : 'Consolidado em tempo real de provas, aprovações, reprovações e recuperação por curso, sala/turma e equipe de professores.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            aria-label="Filtrar por Curso de Formação"
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none min-w-[200px]"
          >
            <option value="TODOS">
              {isPolicialTeamScoped ? 'Todos os Meus Cursos' : 'Todos os Cursos de Formação'}
            </option>
            {scopedCftpCourses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name || c.module} {c.code ? `(${c.code})` : ''}
              </option>
            ))}
          </select>

          <select
            value={normalizedLockedSubject || selectedSubject}
            onChange={(e) => {
              if (!normalizedLockedSubject) setSelectedSubject(e.target.value);
            }}
            disabled={Boolean(normalizedLockedSubject)}
            aria-label="Filtrar por Disciplina"
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none disabled:opacity-75 disabled:cursor-not-allowed"
          >
            {!normalizedLockedSubject && <option value="TODAS">Todas as Disciplinas</option>}
            {availableSubjects.map((s) => (
              <option key={s} value={s}>
                {normalizedLockedSubject ? `${s} (Matéria vinculada)` : s}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => openReportModalPreset()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 transition"
          >
            <FileText className="w-4 h-4" />
            <span>Emitir Relatório de Aulas</span>
          </button>
        </div>
      </div>

      {/* Faixa de 5 KPIs principais com quantitativo e porcentagem */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {kpiCards.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-300">{kpi.label}</p>
              <div className="flex items-baseline justify-between gap-2">
                <span className={`text-2xl font-mono font-bold tabular-nums ${kpi.accentText}`}>
                  {kpi.count}
                </span>
                <span className="text-sm font-mono font-semibold text-slate-200 tabular-nums">
                  {fmtPct(kpi.pct)}
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${kpi.barColor}`}
                  style={{ width: `${Math.min(100, Math.max(0, kpi.pct))}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400">{kpi.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Seção de detalhamento separado por Curso, Sala/Turma e Equipe de Professores */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Segmented control funcional para alternar agrupamento */}
          <div className="inline-flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-semibold gap-0.5 self-start">
            {(
              [
                ['curso', 'Por Curso de Formação', GraduationCap],
                ['sala', 'Por Sala / Turma', Building2],
                ['equipe', 'Por Equipe de Professores', Users]
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveBreakdown(id);
                  setTableSearch('');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0 transition ${
                  activeBreakdown === id
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder={
                activeBreakdown === 'curso'
                  ? 'Buscar curso...'
                  : activeBreakdown === 'sala'
                    ? 'Buscar turma ou sala...'
                    : 'Buscar equipe ou professor...'
              }
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
            />
          </div>
        </div>

        {activeRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-200">
              Nenhum dado encontrado para este filtro
            </p>
            <p className="text-xs text-slate-400">
              {isPolicialTeamScoped
                ? 'Nenhuma turma vinculada à sua equipe foi encontrada para este filtro. Assim que houver designação de equipe e lançamentos em "Minhas aulas", os dados aparecerão aqui.'
                : 'Abra aulas e lance chamadas, provas ou recuperações em "Minhas aulas" para acompanhar o desempenho em tempo real.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/90 text-[11px] font-semibold text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">
                    {activeBreakdown === 'curso'
                      ? 'Curso de Formação'
                      : activeBreakdown === 'sala'
                        ? 'Sala / Turma'
                        : 'Equipe de Professores'}
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">Base Alunos</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">Fizeram Prova</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">Passaram Prova</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">Reprovaram Prova</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">Passaram Recup.</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">Reprovaram Recup.</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Relatório</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {activeRows.map((row) => {
                  const m = row.metrics;
                  return (
                    <tr key={row.key} className="hover:bg-slate-950/50 transition-colors">
                      <td className="px-4 py-3 max-w-xs">
                        <p className="font-semibold text-slate-100 truncate" title={row.title}>
                          {row.title}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate" title={row.subtitle}>
                          {row.subtitle}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">
                        {m.baseAlunos}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-bold text-amber-300">{m.provaFeita}</span>
                        <span className="text-[11px] text-slate-400 ml-1.5">
                          ({fmtPct(m.provaFeitaPct)})
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-bold text-emerald-400">{m.provaAprovados}</span>
                        <span className="text-[11px] text-slate-400 ml-1.5">
                          ({fmtPct(m.provaAprovadosPct)})
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-bold text-rose-400">{m.provaReprovados}</span>
                        <span className="text-[11px] text-slate-400 ml-1.5">
                          ({fmtPct(m.provaReprovadosPct)})
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-bold text-emerald-300">{m.recupAprovados}</span>
                        <span className="text-[11px] text-slate-400 ml-1.5">
                          ({fmtPct(m.recupAprovadosPct)})
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-bold text-red-400">{m.recupReprovados}</span>
                        <span className="text-[11px] text-slate-400 ml-1.5">
                          ({fmtPct(m.recupReprovadosPct)})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            if (activeBreakdown === 'curso') {
                              openReportModalPreset({ scope: 'sala', courseId: row.cursoId, targetKey: 'TODOS' });
                            } else if (activeBreakdown === 'sala') {
                              openReportModalPreset({ scope: 'sala', courseId: row.cursoId, targetKey: row.turmaKey });
                            } else {
                              openReportModalPreset({ scope: 'equipe', targetKey: row.equipeKey });
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold transition"
                        >
                          <Printer className="w-3.5 h-3.5 text-amber-400" />
                          <span>Emitir</span>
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

      {/* MODAL — EMITIR RELATÓRIO DE AULAS (POR SALA, ALUNO OU EQUIPE) */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Cabeçalho */}
            <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-100">
                  Emitir Relatório de Aulas
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Selecione o agrupamento (sala/turma, aluno ou equipe) e os lançamentos que deseja incluir no documento.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                aria-label="Fechar emissor de relatório"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Corpo */}
            <div className="p-5 overflow-y-auto space-y-5 flex-1 text-xs">
              {/* 1. Modo de emissão */}
              <div className="space-y-2">
                <label className="block font-semibold text-slate-200">
                  1. Emitir relatório por
                </label>
                <div className="grid grid-cols-3 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
                  {(
                    [
                      ['sala', 'Por Sala / Turma', Building2],
                      ['aluno', 'Por Aluno', UserIcon],
                      ['equipe', 'Por Equipe', Users]
                    ] as const
                  ).map(([mode, label, Icon]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setReportScope(mode);
                        setReportTargetKey('TODOS');
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg font-semibold whitespace-nowrap transition ${
                        reportScope === mode
                          ? 'bg-amber-500 text-slate-950 font-bold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Filtros de escopo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Curso de Formação
                  </label>
                  <select
                    value={reportCourseId}
                    onChange={(e) => {
                      setReportCourseId(e.target.value);
                      setReportTargetKey('TODOS');
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                  >
                    <option value="TODOS">
                      {isPolicialTeamScoped ? 'Todos os Meus Cursos' : 'Todos os Cursos'}
                    </option>
                    {scopedCftpCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name || c.module} {c.code ? `(${c.code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Disciplina
                  </label>
                  <select
                    value={normalizedLockedSubject || reportSubject}
                    onChange={(e) => {
                      if (!normalizedLockedSubject) setReportSubject(e.target.value);
                    }}
                    disabled={Boolean(normalizedLockedSubject)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none disabled:opacity-75 disabled:cursor-not-allowed"
                  >
                    {!normalizedLockedSubject && <option value="TODAS">Todas as Disciplinas</option>}
                    {availableSubjects.map((s) => (
                      <option key={s} value={s}>
                        {normalizedLockedSubject ? `${s} (Matéria vinculada)` : s}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Alvo específico (Sala, Aluno ou Equipe) */}
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-300 mb-1">
                    {reportScope === 'sala'
                      ? 'Selecionar Sala / Turma'
                      : reportScope === 'aluno'
                        ? 'Selecionar Aluno'
                        : 'Selecionar Equipe de Professores'}
                  </label>

                  {reportScope === 'aluno' && (
                    <div className="relative mb-2">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={reportStudentSearch}
                        onChange={(e) => setReportStudentSearch(e.target.value)}
                        placeholder="Filtrar aluno por nome, MASP ou turma..."
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  )}

                  <select
                    value={reportTargetKey}
                    onChange={(e) => setReportTargetKey(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                  >
                    <option value="TODOS">
                      {reportScope === 'sala'
                        ? 'Todas as Salas / Turmas'
                        : reportScope === 'aluno'
                          ? `Todos os Alunos (${reportAlunoOptions.length})`
                          : 'Todas as Equipes de Professores'}
                    </option>
                    {reportScope === 'sala' &&
                      reportSalaOptions.map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    {reportScope === 'equipe' &&
                      reportEquipeOptions.map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    {reportScope === 'aluno' &&
                      reportAlunoOptions.map((al) => (
                        <option key={al.id} value={al.id}>
                          {al.nome}
                          {al.masp ? ` — MASP ${formatMasp(al.masp)}` : ''}
                          {al.turma ? ` (Turma ${formatCftpTurmaDisplay(al.turma, al.cursoId)})` : ''}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Data Inicial (opcional)
                  </label>
                  <input
                    type="date"
                    value={reportDateStart}
                    onChange={(e) => setReportDateStart(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Data Final (opcional)
                  </label>
                  <input
                    type="date"
                    value={reportDateEnd}
                    onChange={(e) => setReportDateEnd(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* 3. Itens selecionados para constar no relatório */}
              <div className="space-y-2">
                <label className="block font-semibold text-slate-200">
                  2. Itens a incluir no relatório
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(
                    [
                      [
                        includeChamada,
                        () => setIncludeChamada((v) => !v),
                        'Lançamentos de Chamada',
                        'Presenças, faltas e justificativas'
                      ],
                      [
                        includeProva,
                        () => setIncludeProva((v) => !v),
                        'Provas de Tiro',
                        'Notas, detalhamento de tiros e aprovação'
                      ],
                      [
                        includeRecup,
                        () => setIncludeRecup((v) => !v),
                        'Recuperação',
                        'Notas de recuperação, tiros e resultado'
                      ],
                      [
                        includeObs,
                        () => setIncludeObs((v) => !v),
                        'Observações de Aula',
                        'Anotações individuais feitas pelo professor'
                      ]
                    ] as const
                  ).map(([checked, toggle, title, desc]) => (
                    <button
                      key={title}
                      type="button"
                      onClick={toggle}
                      className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition ${
                        checked
                          ? 'bg-amber-500/10 border-amber-500/45 text-slate-100'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <span className="font-semibold block">{title}</span>
                        <span className="text-[11px] text-slate-400">{desc}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Resumo prévio da consulta */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-300">
                  Registros encontrados para emissão:
                </span>
                <span className="font-mono font-bold text-amber-300 tabular-nums">
                  {reportFilteredEntries.length} aula(s) · {reportTotalStudentRows} lançamento(s) de aluno
                </span>
              </div>
            </div>

            {/* Rodapé de ações */}
            <div className="px-5 py-4 border-t border-slate-800 bg-slate-950/80 flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={reportFilteredEntries.length === 0}
                onClick={handleExportReportExcel}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold whitespace-nowrap transition"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Exportar Excel</span>
              </button>
              <button
                type="button"
                disabled={reportFilteredEntries.length === 0}
                onClick={handleEmitReportPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-bold whitespace-nowrap transition"
              >
                <Printer className="w-4 h-4" />
                <span>Emitir / Imprimir PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
