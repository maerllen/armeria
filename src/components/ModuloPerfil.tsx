import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  User,
  UserCargo,
  Department,
  Unit,
  Course,
  TeacherSubject,
  ProfessorSubjectConfigMap,
  getSystemLogo,
  DEFAULT_SYSTEM_LOGO,
  getUserTeacherSubjects,
  getProfessorSubjectConfig
} from '../types';
import { formatMasp, formatPhone, formatDisplayDate, isCourseExpired, cleanPhone } from '../utils/masks';
import { storage } from '../services/storage';
import { getSafeProfilePhotoUrl, cropImageFileTo3x4DataUrl } from '../utils/profilePhoto';
import { User as UserIcon, Briefcase, GraduationCap, Calendar, AlertTriangle, Check, KeyRound, Palette, Printer, Crosshair, Disc, Package, CheckCircle2, Camera, Trash2, Loader2, ShieldAlert, Search, Save, Lock, Clock, Ban } from 'lucide-react';
import { extractCftpCourseTimeSlots } from '../utils/cftpEquipeScheduler';
import { ThemeToggle } from './AlternadorTema';
import { TopLayerAlert } from './TopLayerAlert';
import { PainelMinhasFerias } from './PainelMinhasFerias';

interface ProfileModuleProps {
  currentUser?: User | null;
  user?: User | null;
  departments?: Department[];
  units?: Unit[];
  allCourses?: Course[];
  onUserUpdated?: () => void;
  onRefresh?: () => void;
  onChangePasswordClick: () => void;
  onNavigateToModule?: (mod: any) => void;
}

export const ProfileModule: React.FC<ProfileModuleProps> = ({
  currentUser,
  user,
  departments = [],
  units = [],
  allCourses = [],
  onUserUpdated,
  onRefresh,
  onChangePasswordClick,
  onNavigateToModule
}) => {
  const activeUser = currentUser || user;

  if (!activeUser) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-slate-400 text-center">
        Nenhum perfil de usuário disponível.
      </div>
    );
  }

  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(activeUser.name || '');
  const [phone, setPhone] = useState(activeUser.phone || '');
  const [cargo, setCargo] = useState<UserCargo>(activeUser.cargo || 'Investigador');
  const [photoUrl, setPhotoUrl] = useState<string | null>(activeUser.fotoUrl || null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [confirmRemovePhoto, setConfirmRemovePhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Notificações de Cautelas Autorizadas para o usuário logado (exibidas uma única vez e somem após 5s ou no clique)
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(`pc_dismissed_alerts_${activeUser.id}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const userMaspClean = (activeUser.masp || '').replace(/\D/g, '');
  const userNorm = (activeUser.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const isProfileUserMatch = (requesterId?: string, requesterMasp?: string, requesterName?: string) => {
    if (requesterId && requesterId === activeUser.id) return true;
    if (requesterMasp && activeUser.masp && requesterMasp.trim().toLowerCase() === activeUser.masp.trim().toLowerCase()) return true;
    const reqClean = (requesterMasp || '').replace(/\D/g, '');
    if (userMaspClean && reqClean && userMaspClean === reqClean) return true;
    const reqNorm = (requesterName || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    if (userNorm && reqNorm && (userNorm === reqNorm || userNorm.includes(reqNorm) || reqNorm.includes(userNorm))) return true;
    return false;
  };

  const userArmasCautelas = storage.getCautelasArmas().filter(
    c => isProfileUserMatch(c.requesterId, c.requesterMasp, c.requesterName) && c.status === 'AUTORIZADA' && !dismissedAlertIds.includes(c.id)
  );
  const userMunicoesCautelas = storage.getCautelasMunicoes().filter(
    c => isProfileUserMatch(c.requesterId, c.requesterMasp, c.requesterName) && c.status === 'AUTORIZADA' && !dismissedAlertIds.includes(c.id)
  );
  const userMateriaisCautelas = storage.getCautelasMateriais().filter(
    c => isProfileUserMatch(c.usuarioInternoId, c.usuarioInternoMasp, c.usuarioInternoNome) && (c.status === 'AUTORIZADA' || c.status === 'Em Uso') && !dismissedAlertIds.includes(c.id)
  );
  const totalAutorizadas = userArmasCautelas.length + userMunicoesCautelas.length + userMateriaisCautelas.length;

  const handleDismissAndNavigate = (targetMod: 'cautela-armas' | 'cautela-municoes' | 'cautela-materiais', idsToDismiss: string[]) => {
    const updated = Array.from(new Set([...dismissedAlertIds, ...idsToDismiss]));
    setDismissedAlertIds(updated);
    try {
      localStorage.setItem(`pc_dismissed_alerts_${activeUser.id}`, JSON.stringify(updated));
    } catch {
      // ignore
    }
    if (onNavigateToModule) {
      onNavigateToModule(targetMod);
    }
  };

  const handleDismissAll = useCallback(() => {
    const allIds = [
      ...userArmasCautelas.map(c => c.id),
      ...userMunicoesCautelas.map(c => c.id),
      ...userMateriaisCautelas.map(c => c.id)
    ];
    if (allIds.length === 0) return;
    setDismissedAlertIds(prev => {
      const updated = Array.from(new Set([...prev, ...allIds]));
      try {
        localStorage.setItem(`pc_dismissed_alerts_${activeUser.id}`, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  }, [userArmasCautelas, userMunicoesCautelas, userMateriaisCautelas, activeUser.id]);

  useEffect(() => {
    if (totalAutorizadas <= 0) return;
    const timer = setTimeout(() => {
      handleDismissAll();
    }, 5000);
    return () => clearTimeout(timer);
  }, [totalAutorizadas, handleDismissAll]);

  const myTeacherSubjects = useMemo<TeacherSubject[]>(() => {
    const list = getUserTeacherSubjects(activeUser);
    return list.length > 0 ? list : ['MEAF'];
  }, [activeUser]);

  const buildInitialSubjectPrefs = useCallback(
    (u: User, subjs: TeacherSubject[]): ProfessorSubjectConfigMap => {
      const map: ProfessorSubjectConfigMap = {};
      for (const s of subjs) {
        const cfg = getProfessorSubjectConfig(u, s);
        const clonedSlots: Record<string, string[]> = {};
        if (cfg.horariosIndisponiveisCftp && typeof cfg.horariosIndisponiveisCftp === 'object') {
          for (const [cid, arr] of Object.entries(cfg.horariosIndisponiveisCftp)) {
            if (Array.isArray(arr) && arr.length > 0) {
              clonedSlots[cid] = [...arr];
            }
          }
        }
        map[s] = {
          disponivelCftp: cfg.disponivelCftp,
          disponivelItinerante: cfg.disponivelItinerante,
          disponivelCta: cfg.disponivelCta,
          prefiroNaoTrabalharCom: [...cfg.prefiroNaoTrabalharCom],
          horariosIndisponiveisCftp: clonedSlots,
          dispostoExcederHonorariosMensais: cfg.dispostoExcederHonorariosMensais === true,
          dispostoExcederHonorariosAnuais: cfg.dispostoExcederHonorariosAnuais === true
        };
      }
      return map;
    },
    []
  );

  const [selectedPrefSubject, setSelectedPrefSubject] = useState<TeacherSubject>(() => myTeacherSubjects[0] || 'MEAF');
  const [subjectPrefsMap, setSubjectPrefsMap] = useState<ProfessorSubjectConfigMap>(() =>
    buildInitialSubjectPrefs(activeUser, myTeacherSubjects)
  );
  const [avoidSearch, setAvoidSearch] = useState('');
  const [savingTeacherPrefs, setSavingTeacherPrefs] = useState(false);

  const isLevel01Teacher = Boolean(activeUser.isTeacher) && String(activeUser.teacherLevel || '03').padStart(2, '0') === '01';

  const activePrefSubject: TeacherSubject = myTeacherSubjects.includes(selectedPrefSubject)
    ? selectedPrefSubject
    : myTeacherSubjects[0] || 'MEAF';

  const currentSubjPref = subjectPrefsMap[activePrefSubject] || getProfessorSubjectConfig(activeUser, activePrefSubject);
  const dispCftp = currentSubjPref.disponivelCftp !== false;
  const dispItinerante = currentSubjPref.disponivelItinerante !== false;
  const dispCta = currentSubjPref.disponivelCta !== false;
  const dispostoExcederMensais = currentSubjPref.dispostoExcederHonorariosMensais === true;
  const dispostoExcederAnuais = currentSubjPref.dispostoExcederHonorariosAnuais === true;
  const currentAvoidList = Array.isArray(currentSubjPref.prefiroNaoTrabalharCom)
    ? currentSubjPref.prefiroNaoTrabalharCom
    : [];
  const currentUnavailableSlotsMap: Record<string, string[]> =
    currentSubjPref.horariosIndisponiveisCftp && typeof currentSubjPref.horariosIndisponiveisCftp === 'object'
      ? currentSubjPref.horariosIndisponiveisCftp
      : {};

  // Cursos de Formação (CFTP) em que o professor está vinculado na portaria
  const allAcademyCourses = storage.getAcademyCourses();
  const myPortariaCftpCourses = useMemo(() => {
    if (!activeUser.isTeacher) return [];
    const myId = String(activeUser.id || '').trim();
    const myMaspDigits = String(activeUser.masp || '').replace(/\D/g, '').trim();
    const academyCourses = allAcademyCourses || [];
    return academyCourses
      .filter((c) => {
        if (c.type !== 'Formação') return false;
        const portaria = Array.isArray(c.portariaProfessores) ? c.portariaProfessores : [];
        return portaria.some((p) => {
          if (String(p.userId || '').trim() === myId) return true;
          const pMasp = String(p.masp || '').replace(/\D/g, '').trim();
          return Boolean(myMaspDigits && pMasp && pMasp === myMaspDigits);
        });
      })
      .sort((a, b) => (b.startDate || b.createdAt || '').localeCompare(a.startDate || a.createdAt || ''));
  }, [activeUser.id, activeUser.isTeacher, activeUser.masp, allAcademyCourses]);

  const allSystemUnitsMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of storage.getUnits()) {
      if (u.id && u.name) map.set(u.id, u.name);
    }
    for (const u of units) {
      if (u.id && u.name) map.set(u.id, u.name);
    }
    return map;
  }, [units]);

  // Todos os professores do sistema vinculados à matéria selecionada (independentemente da unidade)
  const sameSubjectPeers = useMemo(() => {
    if (!activeUser.isTeacher || !isLevel01Teacher) return [];
    const allUsers = storage.getAllUsersUnfiltered();
    return allUsers
      .filter((u) => {
        if (!u.isTeacher || u.id === activeUser.id) return false;
        const uSubjs = getUserTeacherSubjects(u);
        return uSubjs.includes(activePrefSubject);
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  }, [activeUser.id, activeUser.isTeacher, isLevel01Teacher, activePrefSubject]);

  const filteredAvoidPeers = useMemo(() => {
    const q = avoidSearch.trim().toLowerCase();
    if (!q) return sameSubjectPeers;
    return sameSubjectPeers.filter((p) => {
      const unitLabel = p.unitId ? allSystemUnitsMap.get(p.unitId) || '' : '';
      const text = `${p.name} ${p.masp} ${p.professorSigla || ''} ${p.teacherLevel || ''} ${unitLabel}`.toLowerCase();
      return text.includes(q);
    });
  }, [sameSubjectPeers, avoidSearch, allSystemUnitsMap]);

  useEffect(() => {
    if (activeUser) {
      setName(activeUser.name || '');
      setPhone(activeUser.phone || '');
      setCargo(activeUser.cargo || 'Investigador');
      setPhotoUrl(activeUser.fotoUrl || null);
      const subjs = getUserTeacherSubjects(activeUser);
      const normalized = subjs.length > 0 ? subjs : (['MEAF'] as TeacherSubject[]);
      setSubjectPrefsMap(buildInitialSubjectPrefs(activeUser, normalized));
      setSelectedPrefSubject((prev) => (normalized.includes(prev) ? prev : normalized[0]));
    }
  }, [activeUser, buildInitialSubjectPrefs]);

  const setActiveSubjectField = (
    field: 'disponivelCftp' | 'disponivelItinerante' | 'disponivelCta',
    val: boolean
  ) => {
    setSubjectPrefsMap((prev) => ({
      ...prev,
      [activePrefSubject]: {
        ...(prev[activePrefSubject] || getProfessorSubjectConfig(activeUser, activePrefSubject)),
        [field]: val
      }
    }));
  };

  const setHonorariosExcessField = (
    field: 'dispostoExcederHonorariosMensais' | 'dispostoExcederHonorariosAnuais',
    val: boolean
  ) => {
    setSubjectPrefsMap((prev) => {
      const next: ProfessorSubjectConfigMap = { ...prev };
      for (const s of myTeacherSubjects) {
        next[s] = {
          ...(next[s] || getProfessorSubjectConfig(activeUser, s)),
          [field]: val
        };
      }
      return next;
    });
  };

  const handleToggleAvoidPeer = (peerId: string) => {
    setSubjectPrefsMap((prev) => {
      const cur = prev[activePrefSubject] || getProfessorSubjectConfig(activeUser, activePrefSubject);
      const curList = Array.isArray(cur.prefiroNaoTrabalharCom) ? cur.prefiroNaoTrabalharCom : [];
      const nextList = curList.includes(peerId)
        ? curList.filter((id) => id !== peerId)
        : [...curList, peerId];
      return {
        ...prev,
        [activePrefSubject]: {
          ...cur,
          prefiroNaoTrabalharCom: nextList
        }
      };
    });
  };

  const handleToggleUnavailableCftpSlot = (cursoId: string, slotKey: string) => {
    setSubjectPrefsMap((prev) => {
      const cur = prev[activePrefSubject] || getProfessorSubjectConfig(activeUser, activePrefSubject);
      const curMap: Record<string, string[]> = { ...(cur.horariosIndisponiveisCftp || {}) };
      const existing = Array.isArray(curMap[cursoId]) ? curMap[cursoId] : [];
      const nextSlots = existing.includes(slotKey)
        ? existing.filter((s) => s !== slotKey)
        : [...existing, slotKey];
      if (nextSlots.length > 0) {
        curMap[cursoId] = nextSlots;
      } else {
        delete curMap[cursoId];
      }
      return {
        ...prev,
        [activePrefSubject]: {
          ...cur,
          horariosIndisponiveisCftp: curMap
        }
      };
    });
  };

  const handleSaveTeacherPrefs = async () => {
    setSuccessMsg('');
    setErrorMsg('');
    setSavingTeacherPrefs(true);
    try {
      const primarySubj = myTeacherSubjects[0] || 'MEAF';
      const primaryCfg = subjectPrefsMap[primarySubj] || getProfessorSubjectConfig(activeUser, primarySubj);
      const unionAvoid: string[] = Array.from(
        new Set<string>(
          myTeacherSubjects.flatMap((s) => subjectPrefsMap[s]?.prefiroNaoTrabalharCom || [])
        )
      );
      const res = await storage.updateProfessorSelfPreferences({
        professorDisponivelCftp: primaryCfg.disponivelCftp !== false,
        professorDisponivelItinerante: primaryCfg.disponivelItinerante !== false,
        professorDisponivelCta: primaryCfg.disponivelCta !== false,
        ...(isLevel01Teacher ? { prefiroNaoTrabalharCom: unionAvoid } : {}),
        professorConfigPorMateria: subjectPrefsMap
      });
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao salvar preferências de professor.');
      } else {
        setSuccessMsg('Disponibilidade e preferências de docência por matéria salvas com sucesso!');
        if (onUserUpdated) onUserUpdated();
        if (onRefresh) onRefresh();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao salvar preferências de professor.');
    } finally {
      setSavingTeacherPrefs(false);
    }
  };

  const safeProfilePhoto = getSafeProfilePhotoUrl(photoUrl);

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSuccessMsg('');
    setErrorMsg('');
    setConfirmRemovePhoto(false);
    setUploadingPhoto(true);
    try {
      const croppedDataUrl = await cropImageFileTo3x4DataUrl(file);
      const res = await storage.updateMyProfilePhoto(croppedDataUrl);
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao salvar foto 3x4.');
      } else {
        setPhotoUrl(res.fotoUrl ?? croppedDataUrl);
        setSuccessMsg('Foto 3x4 do perfil atualizada com sucesso!');
        if (onUserUpdated) onUserUpdated();
        if (onRefresh) onRefresh();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível processar a foto selecionada.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleConfirmRemovePhoto = async () => {
    setSuccessMsg('');
    setErrorMsg('');
    setUploadingPhoto(true);
    try {
      const res = await storage.updateMyProfilePhoto(null);
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao remover foto do perfil.');
      } else {
        setPhotoUrl(null);
        setConfirmRemovePhoto(false);
        setSuccessMsg('Foto 3x4 removida do seu perfil.');
        if (onUserUpdated) onUserUpdated();
        if (onRefresh) onRefresh();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao remover foto do perfil.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const dept = departments.find(d => d.id === activeUser.departmentId);
  const unit = units.find(u => u.id === activeUser.unitId);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg('');
    setErrorMsg('');

    try {
      await storage.updateUser(activeUser.id, {
        name: name.trim(),
        phone: cleanPhone(phone),
        cargo
      });
      setSuccessMsg('Informações do perfil atualizadas com sucesso!');
      setIsEditing(false);
      if (onUserUpdated) onUserUpdated();
      if (onRefresh) onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao atualizar perfil.');
    }
  };

  const cargosList: UserCargo[] = [
    'DELEGADO',
    'PERITO',
    'INVESTIGADOR',
    'ESCRIVÃO'
  ];

  return (
    <div className="space-y-6">
      
      {/* Notificação de Cautelas Autorizadas prontas para impressão de recibo (Some ao clicar ou após 5s) */}
      {totalAutorizadas > 0 && (
        <div className="bg-gradient-to-r from-emerald-950/90 to-teal-950/90 border border-emerald-500/50 rounded-2xl p-4 sm:p-5 shadow-lg shadow-emerald-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in relative">
          <div className="flex items-center space-x-3.5 pr-8 sm:pr-0">
            <div className="p-2.5 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30 shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-emerald-200">
                Autorização Concluída pelo Armeiro! ({totalAutorizadas} cautela{totalAutorizadas > 1 ? 's' : ''} pronta{totalAutorizadas > 1 ? 's' : ''})
              </h4>
              <p className="text-xs text-emerald-300/80 mt-0.5">
                Sua solicitação foi autorizada e liberada pela armaria. Clique para visualizar e imprimir o recibo.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {userArmasCautelas.length > 0 && activeUser.canMoveWeapons && onNavigateToModule && (
              <button
                onClick={() => handleDismissAndNavigate('cautela-armas', userArmasCautelas.map(c => c.id))}
                className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold rounded-xl transition flex items-center space-x-1.5 shadow"
                title="Abrir Cautela de Armas (este aviso sumirá após o clique)"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Ver Cautela de Armas ({userArmasCautelas.length})</span>
              </button>
            )}
            {userMunicoesCautelas.length > 0 && activeUser.canMoveAmmunition && onNavigateToModule && (
              <button
                onClick={() => handleDismissAndNavigate('cautela-municoes', userMunicoesCautelas.map(c => c.id))}
                className="px-3.5 py-1.5 bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-bold rounded-xl transition flex items-center space-x-1.5 shadow"
                title="Abrir Cautela de Munições (este aviso sumirá após o clique)"
              >
                <Disc className="w-3.5 h-3.5" />
                <span>Ver Cautela de Munições ({userMunicoesCautelas.length})</span>
              </button>
            )}
            {userMateriaisCautelas.length > 0 && onNavigateToModule && (
              <button
                onClick={() => handleDismissAndNavigate('cautela-materiais', userMateriaisCautelas.map(c => c.id))}
                className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-xl transition flex items-center space-x-1.5 shadow"
                title="Abrir Cautela de Materiais (este aviso sumirá após o clique)"
              >
                <Package className="w-3.5 h-3.5" />
                <span>Ver Cautela de Materiais ({userMateriaisCautelas.length})</span>
              </button>
            )}
            <button
              onClick={handleDismissAll}
              className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 rounded-lg transition"
              title="Dispensar aviso"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Module Title Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          {/* Foto 3x4 do Perfil (gerenciada pelo próprio usuário) */}
          <div className="flex items-center gap-4">
            <div className="shrink-0 flex flex-col items-center">
              <div className="w-24 h-32 aspect-[3/4] rounded-xl overflow-hidden bg-slate-950 border-2 border-amber-500/40 shadow-lg flex flex-col items-center justify-center relative">
                {safeProfilePhoto ? (
                  <img
                    src={safeProfilePhoto}
                    alt={`Foto 3x4 de ${activeUser.name}`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <>
                    <UserIcon className="w-9 h-9 text-slate-600" />
                    <span className="text-[10px] font-bold text-slate-500 mt-1 uppercase">Foto 3x4</span>
                  </>
                )}
                {uploadingPhoto && (
                  <div className="absolute inset-0 bg-slate-950/80 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-2.5">
                <img
                  src={getSystemLogo(unit, dept)}
                  alt="Logo da Unidade / Departamento"
                  className="w-10 h-10 object-contain rounded-xl bg-slate-950 p-1 border border-amber-500/30 shadow-sm shrink-0"
                  onError={(e) => {
                    if (e.currentTarget.src !== window.location.origin + DEFAULT_SYSTEM_LOGO) {
                      e.currentTarget.src = DEFAULT_SYSTEM_LOGO;
                    }
                  }}
                />
                <div className="min-w-0">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-100 truncate">{activeUser.name}</h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    MASP: <span className="font-mono text-amber-400 font-semibold">{formatMasp(activeUser.masp)}</span> (Campo inalterável)
                  </p>
                </div>
              </div>

              {/* Controles de Foto 3x4 */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex items-center space-x-1.5 text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 px-3 py-1.5 rounded-xl transition disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{safeProfilePhoto ? 'Alterar Foto 3x4' : 'Colocar Foto 3x4'}</span>
                </button>

                {safeProfilePhoto && !confirmRemovePhoto && (
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => setConfirmRemovePhoto(true)}
                    className="inline-flex items-center space-x-1 text-xs font-semibold bg-slate-800 hover:bg-red-950/60 text-slate-300 hover:text-red-300 border border-slate-700 hover:border-red-500/40 px-2.5 py-1.5 rounded-xl transition disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remover</span>
                  </button>
                )}

                {safeProfilePhoto && confirmRemovePhoto && (
                  <div className="inline-flex items-center gap-1.5 bg-red-950/60 border border-red-500/40 px-2.5 py-1 rounded-xl text-[11px]">
                    <span className="text-red-200 font-semibold">Remover foto?</span>
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={handleConfirmRemovePhoto}
                      className="px-2 py-0.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold transition"
                    >
                      Sim
                    </button>
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => setConfirmRemovePhoto(false)}
                      className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition"
                    >
                      Não
                    </button>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                Formato 3x4 ajustado automaticamente. Visível em Meu Perfil, na edição de cadastro e no Módulo Relatórios.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={onChangePasswordClick}
            className="flex items-center space-x-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-4 py-2 rounded-xl border border-slate-700 transition"
          >
            <KeyRound className="w-4 h-4 text-amber-400" />
            <span>Alterar Senha</span>
          </button>
          
          {!isEditing ? (
            <button
              onClick={() => setIsEditing(true)}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl transition shadow"
            >
              Editar Dados
            </button>
          ) : (
            <button
              onClick={() => setIsEditing(false)}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs px-4 py-2 rounded-xl transition"
            >
              Cancelar
            </button>
          )}
        </div>
      </div>

      <TopLayerAlert type="success" message={successMsg} onClose={() => setSuccessMsg('')} />
      <TopLayerAlert type="error" message={errorMsg} onClose={() => setErrorMsg('')} />

      {/* Grid Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Personal & Professional info */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
          <h2 className="text-base font-bold text-slate-100 border-b border-slate-800 pb-3 flex items-center space-x-2">
            <Briefcase className="w-4 h-4 text-amber-400" />
            <span>Dados Funcionais e de Identificação</span>
          </h2>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              {/* MASP (ReadOnly) */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                  MASP (Identificador de Login - Inalterável)
                </label>
                <input
                  type="text"
                  value={formatMasp(activeUser.masp)}
                  disabled
                  className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-slate-400 font-mono cursor-not-allowed"
                />
              </div>

              {/* Perfil */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                  Perfil de Acesso
                </label>
                <input
                  type="text"
                  value={activeUser.role}
                  disabled
                  className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-amber-400 font-semibold cursor-not-allowed"
                />
              </div>

              {/* Nome */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={!isEditing}
                  className={`w-full border rounded-xl px-3.5 py-2 text-sm ${
                    isEditing
                      ? 'bg-slate-950 border-amber-500 text-slate-100'
                      : 'bg-slate-950/60 border-slate-800 text-slate-200 cursor-not-allowed'
                  }`}
                  required
                />
              </div>

              {/* Cargo */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Cargo
                </label>
                {isEditing ? (
                  <select
                    value={cargo}
                    onChange={(e) => setCargo(e.target.value as UserCargo)}
                    className="w-full bg-slate-950 border border-amber-500 text-slate-100 rounded-xl px-3.5 py-2 text-sm"
                  >
                    {cargosList.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={activeUser.cargo}
                    disabled
                    className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-slate-200 cursor-not-allowed"
                  />
                )}
              </div>

              {/* Telefone */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Telefone
                </label>
                <input
                  type="text"
                  value={isEditing ? phone : formatPhone(phone)}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={!isEditing}
                  placeholder="(00) 0 0000-0000"
                  className={`w-full border rounded-xl px-3.5 py-2 text-sm ${
                    isEditing
                      ? 'bg-slate-950 border-amber-500 text-slate-100'
                      : 'bg-slate-950/60 border-slate-800 text-slate-200 cursor-not-allowed'
                  }`}
                />
              </div>

              {/* Status do Acesso */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                  Acesso ao Sistema
                </label>
                <div className="py-2 px-3 bg-slate-950/60 border border-slate-800 rounded-xl text-sm font-medium flex items-center space-x-2">
                  <span className={`w-2 h-2 rounded-full ${activeUser.hasSystemAccess ? 'bg-emerald-400' : 'bg-red-500'}`} />
                  <span className={activeUser.hasSystemAccess ? 'text-emerald-400' : 'text-red-400'}>
                    {activeUser.hasSystemAccess ? 'Ativo e Autorizado' : 'Bloqueado'}
                  </span>
                </div>
              </div>
            </div>

            {/* Department & Unit Info */}
            <div className="pt-4 border-t border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <span className="block text-xs text-slate-400 mb-1">Departamento Lotado:</span>
                <p className="text-sm font-semibold text-slate-200 bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                  {dept ? dept.name : 'Não informado'}
                </p>
              </div>
              <div>
                <span className="block text-xs text-slate-400 mb-1">Unidade Lotada:</span>
                <p className="text-sm font-semibold text-slate-200 bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                  {unit ? unit.name : 'Não informado'}
                </p>
              </div>
            </div>

            {/* Operational Rights */}
            <div className="pt-4 border-t border-slate-800">
              <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Permissões Operacionais Especiais
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-300">Pode Movimentar Munições:</span>
                  <span className={`font-bold px-2 py-0.5 rounded ${activeUser.canMoveAmmunition ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-slate-800 text-slate-500'}`}>
                    {activeUser.canMoveAmmunition ? 'SIM' : 'NÃO'}
                  </span>
                </div>

                <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-300">Pode Movimentar Armas:</span>
                  <span className={`font-bold px-2 py-0.5 rounded ${activeUser.canMoveWeapons ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-slate-800 text-slate-500'}`}>
                    {activeUser.canMoveWeapons ? 'SIM' : 'NÃO'}
                  </span>
                </div>
              </div>
            </div>

            {/* Visual Theme Preference */}
            <div className="pt-4 border-t border-slate-800">
              <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                <Palette className="w-3.5 h-3.5 text-amber-400" />
                <span>Aparência e Tema do Sistema</span>
              </span>
              <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <span className="text-slate-200 font-semibold block">Tema do Sistema</span>
                  <span className="text-slate-400 text-[11px] block mt-0.5">
                    Alterne entre o tema Claro (padrão) e o tema Escuro.
                  </span>
                </div>
                <div className="shrink-0 self-start sm:self-auto">
                  <ThemeToggle showDropdown={true} />
                </div>
              </div>
            </div>

            {isEditing && (
              <div className="pt-4 flex justify-end">
                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-6 py-2.5 rounded-xl shadow transition"
                >
                  Salvar Alterações
                </button>
              </div>
            )}
          </form>

          {/* Preferências Exclusivas de Docência (Visível apenas para Professores — por Matéria) */}
          {activeUser.isTeacher && (
            <div className="pt-5 border-t border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                    <GraduationCap className="w-4 h-4" />
                    <span>Disponibilidade e Preferências de Professor (Por Matéria)</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Matéria(s): <span className="font-semibold text-slate-200">{myTeacherSubjects.join(', ')}</span>
                    {' • '}Numérica: <span className="font-mono font-bold text-amber-300">{String(activeUser.teacherLevel || '03').padStart(2, '0')}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSaveTeacherPrefs}
                  disabled={savingTeacherPrefs}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs shadow transition"
                >
                  {savingTeacherPrefs ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{savingTeacherPrefs ? 'Salvando...' : 'Salvar Preferências'}</span>
                </button>
              </div>

              {/* Abas por matéria (quando vinculado a 1 ou mais matérias) */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2">
                <span className="text-[11px] font-semibold text-slate-300">
                  {myTeacherSubjects.length > 1
                    ? 'Selecione a matéria para configurar disponibilidade e preferências individuais:'
                    : 'Configurações individuais da matéria:'}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {myTeacherSubjects.map((subj) => {
                    const isSelectedTab = subj === activePrefSubject;
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => {
                          setSelectedPrefSubject(subj);
                          setAvoidSearch('');
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-mono font-bold border transition ${
                          isSelectedTab
                            ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                            : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-amber-500/50'
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 flex flex-col justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-slate-100 block">
                      Disponível para CFTP ({activePrefSubject})
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      Se marcar <strong>Não</strong>, você ficará inativo para CFTP em {activePrefSubject} e não poderá ser selecionado na portaria.
                    </span>
                  </div>
                  <div className="flex items-center rounded-lg overflow-hidden border border-slate-700 self-start">
                    <button
                      type="button"
                      onClick={() => setActiveSubjectField('disponivelCftp', true)}
                      className={`px-3.5 py-1.5 text-xs font-bold transition ${dispCftp ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}
                    >
                      Sim
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubjectField('disponivelCftp', false)}
                      className={`px-3.5 py-1.5 text-xs font-bold transition ${!dispCftp ? 'bg-rose-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}
                    >
                      Não
                    </button>
                  </div>
                </div>

                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 flex flex-col justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-slate-100 block">
                      Disponível para Viajar (Itinerante) ({activePrefSubject})
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      Se marcar <strong>Não</strong>, você ficará inativo para cursos itinerantes em {activePrefSubject}.
                    </span>
                  </div>
                  <div className="flex items-center rounded-lg overflow-hidden border border-slate-700 self-start">
                    <button
                      type="button"
                      onClick={() => setActiveSubjectField('disponivelItinerante', true)}
                      className={`px-3.5 py-1.5 text-xs font-bold transition ${dispItinerante ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}
                    >
                      Sim
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubjectField('disponivelItinerante', false)}
                      className={`px-3.5 py-1.5 text-xs font-bold transition ${!dispItinerante ? 'bg-rose-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}
                    >
                      Não
                    </button>
                  </div>
                </div>

                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 flex flex-col justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-slate-100 block">
                      Disponível para CTA ({activePrefSubject})
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      Informa se você está disponível para atuar em CTA na matéria {activePrefSubject}.
                    </span>
                  </div>
                  <div className="flex items-center rounded-lg overflow-hidden border border-slate-700 self-start">
                    <button
                      type="button"
                      onClick={() => setActiveSubjectField('disponivelCta', true)}
                      className={`px-3.5 py-1.5 text-xs font-bold transition ${dispCta ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}
                    >
                      Sim
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubjectField('disponivelCta', false)}
                      className={`px-3.5 py-1.5 text-xs font-bold transition ${!dispCta ? 'bg-rose-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}
                    >
                      Não
                    </button>
                  </div>
                </div>
              </div>

              {/* Condições de Limite de Honorários (Todas as Classes: 01, 02, 03 e 04) */}
              {(() => {
                const activeLimits = storage.getFolhaHourLimitsForYear(new Date().getFullYear());
                return (
              <div className="bg-slate-950 p-4 rounded-xl border border-amber-500/30 space-y-3">
                <div>
                  <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Limite de Honorários — Horas-Aula Mensais e Anuais (Todas as Classes)</span>
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Ao marcar <strong>Sim</strong> em qualquer uma das opções abaixo, você declara estar ciente de que poderá ter mês (acima de {activeLimits.horasAulaMes}h/a) e/ou ano (acima de {activeLimits.horasAulaAno}h/a) em que excederá a quantidade paga de horas-aula. Marcando <strong>Não</strong>, o preenchimento automático de equipes no CFTP respeitará rigorosamente o seu limite.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-slate-900/70 p-3.5 rounded-xl border border-slate-800 flex flex-col justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-slate-100 block">
                        Disposto a exceder honorários mensais
                      </span>
                      <span className="text-[11px] text-slate-400 block mt-0.5">
                        {dispostoExcederMensais
                          ? `Ciente de que poderá exceder o limite mensal pago de ${activeLimits.horasAulaMes} horas-aula no mês.`
                          : `Não exceder ${activeLimits.horasAulaMes} horas-aula mensais na escalação automática do CFTP.`}
                      </span>
                    </div>
                    <div className="flex items-center rounded-lg overflow-hidden border border-slate-700 self-start">
                      <button
                        type="button"
                        onClick={() => setHonorariosExcessField('dispostoExcederHonorariosMensais', true)}
                        className={`px-3.5 py-1.5 text-xs font-bold transition ${dispostoExcederMensais ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}
                      >
                        Sim
                      </button>
                      <button
                        type="button"
                        onClick={() => setHonorariosExcessField('dispostoExcederHonorariosMensais', false)}
                        className={`px-3.5 py-1.5 text-xs font-bold transition ${!dispostoExcederMensais ? 'bg-rose-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}
                      >
                        Não
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-900/70 p-3.5 rounded-xl border border-slate-800 flex flex-col justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-slate-100 block">
                        Disposto a exceder honorários anuais
                      </span>
                      <span className="text-[11px] text-slate-400 block mt-0.5">
                        {dispostoExcederAnuais
                          ? `Ciente de que poderá exceder o limite anual pago de ${activeLimits.horasAulaAno} horas-aula no ano.`
                          : `Não exceder ${activeLimits.horasAulaAno} horas-aula anuais na escalação automática do CFTP.`}
                      </span>
                    </div>
                    <div className="flex items-center rounded-lg overflow-hidden border border-slate-700 self-start">
                      <button
                        type="button"
                        onClick={() => setHonorariosExcessField('dispostoExcederHonorariosAnuais', true)}
                        className={`px-3.5 py-1.5 text-xs font-bold transition ${dispostoExcederAnuais ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}
                      >
                        Sim
                      </button>
                      <button
                        type="button"
                        onClick={() => setHonorariosExcessField('dispostoExcederHonorariosAnuais', false)}
                        className={`px-3.5 py-1.5 text-xs font-bold transition ${!dispostoExcederAnuais ? 'bg-rose-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}
                      >
                        Não
                      </button>
                    </div>
                  </div>
                </div>
              </div>
                );
              })()}

              {/* Horários em que NÃO pode ministrar aulas nos CFTPs em que está na Portaria */}
              {myPortariaCftpCourses.length > 0 && (
                <div className="bg-slate-950 p-4 rounded-xl border border-cyan-500/30 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Períodos / Horários Indisponíveis no CFTP ({activePrefSubject})</span>
                      </h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Marque um ou mais horários em que você <strong>não pode ministrar aulas</strong> em cada Curso de Formação em que consta na portaria. A formação automática das equipes respeitará essas restrições{isLevel01Teacher ? ' (e, como Professor 01, a coordenação receberá um aviso caso alguma equipe possua aulas nesses horários)' : ''}.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {myPortariaCftpCourses.map((course) => {
                      const timeSlots = extractCftpCourseTimeSlots(course, activePrefSubject);
                      const validSlotKeys = new Set(timeSlots.map((s) => s.slotKey));
                      const blockedForCourse = (
                        Array.isArray(currentUnavailableSlotsMap[course.id])
                          ? currentUnavailableSlotsMap[course.id]
                          : []
                      ).filter((sk) => validSlotKeys.has(sk));

                      return (
                        <div
                          key={course.id}
                          className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-100 flex flex-wrap items-center gap-1.5">
                                <span>{course.module || course.name}</span>
                                {course.code && (
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-amber-300">
                                    {course.code}
                                  </span>
                                )}
                                {course.portariaNome && (
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
                                    {course.portariaNome}
                                  </span>
                                )}
                              </div>
                            </div>
                            {timeSlots.length > 0 && (
                              <span
                                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg border ${
                                  blockedForCourse.length > 0
                                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                    : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                }`}
                              >
                                {blockedForCourse.length > 0
                                  ? `${blockedForCourse.length} horário(s) indisponível(is)`
                                  : 'Disponível em todos os horários'}
                              </span>
                            )}
                          </div>

                          {timeSlots.length === 0 ? (
                            <div className="text-[11px] text-slate-400 italic bg-slate-950/60 border border-slate-800/80 rounded-lg px-3 py-2">
                              Nenhuma aula da matéria <strong className="text-slate-200">{activePrefSubject}</strong> foi encontrada nos horários importados deste CFTP.
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                              {timeSlots.map((slot) => {
                                const isBlocked = blockedForCourse.includes(slot.slotKey);
                                return (
                                  <button
                                    key={slot.slotKey}
                                    type="button"
                                    onClick={() => handleToggleUnavailableCftpSlot(course.id, slot.slotKey)}
                                    className={`text-left px-3 py-2 rounded-lg border transition flex items-center justify-between gap-2 ${
                                      isBlocked
                                        ? 'bg-rose-600/20 border-rose-500 text-rose-100 shadow-sm'
                                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-cyan-500/50'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold truncate">{slot.ordinalLabel}</div>
                                      <div className="text-[10px] font-mono text-slate-400 truncate">
                                        {slot.horarioLabel}
                                      </div>
                                      <div
                                        className={`text-[9px] font-bold uppercase mt-0.5 ${
                                          isBlocked ? 'text-rose-300' : 'text-emerald-400'
                                        }`}
                                      >
                                        {isBlocked ? 'Não posso ministrar' : 'Disponível'}
                                      </div>
                                    </div>
                                    {isBlocked ? (
                                      <Ban className="w-4 h-4 text-rose-400 shrink-0" />
                                    ) : (
                                      <CheckCircle2 className="w-4 h-4 text-emerald-500/60 shrink-0" />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Exclusivo para Professor Numérica 01: Prefiro não trabalhar com (Privado, por matéria, todos os professores do sistema daquela matéria) */}
              {isLevel01Teacher && (
                <div className="bg-slate-950 p-4 rounded-xl border border-amber-500/30 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Prefiro não trabalhar com ({activePrefSubject}):</span>
                      </h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Lista sigilosa visível <strong>apenas para você</strong>, configurada individualmente para a matéria <strong>{activePrefSubject}</strong> com todos os professores do sistema vinculados a esta matéria (independentemente da unidade). Ao gerar a <em>Equipe Randômica</em>, o sistema evitará escalar os docentes marcados como (02) ou (03) em sua equipe.
                      </p>
                    </div>
                    <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-300 border border-amber-500/30">
                      {currentAvoidList.length} selecionado(s) em {activePrefSubject}
                    </span>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={avoidSearch}
                      onChange={(e) => setAvoidSearch(e.target.value)}
                      placeholder={`Filtrar professores de ${activePrefSubject} por nome, sigla, MASP ou unidade...`}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  {filteredAvoidPeers.length === 0 ? (
                    <div className="text-xs text-slate-500 text-center py-3">
                      Nenhum outro professor encontrado vinculado à matéria {activePrefSubject}.
                    </div>
                  ) : (
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/80 border border-slate-800 rounded-lg bg-slate-900/50">
                      {filteredAvoidPeers.map((peer) => {
                        const checked = currentAvoidList.includes(peer.id);
                        const peerUnitName = peer.unitId ? allSystemUnitsMap.get(peer.unitId) : '';
                        return (
                          <label
                            key={peer.id}
                            className={`flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition ${
                              checked ? 'bg-amber-500/10 text-amber-200' : 'hover:bg-slate-800/60 text-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleAvoidPeer(peer.id)}
                                className="rounded border-slate-600 bg-slate-950 text-amber-500 focus:ring-amber-500"
                              />
                              <div className="min-w-0">
                                <span className="font-semibold block truncate">
                                  {peer.name} {peer.professorSigla ? `(${peer.professorSigla})` : ''}
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono block truncate">
                                  MASP: {formatMasp(peer.masp)} • Numérica: {String(peer.teacherLevel || '03').padStart(2, '0')}
                                  {peerUnitName ? ` • ${peerUnitName}` : ''}
                                </span>
                              </div>
                            </div>
                            {checked && (
                              <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            )}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Courses & Qualifications */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-100 flex items-center space-x-2">
              <GraduationCap className="w-5 h-5 text-amber-400" />
              <span>Cursos Realizados</span>
            </h2>
            <span className="text-xs bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full font-mono font-semibold">
              {(activeUser.courses || []).length}
            </span>
          </div>

          <p className="text-xs text-slate-400">
            A validade do curso é de 2 anos. Cursos realizados há mais de 2 anos ficam destacados em vermelho e inabilitam o usuário para solicitar a arma correspondente.
          </p>

          <div className="space-y-3 pt-2">
            {(!activeUser.courses || activeUser.courses.length === 0) ? (
              <div className="bg-slate-950 p-4 rounded-xl text-center border border-slate-800 text-xs text-slate-500">
                Nenhum curso cadastrado para este policial.
              </div>
            ) : (
              activeUser.courses.map((uc, idx) => {
                const courseObj = allCourses.find(c => c.id === uc.courseId);
                const expired = isCourseExpired(uc.completionDate);

                return (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-xl border transition ${
                      expired
                        ? 'bg-red-950/30 border-red-800/80 text-red-200'
                        : 'bg-slate-950 border-slate-800 text-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="font-bold text-sm block">
                          {courseObj ? courseObj.name : 'Curso ' + uc.courseId}
                        </span>
                        {courseObj && (
                          <div className="text-[11px] text-slate-400 mt-1 space-y-0.5">
                            <p>Modelos: <span className="text-slate-300 font-mono">{courseObj.allowedModels.join(', ')}</span></p>
                            <p>Calibres: <span className="text-slate-300 font-mono">{courseObj.allowedCalibers.join(', ')}</span></p>
                          </div>
                        )}
                      </div>

                      {/* Course Date Badge - RED if expired (> 2 years) */}
                      <div className="text-right">
                        <span
                          className={`inline-flex items-center space-x-1 text-xs font-mono font-bold px-2.5 py-1 rounded-md border ${
                            expired
                              ? 'bg-red-600 text-white border-red-500 animate-pulse'
                              : 'bg-slate-800 text-amber-400 border-slate-700'
                          }`}
                        >
                          <Calendar className="w-3 h-3" />
                          <span>{formatDisplayDate(uc.completionDate)}</span>
                        </span>

                        {expired && (
                          <span className="block text-[10px] font-bold text-red-400 mt-1 flex items-center justify-end space-x-0.5">
                            <AlertTriangle className="w-3 h-3 text-red-400 inline" />
                            <span>EXPIRADO (&gt; 2 anos)</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

      </div>

      {/* Minhas Férias (Previsão / Aprovação / Conflito por Equipe) */}
      <PainelMinhasFerias
        activeUser={activeUser}
        unit={units.find(u => u.id === activeUser.unitId)}
        department={departments.find(d => d.id === activeUser.departmentId)}
        allUsers={storage.getAllUsersUnfiltered()}
      />
    </div>
  );
};
