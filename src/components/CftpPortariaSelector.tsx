import React, { useMemo, useState } from 'react';
import {
  AcademyCourse,
  CftpPortariaProfessor,
  Department,
  DesignacaoEquipeTurmaCftp,
  EquipeProfessoresCursoFormacao,
  GestaoCursosAulaSessao,
  GestaoCursosPermuta,
  TEACHER_LEVELS,
  TeacherLevel,
  TeacherSubject,
  Unit,
  User,
  normalizeTeacherLevel,
  getUserTeacherSubjects,
  getAnnualHourColorClass,
  isAcadepolDepartmentObj,
  isProfessorEffectivelyActiveForSubject,
  getProfessorInactiveReasonForSubject
} from '../types';
import {
  getLocalTodayIso,
  normCftpTurmaKey,
  normPersonName
} from '../utils/cftpScheduleFormat';
import {
  Award,
  Check,
  FileText,
  Search,
  Users,
  X
} from 'lucide-react';

interface CftpPortariaSelectorProps {
  enabled: boolean;
  onToggleEnabled: (enabled: boolean) => void;
  portariaNome: string;
  onChangePortariaNome: (value: string) => void;
  selectedProfessors: CftpPortariaProfessor[];
  onChangeSelectedProfessors: (next: CftpPortariaProfessor[]) => void;
  editingCourseId?: string | null;
  allUsers: User[];
  academyCourses: AcademyCourse[];
  equipesProfessoresCftp: EquipeProfessoresCursoFormacao[];
  designacoesEquipeCftp: DesignacaoEquipeTurmaCftp[];
  aulasSessoes: GestaoCursosAulaSessao[];
  permutas: GestaoCursosPermuta[];
  currentUser?: User | null;
  departments?: Department[];
  units?: Unit[];
}

interface CandidateTeacherStats {
  user: User;
  level: TeacherLevel;
  aulasMinistradas: number;
  horasMinistradas: number;
  otherPortarias: string[];
  hasOtherPortaria: boolean;
  portariaLabel: string;
  subjects: TeacherSubject[];
  unitName?: string;
}

function normalizeIsoDate(raw?: string | null): string {
  const s = String(raw || '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

function normalizeSlotOrder(rawHora: any): number {
  const h = String(rawHora || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (h.includes('5o') || h.includes('5º') || h.includes('5ª') || h.includes('18:') || h.includes('18h')) return 5;
  if (h.includes('4o') || h.includes('4º') || h.includes('4ª') || h.includes('16:') || h.includes('16h')) return 4;
  if (h.includes('3o') || h.includes('3º') || h.includes('3ª') || h.includes('14:') || h.includes('14h')) return 3;
  if (h.includes('2o') || h.includes('2º') || h.includes('2ª') || h.includes('10:') || h.includes('10h')) return 2;
  return 1;
}

function resolveUnitSubject(unit?: Unit | null, unitId?: string | null): TeacherSubject | null {
  const uid = String(unitId || unit?.id || '').trim().toLowerCase();
  const uname = String(unit?.name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  if (
    uid === 'unit-acad-meaf' ||
    uid.includes('meaf') ||
    /\bMEAF\b/.test(uname) ||
    uname.includes('MANEJO E EMPREGO DE ARMAS') ||
    uname.includes('ARMAMENTO E TIRO')
  ) {
    return 'MEAF';
  }
  if (
    uid === 'unit-acad-tap' ||
    uid.includes('-tap') ||
    /\bTAP\b/.test(uname) ||
    uname.includes('TECNICAS DE ABORDAGEM') ||
    uname.includes('ABORDAGEM') ||
    uname.includes('ACOES POLICIAIS')
  ) {
    return 'TAP';
  }
  if (
    uid === 'unit-acad-dp' ||
    uid.includes('-dp') ||
    /\bDP\b/.test(uname) ||
    uname.includes('DEFESA PESSOAL')
  ) {
    return 'DP';
  }
  return null;
}

export const CftpPortariaSelector: React.FC<CftpPortariaSelectorProps> = ({
  enabled,
  onToggleEnabled,
  portariaNome,
  onChangePortariaNome,
  selectedProfessors,
  onChangeSelectedProfessors,
  editingCourseId,
  allUsers,
  academyCourses,
  equipesProfessoresCftp,
  designacoesEquipeCftp,
  aulasSessoes,
  permutas,
  currentUser,
  departments = [],
  units = []
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('TODAS');
  const [levelFilter, setLevelFilter] = useState<string>('TODOS');
  const [onlyWithoutPortaria, setOnlyWithoutPortaria] = useState<boolean>(false);

  const todayIso = useMemo(() => getLocalTodayIso(), []);

  // Identificar se o usuário logado está vinculado à Academia de Polícia Civil e quais matérias ele possui vínculo
  const restrictedSubjects = useMemo<TeacherSubject[] | null>(() => {
    if (!currentUser) return null;
    const effectiveRole = currentUser.activeRole || currentUser.role;
    if (effectiveRole === 'Geral') return null;

    const userUnit = units.find((u) => u.id === currentUser.unitId);
    const userDept =
      departments.find((d) => d.id === currentUser.departmentId) ||
      departments.find((d) => d.id === userUnit?.departmentId);

    const uidLower = String(currentUser.unitId || '').trim().toLowerCase();
    const unameNorm = String(userUnit?.name || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    const isAcadepolUser =
      isAcadepolDepartmentObj(userDept, currentUser.departmentId || userUnit?.departmentId) ||
      uidLower.startsWith('unit-acad') ||
      uidLower.includes('acadepol') ||
      uidLower.includes('meaf') ||
      unameNorm.includes('ACADEMIA') ||
      unameNorm.includes('ACADEPOL') ||
      /\bMEAF\b/.test(unameNorm);

    if (!isAcadepolUser) return null;

    const found = new Set<TeacherSubject>();
    const unitSubj = resolveUnitSubject(userUnit, currentUser.unitId);
    if (unitSubj) found.add(unitSubj);

    if (
      currentUser.coordinatorSubject === 'MEAF' ||
      currentUser.coordinatorSubject === 'TAP' ||
      currentUser.coordinatorSubject === 'DP'
    ) {
      found.add(currentUser.coordinatorSubject);
    }

    for (const s of getUserTeacherSubjects(currentUser)) {
      found.add(s);
    }

    return found.size > 0 ? Array.from(found) : null;
  }, [currentUser, departments, units]);

  const unitNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of units) {
      if (u.id && u.name) map.set(u.id, u.name);
    }
    return map;
  }, [units]);

  // 1. Calcular aulas ministradas (2H por aula) e vínculo em outra portaria de CFTP para cada professor do sistema (mantendo inativos/indisponíveis visíveis, porém bloqueados para seleção)
  const candidates = useMemo<CandidateTeacherStats[]>(() => {
    const teachers = allUsers.filter((u) => {
      if (!u.isTeacher) return false;
      if (restrictedSubjects && restrictedSubjects.length > 0) {
        const uSubjs = getUserTeacherSubjects(u);
        if (!restrictedSubjects.some((s) => uSubjs.includes(s))) return false;
      }
      return true;
    });
    if (teachers.length === 0) return [];

    // Mapa auxiliar por id e por nome normalizado -> teacherId
    const idByNormName = new Map<string, string>();
    const taughtLessonKeysByUserId = new Map<string, Set<string>>();
    for (const t of teachers) {
      taughtLessonKeysByUserId.set(t.id, new Set<string>());
      const nn = normPersonName(t.name);
      if (nn && !idByNormName.has(nn)) idByNormName.set(nn, t.id);
    }

    const addTaughtKey = (userId?: string | null, rawName?: string | null, lessonKey?: string) => {
      if (!lessonKey) return;
      let targetId = userId && taughtLessonKeysByUserId.has(userId) ? userId : '';
      if (!targetId && rawName) {
        const nn = normPersonName(rawName);
        if (nn && idByNormName.has(nn)) {
          targetId = idByNormName.get(nn)!;
        }
      }
      if (targetId) {
        taughtLessonKeysByUserId.get(targetId)!.add(lessonKey);
      }
    };

    // Índice de sessões por chave canônica para não duplicar e priorizar presença efetiva confirmada
    const sessionByCanonicalKey = new Map<string, GestaoCursosAulaSessao>();
    for (const sess of aulasSessoes || []) {
      const iso = normalizeIsoDate(sess.dataAula);
      const turmaKey = normCftpTurmaKey(sess.turmaCodigo);
      const sigla = String(sess.siglaDisciplina || '').trim().toUpperCase();
      const aulaNum = Number(sess.numeroAula || 0);
      const canonical = `${sess.cursoId || ''}|${iso}|${turmaKey}|${sigla}|${aulaNum}`;
      sessionByCanonicalKey.set(canonical, sess);

      // Contabiliza aulas efetivamente ministradas (sessão encerrada ou data <= hoje)
      if (sess.status === 'ENCERRADA' || (iso && iso <= todayIso)) {
        const confirmedNames = String(sess.professoresConfirmados || '')
          .split(/[,;]+/)
          .map((n) => n.trim())
          .filter(Boolean);
        if (confirmedNames.length > 0) {
          for (const cn of confirmedNames) {
            addTaughtKey(null, cn, canonical);
          }
        } else if (sess.abertaPorUserId || sess.abertaPorNome) {
          addTaughtKey(sess.abertaPorUserId, sess.abertaPorNome, canonical);
        }
      }
    }

    // Contabiliza aulas passadas dos CFTPs (<= hoje) via designação + permutas deferidas quando não há sessão registrada
    const formacaoCourses = (academyCourses || []).filter((c) => c.type === 'Formação');
    for (const crs of formacaoCourses) {
      const rawRows = Array.isArray(crs.moduleSchedule) ? crs.moduleSchedule : [];
      const sortedRows = rawRows
        .map((r) => ({
          r,
          iso: normalizeIsoDate(r.data),
          slotOrder: normalizeSlotOrder(r.horario),
          turmaKey: normCftpTurmaKey(r.turma),
          sigla: String(r.sigla || '').trim().toUpperCase()
        }))
        .filter((x) => x.iso && x.turmaKey && x.sigla)
        .sort(
          (a, b) =>
            a.iso.localeCompare(b.iso) ||
            a.slotOrder - b.slotOrder ||
            a.turmaKey.localeCompare(b.turmaKey)
        );

      const seqCounter = new Map<string, number>();
      for (const item of sortedRows) {
        const seqKey = `${item.turmaKey}|${item.sigla}`;
        const seqNum = (seqCounter.get(seqKey) || 0) + 1;
        seqCounter.set(seqKey, seqNum);
        const aulaNum = Number(item.r.aulaEfetivaNum || 0) > 0 ? Number(item.r.aulaEfetivaNum) : seqNum;

        if (item.iso > todayIso) continue;

        const canonical = `${crs.id}|${item.iso}|${item.turmaKey}|${item.sigla}|${aulaNum}`;
        if (sessionByCanonicalKey.has(canonical)) {
          // Sessão já foi contabilizada acima com os professores efetivamente confirmados
          continue;
        }

        const matchedDesigs = (designacoesEquipeCftp || []).filter((d) => {
          if (d.cursoId !== crs.id) return false;
          if (normCftpTurmaKey(d.turma) !== item.turmaKey) return false;
          if (String(d.materia || '').trim().toUpperCase() !== item.sigla) return false;
          const p = normalizeIsoDate(d.primeiraAula);
          const u = normalizeIsoDate(d.ultimaAula);
          if (p && item.iso < p) return false;
          if (u && item.iso > u) return false;
          return true;
        });

        const assigned: Array<{ id?: string; nome: string }> = [];
        for (const d of matchedDesigs) {
          const eq = (equipesProfessoresCftp || []).find((e) => e.id === d.equipeId);
          const slots = [
            { id: eq?.equipe01Id, nome: d.equipe01 || eq?.equipe01 },
            { id: eq?.equipe02Id, nome: d.equipe02 || eq?.equipe02 },
            { id: eq?.equipe03Id, nome: d.equipe03 || eq?.equipe03 },
            { id: eq?.equipe04Id, nome: d.equipe04 || eq?.equipe04 },
            { id: eq?.equipe05Id, nome: d.equipe05 || eq?.equipe05 },
            { id: eq?.equipe06Id, nome: d.equipe06 || eq?.equipe06 }
          ];
          for (const s of slots) {
            const nm = String(s.nome || '').trim();
            if (!nm && !s.id) continue;
            if (!assigned.some((x) => (s.id && x.id === s.id) || (nm && normPersonName(x.nome) === normPersonName(nm)))) {
              assigned.push({ id: s.id, nome: nm });
            }
          }
        }

        // Aplicar permutas deferidas nesta aula
        const approvedPerms = (permutas || []).filter((perm) => {
          if (perm.status !== 'DEFERIDA') return false;
          return (
            perm.dataAula === item.iso &&
            normCftpTurmaKey(perm.turmaCodigo) === item.turmaKey &&
            Number(perm.numeroAula) === aulaNum &&
            (!perm.siglaDisciplina || String(perm.siglaDisciplina).trim().toUpperCase() === item.sigla) &&
            (!perm.cursoId || perm.cursoId === crs.id)
          );
        });
        for (const perm of approvedPerms) {
          const solId = String(perm.solicitanteUserId || '').trim();
          const solNorm = normPersonName(perm.solicitanteNome);
          for (let i = assigned.length - 1; i >= 0; i--) {
            if (
              (solId && assigned[i].id === solId) ||
              (solNorm && normPersonName(assigned[i].nome) === solNorm)
            ) {
              assigned.splice(i, 1);
            }
          }
          if (perm.substitutoUserId || perm.substitutoNome) {
            assigned.push({ id: perm.substitutoUserId, nome: perm.substitutoNome || '' });
          }
        }

        for (const prof of assigned) {
          addTaughtKey(prof.id, prof.nome, canonical);
        }
      }
    }

    // Verificar vínculo em portarias de outros cursos de formação (ativos ou futuros/sem data final vencida)
    const otherPortariasByUserId = new Map<string, string[]>();
    for (const crs of formacaoCourses) {
      if (editingCourseId && crs.id === editingCourseId) continue;
      const endIso = normalizeIsoDate(crs.endDate || (Array.isArray(crs.dates) && crs.dates.length > 0 ? crs.dates[crs.dates.length - 1] : ''));
      // Considera outros cursos de formação vigentes ou futuros (ou sem data fim)
      if (endIso && endIso < todayIso) continue;
      const profList = Array.isArray(crs.portariaProfessores) ? crs.portariaProfessores : [];
      if (profList.length === 0) continue;

      const courseDesc = crs.name || `${crs.module || 'CFTP'} ${crs.code || ''}`.trim();
      const label = crs.portariaNome
        ? `Portaria ${crs.portariaNome} (${courseDesc})`
        : `Portaria do ${courseDesc}`;

      for (const p of profList) {
        let uid = String(p.userId || '').trim();
        if (!uid && p.nome) {
          uid = idByNormName.get(normPersonName(p.nome)) || '';
        }
        if (!uid) continue;
        const arr = otherPortariasByUserId.get(uid) || [];
        if (!arr.includes(label)) {
          arr.push(label);
          otherPortariasByUserId.set(uid, arr);
        }
      }
    }

    return teachers
      .map((u) => {
        const level = normalizeTeacherLevel(u.teacherLevel);
        const aulasMinistradas = taughtLessonKeysByUserId.get(u.id)?.size || 0;
        const horasMinistradas = aulasMinistradas * 2;
        const otherPortarias = otherPortariasByUserId.get(u.id) || [];
        const hasOtherPortaria = otherPortarias.length > 0;
        const portariaLabel = hasOtherPortaria ? otherPortarias.join(' • ') : 'Sem portaria';
        const subjects = getUserTeacherSubjects(u);
        const unitName = u.unitId ? unitNameById.get(u.unitId) : undefined;
        return {
          user: u,
          level,
          aulasMinistradas,
          horasMinistradas,
          otherPortarias,
          hasOtherPortaria,
          portariaLabel,
          subjects,
          unitName
        };
      })
      .sort((a, b) => {
        // 1. Professores 01, depois 02, depois 03
        const levelDiff = Number(a.level) - Number(b.level);
        if (levelDiff !== 0) return levelDiff;
        // 2. Menor número de aulas ministradas (horas) primeiro
        if (a.aulasMinistradas !== b.aulasMinistradas) {
          return a.aulasMinistradas - b.aulasMinistradas;
        }
        // 3. Preferencialmente professores que NÃO estão em outra portaria
        const portDiff = (a.hasOtherPortaria ? 1 : 0) - (b.hasOtherPortaria ? 1 : 0);
        if (portDiff !== 0) return portDiff;
        // 4. Ordem alfabética como desempate final
        return a.user.name.localeCompare(b.user.name, 'pt-BR');
      });
  }, [
    allUsers,
    academyCourses,
    equipesProfessoresCftp,
    designacoesEquipeCftp,
    aulasSessoes,
    permutas,
    editingCourseId,
    todayIso,
    restrictedSubjects,
    unitNameById
  ]);

  const userByIdMap = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of allUsers) {
      map.set(u.id, u);
    }
    return map;
  }, [allUsers]);

  const isSelectedProfInScope = (prof: CftpPortariaProfessor): boolean => {
    if (!restrictedSubjects || restrictedSubjects.length === 0) return true;
    const u = userByIdMap.get(prof.userId);
    if (u) {
      const uSubjs = getUserTeacherSubjects(u);
      return restrictedSubjects.some((s) => uSubjs.includes(s));
    }
    const pSubj = String(prof.teacherSubject || '').trim().toUpperCase() as TeacherSubject;
    return restrictedSubjects.includes(pSubj);
  };

  const visibleSelectedProfessors = useMemo(
    () => selectedProfessors.filter(isSelectedProfInScope),
    [selectedProfessors, restrictedSubjects, userByIdMap]
  );

  const otherSubjectSelectedCount = selectedProfessors.length - visibleSelectedProfessors.length;

  const selectedIdsSet = useMemo(
    () => new Set(selectedProfessors.map((p) => p.userId)),
    [selectedProfessors]
  );

  const effectiveSubjectFilter =
    restrictedSubjects && restrictedSubjects.length === 1
      ? restrictedSubjects[0]
      : (restrictedSubjects && restrictedSubjects.length > 1 && subjectFilter !== 'TODAS' && !restrictedSubjects.includes(subjectFilter as TeacherSubject)
          ? 'TODAS'
          : subjectFilter);

  const filteredCandidates = useMemo(() => {
    const q = searchQuery
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    return candidates.filter((c) => {
      if (effectiveSubjectFilter !== 'TODAS') {
        const uSubjs = c.subjects;
        const uSubj = String(c.user.teacherSubject || '').trim().toUpperCase();
        if (!uSubjs.includes(effectiveSubjectFilter as TeacherSubject) && uSubj !== effectiveSubjectFilter) return false;
      }
      if (levelFilter !== 'TODOS' && c.level !== levelFilter) return false;
      if (onlyWithoutPortaria && c.hasOtherPortaria) return false;
      if (!q) return true;
      const hay = `${c.level} ${c.user.name} ${c.user.masp || ''} ${c.subjects.join(' ')} ${c.user.teacherSubject || ''} ${c.unitName || ''} ${c.portariaLabel}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [candidates, searchQuery, effectiveSubjectFilter, levelFilter, onlyWithoutPortaria]);

  const evaluateCandidateCftpStatus = (cand: CandidateTeacherStats): { selectable: boolean; reason: string | null } => {
    const relevantSubjects: TeacherSubject[] =
      effectiveSubjectFilter !== 'TODAS'
        ? [effectiveSubjectFilter as TeacherSubject]
        : restrictedSubjects && restrictedSubjects.length > 0
        ? cand.subjects.filter((s) => restrictedSubjects.includes(s))
        : cand.subjects;

    const subjectsToCheck: TeacherSubject[] =
      relevantSubjects.length > 0
        ? relevantSubjects
        : [((cand.user.teacherSubject || 'MEAF').toUpperCase() as TeacherSubject)];

    const activeInAny = subjectsToCheck.some((s) => isProfessorEffectivelyActiveForSubject(cand.user, s, 'cftp'));
    if (activeInAny) {
      return { selectable: true, reason: null };
    }
    const primaryReason =
      getProfessorInactiveReasonForSubject(cand.user, subjectsToCheck[0], 'cftp') || 'Inativo p/ CFTP';
    return { selectable: false, reason: primaryReason };
  };

  const toggleProfessor = (cand: CandidateTeacherStats) => {
    if (selectedIdsSet.has(cand.user.id)) {
      onChangeSelectedProfessors(selectedProfessors.filter((p) => p.userId !== cand.user.id));
    } else {
      const status = evaluateCandidateCftpStatus(cand);
      if (!status.selectable) return;
      const resolvedSubject =
        restrictedSubjects && restrictedSubjects.length === 1
          ? restrictedSubjects[0]
          : effectiveSubjectFilter !== 'TODAS'
          ? (effectiveSubjectFilter as TeacherSubject)
          : (cand.user.teacherSubject || cand.subjects[0]);
      const next: CftpPortariaProfessor[] = [
        ...selectedProfessors,
        {
          userId: cand.user.id,
          nome: cand.user.name,
          masp: cand.user.masp,
          teacherLevel: cand.level,
          teacherSubject: resolvedSubject
        }
      ].sort((a, b) => {
        const la = Number(normalizeTeacherLevel(a.teacherLevel));
        const lb = Number(normalizeTeacherLevel(b.teacherLevel));
        if (la !== lb) return la - lb;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });
      onChangeSelectedProfessors(next);
    }
  };

  const removeSelectedById = (userId: string) => {
    onChangeSelectedProfessors(selectedProfessors.filter((p) => p.userId !== userId));
  };

  const clearVisibleSelection = () => {
    if (!restrictedSubjects || restrictedSubjects.length === 0) {
      onChangeSelectedProfessors([]);
    } else {
      onChangeSelectedProfessors(selectedProfessors.filter((p) => !isSelectedProfInScope(p)));
    }
  };

  const levelBadgeClass = (lvl: TeacherLevel) => {
    switch (lvl) {
      case '01':
        return 'bg-amber-500/20 border-amber-500/50 text-amber-300';
      case '02':
        return 'bg-sky-500/20 border-sky-500/50 text-sky-300';
      case '03':
        return 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300';
      default:
        return 'bg-purple-500/20 border-purple-500/50 text-purple-300';
    }
  };

  return (
    <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
            <Award className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="block text-sm font-bold text-white">
                Professores da portaria
              </label>
              {restrictedSubjects && restrictedSubjects.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] font-mono font-bold text-amber-300">
                  Matéria: {restrictedSubjects.join(' / ')}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              {restrictedSubjects && restrictedSubjects.length > 0
                ? `Exibindo todos os professores do sistema vinculados à matéria ${restrictedSubjects.join(' / ')}, ordenados de 01 a 03 por menor carga horária ministrada. Professores inativos ou indisponíveis para CFTP permanecem visíveis, porém bloqueados para seleção.`
                : 'Selecione livremente os professores que comporão a portaria deste CFTP (sem limite de quantidade). Lista ordenada de 01 a 03, priorizando menor carga horária ministrada. Docentes inativos ou indisponíveis para CFTP ficam visíveis, mas bloqueados para seleção.'}
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:border-amber-500/50 transition self-start sm:self-auto shrink-0">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => onToggleEnabled(e.target.checked)}
            className="w-4 h-4 accent-amber-500 rounded"
          />
          <span className="text-xs font-bold text-amber-300 whitespace-nowrap">
            {enabled ? 'Portaria Ativa' : 'Criar Professores da portaria'}
          </span>
        </label>
      </div>

      {enabled && (
        <div className="space-y-4 pt-3 border-t border-slate-800">
          {/* Nome da Portaria (até 15 caracteres) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-amber-400" />
                  <span>Nome da portaria</span>
                </label>
                <span
                  className={`text-[10px] font-mono tabular-nums ${
                    portariaNome.length >= 15 ? 'text-amber-400 font-bold' : 'text-slate-400'
                  }`}
                >
                  {portariaNome.length}/15
                </span>
              </div>
              <input
                type="text"
                maxLength={15}
                value={portariaNome}
                onChange={(e) => onChangePortariaNome(e.target.value.slice(0, 15))}
                placeholder="Ex: Port. 042/2026"
                className="w-full bg-slate-900 border border-amber-500/50 rounded-lg px-3 py-2 text-xs text-white font-semibold focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="md:col-span-7 flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2 text-[11px] text-slate-300">
              <span className="flex items-center gap-1.5 flex-wrap">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  Selecionados na portaria:{' '}
                  <strong className="text-emerald-300 font-mono tabular-nums">
                    {visibleSelectedProfessors.length}
                  </strong>{' '}
                  professor(es) (sem limite)
                </span>
                {otherSubjectSelectedCount > 0 && (
                  <span className="text-[10px] text-slate-400">
                    (+ {otherSubjectSelectedCount} de outra(s) matéria(s) preservado(s))
                  </span>
                )}
              </span>
              {visibleSelectedProfessors.length > 0 && (
                <button
                  type="button"
                  onClick={clearVisibleSelection}
                  className="text-[11px] font-semibold text-red-400 hover:text-red-300 underline"
                >
                  Limpar seleção
                </button>
              )}
            </div>
          </div>

          {/* Chips dos professores selecionados na portaria */}
          {visibleSelectedProfessors.length > 0 && (
            <div className="bg-slate-900/60 border border-emerald-500/30 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-emerald-300 uppercase tracking-wider">
                  Professores incluídos na portaria {portariaNome ? `"${portariaNome}"` : ''}
                </span>
                <span className="text-slate-400">
                  Clique no × para remover ou alterar a composição
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {visibleSelectedProfessors.map((prof) => {
                  const lvl = normalizeTeacherLevel(prof.teacherLevel);
                  const stat = candidates.find((c) => c.user.id === prof.userId);
                  return (
                    <span
                      key={prof.userId}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-emerald-500/40 text-xs text-slate-100"
                    >
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${levelBadgeClass(lvl)}`}>
                        {lvl}
                      </span>
                      <span className="font-semibold">{prof.nome}</span>
                      {stat && (
                        <span className="text-[10px] font-mono text-slate-400">
                          {stat.horasMinistradas}H
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeSelectedById(prof.userId)}
                        className="text-slate-400 hover:text-red-400 transition ml-0.5"
                        title="Remover professor da portaria"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Filtros de busca na lista ordenada */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
            <div className="sm:col-span-5 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar professor, MASP, lotação ou portaria..."
                className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <select
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="TODOS">Todos (01 a 03)</option>
                {TEACHER_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    Professor {lvl}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              {restrictedSubjects && restrictedSubjects.length === 1 ? (
                <div
                  className="w-full bg-slate-900/80 border border-amber-500/40 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-amber-300 text-center"
                  title="Exibindo somente professores vinculados à sua matéria"
                >
                  {restrictedSubjects[0]}
                </div>
              ) : restrictedSubjects && restrictedSubjects.length > 1 ? (
                <select
                  value={effectiveSubjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
                >
                  <option value="TODAS">Minhas matérias ({restrictedSubjects.join(', ')})</option>
                  {restrictedSubjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
                >
                  <option value="TODAS">Todas matérias</option>
                  <option value="MEAF">MEAF</option>
                  <option value="TAP">TAP</option>
                  <option value="DP">DP</option>
                </select>
              )}
            </div>

            <div className="sm:col-span-3">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyWithoutPortaria}
                  onChange={(e) => setOnlyWithoutPortaria(e.target.checked)}
                  className="w-3.5 h-3.5 accent-emerald-500 rounded"
                />
                <span>Somente sem portaria</span>
              </label>
            </div>
          </div>

          {/* Lista ordenada de professores (01 -> 02 -> 03, menor horas primeiro, sem portaria primeiro) */}
          {filteredCandidates.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-400 bg-slate-900/60 border border-slate-800 rounded-xl">
              Nenhum professor da academia encontrado com os filtros aplicados.
            </div>
          ) : (
            <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-900/50">
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/80">
                {filteredCandidates.map((cand) => {
                  const isSelected = selectedIdsSet.has(cand.user.id);
                  const cftpStatus = evaluateCandidateCftpStatus(cand);
                  const isBlocked = !cftpStatus.selectable && !isSelected;
                  return (
                    <button
                      key={cand.user.id}
                      type="button"
                      disabled={isBlocked}
                      onClick={() => {
                        if (!isBlocked) toggleProfessor(cand);
                      }}
                      title={isBlocked ? (cftpStatus.reason || 'Professor inativo para CFTP nesta matéria') : undefined}
                      className={`w-full text-left px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition ${
                        isBlocked
                          ? 'bg-slate-950/75 opacity-60 cursor-not-allowed'
                          : isSelected
                          ? 'bg-emerald-950/40 hover:bg-emerald-950/60'
                          : 'hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                            isBlocked
                              ? 'bg-rose-950/60 border-rose-500/40 text-rose-400'
                              : isSelected
                              ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                              : 'bg-slate-950 border-slate-700 text-transparent'
                          }`}
                        >
                          {isBlocked ? <X className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                        </span>

                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-mono font-extrabold shrink-0 ${levelBadgeClass(
                            cand.level
                          )}`}
                        >
                          {cand.level}
                        </span>

                        <span className="text-slate-500 font-mono">–</span>

                        <span className={`font-bold text-xs truncate ${isBlocked ? 'text-slate-400 line-through' : 'text-slate-100'}`}>
                          {cand.user.name}
                        </span>

                        {cand.subjects.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300 shrink-0">
                            {cand.subjects.join(' / ')}
                          </span>
                        )}

                        {cand.unitName && (
                          <span className="text-[10px] text-slate-400 truncate max-w-[180px]" title={cand.unitName}>
                            ({cand.unitName})
                          </span>
                        )}

                        {!cftpStatus.selectable && cftpStatus.reason && (
                          <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-[10px] font-bold text-rose-300 shrink-0">
                            {cftpStatus.reason}
                          </span>
                        )}

                        <span className="text-slate-500 font-mono">–</span>

                        <span
                          className={`px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[11px] font-mono font-bold tabular-nums shrink-0 ${getAnnualHourColorClass(cand.horasMinistradas)}`}
                          title={`${cand.aulasMinistradas} aula(s) ministrada(s) × 2H`}
                        >
                          {cand.horasMinistradas}H
                        </span>

                        <span className="text-slate-500 font-mono">–</span>

                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-semibold truncate max-w-xs ${
                            cand.hasOtherPortaria
                              ? 'bg-amber-500/10 border-amber-500/35 text-amber-300'
                              : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                          }`}
                          title={cand.portariaLabel}
                        >
                          {cand.portariaLabel}
                        </span>
                      </div>

                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                          isBlocked
                            ? 'text-rose-400'
                            : isSelected
                            ? 'text-emerald-300'
                            : 'text-slate-500'
                        }`}
                      >
                        {isBlocked ? 'Indisponível / Inativo' : isSelected ? 'Na portaria' : 'Selecionar'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
