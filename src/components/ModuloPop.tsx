import React, { useEffect, useMemo, useState } from 'react';
import { Building2, ClipboardCheck, Dog } from 'lucide-react';
import {
  Department,
  PopOperacional,
  Unit,
  User,
  canOrgNodeHaveCanil,
  canUserSeeCanilUnit,
  compareUnitsByDisplayOrder,
  formatCoeLabelForReports,
  hasExplicitCanilSystemPrivilege,
  isCocUnitName
} from '../types';
import { storage } from '../services/storage';
import { ModuloPopPanel } from './ModuloPopPanel';

export interface ModuloPopProps {
  currentUser: User;
  departments: Department[];
  units: Unit[];
  allUsers: User[];
  onClosePopToOperationReport?: (pop: PopOperacional) => void;
  onRefresh?: () => void;
}

interface PopUnitButton {
  id: string;
  name: string;
  sigla?: string;
  departmentId: string;
  departmentName: string;
  departmentCode?: string;
  ordemExibicao?: number;
  isCoc: boolean;
  isExternalTeamUnit?: boolean;
}

const isCocUnitRecord = (unit?: Unit | null, depts?: Department[]): boolean => {
  if (!unit) return false;
  const dept = Array.isArray(depts) ? depts.find(d => d.id === unit.departmentId) || null : null;
  return canOrgNodeHaveCanil(unit, dept) || isCocUnitName(unit.name) || isCocUnitName(unit.sigla);
};

export const ModuloPop: React.FC<ModuloPopProps> = ({
  currentUser,
  departments = [],
  units = [],
  allUsers = [],
  onClosePopToOperationReport,
  onRefresh
}) => {
  const effectiveRole = currentUser.activeRole || currentUser.role;
  const isGeral = effectiveRole === 'Geral';
  const isAdministradorRole = effectiveRole === 'Administrador' || (effectiveRole as string) === 'Administrativo';
  const isArmeiroRole = effectiveRole === 'Armeiro';
  const isExplosivistaRole = effectiveRole === 'Explosivista';
  const isOperadorCanino = effectiveRole === 'operador_canino';
  const isDeptScoped =
    !isGeral &&
    (isAdministradorRole ||
      ((isArmeiroRole || isExplosivistaRole) && currentUser.managementScope === 'department'));

  const [dataVersion, setDataVersion] = useState(0);
  const [activeUnitId, setActiveUnitId] = useState<string>('');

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
    return full.length > 0 ? full : allUsers;
  }, [allUsers, dataVersion]);

  const getDeptName = (deptId?: string | null) =>
    formatCoeLabelForReports((deptId && allDepartments.find(d => d.id === deptId)?.name) || deptId || '');

  const getDeptCode = (deptId?: string | null) =>
    (deptId && allDepartments.find(d => d.id === deptId)?.code) || '';

  const unitButtons = useMemo<PopUnitButton[]>(() => {
    const baseAccessible = isGeral
      ? allUnits
      : isDeptScoped
      ? allUnits.filter(u => u.departmentId === currentUser.departmentId)
      : allUnits.filter(u => u.id === currentUser.unitId);

    const accessibleMap = new Map<string, Unit>();
    for (const u of baseAccessible) accessibleMap.set(u.id, u);
    const accessibleIds = new Set(accessibleMap.keys());

    const externalTeamUnitIds = new Set<string>();
    for (const eq of storage.getEquipesUnidade()) {
      if (!eq.unitId || accessibleIds.has(eq.unitId)) continue;
      if ((eq.membros || []).some(m => m.userId === currentUser.id)) {
        externalTeamUnitIds.add(eq.unitId);
      }
    }

    const mapped: PopUnitButton[] = Array.from(accessibleMap.values())
      .filter(u => canUserSeeCanilUnit(currentUser, u, allDepartments, externalTeamUnitIds))
      .map(u => ({
        id: u.id,
        name: u.name,
        sigla: (u.sigla || '').trim(),
        departmentId: u.departmentId || '',
        departmentName: getDeptName(u.departmentId),
        departmentCode: getDeptCode(u.departmentId),
        ordemExibicao: Number(u.ordemExibicao ?? 0),
        isCoc: isCocUnitRecord(u, allDepartments),
        isExternalTeamUnit: false
      }));

    for (const extUnitId of externalTeamUnitIds) {
      const u = allUnits.find(unit => unit.id === extUnitId);
      if (!u) continue;
      if (!canUserSeeCanilUnit(currentUser, u, allDepartments, externalTeamUnitIds)) continue;
      mapped.push({
        id: u.id,
        name: u.name,
        sigla: (u.sigla || '').trim(),
        departmentId: u.departmentId || '',
        departmentName: getDeptName(u.departmentId),
        departmentCode: getDeptCode(u.departmentId),
        ordemExibicao: Number(u.ordemExibicao ?? 0),
        isCoc: isCocUnitRecord(u, allDepartments),
        isExternalTeamUnit: true
      });
    }

    return mapped.sort((a, b) => {
      if (Boolean(a.isExternalTeamUnit) !== Boolean(b.isExternalTeamUnit)) {
        return a.isExternalTeamUnit ? 1 : -1;
      }
      if (isOperadorCanino && a.isCoc !== b.isCoc) {
        return a.isCoc ? -1 : 1;
      }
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
    isOperadorCanino,
    currentUser.id,
    currentUser.departmentId,
    currentUser.unitId,
    dataVersion
  ]);

  const activeUnitButton = useMemo<PopUnitButton | undefined>(() => {
    if (unitButtons.length === 0) return undefined;
    const found = unitButtons.find(b => b.id === activeUnitId);
    if (found) return found;
    if (isOperadorCanino) {
      return unitButtons.find(b => b.isCoc) || unitButtons[0];
    }
    const ownBtn = currentUser.unitId ? unitButtons.find(b => b.id === currentUser.unitId) : undefined;
    return ownBtn || unitButtons[0];
  }, [unitButtons, activeUnitId, isOperadorCanino, currentUser.unitId]);

  useEffect(() => {
    if (activeUnitButton && activeUnitId !== activeUnitButton.id) {
      setActiveUnitId(activeUnitButton.id);
    }
  }, [activeUnitButton, activeUnitId]);

  const effectiveUnitId = activeUnitButton?.id || currentUser.unitId || '';
  const effectiveUnitName = activeUnitButton
    ? formatCoeLabelForReports(activeUnitButton.name)
    : formatCoeLabelForReports(
        allUnits.find(u => u.id === effectiveUnitId)?.name ||
          currentUser.unitName ||
          (isGeral || hasExplicitCanilSystemPrivilege(currentUser) ? 'Todas as Unidades' : 'Unidade')
      );
  const effectiveDeptId = activeUnitButton?.departmentId || currentUser.departmentId || '';
  const effectiveDeptName =
    getDeptName(effectiveDeptId) || 'Polícia Civil de Minas Gerais';

  const handlePanelRefresh = () => {
    storage
      .refreshFromServer()
      .then(() => {
        setDataVersion(v => v + 1);
        if (onRefresh) onRefresh();
      })
      .catch(() => {
        setDataVersion(v => v + 1);
        if (onRefresh) onRefresh();
      });
  };

  return (
    <div className="space-y-6">
      {/* Header do Módulo POP */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4 print:hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-xl shrink-0">
              <ClipboardCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-100">
                Módulo POP • {effectiveUnitName}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Planejamento Operacional Policial — criação, consulta, designação de equipes e acompanhamento de POPs.
              </p>
            </div>
          </div>
        </div>

        {/* Botões de Unidade */}
        {unitButtons.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800/80">
            {unitButtons.map(btn => {
              const isSelected = activeUnitButton?.id === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setActiveUnitId(btn.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 border ${
                    isSelected
                      ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                      : 'bg-slate-950/80 text-slate-300 border-slate-800 hover:border-amber-500/40 hover:text-slate-100'
                  }`}
                >
                  {btn.isCoc ? <Dog className="w-3.5 h-3.5" /> : <Building2 className="w-3.5 h-3.5" />}
                  <span>{btn.sigla || formatCoeLabelForReports(btn.name)}</span>
                  {btn.isExternalTeamUnit && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                        isSelected ? 'bg-slate-950/20 text-slate-950' : 'bg-cyan-500/15 text-cyan-300'
                      }`}
                    >
                      Equipe
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Painel completo de gerenciamento de POPs */}
      <ModuloPopPanel
        currentUser={currentUser}
        departments={allDepartments}
        units={allUnits}
        allUsers={allUsersList}
        activeUnitId={effectiveUnitId}
        activeUnitName={effectiveUnitName}
        activeDeptId={effectiveDeptId}
        activeDeptName={effectiveDeptName}
        onClosePopToOperationReport={onClosePopToOperationReport}
        onRefresh={handlePanelRefresh}
        dataVersion={dataVersion}
      />
    </div>
  );
};
