import React, { useState, useEffect, useMemo } from 'react';
import {
  User,
  Department,
  Unit,
  getAllowedModulesForUser,
  isCocUnitName,
  canOrgNodeHaveCanil,
  formatCoeLabelForReports,
  compareUnitsByDisplayOrder
} from '../types';
import { storage } from '../services/storage';
import { Shield, Building, Building2, Layers, Dog } from 'lucide-react';
import { RelatorioTreinamentoCanilPanel } from './RelatorioTreinamentoCanilPanel';
import { RelatorioPolicialUnidadePanel } from './RelatorioPolicialUnidadePanel';

interface ModuloOperacoesProps {
  currentUser: User;
  departments: Department[];
  units: Unit[];
  users: User[];
  onRefresh?: () => void;
}

const VIRTUAL_COC_BUTTON_ID = '__COC_CANIL__';

interface OperacoesUnitButton {
  id: string;
  name: string;
  sigla?: string;
  departmentId: string;
  departmentName: string;
  departmentCode?: string;
  ordemExibicao?: number;
  isCoc: boolean;
  realUnitId?: string;
  isExternalTeamUnit?: boolean;
}

const isCocUnitRecord = (unit?: Unit | null, depts?: Department[]): boolean => {
  if (!unit) return false;
  const dept = Array.isArray(depts) ? depts.find(d => d.id === unit.departmentId) || null : null;
  return canOrgNodeHaveCanil(unit, dept) || isCocUnitName(unit.name) || isCocUnitName(unit.sigla);
};

export const ModuloOperacoes: React.FC<ModuloOperacoesProps> = ({
  currentUser,
  departments = [],
  units = [],
  users = [],
  onRefresh
}) => {
  const effectiveRole = currentUser.activeRole || currentUser.role;
  const isGeral = effectiveRole === 'Geral';
  const isOperadorCanino = effectiveRole === 'operador_canino';
  const isArmeiroRole = effectiveRole === 'Armeiro';
  const isAdministradorRole = effectiveRole === 'Administrador';

  const [dataVersion, setDataVersion] = useState(0);
  const [activeUnitButtonId, setActiveUnitButtonId] = useState<string>('');

  useEffect(() => {
    let active = true;
    storage
      .refreshFromServer()
      .then(() => {
        if (active) setDataVersion(v => v + 1);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentUser.id, effectiveRole]);

  const allDepartments = useMemo(() => {
    const full = storage.getAllDepartments();
    return full.length > 0 ? full : departments;
  }, [departments, dataVersion]);

  const allUnits = useMemo(() => {
    const full = storage.getAllUnits();
    return full.length > 0 ? full : units;
  }, [units, dataVersion]);

  const allUsersList = useMemo(() => {
    const full = storage.getAllUsersForLookup();
    return full.length > 0 ? full : users;
  }, [users, dataVersion]);

  const allowedModules = useMemo(() => {
    return getAllowedModulesForUser(currentUser, allUnits, allDepartments);
  }, [currentUser, allUnits, allDepartments]);

  const hasCanilAccess = allowedModules.includes('veterinario');
  const isDeptScoped =
    !isGeral &&
    (effectiveRole === 'Administrador' ||
      ((effectiveRole === 'Armeiro' || effectiveRole === 'Explosivista') &&
        currentUser.managementScope === 'department'));

  const getDeptName = (deptId?: string | null) =>
    formatCoeLabelForReports((deptId && allDepartments.find(d => d.id === deptId)?.name) || deptId || '-');

  const unitButtons = useMemo<OperacoesUnitButton[]>(() => {
    const baseAccessible = isGeral
      ? allUnits
      : isDeptScoped
      ? allUnits.filter(u => u.departmentId === currentUser.departmentId)
      : allUnits.filter(u => u.id === currentUser.unitId);

    const accessibleMap = new Map<string, Unit>();
    for (const u of baseAccessible) {
      accessibleMap.set(u.id, u);
    }

    if (!isGeral && (isArmeiroRole || isAdministradorRole) && currentUser.departmentId) {
      for (const u of allUnits) {
        if (u.departmentId === currentUser.departmentId && isCocUnitRecord(u, allDepartments)) {
          accessibleMap.set(u.id, u);
        }
      }
    }

    const accessibleRaw = Array.from(accessibleMap.values());
    const accessibleIds = new Set(accessibleRaw.map(u => u.id));

    const externalTeamUnitIds = new Set<string>();
    for (const eq of storage.getEquipesUnidade()) {
      if (!eq.unitId || accessibleIds.has(eq.unitId)) continue;
      if ((eq.membros || []).some(m => m.userId === currentUser.id)) {
        externalTeamUnitIds.add(eq.unitId);
      }
    }

    const getDeptCode = (deptId?: string | null) =>
      (deptId && allDepartments.find(d => d.id === deptId)?.code) || '';

    const mapped: OperacoesUnitButton[] = accessibleRaw.map(u => ({
      id: u.id,
      name: u.name,
      sigla: (u.sigla || '').trim(),
      departmentId: u.departmentId || '',
      departmentName: getDeptName(u.departmentId),
      departmentCode: getDeptCode(u.departmentId),
      ordemExibicao: Number(u.ordemExibicao ?? 0),
      isCoc: isCocUnitRecord(u, allDepartments),
      realUnitId: u.id,
      isExternalTeamUnit: false
    }));

    for (const extUnitId of externalTeamUnitIds) {
      const u = allUnits.find(unit => unit.id === extUnitId);
      if (!u) continue;
      mapped.push({
        id: u.id,
        name: u.name,
        sigla: (u.sigla || '').trim(),
        departmentId: u.departmentId || '',
        departmentName: getDeptName(u.departmentId),
        departmentCode: getDeptCode(u.departmentId),
        ordemExibicao: Number(u.ordemExibicao ?? 0),
        isCoc: isCocUnitRecord(u, allDepartments),
        realUnitId: u.id,
        isExternalTeamUnit: true
      });
    }

    const hasCocInAccessible = mapped.some(b => b.isCoc);
    const canSeeCocButton =
      hasCocInAccessible || isOperadorCanino || isGeral || isAdministradorRole || hasCanilAccess;

    if (canSeeCocButton && !hasCocInAccessible) {
      mapped.push({
        id: VIRTUAL_COC_BUTTON_ID,
        name: 'Coordenação Com Cães',
        sigla: 'COC',
        departmentId: currentUser.departmentId || '',
        departmentName: currentUser.departmentId ? getDeptName(currentUser.departmentId) : 'Setor Canil K9',
        departmentCode: getDeptCode(currentUser.departmentId),
        ordemExibicao: Number.MAX_SAFE_INTEGER,
        isCoc: true,
        realUnitId: undefined
      });
    }

    return mapped.sort((a, b) => {
      if (Boolean(a.isExternalTeamUnit) !== Boolean(b.isExternalTeamUnit)) {
        return a.isExternalTeamUnit ? 1 : -1;
      }
      const aIsVirtual = a.id === VIRTUAL_COC_BUTTON_ID;
      const bIsVirtual = b.id === VIRTUAL_COC_BUTTON_ID;
      if (aIsVirtual !== bIsVirtual) return aIsVirtual ? 1 : -1;

      return compareUnitsByDisplayOrder(
        { name: a.name, departmentId: a.departmentId, ordemExibicao: a.ordemExibicao },
        { name: b.name, departmentId: b.departmentId, ordemExibicao: b.ordemExibicao },
        allDepartments
      );
    });
  }, [
    allUnits,
    allDepartments,
    isGeral,
    isDeptScoped,
    isArmeiroRole,
    isAdministradorRole,
    isOperadorCanino,
    hasCanilAccess,
    currentUser.id,
    currentUser.departmentId,
    currentUser.unitId,
    dataVersion
  ]);

  const activeUnitButton = useMemo<OperacoesUnitButton | undefined>(() => {
    if (unitButtons.length === 0) return undefined;
    const found = unitButtons.find(b => b.id === activeUnitButtonId);
    if (found) return found;
    if (isOperadorCanino) {
      return unitButtons.find(b => b.isCoc) || unitButtons[0];
    }
    const ownUnitBtn = currentUser.unitId
      ? unitButtons.find(b => b.realUnitId === currentUser.unitId)
      : undefined;
    return ownUnitBtn || unitButtons[0];
  }, [unitButtons, activeUnitButtonId, isOperadorCanino, currentUser.unitId]);

  const activeUnitDisplayName = useMemo(() => {
    if (!activeUnitButton) return 'Unidade';
    return formatCoeLabelForReports(activeUnitButton.name);
  }, [activeUnitButton]);

  const activeDeptDisplayName = useMemo(() => {
    if (!activeUnitButton) return getDeptName(currentUser.departmentId);
    return activeUnitButton.departmentName || getDeptName(activeUnitButton.departmentId);
  }, [activeUnitButton, currentUser.departmentId, allDepartments]);

  const handlePanelRefresh = () => {
    setDataVersion(v => v + 1);
    if (onRefresh) onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho do Módulo Operações */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4 print:hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-slate-100 tracking-tight">
                Módulo de Operações
              </h1>
              <p className="text-xs text-slate-400">
                Planejamento Operacional Policial (POP), registro de Operações, Meu Histórico de Operações e Operações da Unidade.
              </p>
            </div>
          </div>
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2 flex items-center space-x-2.5 text-xs">
            <Layers className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <span className="block text-[10px] uppercase font-bold text-slate-400">Unidade Selecionada</span>
              <span className="font-bold text-emerald-300 truncate block">{activeUnitDisplayName}</span>
            </div>
          </div>
        </div>

        {/* Seletor de Unidades por Sigla na ordem configurada */}
        {unitButtons.length > 0 && (
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <div className="flex items-center space-x-2">
                <Building className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Operações por Unidade ({unitButtons.length})
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                Selecione a unidade para gerenciar POPs e Operações vinculadas
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {unitButtons.map(btn => {
                const isSelected = activeUnitButton?.id === btn.id;
                const formattedFullName = formatCoeLabelForReports(btn.name);
                const buttonSiglaLabel =
                  btn.sigla && btn.sigla.trim() ? btn.sigla.trim() : formattedFullName;
                const buttonTooltip =
                  btn.departmentName && btn.departmentName !== '-'
                    ? `${formattedFullName} — ${btn.departmentName}`
                    : formattedFullName;
                const showDeptCodeBadge =
                  isGeral &&
                  Boolean(btn.departmentCode && btn.departmentCode.trim()) &&
                  btn.departmentCode!.trim().toUpperCase() !== buttonSiglaLabel.toUpperCase();

                return (
                  <button
                    key={btn.id}
                    type="button"
                    title={buttonTooltip}
                    onClick={() => setActiveUnitButtonId(btn.id)}
                    className={`px-4 py-2.5 rounded-xl border text-xs font-bold transition flex items-center space-x-2 ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-lg shadow-amber-500/20'
                        : btn.isCoc
                        ? 'bg-slate-950/90 text-amber-300 border-amber-500/40 hover:bg-amber-500/10 hover:border-amber-400'
                        : 'bg-slate-950/80 text-slate-300 border-slate-700 hover:bg-slate-800 hover:text-slate-100 hover:border-slate-500'
                    }`}
                  >
                    {btn.isCoc ? (
                      <Dog className="w-4 h-4 shrink-0" />
                    ) : (
                      <Building2 className="w-4 h-4 shrink-0" />
                    )}
                    <span>{buttonSiglaLabel}</span>
                    {btn.isExternalTeamUnit && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                          isSelected
                            ? 'bg-slate-950/20 text-slate-950'
                            : 'bg-purple-500/20 border border-purple-500/40 text-purple-300'
                        }`}
                      >
                        Externo
                      </span>
                    )}
                    {showDeptCodeBadge && (
                      <span
                        className={`text-[10px] font-medium ${
                          isSelected ? 'text-slate-900/80' : 'text-slate-500'
                        }`}
                      >
                        • {btn.departmentCode}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Painel Operacional da Unidade Selecionada (POP -> Operações -> Meu Histórico -> Operações da Unidade) */}
      {activeUnitButton?.isCoc ? (
        <RelatorioTreinamentoCanilPanel
          key={`ops-canil-${activeUnitButton.id}`}
          currentUser={currentUser}
          departments={allDepartments}
          units={allUnits}
          allUsers={allUsersList}
          onRefresh={handlePanelRefresh}
          dataVersion={dataVersion}
          defaultUnitId={activeUnitButton.realUnitId}
          sectionMode="OPERACOES"
        />
      ) : (
        <RelatorioPolicialUnidadePanel
          key={`ops-pol-${activeUnitButton?.id || 'default'}`}
          currentUser={currentUser}
          departments={allDepartments}
          units={allUnits}
          allUsers={allUsersList}
          activeUnitId={activeUnitButton?.realUnitId || currentUser.unitId}
          activeUnitName={activeUnitDisplayName}
          activeDeptId={activeUnitButton?.departmentId || currentUser.departmentId}
          activeDeptName={activeDeptDisplayName}
          onRefresh={handlePanelRefresh}
          dataVersion={dataVersion}
          sectionMode="OPERACOES"
        />
      )}
    </div>
  );
};
