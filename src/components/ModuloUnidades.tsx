import React, { useMemo, useState } from 'react';
import {
  User,
  Department,
  DepartmentStructureType,
  Unit,
  UnitOrgType,
  ViaturaUnidade,
  PerfilViatura,
  AeronaveUnidade,
  TipoAeronave,
  TipoPlantao,
  BRAZILIAN_STATES,
  DEFAULT_SYSTEM_LOGO,
  getSystemLogo,
  isAcadepolDepartmentObj,
  getDeptStructureLabel,
  getUnitOrgTypeLabel,
  getTipoPlantaoLabel,
  canOrgNodeHaveAircraft,
  canOrgNodeHaveCanil,
  canOrgNodeHavePlantao,
  compareUnitsByDisplayOrder
} from '../types';
import { storage } from '../services/storage';
import { formatPlacaViatura, isValidPlacaViatura } from '../utils/masks';
import {
  Building2,
  Plus,
  Edit2,
  Trash2,
  Search,
  ChevronDown,
  ChevronUp,
  Upload,
  X as CloseIcon,
  Car,
  Plane,
  Dog,
  MapPin,
  Layers,
  GitBranch,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Loader2,
  Map as MapIcon,
  Clock
} from 'lucide-react';
import { ConfirmDeleteModal } from './ModalConfirmarExclusao';
import { TopLayerAlert } from './TopLayerAlert';
import { PopMapPickerModal } from './PopMapPickerModal';

interface UnitModuleProps {
  currentUser: User;
  departments: Department[];
  units: Unit[];
  onRefresh: () => void;
}

export const UnitModule: React.FC<UnitModuleProps> = ({
  currentUser,
  departments,
  units,
  onRefresh
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedDeptIds, setExpandedDeptIds] = useState<string[]>([]);
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [showUnitModal, setShowUnitModal] = useState(false);
  const [showViaturaModal, setShowViaturaModal] = useState(false);
  const [showAeronaveModal, setShowAeronaveModal] = useState(false);

  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null);
  const [editingViatura, setEditingViatura] = useState<ViaturaUnidade | null>(null);
  const [editingAeronave, setEditingAeronave] = useState<AeronaveUnidade | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'dept' | 'unit' | 'viatura' | 'aeronave';
    item: any;
    name: string;
  } | null>(null);

  // Department form states
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptCidade, setDeptCidade] = useState('');
  const [deptEstado, setDeptEstado] = useState('MG');
  const [deptTipoEstrutura, setDeptTipoEstrutura] = useState<DepartmentStructureType>('REGIONAL');
  const [deptPossuiAeronaves, setDeptPossuiAeronaves] = useState(false);
  const [deptPossuiCanil, setDeptPossuiCanil] = useState(false);
  const [deptPossuiPlantao, setDeptPossuiPlantao] = useState(false);
  const [deptTipoPlantao, setDeptTipoPlantao] = useState<TipoPlantao | ''>('');
  const [deptLogoUrl, setDeptLogoUrl] = useState('');
  const [deptChefeId, setDeptChefeId] = useState('');
  const [deptCoordenadorId, setDeptCoordenadorId] = useState('');
  const [deptSubcoordenadorId, setDeptSubcoordenadorId] = useState('');
  const [deptCoordenadorOpId, setDeptCoordenadorOpId] = useState('');
  const [deptCoordenadorAdmId, setDeptCoordenadorAdmId] = useState('');
  const [deptInspetorId, setDeptInspetorId] = useState('');

  // Org node (Regional / Divisão / Sede da Coordenadoria / Coordenação / Unidade) form states
  const [unitModalType, setUnitModalType] = useState<UnitOrgType>('UNIDADE');
  const [unitName, setUnitName] = useState('');
  const [unitSigla, setUnitSigla] = useState('');
  const [unitEndereco, setUnitEndereco] = useState('');
  const [unitCidade, setUnitCidade] = useState('');
  const [unitEstado, setUnitEstado] = useState('MG');
  const [unitLat, setUnitLat] = useState<number | null>(null);
  const [unitLng, setUnitLng] = useState<number | null>(null);
  const [geocodingUnitAddr, setGeocodingUnitAddr] = useState(false);
  const [showUnitMapPicker, setShowUnitMapPicker] = useState(false);
  const [unitPossuiAeronaves, setUnitPossuiAeronaves] = useState(false);
  const [unitPossuiCanil, setUnitPossuiCanil] = useState(false);
  const [unitPossuiPlantao, setUnitPossuiPlantao] = useState(false);
  const [unitTipoPlantao, setUnitTipoPlantao] = useState<TipoPlantao | ''>('');
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const [selectedParentUnitId, setSelectedParentUnitId] = useState('');
  const [unitLogoUrl, setUnitLogoUrl] = useState('');
  const [unitOrdemExibicao, setUnitOrdemExibicao] = useState('');
  const [unitDelegadoTitularId, setUnitDelegadoTitularId] = useState('');
  const [unitSubinspetorId, setUnitSubinspetorId] = useState('');
  const [unitCoordenadorId, setUnitCoordenadorId] = useState('');
  const [unitSubcoordenadorId, setUnitSubcoordenadorId] = useState('');
  const [showInlineSedeForm, setShowInlineSedeForm] = useState(false);
  const [inlineSedeName, setInlineSedeName] = useState('');
  const [inlineSedeSigla, setInlineSedeSigla] = useState('');
  const [savingInlineSede, setSavingInlineSede] = useState(false);
  const [recentlyCreatedSedes, setRecentlyCreatedSedes] = useState<Unit[]>([]);

  // Unit display order modal states
  const [reorderDept, setReorderDept] = useState<Department | null>(null);
  const [reorderList, setReorderList] = useState<Unit[]>([]);
  const [savingReorder, setSavingReorder] = useState(false);

  // Viatura form & node selection states
  const [viaturaPlaca, setViaturaPlaca] = useState('');
  const [viaturaDescricao, setViaturaDescricao] = useState('');
  const [viaturaUnitId, setViaturaUnitId] = useState('');
  const [viaturaPerfil, setViaturaPerfil] = useState<PerfilViatura>('Caracterizada');
  const [viaturaOcupacaoMaxima, setViaturaOcupacaoMaxima] = useState<number>(5);
  const [selectedUnitIdForViaturas, setSelectedUnitIdForViaturas] = useState<string | null>(null);
  const [savingViatura, setSavingViatura] = useState(false);

  // Aeronave form states
  const [aeronaveTipo, setAeronaveTipo] = useState<'' | TipoAeronave>('');
  const [aeronavePrefixo, setAeronavePrefixo] = useState('');
  const [aeronaveDescricao, setAeronaveDescricao] = useState('');
  const [aeronaveUnitId, setAeronaveUnitId] = useState('');
  const [savingAeronave, setSavingAeronave] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const effectiveRole = currentUser.activeRole || currentUser.role;
  const isGeral = effectiveRole === 'Geral';
  const isAdmin = effectiveRole === 'Administrador';
  const isArmeiro = effectiveRole === 'Armeiro';
  const isAdminOrArmeiro = isAdmin || isArmeiro;
  const isPolicial = effectiveRole === 'Policial';
  const canManageViaturas = isGeral || isAdmin || isArmeiro;
  const canDeleteViaturas = isGeral || isAdmin;

  const unitById = useMemo(() => {
    const map = new Map<string, Unit>();
    units.forEach((u) => map.set(u.id, u));
    return map;
  }, [units]);

  const deptById = useMemo(() => {
    const map = new Map<string, Department>();
    departments.forEach((d) => map.set(d.id, d));
    return map;
  }, [departments]);

  const getEffectiveDeptStructure = (dept?: Department | null): DepartmentStructureType => {
    if (!dept) return 'PADRAO';
    if (isAcadepolDepartmentObj(dept, dept.id)) return 'PADRAO';
    return (dept.tipoEstrutura as DepartmentStructureType) || 'PADRAO';
  };

  const handleImageUpload = (file: File, setter: (val: string) => void) => {
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Por favor, selecione um arquivo de imagem válido (PNG, JPG, SVG, WebP).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('A imagem deve ter no máximo 2MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      if (typeof event.target?.result === 'string') {
        setter(event.target.result);
      }
    };
    reader.readAsDataURL(file);
  };

  // Filter departments & units based on user profile
  const visibleDepts = isGeral
    ? departments
    : departments.filter((d) => d.id === currentUser.departmentId);

  const visibleUnits = isGeral
    ? units
    : isAdminOrArmeiro
      ? units.filter((u) => u.departmentId === currentUser.departmentId)
      : units.filter((u) => u.id === currentUser.unitId || u.departmentId === currentUser.departmentId);

  // Check if department modal is editing/creating Academia de Polícia
  const deptFormIsAcadepol = useMemo(() => {
    if (editingDept && isAcadepolDepartmentObj(editingDept, editingDept.id)) return true;
    const hay = `${deptName} ${deptCode}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    return hay.includes('ACADEMIA DE POLICIA') || hay.includes('ACADEPOL');
  }, [editingDept, deptName, deptCode]);

  // Handlers for Department
  const handleOpenDeptModal = (dept?: Department) => {
    setErrorMsg('');
    if (dept) {
      setEditingDept(dept);
      setDeptName(dept.name);
      setDeptCode(dept.code);
      setDeptCidade(dept.cidade || '');
      setDeptEstado(dept.estado || 'MG');
      setDeptTipoEstrutura(getEffectiveDeptStructure(dept));
      setDeptPossuiAeronaves(Boolean(dept.possuiAeronaves));
      setDeptPossuiCanil(Boolean(dept.possuiCanil));
      setDeptPossuiPlantao(Boolean(dept.possuiPlantao));
      setDeptTipoPlantao(
        dept.possuiPlantao && (dept.tipoPlantao === 'PATRIMONIAL' || dept.tipoPlantao === 'OPERACIONAL')
          ? dept.tipoPlantao
          : ''
      );
      setDeptLogoUrl(dept.logoUrl || '');
      setDeptChefeId(dept.chefeDepartamentoId || '');
      setDeptCoordenadorId(dept.coordenadorId || '');
      setDeptSubcoordenadorId(dept.subcoordenadorId || '');
      setDeptCoordenadorOpId(dept.coordenadorOperacionalId || '');
      setDeptCoordenadorAdmId(dept.coordenadorAdministrativoId || '');
      setDeptInspetorId(dept.inspetorId || '');
    } else {
      setEditingDept(null);
      setDeptName('');
      setDeptCode('');
      setDeptCidade('');
      setDeptEstado('MG');
      setDeptTipoEstrutura('REGIONAL');
      setDeptPossuiAeronaves(false);
      setDeptPossuiCanil(false);
      setDeptPossuiPlantao(false);
      setDeptTipoPlantao('');
      setDeptLogoUrl('');
      setDeptChefeId('');
      setDeptCoordenadorId('');
      setDeptSubcoordenadorId('');
      setDeptCoordenadorOpId('');
      setDeptCoordenadorAdmId('');
      setDeptInspetorId('');
    }
    setShowDeptModal(true);
  };

  const handleSaveDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!deptFormIsAcadepol && (!deptCidade.trim() || !deptEstado.trim())) {
      setErrorMsg('Informe a cidade e o estado (UF) do departamento.');
      return;
    }

    const finalTipo: DepartmentStructureType = deptFormIsAcadepol ? 'PADRAO' : deptTipoEstrutura;
    const finalPossuiAeronaves = deptPossuiAeronaves;
    const finalPossuiCanil = deptPossuiCanil;
    if (deptPossuiPlantao && deptTipoPlantao !== 'PATRIMONIAL' && deptTipoPlantao !== 'OPERACIONAL') {
      setErrorMsg('Selecione o tipo de plantão do departamento (Patrimonial ou Operacional).');
      return;
    }
    const finalPossuiPlantao = deptPossuiPlantao;
    const finalTipoPlantao: TipoPlantao | null = deptPossuiPlantao
      ? (deptTipoPlantao as TipoPlantao)
      : null;
    const isCoordDept = finalTipo === 'COORDENACAO';

    const leadershipExtra = {
      chefeDepartamentoId: !isCoordDept ? deptChefeId || null : null,
      coordenadorId: isCoordDept ? deptCoordenadorId || null : null,
      subcoordenadorId: isCoordDept ? deptSubcoordenadorId || null : null,
      coordenadorOperacionalId: isCoordDept ? deptCoordenadorOpId || null : null,
      coordenadorAdministrativoId: isCoordDept ? deptCoordenadorAdmId || null : null,
      inspetorId: deptInspetorId || null
    };

    try {
      if (editingDept) {
        await storage.updateDepartment(
          editingDept.id,
          deptName.trim(),
          deptCode.trim(),
          deptLogoUrl.trim() || undefined,
          {
            cidade: deptCidade.trim(),
            estado: deptEstado.trim().toUpperCase(),
            tipoEstrutura: finalTipo,
            possuiAeronaves: finalPossuiAeronaves,
            possuiCanil: finalPossuiCanil,
            possuiPlantao: finalPossuiPlantao,
            tipoPlantao: finalTipoPlantao,
            ...leadershipExtra
          }
        );
        setSuccessMsg('Departamento atualizado com sucesso.');
      } else {
        await storage.addDepartment({
          name: deptName.trim(),
          code: deptCode.trim(),
          logoUrl: deptLogoUrl.trim() || undefined,
          cidade: deptCidade.trim(),
          estado: deptEstado.trim().toUpperCase(),
          tipoEstrutura: finalTipo,
          possuiAeronaves: finalPossuiAeronaves,
          possuiCanil: finalPossuiCanil,
          possuiPlantao: finalPossuiPlantao,
          tipoPlantao: finalTipoPlantao,
          ...leadershipExtra
        });
        setSuccessMsg('Novo departamento cadastrado com sucesso.');
      }
      setShowDeptModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar departamento.');
    }
  };

  const handleDeleteDept = (dept: Department) => {
    setDeleteTarget({ type: 'dept', item: dept, name: `departamento "${dept.name}"` });
  };

  const handleDeleteUnit = (unit: Unit) => {
    const label = getUnitOrgTypeLabel(unit.tipoUnidade).toLowerCase();
    setDeleteTarget({ type: 'unit', item: unit, name: `${label} "${unit.name}"` });
  };

  // Handlers for Regional / Divisão / Sede da Coordenadoria / Coordenação / Unidade modal
  const handleOpenUnitModal = (opts?: {
    unit?: Unit;
    presetDeptId?: string;
    presetType?: UnitOrgType;
    presetParentId?: string;
  }) => {
    setErrorMsg('');
    setShowInlineSedeForm(false);
    setInlineSedeName('');
    setInlineSedeSigla('');
    const unit = opts?.unit;
    if (unit) {
      setEditingUnit(unit);
      setUnitModalType(unit.tipoUnidade || 'UNIDADE');
      setUnitName(unit.name);
      setUnitSigla(unit.sigla || '');
      setUnitEndereco(unit.endereco || '');
      setUnitCidade(unit.cidade || '');
      setUnitEstado(unit.estado || 'MG');
      setUnitLat(unit.lat != null ? Number(unit.lat) : null);
      setUnitLng(unit.lng != null ? Number(unit.lng) : null);
      setUnitPossuiAeronaves(Boolean(unit.possuiAeronaves));
      setUnitPossuiCanil(Boolean(unit.possuiCanil));
      setUnitPossuiPlantao(Boolean(unit.possuiPlantao));
      setUnitTipoPlantao(
        unit.possuiPlantao && (unit.tipoPlantao === 'PATRIMONIAL' || unit.tipoPlantao === 'OPERACIONAL')
          ? unit.tipoPlantao
          : ''
      );
      setSelectedDeptId(unit.departmentId);
      setSelectedParentUnitId(unit.parentUnitId || '');
      setUnitLogoUrl(unit.logoUrl || '');
      setUnitOrdemExibicao(
        unit.ordemExibicao !== undefined && unit.ordemExibicao !== null
          ? String(unit.ordemExibicao)
          : ''
      );
      setUnitDelegadoTitularId(unit.delegadoTitularId || '');
      setUnitSubinspetorId(unit.subinspetorId || '');
      setUnitCoordenadorId(unit.coordenadorId || '');
      setUnitSubcoordenadorId(unit.subcoordenadorId || '');
    } else {
      const initialDeptId =
        opts?.presetDeptId ||
        (isAdminOrArmeiro ? currentUser.departmentId : visibleDepts[0]?.id || '');
      const initialDept = deptById.get(initialDeptId);
      const initialDeptStructure = getEffectiveDeptStructure(initialDept);
      let initialType: UnitOrgType = opts?.presetType || 'UNIDADE';
      if (!opts?.presetType && initialDeptStructure === 'COORDENACAO') {
        initialType = 'COORDENACAO';
      }

      let initialParentId = opts?.presetParentId || '';
      if (
        !initialParentId &&
        initialType === 'UNIDADE' &&
        (initialDeptStructure === 'REGIONAL' || initialDeptStructure === 'DIVISAO')
      ) {
        const firstSub = units.find(
          (u) => u.departmentId === initialDeptId && u.tipoUnidade === initialDeptStructure
        );
        initialParentId = firstSub?.id || '';
      } else if (
        !initialParentId &&
        initialType === 'COORDENACAO' &&
        initialDeptStructure === 'COORDENACAO'
      ) {
        const firstSede = units.find(
          (u) => u.departmentId === initialDeptId && u.tipoUnidade === 'SEDE_COORDENADORIA'
        );
        initialParentId = firstSede?.id || '';
      }

      setEditingUnit(null);
      setUnitModalType(initialType);
      setUnitName('');
      setUnitSigla('');
      setUnitEndereco('');
      setUnitCidade(initialDept?.cidade || '');
      setUnitEstado(initialDept?.estado || 'MG');
      setUnitLat(null);
      setUnitLng(null);
      setUnitPossuiAeronaves(false);
      setUnitPossuiCanil(false);
      setUnitPossuiPlantao(false);
      setUnitTipoPlantao('');
      setSelectedDeptId(initialDeptId);
      setSelectedParentUnitId(initialParentId);
      setUnitLogoUrl('');
      setUnitOrdemExibicao('');
      setUnitDelegadoTitularId('');
      setUnitSubinspetorId('');
      setUnitCoordenadorId('');
      setUnitSubcoordenadorId('');
    }
    setShowUnitModal(true);
  };

  const handleOpenReorderModal = (dept: Department) => {
    setErrorMsg('');
    const deptStructure = getEffectiveDeptStructure(dept);
    const list = visibleUnits
      .filter((u) => {
        if (u.departmentId !== dept.id) return false;
        if (deptStructure === 'COORDENACAO' && u.tipoUnidade === 'DEPARTAMENTO') return false;
        return true;
      })
      .sort((a, b) => compareUnitsByDisplayOrder(a, b, departments));
    setReorderDept(dept);
    setReorderList(list);
  };

  const handleMoveReorderItem = (index: number, delta: -1 | 1) => {
    setReorderList((prev) => {
      const nextIndex = index + delta;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return copy;
    });
  };

  const handleSaveReorder = async () => {
    if (!reorderDept || reorderList.length === 0) return;
    setSavingReorder(true);
    setErrorMsg('');
    try {
      await storage.reorderUnits(
        reorderList.map((u) => u.id),
        reorderDept.id
      );
      setSuccessMsg(`Ordem de visualização das unidades de "${reorderDept.name}" salva com sucesso.`);
      setReorderDept(null);
      setReorderList([]);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar ordem das unidades.');
    } finally {
      setSavingReorder(false);
    }
  };

  const handleCreateInlineSede = async () => {
    setErrorMsg('');
    if (!selectedDeptId) {
      setErrorMsg('Selecione um departamento com característica de Coordenação.');
      return;
    }
    const targetDept = deptById.get(selectedDeptId);
    if (getEffectiveDeptStructure(targetDept) !== 'COORDENACAO') {
      setErrorMsg('A Sede da Coordenadoria deve pertencer a um departamento com característica de Coordenação.');
      return;
    }
    if (!inlineSedeName.trim()) {
      setErrorMsg('Informe o nome completo da Sede da Coordenadoria.');
      return;
    }
    if (!inlineSedeSigla.trim()) {
      setErrorMsg('Informe a sigla da Sede da Coordenadoria.');
      return;
    }

    setSavingInlineSede(true);
    try {
      const created = await storage.addUnit({
        name: inlineSedeName.trim(),
        departmentId: selectedDeptId,
        tipoUnidade: 'SEDE_COORDENADORIA',
        parentUnitId: null,
        sigla: inlineSedeSigla.trim(),
        possuiAeronaves: false,
        possuiCanil: false
      });
      setRecentlyCreatedSedes((prev) =>
        prev.some((s) => s.id === created.id) ? prev : [...prev, created]
      );
      setSelectedParentUnitId(created.id);
      setInlineSedeName('');
      setInlineSedeSigla('');
      setShowInlineSedeForm(false);
      setSuccessMsg(`Sede da Coordenadoria "${created.name}" criada e vinculada.`);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao criar Sede da Coordenadoria.');
    } finally {
      setSavingInlineSede(false);
    }
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!selectedDeptId) {
      setErrorMsg('Selecione um departamento.');
      return;
    }

    const targetDept = deptById.get(selectedDeptId);
    const targetDeptStructure = getEffectiveDeptStructure(targetDept);
    const isAcadepol = isAcadepolDepartmentObj(targetDept, selectedDeptId);
    const isTopLevelSubdivision =
      unitModalType === 'REGIONAL' ||
      unitModalType === 'DIVISAO' ||
      unitModalType === 'SEDE_COORDENADORIA';
    const isSubdivisionWithOptionalFlags =
      isTopLevelSubdivision || unitModalType === 'COORDENACAO';

    if (!unitName.trim()) {
      setErrorMsg('Informe o nome completo.');
      return;
    }

    if (isSubdivisionWithOptionalFlags && !unitSigla.trim()) {
      setErrorMsg(`Informe a sigla da ${getUnitOrgTypeLabel(unitModalType).toLowerCase()}.`);
      return;
    }

    if (unitModalType === 'SEDE_COORDENADORIA' && targetDeptStructure !== 'COORDENACAO') {
      setErrorMsg('A Sede da Coordenadoria deve pertencer a um departamento com característica de Coordenação.');
      return;
    }

    if (unitModalType === 'COORDENACAO') {
      if (targetDeptStructure !== 'COORDENACAO') {
        setErrorMsg('A Coordenação deve pertencer a um departamento com característica de Coordenação.');
        return;
      }
      if (!selectedParentUnitId) {
        setErrorMsg('Selecione ou crie a Sede da Coordenadoria à qual esta Coordenação pertence.');
        return;
      }
    }

    if (unitModalType === 'UNIDADE' && !isAcadepol) {
      if (targetDeptStructure === 'REGIONAL' && !selectedParentUnitId) {
        setErrorMsg('Selecione a Regional à qual esta unidade pertence.');
        return;
      }
      if (targetDeptStructure === 'DIVISAO' && !selectedParentUnitId) {
        setErrorMsg('Selecione a Divisão à qual esta unidade pertence.');
        return;
      }
      if ((targetDeptStructure === 'REGIONAL' || targetDeptStructure === 'DIVISAO') && !unitSigla.trim()) {
        setErrorMsg('Informe a sigla da unidade.');
        return;
      }
      if ((targetDeptStructure === 'REGIONAL' || targetDeptStructure === 'DIVISAO') && (!unitCidade.trim() || !unitEstado.trim())) {
        setErrorMsg('Informe a cidade e o estado (UF) da unidade.');
        return;
      }
    }

    const parsedOrdem =
      unitOrdemExibicao.trim() !== '' && Number.isFinite(Number(unitOrdemExibicao))
        ? Math.max(0, Math.floor(Number(unitOrdemExibicao)))
        : undefined;

    if (unitPossuiPlantao && unitTipoPlantao !== 'PATRIMONIAL' && unitTipoPlantao !== 'OPERACIONAL') {
      setErrorMsg('Selecione o tipo de plantão (Patrimonial ou Operacional).');
      return;
    }

    const payloadExtra = {
      tipoUnidade: unitModalType,
      parentUnitId: isTopLevelSubdivision ? null : selectedParentUnitId || null,
      sigla: unitSigla.trim(),
      endereco: unitEndereco.trim() || undefined,
      cidade: unitCidade.trim() || undefined,
      estado: unitEstado.trim().toUpperCase() || undefined,
      lat: unitLat,
      lng: unitLng,
      possuiAeronaves: targetDept?.possuiAeronaves ? unitPossuiAeronaves : false,
      possuiCanil: targetDept?.possuiCanil ? unitPossuiCanil : false,
      possuiPlantao: unitPossuiPlantao,
      tipoPlantao: unitPossuiPlantao ? (unitTipoPlantao as TipoPlantao) : null,
      delegadoTitularId: unitDelegadoTitularId || null,
      subinspetorId: unitSubinspetorId || null,
      coordenadorId: unitCoordenadorId || null,
      subcoordenadorId: unitSubcoordenadorId || null,
      ...(parsedOrdem !== undefined ? { ordemExibicao: parsedOrdem } : {})
    };

    try {
      const label = getUnitOrgTypeLabel(unitModalType);
      if (editingUnit) {
        await storage.updateUnit(
          editingUnit.id,
          unitName.trim(),
          selectedDeptId,
          unitLogoUrl.trim() || undefined,
          payloadExtra
        );
        setSuccessMsg(`${label} atualizada com sucesso.`);
      } else {
        await storage.addUnit({
          name: unitName.trim(),
          departmentId: selectedDeptId,
          logoUrl: unitLogoUrl.trim() || undefined,
          ...payloadExtra
        });
        setSuccessMsg(`${label} cadastrada com sucesso.`);
      }
      setShowUnitModal(false);
      setShowInlineSedeForm(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar registro.');
    }
  };

  // Viaturas handlers
  const handleOpenViaturaModal = (viatura?: ViaturaUnidade, presetUnitId?: string) => {
    setErrorMsg('');
    setSuccessMsg('');
    if (viatura) {
      setEditingViatura(viatura);
      setViaturaPlaca(formatPlacaViatura(viatura.placa));
      setViaturaDescricao(viatura.descricao || '');
      setViaturaUnitId(viatura.unitId || '');
      setViaturaPerfil(viatura.perfil === 'Descaracterizada' ? 'Descaracterizada' : 'Caracterizada');
      setViaturaOcupacaoMaxima(Math.max(1, Number(viatura.ocupacaoMaxima) || 5));
    } else {
      setEditingViatura(null);
      setViaturaPlaca('');
      setViaturaDescricao('');
      setViaturaUnitId(presetUnitId || currentUser.unitId || visibleUnits[0]?.id || '');
      setViaturaPerfil('Caracterizada');
      setViaturaOcupacaoMaxima(5);
    }
    setShowViaturaModal(true);
  };

  const handleSaveViatura = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const formattedPlaca = formatPlacaViatura(viaturaPlaca);
    if (!isValidPlacaViatura(formattedPlaca)) {
      setErrorMsg('Placa inválida. Utilize o padrão AAA-XAXX (ex.: ABC-1D23), com letras maiúsculas e números.');
      return;
    }
    const cleanDesc = viaturaDescricao.trim();
    if (!cleanDesc) {
      setErrorMsg('Informe a descrição (marca e modelo) da viatura.');
      return;
    }
    if (!viaturaUnitId) {
      setErrorMsg('Selecione a lotação à qual a viatura pertence.');
      return;
    }
    const parsedOcupacao = Math.max(1, Math.min(50, Math.floor(Number(viaturaOcupacaoMaxima) || 5)));

    const targetUnit = units.find((u) => u.id === viaturaUnitId);
    setSavingViatura(true);
    try {
      const payload: Partial<ViaturaUnidade> = {
        placa: formattedPlaca,
        descricao: cleanDesc.slice(0, 160),
        perfil: viaturaPerfil,
        ocupacaoMaxima: parsedOcupacao,
        unitId: viaturaUnitId,
        departmentId: targetUnit?.departmentId || currentUser.departmentId
      };
      const res = editingViatura
        ? await storage.updateViatura(editingViatura.id, payload)
        : await storage.saveViatura(payload);

      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao salvar viatura.');
        return;
      }
      setShowViaturaModal(false);
      setSuccessMsg(editingViatura ? 'Viatura atualizada com sucesso.' : 'Viatura cadastrada com sucesso.');
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar viatura.');
    } finally {
      setSavingViatura(false);
    }
  };

  const handleDeleteViatura = (viatura: ViaturaUnidade) => {
    setDeleteTarget({
      type: 'viatura',
      item: viatura,
      name: `viatura "${viatura.placa} — ${viatura.descricao}"`
    });
  };

  // Aeronaves handlers
  const handleOpenAeronaveModal = (aeronave?: AeronaveUnidade, presetUnitId?: string) => {
    setErrorMsg('');
    setSuccessMsg('');
    if (aeronave) {
      setEditingAeronave(aeronave);
      setAeronaveTipo(aeronave.tipo);
      setAeronavePrefixo(aeronave.prefixo || '');
      setAeronaveDescricao(aeronave.descricao || '');
      setAeronaveUnitId(aeronave.unitId || '');
    } else {
      setEditingAeronave(null);
      setAeronaveTipo('');
      setAeronavePrefixo('');
      setAeronaveDescricao('');
      setAeronaveUnitId(presetUnitId || selectedUnitIdForViaturas || '');
    }
    setShowAeronaveModal(true);
  };

  const handleSaveAeronave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!aeronaveTipo) {
      setErrorMsg('Selecione o tipo da aeronave (AVIÃO ou HELICÓPTERO).');
      return;
    }
    const cleanPrefixo = aeronavePrefixo
      .toUpperCase()
      .replace(/[^A-Z0-9\- ]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 24);
    if (!cleanPrefixo || cleanPrefixo.length < 2) {
      setErrorMsg('Informe o prefixo da aeronave (ex.: PT-PCG).');
      return;
    }
    const cleanDesc = aeronaveDescricao.trim().slice(0, 200);
    if (!cleanDesc) {
      setErrorMsg('Informe a descrição da aeronave.');
      return;
    }
    const targetUnit = units.find((u) => u.id === aeronaveUnitId);
    const targetDept = targetUnit ? deptById.get(targetUnit.departmentId) : undefined;
    if (!targetUnit || !canOrgNodeHaveAircraft(targetUnit, targetDept)) {
      setErrorMsg('O cadastro de aeronaves não está habilitado para esta regional/divisão/coordenação ou unidade.');
      return;
    }

    setSavingAeronave(true);
    try {
      const payload: Partial<AeronaveUnidade> = {
        tipo: aeronaveTipo,
        prefixo: cleanPrefixo,
        descricao: cleanDesc,
        unitId: targetUnit.id,
        departmentId: targetUnit.departmentId || currentUser.departmentId
      };
      const res = editingAeronave
        ? await storage.updateAeronave(editingAeronave.id, payload)
        : await storage.saveAeronave(payload);

      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao salvar aeronave.');
        return;
      }
      setShowAeronaveModal(false);
      setSuccessMsg(editingAeronave ? 'Aeronave atualizada com sucesso.' : 'Aeronave cadastrada com sucesso.');
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar aeronave.');
    } finally {
      setSavingAeronave(false);
    }
  };

  const handleDeleteAeronave = (aeronave: AeronaveUnidade) => {
    setDeleteTarget({
      type: 'aeronave',
      item: aeronave,
      name: `aeronave "${aeronave.tipo} ${aeronave.prefixo} — ${aeronave.descricao}"`
    });
  };

  const confirmExecutionDelete = async () => {
    if (!deleteTarget) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      if (deleteTarget.type === 'dept') {
        await storage.deleteDepartment(deleteTarget.item.id);
        setSuccessMsg(`Departamento "${deleteTarget.item.name}" excluído com sucesso.`);
      } else if (deleteTarget.type === 'unit') {
        await storage.deleteUnit(deleteTarget.item.id);
        setSuccessMsg(`"${deleteTarget.item.name}" excluído com sucesso.`);
        if (selectedUnitIdForViaturas === deleteTarget.item.id) {
          setSelectedUnitIdForViaturas(null);
        }
      } else if (deleteTarget.type === 'aeronave') {
        const res = await storage.deleteAeronave(deleteTarget.item.id);
        if (!res.success) {
          setErrorMsg(res.error || 'Não foi possível excluir a aeronave.');
          return;
        }
        setSuccessMsg(`Aeronave "${deleteTarget.item.prefixo}" excluída com sucesso.`);
      } else {
        const res = await storage.deleteViatura(deleteTarget.item.id);
        if (!res.success) {
          setErrorMsg(res.error || 'Não foi possível excluir a viatura.');
          return;
        }
        setSuccessMsg(`Viatura "${deleteTarget.item.placa}" excluída com sucesso.`);
      }
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Não foi possível concluir a exclusão.');
    } finally {
      setDeleteTarget(null);
    }
  };

  const toggleDeptExpand = (deptId: string) => {
    setExpandedDeptIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId]
    );
  };

  const allUsersCache = storage.getAllUsers();
  const allWeaponsCache = storage.getAllWeaponsForAdmin({ role: 'Geral' } as User);
  const allViaturasCache = storage.getViaturas();
  const allAeronavesCache = storage.getAeronaves();

  // Search filter
  const term = searchTerm.toLowerCase().trim();
  const filteredDepts = visibleDepts.filter((dept) => {
    if (!term) return true;
    const deptNodes = visibleUnits.filter((u) => u.departmentId === dept.id);
    const matchesDept =
      dept.name.toLowerCase().includes(term) ||
      dept.code.toLowerCase().includes(term) ||
      (dept.cidade || '').toLowerCase().includes(term) ||
      (dept.estado || '').toLowerCase().includes(term);
    const matchesUnit = deptNodes.some(
      (u) =>
        u.name.toLowerCase().includes(term) ||
        (u.sigla || '').toLowerCase().includes(term) ||
        (u.cidade || '').toLowerCase().includes(term)
    );
    return matchesDept || matchesUnit;
  });

  // Reusable card renderer for a Coordenação or Unidade
  const renderOrgNodeCard = (node: Unit, dept: Department, parentNode?: Unit | null) => {
    const nodeUserCount = allUsersCache.filter((u) => u.unitId === node.id).length;
    const nodeWeaponCount = allWeaponsCache.filter((w) => w.unitId === node.id).length;
    const nodeViaturaCount = allViaturasCache.filter((v) => v.unitId === node.id).length;
    const nodeHasAircraft = canOrgNodeHaveAircraft(node, dept);
    const nodeHasCanil = canOrgNodeHaveCanil(node, dept);
    const nodeAeronaveCount = nodeHasAircraft
      ? allAeronavesCache.filter((a) => a.unitId === node.id).length
      : 0;
    const effectiveLogo = getSystemLogo(node, dept, parentNode);
    const isSelected = selectedUnitIdForViaturas === node.id;
    const typeLabel = getUnitOrgTypeLabel(node.tipoUnidade);

    return (
      <div
        key={node.id}
        onClick={() => {
          if (!canManageViaturas) return;
          setSelectedUnitIdForViaturas((prev) => (prev === node.id ? null : node.id));
        }}
        className={`bg-slate-900 border rounded-xl p-4 flex flex-col justify-between space-y-3 transition ${
          canManageViaturas ? 'cursor-pointer' : ''
        } ${
          isSelected
            ? 'border-cyan-400 ring-1 ring-cyan-400/40 shadow-md shadow-cyan-500/10'
            : 'border-slate-800 hover:border-slate-700'
        }`}
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center space-x-2.5 min-w-0">
              <img
                src={effectiveLogo}
                alt={`Logo ${node.name}`}
                className="w-9 h-9 object-contain rounded-lg bg-slate-950 p-1 border border-slate-700 shadow-sm shrink-0"
                onError={(e) => {
                  if (e.currentTarget.src !== window.location.origin + DEFAULT_SYSTEM_LOGO) {
                    e.currentTarget.src = DEFAULT_SYSTEM_LOGO;
                  }
                }}
              />
              <div className="min-w-0">
                <div className="flex items-center flex-wrap gap-1.5">
                  {node.sigla && (
                    <span className="text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 px-1.5 py-0.5 rounded border border-amber-500/30">
                      {node.sigla}
                    </span>
                  )}
                  <span className="text-[10px] font-semibold bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded border border-slate-700">
                    {typeLabel}
                  </span>
                  {nodeHasAircraft && (
                    <span className="text-[10px] font-semibold bg-sky-500/15 text-sky-300 px-1.5 py-0.5 rounded border border-sky-500/30 inline-flex items-center gap-0.5">
                      <Plane className="w-2.5 h-2.5" />
                      <span>Aeronaves</span>
                    </span>
                  )}
                  {nodeHasCanil && (
                    <span className="text-[10px] font-semibold bg-amber-500/15 text-amber-300 px-1.5 py-0.5 rounded border border-amber-500/30 inline-flex items-center gap-0.5">
                      <Dog className="w-2.5 h-2.5" />
                      <span>Canil</span>
                    </span>
                  )}
                  {canOrgNodeHavePlantao(node) && (
                    <span className="text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 px-1.5 py-0.5 rounded border border-cyan-500/30 inline-flex items-center gap-0.5">
                      <Clock className="w-2.5 h-2.5" />
                      <span>Plantão {getTipoPlantaoLabel(node.tipoPlantao)}</span>
                    </span>
                  )}
                </div>
                <h3 className="font-bold text-slate-200 text-sm mt-1 truncate" title={node.name}>
                  {node.name}
                </h3>
                <span className="text-[10px] text-slate-400 block">
                  {node.logoUrl && node.logoUrl.trim()
                    ? '★ Logo Exclusiva'
                    : parentNode?.logoUrl && parentNode.logoUrl.trim()
                      ? `↳ Herdada de ${parentNode.sigla || parentNode.name}`
                      : dept.logoUrl && dept.logoUrl.trim()
                        ? '↳ Herdada do Depto'
                        : '↳ Logo Padrão'}
                </span>
              </div>
            </div>
            {!isPolicial && (
              <div className="flex items-center space-x-1 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenUnitModal({ unit: node });
                  }}
                  className="p-1 text-slate-400 hover:text-amber-400 rounded"
                  title={`Editar ${typeLabel}`}
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                {isGeral && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteUnit(node);
                    }}
                    className="p-1 text-slate-400 hover:text-red-400 rounded"
                    title={`Excluir ${typeLabel}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="mt-2 space-y-0.5 text-[11px] text-slate-400">
            {parentNode ? (
              <p>
                Pertence a:{' '}
                <span className="text-slate-300 font-semibold">
                  {parentNode.sigla ? `${parentNode.name} (${parentNode.sigla})` : parentNode.name}
                </span>
              </p>
            ) : (
              <p>
                Departamento: <span className="text-slate-300 font-semibold">{dept.name}</span>
              </p>
            )}
            {(node.cidade || node.estado) && (
              <p className="flex items-center gap-1 text-slate-400">
                <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                <span>{[node.cidade, node.estado].filter(Boolean).join(' / ')}</span>
              </p>
            )}
            {(node.delegadoTitularNome ||
              node.coordenadorNome ||
              node.subcoordenadorNome ||
              node.subinspetorNome) && (
              <div className="pt-1 space-y-0.5 text-[10px] text-slate-400">
                {node.delegadoTitularNome && (
                  <p className="truncate">
                    Titular: <span className="text-slate-200 font-semibold">{node.delegadoTitularNome}</span>
                  </p>
                )}
                {node.coordenadorNome && (
                  <p className="truncate">
                    Coord.: <span className="text-slate-200 font-semibold">{node.coordenadorNome}</span>
                  </p>
                )}
                {node.subcoordenadorNome && (
                  <p className="truncate">
                    Subcoord.: <span className="text-slate-200 font-semibold">{node.subcoordenadorNome}</span>
                  </p>
                )}
                {node.subinspetorNome && (
                  <p className="truncate">
                    Subinspetor: <span className="text-slate-200 font-semibold">{node.subinspetorNome}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-slate-400">
            <span>
              Policiais: <strong className="text-slate-200">{nodeUserCount}</strong>
            </span>
            <span>
              Armas: <strong className="text-amber-400">{nodeWeaponCount}</strong>
            </span>
            <span>
              Viaturas: <strong className="text-cyan-400">{nodeViaturaCount}</strong>
            </span>
            {nodeHasAircraft && (
              <span>
                Aeronaves: <strong className="text-sky-400">{nodeAeronaveCount}</strong>
              </span>
            )}
          </div>
          {canManageViaturas && (
            <div className="flex items-center justify-between text-[10px] pt-1">
              <span className={isSelected ? 'text-cyan-300 font-bold' : 'text-slate-500'}>
                {isSelected
                  ? nodeHasAircraft
                    ? '✓ Selecionado — Viaturas e Aeronaves abaixo'
                    : '✓ Selecionado — Viaturas abaixo'
                  : nodeHasAircraft
                    ? 'Clique para gerenciar viaturas e aeronaves'
                    : 'Clique para gerenciar viaturas'}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  // Current modal department metadata
  const modalSelectedDept = deptById.get(selectedDeptId) || null;
  const modalSelectedDeptStructure = getEffectiveDeptStructure(modalSelectedDept);
  const modalSelectedDeptIsAcadepol = isAcadepolDepartmentObj(modalSelectedDept, selectedDeptId);
  const modalAvailableParents = useMemo(() => {
    if (!selectedDeptId) return [];
    if (modalSelectedDeptStructure === 'COORDENACAO') {
      const base = units.filter(
        (u) => u.departmentId === selectedDeptId && u.tipoUnidade === 'SEDE_COORDENADORIA'
      );
      const extras = recentlyCreatedSedes.filter(
        (s) =>
          s.departmentId === selectedDeptId &&
          s.tipoUnidade === 'SEDE_COORDENADORIA' &&
          !base.some((b) => b.id === s.id)
      );
      return [...base, ...extras];
    }
    if (modalSelectedDeptStructure !== 'REGIONAL' && modalSelectedDeptStructure !== 'DIVISAO') {
      return [];
    }
    return units.filter(
      (u) => u.departmentId === selectedDeptId && u.tipoUnidade === modalSelectedDeptStructure
    );
  }, [units, recentlyCreatedSedes, selectedDeptId, modalSelectedDeptStructure]);

  return (
    <div className="space-y-6">
      {/* Module Title Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-3">
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-xl">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-100">Departamentos e Unidades</h1>
              <p className="text-xs text-slate-400">
                Gerencie departamentos, regionais, divisões, coordenações, unidades, viaturas e aeronaves.
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        {!isPolicial && (
          <div className="flex flex-wrap items-center gap-2.5">
            {isGeral && (
              <button
                onClick={() => handleOpenDeptModal()}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs px-3.5 py-2.5 rounded-xl transition flex items-center space-x-1.5"
              >
                <Plus className="w-4 h-4 text-amber-400" />
                <span>Novo Departamento</span>
              </button>
            )}

            <button
              onClick={() => handleOpenUnitModal()}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Unidade / Estrutura</span>
            </button>
          </div>
        )}
      </div>

      {/* Search Input Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center space-x-3">
        <Search className="w-5 h-5 text-slate-400 shrink-0 ml-1" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Pesquisar por departamento, sigla, cidade, regional, divisão, coordenação ou unidade..."
          className="w-full bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
        />
        {searchTerm && (
          <button
            onClick={() => setSearchTerm('')}
            className="text-xs text-slate-400 hover:text-slate-200 px-2 py-1 bg-slate-800 rounded-lg"
          >
            Limpar
          </button>
        )}
      </div>

      <TopLayerAlert type="success" message={successMsg} onClose={() => setSuccessMsg('')} />
      <TopLayerAlert type="error" message={errorMsg} onClose={() => setErrorMsg('')} />

      {/* Departments & Organizational Hierarchy List */}
      <div className="space-y-4">
        {filteredDepts.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-slate-500 text-xs italic">
            Nenhum departamento ou unidade encontrado para os critérios informados.
          </div>
        ) : (
          filteredDepts.map((dept) => {
            const deptStructure = getEffectiveDeptStructure(dept);
            const isAcadepol = isAcadepolDepartmentObj(dept, dept.id);
            const allDeptNodes = visibleUnits
              .filter((u) => u.departmentId === dept.id)
              .sort((a, b) => compareUnitsByDisplayOrder(a, b, departments));

            const sedeNode =
              deptStructure === 'COORDENACAO'
                ? null
                : allDeptNodes.find((u) => u.tipoUnidade === 'DEPARTAMENTO') || null;
            const subdivisions = allDeptNodes.filter(
              (u) =>
                u.tipoUnidade === 'REGIONAL' ||
                u.tipoUnidade === 'DIVISAO' ||
                u.tipoUnidade === 'SEDE_COORDENADORIA' ||
                u.tipoUnidade === 'COORDENACAO'
            );
            const sedesCoordenadoria = subdivisions.filter(
              (u) => u.tipoUnidade === 'SEDE_COORDENADORIA'
            );
            const sedeCoordIdsSet = new Set(sedesCoordenadoria.map((s) => s.id));
            const coordNodes = subdivisions.filter((u) => u.tipoUnidade === 'COORDENACAO');
            const regularUnits = allDeptNodes.filter(
              (u) => !u.tipoUnidade || u.tipoUnidade === 'UNIDADE'
            );

            const matchesTerm = (u: Unit) =>
              !term ||
              u.name.toLowerCase().includes(term) ||
              (u.sigla || '').toLowerCase().includes(term) ||
              (u.cidade || '').toLowerCase().includes(term) ||
              dept.name.toLowerCase().includes(term) ||
              dept.code.toLowerCase().includes(term);

            const deptDirectUsersCount =
              deptStructure === 'COORDENACAO'
                ? allUsersCache.filter(
                    (u) =>
                      u.departmentId === dept.id &&
                      (u.nivelVinculo === 'SEDE_COORDENADORIA' ||
                        u.nivelVinculo === 'DEPARTAMENTO' ||
                        !u.unitId ||
                        (u.unitId && sedeCoordIdsSet.has(u.unitId)))
                  ).length
                : allUsersCache.filter(
                    (u) =>
                      u.departmentId === dept.id &&
                      (u.nivelVinculo === 'DEPARTAMENTO' ||
                        !u.unitId ||
                        (sedeNode && u.unitId === sedeNode.id))
                  ).length;

            const isExpanded = term !== '' || expandedDeptIds.includes(dept.id);

            const summaryText =
              deptStructure === 'COORDENACAO'
                ? `${sedesCoordenadoria.length} sede(s) da coordenadoria • ${coordNodes.length} coordenação(ões)`
                : deptStructure === 'REGIONAL'
                  ? `${subdivisions.filter((s) => s.tipoUnidade === 'REGIONAL').length} regional(is) • ${regularUnits.length} unidade(s)`
                  : deptStructure === 'DIVISAO'
                    ? `${subdivisions.filter((s) => s.tipoUnidade === 'DIVISAO').length} divisão(ões) • ${regularUnits.length} unidade(s)`
                    : `${regularUnits.length} unidade(s) cadastrada(s)`;

            return (
              <div
                key={dept.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm transition"
              >
                {/* Department Header */}
                <div
                  onClick={() => toggleDeptExpand(dept.id)}
                  className="bg-slate-800/80 hover:bg-slate-800 px-6 py-4 border-b border-slate-700/60 flex items-center justify-between cursor-pointer select-none transition gap-3"
                >
                  <div className="flex items-center space-x-3.5 min-w-0">
                    <div className="relative shrink-0">
                      <img
                        src={
                          dept.logoUrl && dept.logoUrl.trim()
                            ? dept.logoUrl.trim()
                            : DEFAULT_SYSTEM_LOGO
                        }
                        alt={`Logo ${dept.name}`}
                        className="w-11 h-11 object-contain rounded-xl bg-slate-950 p-1 border border-amber-500/30 shadow-md shadow-amber-500/5"
                        onError={(e) => {
                          if (e.currentTarget.src !== window.location.origin + DEFAULT_SYSTEM_LOGO) {
                            e.currentTarget.src = DEFAULT_SYSTEM_LOGO;
                          }
                        }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="text-xs font-mono font-bold bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded border border-amber-500/20">
                          {dept.code}
                        </span>
                        <h2 className="text-base font-bold text-slate-100">{dept.name}</h2>
                        {!isAcadepol && (
                          <span className="text-[10px] bg-indigo-500/15 text-indigo-300 px-2 py-0.5 rounded border border-indigo-500/30 font-semibold inline-flex items-center gap-1">
                            <Layers className="w-3 h-3" />
                            <span>{getDeptStructureLabel(deptStructure)}</span>
                          </span>
                        )}
                        {dept.possuiAeronaves && (
                          <span className="text-[10px] bg-sky-500/15 text-sky-300 px-2 py-0.5 rounded border border-sky-500/30 font-semibold inline-flex items-center gap-1">
                            <Plane className="w-3 h-3" />
                            <span>Possui Aeronaves</span>
                          </span>
                        )}
                        {dept.possuiCanil && (
                          <span className="text-[10px] bg-amber-500/15 text-amber-300 px-2 py-0.5 rounded border border-amber-500/30 font-semibold inline-flex items-center gap-1">
                            <Dog className="w-3 h-3" />
                            <span>Possui Canil</span>
                          </span>
                        )}
                        {dept.possuiPlantao && dept.tipoPlantao && (
                          <span className="text-[10px] bg-cyan-500/15 text-cyan-300 px-2 py-0.5 rounded border border-cyan-500/30 font-semibold inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>Plantão {getTipoPlantaoLabel(dept.tipoPlantao)}</span>
                          </span>
                        )}
                        {dept.logoUrl && dept.logoUrl.trim() ? (
                          <span className="text-[10px] bg-amber-500/15 text-amber-300 px-2 py-0.5 rounded border border-amber-500/30 font-medium">
                            Logo Própria
                          </span>
                        ) : (
                          <span className="text-[10px] bg-slate-800 text-slate-400 px-2 py-0.5 rounded border border-slate-700 font-medium">
                            Logo Padrão
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400 mt-1">
                        <span>{summaryText}</span>
                        {(dept.cidade || dept.estado) && (
                          <span className="inline-flex items-center gap-1 text-slate-300">
                            <MapPin className="w-3 h-3 text-amber-400/80" />
                            {[dept.cidade, dept.estado].filter(Boolean).join(' / ')}
                          </span>
                        )}
                        {deptDirectUsersCount > 0 && (
                          <span className="text-slate-400">
                            {deptStructure === 'COORDENACAO'
                              ? 'Policiais na Sede da Coordenadoria:'
                              : 'Policiais no Depto:'}{' '}
                            <strong className="text-slate-200">{deptDirectUsersCount}</strong>
                          </span>
                        )}
                      </div>
                      {(dept.chefeDepartamentoNome ||
                        dept.coordenadorNome ||
                        dept.subcoordenadorNome ||
                        dept.coordenadorOperacionalNome ||
                        dept.coordenadorAdministrativoNome ||
                        dept.inspetorNome) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-slate-400 mt-1">
                          {dept.chefeDepartamentoNome && (
                            <span>
                              Chefe de Depto: <strong className="text-slate-200">{dept.chefeDepartamentoNome}</strong>
                            </span>
                          )}
                          {dept.coordenadorNome && (
                            <span>
                              Coordenador: <strong className="text-slate-200">{dept.coordenadorNome}</strong>
                            </span>
                          )}
                          {dept.subcoordenadorNome && (
                            <span>
                              Subcoordenador: <strong className="text-slate-200">{dept.subcoordenadorNome}</strong>
                            </span>
                          )}
                          {dept.coordenadorOperacionalNome && (
                            <span>
                              Coord. Operacional: <strong className="text-slate-200">{dept.coordenadorOperacionalNome}</strong>
                            </span>
                          )}
                          {dept.coordenadorAdministrativoNome && (
                            <span>
                              Coord. Adm.: <strong className="text-slate-200">{dept.coordenadorAdministrativoNome}</strong>
                            </span>
                          )}
                          {dept.inspetorNome && (
                            <span>
                              Inspetor: <strong className="text-slate-200">{dept.inspetorNome}</strong>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    {isGeral && (
                      <div
                        className="flex items-center space-x-1 mr-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() => handleOpenDeptModal(dept)}
                          className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-700/80 rounded-lg transition"
                          title="Editar Departamento"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteDept(dept)}
                          className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-700/80 rounded-lg transition"
                          title="Excluir Departamento"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <div className="text-slate-400 bg-slate-950/60 p-2 rounded-xl border border-slate-800 flex items-center justify-center">
                      {isExpanded ? (
                        <ChevronUp className="w-5 h-5 text-amber-400" />
                      ) : (
                        <ChevronDown className="w-5 h-5" />
                      )}
                    </div>
                  </div>
                </div>

                {/* Expanded Department Body */}
                {isExpanded && (
                  <div className="p-6 bg-slate-950/40 border-t border-slate-800/60 space-y-5">
                    {/* Department contextual quick actions + Sede bar if present */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      {sedeNode ? (
                        <div className="flex flex-wrap items-center gap-3 bg-slate-900/90 border border-slate-800 rounded-xl px-3.5 py-2 text-xs">
                          <span className="font-bold text-amber-300">
                            Sede do Departamento ({dept.code || dept.name}):
                          </span>
                          <span className="text-slate-400">
                            Policiais:{' '}
                            <strong className="text-slate-200">
                              {allUsersCache.filter((u) => u.unitId === sedeNode.id).length}
                            </strong>
                          </span>
                          <span className="text-slate-400">
                            Armas:{' '}
                            <strong className="text-amber-400">
                              {allWeaponsCache.filter((w) => w.unitId === sedeNode.id).length}
                            </strong>
                          </span>
                          <span className="text-slate-400">
                            Viaturas:{' '}
                            <strong className="text-cyan-400">
                              {allViaturasCache.filter((v) => v.unitId === sedeNode.id).length}
                            </strong>
                          </span>
                          {canManageViaturas && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedUnitIdForViaturas((prev) =>
                                  prev === sedeNode.id ? null : sedeNode.id
                                )
                              }
                              className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition ${
                                selectedUnitIdForViaturas === sedeNode.id
                                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-cyan-500/40 hover:text-cyan-300'
                              }`}
                            >
                              {selectedUnitIdForViaturas === sedeNode.id
                                ? '✓ Frota da Sede Aberta'
                                : 'Gerenciar Viaturas da Sede'}
                            </button>
                          )}
                        </div>
                      ) : (
                        <div />
                      )}

                      {!isPolicial && (
                        <div className="flex flex-wrap items-center gap-2">
                          {allDeptNodes.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleOpenReorderModal(dept)}
                              title="Definir a ordem de exibição das unidades em Unidades e Relatórios por Unidade"
                              className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600/80 font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition"
                            >
                              <ArrowUpDown className="w-3.5 h-3.5 text-amber-400" />
                              <span>Ordenar Unidades</span>
                            </button>
                          )}
                          {deptStructure === 'REGIONAL' && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenUnitModal({
                                    presetDeptId: dept.id,
                                    presetType: 'REGIONAL'
                                  })
                                }
                                className="bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Nova Regional</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenUnitModal({
                                    presetDeptId: dept.id,
                                    presetType: 'UNIDADE'
                                  })
                                }
                                disabled={
                                  subdivisions.filter((s) => s.tipoUnidade === 'REGIONAL').length === 0
                                }
                                title={
                                  subdivisions.filter((s) => s.tipoUnidade === 'REGIONAL').length === 0
                                    ? 'Cadastre ao menos uma Regional antes de adicionar unidades'
                                    : 'Adicionar unidade vinculada a uma Regional'
                                }
                                className="bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Nova Unidade</span>
                              </button>
                            </>
                          )}

                          {deptStructure === 'DIVISAO' && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenUnitModal({
                                    presetDeptId: dept.id,
                                    presetType: 'DIVISAO'
                                  })
                                }
                                className="bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Nova Divisão</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenUnitModal({
                                    presetDeptId: dept.id,
                                    presetType: 'UNIDADE'
                                  })
                                }
                                disabled={
                                  subdivisions.filter((s) => s.tipoUnidade === 'DIVISAO').length === 0
                                }
                                title={
                                  subdivisions.filter((s) => s.tipoUnidade === 'DIVISAO').length === 0
                                    ? 'Cadastre ao menos uma Divisão antes de adicionar unidades'
                                    : 'Adicionar unidade vinculada a uma Divisão'
                                }
                                className="bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Nova Unidade</span>
                              </button>
                            </>
                          )}

                          {deptStructure === 'COORDENACAO' && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenUnitModal({
                                    presetDeptId: dept.id,
                                    presetType: 'SEDE_COORDENADORIA'
                                  })
                                }
                                className="bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Nova Sede da Coordenadoria</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenUnitModal({
                                    presetDeptId: dept.id,
                                    presetType: 'COORDENACAO'
                                  })
                                }
                                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Nova Coordenação</span>
                              </button>
                            </>
                          )}

                          {deptStructure === 'PADRAO' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenUnitModal({
                                  presetDeptId: dept.id,
                                  presetType: 'UNIDADE'
                                })
                              }
                              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Nova Unidade</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* STRUCTURE VIEW 1: REGIONAL or DIVISAO (Nested tree) */}
                    {(deptStructure === 'REGIONAL' || deptStructure === 'DIVISAO') && (() => {
                      const subList = subdivisions.filter((s) => s.tipoUnidade === deptStructure);
                      const subLabel = deptStructure === 'REGIONAL' ? 'Regional' : 'Divisão';
                      const subLabelPlural = deptStructure === 'REGIONAL' ? 'Regionais' : 'Divisões';
                      const subIdSet = new Set(subList.map((s) => s.id));
                      const orphanUnits = regularUnits.filter(
                        (u) => (!u.parentUnitId || !subIdSet.has(u.parentUnitId)) && matchesTerm(u)
                      );

                      return (
                        <div className="space-y-4">
                          {subList.length === 0 ? (
                            <p className="text-xs text-slate-500 italic py-2">
                              Nenhuma {subLabel.toLowerCase()} cadastrada neste departamento. Clique em &ldquo;Nova {subLabel}&rdquo; para iniciar a estrutura.
                            </p>
                          ) : (
                            subList.map((sub) => {
                              const childUnits = regularUnits.filter(
                                (u) => u.parentUnitId === sub.id && matchesTerm(u)
                              );
                              if (term && !matchesTerm(sub) && childUnits.length === 0) return null;

                              const subUserCount = allUsersCache.filter((u) => u.unitId === sub.id).length;
                              const subWeaponCount = allWeaponsCache.filter((w) => w.unitId === sub.id).length;
                              const subViaturaCount = allViaturasCache.filter((v) => v.unitId === sub.id).length;
                              const subHasAircraft = canOrgNodeHaveAircraft(sub, dept);
                              const subHasCanil = canOrgNodeHaveCanil(sub, dept);
                              const subAeronaveCount = subHasAircraft
                                ? allAeronavesCache.filter((a) => a.unitId === sub.id).length
                                : 0;
                              const subLogo = getSystemLogo(sub, dept);
                              const isSelectedSub = selectedUnitIdForViaturas === sub.id;

                              return (
                                <div
                                  key={sub.id}
                                  className={`rounded-2xl border overflow-hidden transition ${
                                    isSelectedSub
                                      ? 'border-cyan-400 bg-slate-900/80 ring-1 ring-cyan-400/30'
                                      : 'border-slate-800 bg-slate-900/60'
                                  }`}
                                >
                                  {/* Regional / Divisão Header */}
                                  <div
                                    onClick={() => {
                                      if (!canManageViaturas) return;
                                      setSelectedUnitIdForViaturas((prev) =>
                                        prev === sub.id ? null : sub.id
                                      );
                                    }}
                                    className={`px-4 py-3.5 bg-slate-800/50 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 ${
                                      canManageViaturas ? 'cursor-pointer hover:bg-slate-800/80' : ''
                                    }`}
                                  >
                                    <div className="flex items-center gap-3 min-w-0">
                                      <img
                                        src={subLogo}
                                        alt={`Logo ${sub.name}`}
                                        className="w-10 h-10 object-contain rounded-xl bg-slate-950 p-1 border border-indigo-500/30 shrink-0"
                                        onError={(e) => {
                                          if (e.currentTarget.src !== window.location.origin + DEFAULT_SYSTEM_LOGO) {
                                            e.currentTarget.src = DEFAULT_SYSTEM_LOGO;
                                          }
                                        }}
                                      />
                                      <div className="min-w-0">
                                        <div className="flex items-center flex-wrap gap-1.5">
                                          <span className="text-[10px] font-bold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-2 py-0.5 rounded">
                                            {subLabel}
                                          </span>
                                          {sub.sigla && (
                                            <span className="text-xs font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded">
                                              {sub.sigla}
                                            </span>
                                          )}
                                          <h3 className="text-sm font-bold text-slate-100">
                                            {sub.name}
                                          </h3>
                                          {subHasAircraft && (
                                            <span className="text-[10px] bg-sky-500/15 text-sky-300 border border-sky-500/30 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                                              <Plane className="w-3 h-3" />
                                              <span>Possui Aeronaves</span>
                                            </span>
                                          )}
                                          {subHasCanil && (
                                            <span className="text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                                              <Dog className="w-3 h-3" />
                                              <span>Possui Canil</span>
                                            </span>
                                          )}
                                          {canOrgNodeHavePlantao(sub) && (
                                            <span className="text-[10px] bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                                              <Clock className="w-3 h-3" />
                                              <span>Plantão {getTipoPlantaoLabel(sub.tipoPlantao)}</span>
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400 mt-1">
                                          <span>
                                            Unidades: <strong className="text-slate-200">{childUnits.length}</strong>
                                          </span>
                                          <span>
                                            Policiais: <strong className="text-slate-200">{subUserCount}</strong>
                                          </span>
                                          <span>
                                            Armas: <strong className="text-amber-400">{subWeaponCount}</strong>
                                          </span>
                                          <span>
                                            Viaturas: <strong className="text-cyan-400">{subViaturaCount}</strong>
                                          </span>
                                          {subHasAircraft && (
                                            <span>
                                              Aeronaves: <strong className="text-sky-400">{subAeronaveCount}</strong>
                                            </span>
                                          )}
                                          {canManageViaturas && (
                                            <span className={isSelectedSub ? 'text-cyan-300 font-bold' : 'text-slate-500'}>
                                              {isSelectedSub
                                                ? subHasAircraft
                                                  ? '✓ Viaturas e Aeronaves abaixo'
                                                  : '✓ Viaturas abaixo'
                                                : subHasAircraft
                                                  ? '• Clique para gerenciar viaturas/aeronaves'
                                                  : '• Clique para gerenciar viaturas'}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    {!isPolicial && (
                                      <div
                                        className="flex items-center gap-1.5 shrink-0"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleOpenUnitModal({
                                              presetDeptId: dept.id,
                                              presetType: 'UNIDADE',
                                              presetParentId: sub.id
                                            })
                                          }
                                          className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-[11px] px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition"
                                        >
                                          <Plus className="w-3.5 h-3.5" />
                                          <span>Unidade</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenUnitModal({ unit: sub })}
                                          className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded-lg transition"
                                          title={`Editar ${subLabel}`}
                                        >
                                          <Edit2 className="w-3.5 h-3.5" />
                                        </button>
                                        {isGeral && (
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteUnit(sub)}
                                            className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition"
                                            title={`Excluir ${subLabel}`}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  {/* Child Units inside this Regional / Divisão */}
                                  <div className="p-4">
                                    {childUnits.length === 0 ? (
                                      <p className="text-xs text-slate-500 italic">
                                        Nenhuma unidade cadastrada nesta {subLabel.toLowerCase()}.
                                      </p>
                                    ) : (
                                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                                        {childUnits.map((unit) => renderOrgNodeCard(unit, dept, sub))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })
                          )}

                          {orphanUnits.length > 0 && (
                            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
                              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                                <GitBranch className="w-4 h-4" />
                                <span>
                                  Unidades ainda sem vínculo a uma {subLabel} (edite para vincular a uma das {subLabelPlural.toLowerCase()}):
                                </span>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                                {orphanUnits.map((unit) => renderOrgNodeCard(unit, dept, null))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* STRUCTURE VIEW 2: COORDENACAO (Dept -> Sede da Coordenadoria -> Coordenações) */}
                    {deptStructure === 'COORDENACAO' && (() => {
                      const sedeIdSet = new Set(sedesCoordenadoria.map((s) => s.id));
                      const orphanCoords = coordNodes.filter(
                        (c) => (!c.parentUnitId || !sedeIdSet.has(c.parentUnitId)) && matchesTerm(c)
                      );
                      const extraUnits = regularUnits.filter(matchesTerm);

                      return (
                        <div className="space-y-4">
                          {sedesCoordenadoria.length === 0 && orphanCoords.length === 0 && extraUnits.length === 0 ? (
                            <p className="text-xs text-slate-500 italic py-2">
                              Nenhuma Sede da Coordenadoria ou Coordenação cadastrada neste departamento. Clique em &ldquo;Nova Sede da Coordenadoria&rdquo; ou &ldquo;Nova Coordenação&rdquo; para iniciar.
                            </p>
                          ) : (
                            <>
                              {sedesCoordenadoria.map((sede) => {
                                const childCoords = coordNodes.filter(
                                  (c) => c.parentUnitId === sede.id && matchesTerm(c)
                                );
                                if (term && !matchesTerm(sede) && childCoords.length === 0) return null;

                                const sedeUserCount = allUsersCache.filter((u) => u.unitId === sede.id).length;
                                const sedeWeaponCount = allWeaponsCache.filter((w) => w.unitId === sede.id).length;
                                const sedeViaturaCount = allViaturasCache.filter((v) => v.unitId === sede.id).length;
                                const sedeHasAircraft = canOrgNodeHaveAircraft(sede, dept);
                                const sedeHasCanil = canOrgNodeHaveCanil(sede, dept);
                                const sedeAeronaveCount = sedeHasAircraft
                                  ? allAeronavesCache.filter((a) => a.unitId === sede.id).length
                                  : 0;
                                const sedeLogo = getSystemLogo(sede, dept);
                                const isSelectedSede = selectedUnitIdForViaturas === sede.id;

                                return (
                                  <div
                                    key={sede.id}
                                    className={`rounded-2xl border overflow-hidden transition ${
                                      isSelectedSede
                                        ? 'border-cyan-400 bg-slate-900/80 ring-1 ring-cyan-400/30'
                                        : 'border-slate-800 bg-slate-900/60'
                                    }`}
                                  >
                                    {/* Sede da Coordenadoria Header */}
                                    <div
                                      onClick={() => {
                                        if (!canManageViaturas) return;
                                        setSelectedUnitIdForViaturas((prev) =>
                                          prev === sede.id ? null : sede.id
                                        );
                                      }}
                                      className={`px-4 py-3.5 bg-slate-800/50 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 ${
                                        canManageViaturas ? 'cursor-pointer hover:bg-slate-800/80' : ''
                                      }`}
                                    >
                                      <div className="flex items-center gap-3 min-w-0">
                                        <img
                                          src={sedeLogo}
                                          alt={`Logo ${sede.name}`}
                                          className="w-10 h-10 object-contain rounded-xl bg-slate-950 p-1 border border-indigo-500/30 shrink-0"
                                          onError={(e) => {
                                            if (e.currentTarget.src !== window.location.origin + DEFAULT_SYSTEM_LOGO) {
                                              e.currentTarget.src = DEFAULT_SYSTEM_LOGO;
                                            }
                                          }}
                                        />
                                        <div className="min-w-0">
                                          <div className="flex items-center flex-wrap gap-1.5">
                                            <span className="text-[10px] font-bold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-2 py-0.5 rounded">
                                              Sede da Coordenadoria
                                            </span>
                                            {sede.sigla && (
                                              <span className="text-xs font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded">
                                                {sede.sigla}
                                              </span>
                                            )}
                                            <h3 className="text-sm font-bold text-slate-100">
                                              {sede.name}
                                            </h3>
                                            {sedeHasAircraft && (
                                              <span className="text-[10px] bg-sky-500/15 text-sky-300 border border-sky-500/30 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                                                <Plane className="w-3 h-3" />
                                                <span>Possui Aeronaves</span>
                                              </span>
                                            )}
                                            {sedeHasCanil && (
                                              <span className="text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                                                <Dog className="w-3 h-3" />
                                                <span>Possui Canil</span>
                                              </span>
                                            )}
                                            {canOrgNodeHavePlantao(sede) && (
                                              <span className="text-[10px] bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                                                <Clock className="w-3 h-3" />
                                                <span>Plantão {getTipoPlantaoLabel(sede.tipoPlantao)}</span>
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400 mt-1">
                                            <span>
                                              Coordenações: <strong className="text-slate-200">{childCoords.length}</strong>
                                            </span>
                                            <span>
                                              Policiais: <strong className="text-slate-200">{sedeUserCount}</strong>
                                            </span>
                                            <span>
                                              Armas: <strong className="text-amber-400">{sedeWeaponCount}</strong>
                                            </span>
                                            <span>
                                              Viaturas: <strong className="text-cyan-400">{sedeViaturaCount}</strong>
                                            </span>
                                            {sedeHasAircraft && (
                                              <span>
                                                Aeronaves: <strong className="text-sky-400">{sedeAeronaveCount}</strong>
                                              </span>
                                            )}
                                            {canManageViaturas && (
                                              <span className={isSelectedSede ? 'text-cyan-300 font-bold' : 'text-slate-500'}>
                                                {isSelectedSede
                                                  ? sedeHasAircraft
                                                    ? '✓ Viaturas e Aeronaves abaixo'
                                                    : '✓ Viaturas abaixo'
                                                  : sedeHasAircraft
                                                    ? '• Clique para gerenciar viaturas/aeronaves'
                                                    : '• Clique para gerenciar viaturas'}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </div>

                                      {(!isPolicial || canManageViaturas) && (
                                        <div
                                          className="flex flex-wrap items-center gap-1.5 shrink-0"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          {canManageViaturas && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setSelectedUnitIdForViaturas((prev) =>
                                                  prev === sede.id ? null : sede.id
                                                )
                                              }
                                              className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg border transition ${
                                                isSelectedSede
                                                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                                                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-cyan-500/40 hover:text-cyan-300'
                                              }`}
                                            >
                                              {isSelectedSede
                                                ? '✓ Frota da Sede Aberta'
                                                : sedeHasAircraft
                                                  ? 'Viaturas e Aeronaves da Sede'
                                                  : 'Gerenciar Viaturas da Sede'}
                                            </button>
                                          )}
                                          {!isPolicial && (
                                            <>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleOpenUnitModal({
                                                    presetDeptId: dept.id,
                                                    presetType: 'COORDENACAO',
                                                    presetParentId: sede.id
                                                  })
                                                }
                                                className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-[11px] px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition"
                                              >
                                                <Plus className="w-3.5 h-3.5" />
                                                <span>Coordenação</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleOpenUnitModal({ unit: sede })}
                                                className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded-lg transition"
                                                title="Editar Sede da Coordenadoria"
                                              >
                                                <Edit2 className="w-3.5 h-3.5" />
                                              </button>
                                              {isGeral && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteUnit(sede)}
                                                  className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition"
                                                  title="Excluir Sede da Coordenadoria"
                                                >
                                                  <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                              )}
                                            </>
                                          )}
                                        </div>
                                      )}
                                    </div>

                                    {/* Child Coordenações inside this Sede da Coordenadoria */}
                                    <div className="p-4">
                                      {childCoords.length === 0 ? (
                                        <p className="text-xs text-slate-500 italic">
                                          Nenhuma coordenação vinculada a esta sede da coordenadoria.
                                        </p>
                                      ) : (
                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                                          {childCoords.map((coord) => renderOrgNodeCard(coord, dept, sede))}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}

                              {orphanCoords.length > 0 && (
                                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
                                  <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                                    <GitBranch className="w-4 h-4 shrink-0" />
                                    <span>
                                      Coordenações ainda sem vínculo a uma Sede da Coordenadoria (edite para vincular ou criar uma Sede da Coordenadoria):
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                                    {orphanCoords.map((coord) => renderOrgNodeCard(coord, dept, null))}
                                  </div>
                                </div>
                              )}

                              {extraUnits.length > 0 && (
                                <div className="space-y-2.5">
                                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                    Outras Unidades ({extraUnits.length})
                                  </div>
                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {extraUnits.map((unit) => renderOrgNodeCard(unit, dept, null))}
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })()}

                    {/* STRUCTURE VIEW 3: PADRAO (Academia de Polícia & legacy) */}
                    {deptStructure === 'PADRAO' && (() => {
                      const deptUnits = regularUnits.filter(matchesTerm);
                      return deptUnits.length === 0 ? (
                        <p className="text-xs text-slate-500 italic py-2">
                          Nenhuma unidade vinculada a este departamento.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {deptUnits.map((unit) => renderOrgNodeCard(unit, dept, null))}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Gestão de Viaturas e Aeronaves (somente quando um nó é selecionado) */}
      {canManageViaturas &&
        (() => {
          const selectedNode =
            visibleUnits.find((u) => u.id === selectedUnitIdForViaturas) || null;
          if (!selectedNode) return null;

          const selectedNodeDept = deptById.get(selectedNode.departmentId) || null;
          const unitViaturas = allViaturasCache.filter((v) => v.unitId === selectedNode.id);
          const allowAircraft = canOrgNodeHaveAircraft(selectedNode, selectedNodeDept);
          const unitAeronaves = allowAircraft
            ? allAeronavesCache.filter((a) => a.unitId === selectedNode.id)
            : [];
          const nodeTypeLabel = getUnitOrgTypeLabel(selectedNode.tipoUnidade);

          return (
            <div className="space-y-4">
              <div className="bg-slate-900 border border-cyan-500/40 rounded-2xl overflow-hidden shadow-md">
                <div className="bg-slate-800/80 px-6 py-4 border-b border-slate-700/60 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center space-x-3">
                    <div className="p-2.5 bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 rounded-xl">
                      <Car className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-100">
                        Viaturas — {selectedNode.name} ({nodeTypeLabel}) ({unitViaturas.length})
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        Acrescente ou edite as viaturas policiais vinculadas para uso nos relatórios de operações.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => handleOpenViaturaModal(undefined, selectedNode.id)}
                      className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs px-3.5 py-2 rounded-xl flex items-center space-x-1.5 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar Viatura</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedUnitIdForViaturas(null)}
                      className="text-slate-400 hover:text-slate-200 bg-slate-950/60 p-2 rounded-xl border border-slate-800 transition"
                      title="Fechar painel de frota"
                    >
                      <CloseIcon className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="p-5 bg-slate-950/40">
                  {unitViaturas.length === 0 ? (
                    <p className="text-xs text-slate-500 italic text-center py-4">
                      Nenhuma viatura cadastrada. Clique em &ldquo;Adicionar Viatura&rdquo; para cadastrar.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {unitViaturas.map((v) => (
                        <div
                          key={v.id}
                          className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex items-start justify-between gap-2 hover:border-slate-700 transition"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                                {v.placa}
                              </span>
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded border font-bold ${
                                  v.perfil === 'Descaracterizada'
                                    ? 'bg-violet-500/15 border-violet-500/35 text-violet-300'
                                    : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                }`}
                              >
                                {v.perfil === 'Descaracterizada' ? 'Descaracterizada' : 'Caracterizada'}
                              </span>
                              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold">
                                Máx. {Math.max(1, Number(v.ocupacaoMaxima) || 5)} ocup.
                              </span>
                            </div>
                            <p className="text-xs font-semibold text-slate-200 truncate" title={v.descricao}>
                              {v.descricao}
                            </p>
                          </div>

                          <div className="flex items-center space-x-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenViaturaModal(v)}
                              className="p-1.5 text-slate-400 hover:text-cyan-400 hover:bg-slate-800 rounded-lg transition"
                              title="Editar Viatura"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {canDeleteViaturas && (
                              <button
                                type="button"
                                onClick={() => handleDeleteViatura(v)}
                                className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition"
                                title="Excluir Viatura"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Gestão de Aeronaves — Somente quando autorizado pelo departamento / subdivisão */}
              {allowAircraft && (
                <div className="bg-slate-900 border border-sky-500/40 rounded-2xl overflow-hidden shadow-md">
                  <div className="bg-slate-800/80 px-6 py-4 border-b border-slate-700/60 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center space-x-3">
                      <div className="p-2.5 bg-sky-500/10 border border-sky-500/30 text-sky-400 rounded-xl">
                        <Plane className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-slate-100">
                          Aeronaves — {selectedNode.name} ({unitAeronaves.length})
                        </h2>
                        <p className="text-[11px] text-slate-400">
                          Cadastro de aeronaves (Aviões e Helicópteros) para vinculação de tripulantes e relatórios operacionais.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => handleOpenAeronaveModal(undefined, selectedNode.id)}
                        className="bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs px-3.5 py-2 rounded-xl flex items-center space-x-1.5 transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar Aeronave</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-5 bg-slate-950/40">
                    {unitAeronaves.length === 0 ? (
                      <p className="text-xs text-slate-500 italic text-center py-4">
                        Nenhuma aeronave cadastrada. Clique em &ldquo;Adicionar Aeronave&rdquo; para cadastrar.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {unitAeronaves.map((a) => (
                          <div
                            key={a.id}
                            className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex items-start justify-between gap-2 hover:border-slate-700 transition"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300">
                                  {a.prefixo}
                                </span>
                                <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold">
                                  {a.tipo}
                                </span>
                              </div>
                              <p className="text-xs font-semibold text-slate-200 truncate" title={a.descricao}>
                                {a.descricao}
                              </p>
                            </div>

                            <div className="flex items-center space-x-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleOpenAeronaveModal(a)}
                                className="p-1.5 text-slate-400 hover:text-sky-400 hover:bg-slate-800 rounded-lg transition"
                                title="Editar Aeronave"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              {canDeleteViaturas && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAeronave(a)}
                                  className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition"
                                  title="Excluir Aeronave"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

      {/* Modal Departamento */}
      {showDeptModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl my-auto">
            <h3 className="text-lg font-bold text-slate-100 mb-4">
              {editingDept ? 'Editar Departamento' : 'Novo Departamento'}
            </h3>
            <form onSubmit={handleSaveDept} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Nome do Departamento *
                </label>
                <input
                  type="text"
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  placeholder="Ex: 9º DEPARTAMENTO DE POLÍCIA CIVIL DE UBERLÂNDIA"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Código / Sigla *
                </label>
                <input
                  type="text"
                  value={deptCode}
                  onChange={(e) => setDeptCode(e.target.value)}
                  placeholder="Ex: 9º DEPPC / COE"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Cidade do Departamento {!deptFormIsAcadepol && '*'}
                  </label>
                  <input
                    type="text"
                    value={deptCidade}
                    onChange={(e) => setDeptCidade(e.target.value)}
                    placeholder="Ex: Belo Horizonte"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                    required={!deptFormIsAcadepol}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Estado (UF) {!deptFormIsAcadepol && '*'}
                  </label>
                  <select
                    value={deptEstado}
                    onChange={(e) => setDeptEstado(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-100"
                    required={!deptFormIsAcadepol}
                  >
                    {BRAZILIAN_STATES.map((uf) => (
                      <option key={uf} value={uf}>
                        {uf}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {deptFormIsAcadepol ? (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-200">
                  A <strong>ACADEMIA DE POLÍCIA</strong> permanece com a estrutura padrão (Departamento → Unidades diretas), preservando todas as regras acadêmicas e de ensino.
                </div>
              ) : (
                <>
                  {/* Característica: Regional, Divisão, Coordenação */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                      Característica do Departamento *
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'REGIONAL', label: 'Regional', desc: 'Regionais → Unidades' },
                          { id: 'DIVISAO', label: 'Divisão', desc: 'Divisões → Unidades' },
                          { id: 'COORDENACAO', label: 'Coordenação', desc: 'Sede → Coordenações' }
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDeptTipoEstrutura(opt.id)}
                          className={`p-2.5 rounded-xl border text-left transition ${
                            deptTipoEstrutura === opt.id
                              ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <div className="text-xs font-bold">{opt.label}</div>
                          <div className="text-[10px] opacity-80 mt-0.5">{opt.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* Possui unidade contendo aeronaves (disponível para todos os Departamentos, Coordenadorias e Academias de Polícia) */}
              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Plane className="w-3.5 h-3.5 text-sky-400" />
                    <span>Possui unidade contendo aeronaves?</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Se marcado como Sim, permitirá habilitar e cadastrar aeronaves nas unidades/estruturas vinculadas; caso contrário, apenas viaturas policiais.
                  </p>
                </div>
                <select
                  value={deptPossuiAeronaves ? 'sim' : 'nao'}
                  onChange={(e) => setDeptPossuiAeronaves(e.target.value === 'sim')}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-100 shrink-0"
                >
                  <option value="nao">Não</option>
                  <option value="sim">Sim</option>
                </select>
              </div>

              {/* Possui unidade contendo canil (disponível para todos os Departamentos, Coordenadorias e Academias de Polícia) */}
              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Dog className="w-3.5 h-3.5 text-amber-400" />
                    <span>Possui unidade contendo canil?</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Se marcado como Sim, permitirá habilitar Canil nas unidades/estruturas vinculadas, liberando o módulo Canil e os relatórios/aba Animais padrão COC para os integrantes da respectiva unidade.
                  </p>
                </div>
                <select
                  value={deptPossuiCanil ? 'sim' : 'nao'}
                  onChange={(e) => setDeptPossuiCanil(e.target.value === 'sim')}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-100 shrink-0"
                >
                  <option value="nao">Não</option>
                  <option value="sim">Sim</option>
                </select>
              </div>

              {/* Possui plantão (Patrimonial ou Operacional) */}
              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Este departamento possui plantão?</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Informe se possui regime de plantão e selecione o tipo (Patrimonial ou Operacional).
                    </p>
                  </div>
                  <select
                    value={deptPossuiPlantao ? 'sim' : 'nao'}
                    onChange={(e) => {
                      const has = e.target.value === 'sim';
                      setDeptPossuiPlantao(has);
                      if (!has) setDeptTipoPlantao('');
                      else if (!deptTipoPlantao) setDeptTipoPlantao('OPERACIONAL');
                    }}
                    className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-100 shrink-0"
                  >
                    <option value="nao">Não</option>
                    <option value="sim">Sim</option>
                  </select>
                </div>
                {deptPossuiPlantao && (
                  <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-3">
                    <label className="text-xs font-semibold text-cyan-200">
                      Tipo de Plantão *
                    </label>
                    <select
                      value={deptTipoPlantao}
                      onChange={(e) => setDeptTipoPlantao(e.target.value as TipoPlantao | '')}
                      className="bg-slate-900 border border-cyan-500/40 rounded-xl px-3 py-1.5 text-xs font-bold text-cyan-200 shrink-0"
                      required
                    >
                      <option value="">Selecione...</option>
                      <option value="PATRIMONIAL">Patrimonial</option>
                      <option value="OPERACIONAL">Operacional</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Chefia e Ocupações Estratégicas do Departamento */}
              {(() => {
                const deptUsers = (editingDept
                  ? allUsersCache.filter((u) => u.departmentId === editingDept.id)
                  : allUsersCache
                )
                  .slice()
                  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
                const delegadosDept = deptUsers.filter((u) =>
                  String(u.cargo || '').toUpperCase().includes('DELEGADO')
                );
                const nonDelegadosDept = deptUsers.filter(
                  (u) => !String(u.cargo || '').toUpperCase().includes('DELEGADO')
                );
                const isCoordModal = !deptFormIsAcadepol && deptTipoEstrutura === 'COORDENACAO';
                return (
                  <div className="p-3.5 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2.5">
                    <div>
                      <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                        Chefia e Ocupações Estratégicas do Departamento (Opcional)
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Vincule os responsáveis estratégicos deste departamento.
                      </p>
                    </div>
                    {isCoordModal ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-300 uppercase mb-1">
                            Coordenador (Delegado)
                          </label>
                          <select
                            value={deptCoordenadorId}
                            onChange={(e) => setDeptCoordenadorId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                          >
                            <option value="">Não definido</option>
                            {delegadosDept.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-300 uppercase mb-1">
                            Subcoordenador (Delegado)
                          </label>
                          <select
                            value={deptSubcoordenadorId}
                            onChange={(e) => setDeptSubcoordenadorId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                          >
                            <option value="">Não definido</option>
                            {delegadosDept.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-300 uppercase mb-1">
                            Coordenador Operacional
                          </label>
                          <select
                            value={deptCoordenadorOpId}
                            onChange={(e) => setDeptCoordenadorOpId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                          >
                            <option value="">Não definido</option>
                            {deptUsers.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.cargo})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-300 uppercase mb-1">
                            Coordenador Administrativo (Delegado)
                          </label>
                          <select
                            value={deptCoordenadorAdmId}
                            onChange={(e) => setDeptCoordenadorAdmId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                          >
                            <option value="">Não definido</option>
                            {delegadosDept.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-300 uppercase mb-1">
                            Inspetor da Coordenadoria
                          </label>
                          <select
                            value={deptInspetorId}
                            onChange={(e) => setDeptInspetorId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                          >
                            <option value="">Não definido</option>
                            {nonDelegadosDept.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.cargo})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-300 uppercase mb-1">
                            Chefe de Departamento (Delegado)
                          </label>
                          <select
                            value={deptChefeId}
                            onChange={(e) => setDeptChefeId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                          >
                            <option value="">Não definido</option>
                            {delegadosDept.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-300 uppercase mb-1">
                            Inspetor de Departamento
                          </label>
                          <select
                            value={deptInspetorId}
                            onChange={(e) => setDeptInspetorId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                          >
                            <option value="">Não definido</option>
                            {nonDelegadosDept.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.cargo})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Logo do Departamento */}
              <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2.5">
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Logo do Departamento (Opcional)
                </label>
                <p className="text-[11px] text-slate-400">
                  Caso não envie uma imagem, será utilizada a <strong>Logo Padrão</strong> (Distintivo PCMG).
                </p>

                <div className="flex items-center space-x-3 pt-1">
                  <div className="relative shrink-0">
                    <img
                      src={
                        deptLogoUrl && deptLogoUrl.trim()
                          ? deptLogoUrl.trim()
                          : DEFAULT_SYSTEM_LOGO
                      }
                      alt="Prévia Logo"
                      className="w-14 h-14 object-contain rounded-xl bg-slate-900 p-1 border border-amber-500/40 shadow-inner"
                    />
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <label className="inline-flex items-center space-x-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs px-3 py-1.5 rounded-lg border border-slate-700 cursor-pointer transition">
                      <Upload className="w-3.5 h-3.5 text-amber-400" />
                      <span>Selecionar Imagem...</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleImageUpload(file, setDeptLogoUrl);
                        }}
                      />
                    </label>

                    {deptLogoUrl && (
                      <button
                        type="button"
                        onClick={() => setDeptLogoUrl('')}
                        className="block text-[11px] text-red-400 hover:text-red-300 underline"
                      >
                        Remover Logo (Usar Logo Padrão)
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-2 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowDeptModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-5 py-2 rounded-xl"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Regional / Divisão / Sede da Coordenadoria / Coordenação / Unidade */}
      {showUnitModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl my-auto">
            <h3 className="text-lg font-bold text-slate-100 mb-4">
              {editingUnit
                ? `Editar ${getUnitOrgTypeLabel(unitModalType)}`
                : `Nova ${getUnitOrgTypeLabel(unitModalType)}`}
            </h3>
            <form onSubmit={handleSaveUnit} className="space-y-4">
              {/* Departamento */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Departamento Pertencente *
                </label>
                <select
                  value={selectedDeptId}
                  onChange={(e) => {
                    const nextDeptId = e.target.value;
                    setSelectedDeptId(nextDeptId);
                    setShowInlineSedeForm(false);
                    const nextDept = deptById.get(nextDeptId);
                    const nextStruct = getEffectiveDeptStructure(nextDept);
                    if (!nextDept?.possuiAeronaves) {
                      setUnitPossuiAeronaves(false);
                    }
                    if (!nextDept?.possuiCanil) {
                      setUnitPossuiCanil(false);
                    }
                    if (!editingUnit) {
                      if (nextStruct === 'COORDENACAO') {
                        const nextType: UnitOrgType =
                          unitModalType === 'SEDE_COORDENADORIA'
                            ? 'SEDE_COORDENADORIA'
                            : 'COORDENACAO';
                        setUnitModalType(nextType);
                        if (nextType === 'COORDENACAO') {
                          const firstSede = units.find(
                            (u) =>
                              u.departmentId === nextDeptId &&
                              u.tipoUnidade === 'SEDE_COORDENADORIA'
                          );
                          setSelectedParentUnitId(firstSede?.id || '');
                        } else {
                          setSelectedParentUnitId('');
                        }
                      } else if (nextStruct === 'REGIONAL' || nextStruct === 'DIVISAO') {
                        if (unitModalType !== nextStruct && unitModalType !== 'UNIDADE') {
                          setUnitModalType(nextStruct);
                        }
                        const firstParent = units.find(
                          (u) => u.departmentId === nextDeptId && u.tipoUnidade === nextStruct
                        );
                        setSelectedParentUnitId(firstParent?.id || '');
                      } else {
                        setUnitModalType('UNIDADE');
                        setSelectedParentUnitId('');
                      }
                    } else {
                      if (nextStruct === 'COORDENACAO' && unitModalType === 'COORDENACAO') {
                        const firstSede = units.find(
                          (u) =>
                            u.departmentId === nextDeptId &&
                            u.tipoUnidade === 'SEDE_COORDENADORIA'
                        );
                        setSelectedParentUnitId(firstSede?.id || '');
                      } else {
                        setSelectedParentUnitId('');
                      }
                    }
                  }}
                  disabled={!isGeral}
                  className={`w-full border rounded-xl px-3.5 py-2 text-sm ${
                    !isGeral
                      ? 'bg-slate-950/60 border-slate-800 text-slate-400 cursor-not-allowed'
                      : 'bg-slate-950 border-slate-700 text-slate-100'
                  }`}
                  required
                >
                  {(editingUnit &&
                  (unitModalType === 'SEDE_COORDENADORIA' || unitModalType === 'COORDENACAO')
                    ? visibleDepts.filter(
                        (d) => getEffectiveDeptStructure(d) === 'COORDENACAO' || d.id === selectedDeptId
                      )
                    : visibleDepts
                  ).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Tipo de cadastro (quando criando em dept REGIONAL ou DIVISAO) */}
              {!editingUnit &&
                (modalSelectedDeptStructure === 'REGIONAL' ||
                  modalSelectedDeptStructure === 'DIVISAO') && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                      O que deseja cadastrar?
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setUnitModalType(modalSelectedDeptStructure);
                          setSelectedParentUnitId('');
                        }}
                        className={`p-2.5 rounded-xl border text-left text-xs font-bold transition ${
                          unitModalType === modalSelectedDeptStructure
                            ? 'bg-indigo-500/20 border-indigo-400 text-indigo-200'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        {modalSelectedDeptStructure === 'REGIONAL' ? 'Regional' : 'Divisão'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUnitModalType('UNIDADE');
                          const firstP = modalAvailableParents[0]?.id || '';
                          setSelectedParentUnitId(firstP);
                        }}
                        className={`p-2.5 rounded-xl border text-left text-xs font-bold transition ${
                          unitModalType === 'UNIDADE'
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        Unidade (vinculada à {modalSelectedDeptStructure === 'REGIONAL' ? 'Regional' : 'Divisão'})
                      </button>
                    </div>
                  </div>
                )}

              {/* Tipo de cadastro (quando criando em dept COORDENACAO) */}
              {!editingUnit && modalSelectedDeptStructure === 'COORDENACAO' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                    O que deseja cadastrar?
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setUnitModalType('SEDE_COORDENADORIA');
                        setSelectedParentUnitId('');
                        setShowInlineSedeForm(false);
                      }}
                      className={`p-2.5 rounded-xl border text-left text-xs font-bold transition ${
                        unitModalType === 'SEDE_COORDENADORIA'
                          ? 'bg-indigo-500/20 border-indigo-400 text-indigo-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      Sede da Coordenadoria
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUnitModalType('COORDENACAO');
                        const firstP = modalAvailableParents[0]?.id || '';
                        setSelectedParentUnitId(firstP);
                      }}
                      className={`p-2.5 rounded-xl border text-left text-xs font-bold transition ${
                        unitModalType === 'COORDENACAO'
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      Coordenação (vinculada à Sede da Coordenadoria)
                    </button>
                  </div>
                </div>
              )}

              {/* Regional ou Divisão pai (quando Unidade em dept REGIONAL / DIVISAO) */}
              {unitModalType === 'UNIDADE' &&
                (modalSelectedDeptStructure === 'REGIONAL' ||
                  modalSelectedDeptStructure === 'DIVISAO') && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                      {modalSelectedDeptStructure === 'REGIONAL'
                        ? 'Regional Pertencente *'
                        : 'Divisão Pertencente *'}
                    </label>
                    {modalAvailableParents.length === 0 ? (
                      <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                        Nenhuma {modalSelectedDeptStructure === 'REGIONAL' ? 'Regional' : 'Divisão'} cadastrada neste departamento. Cadastre primeiro uma{' '}
                        {modalSelectedDeptStructure === 'REGIONAL' ? 'Regional' : 'Divisão'}.
                      </p>
                    ) : (
                      <select
                        value={selectedParentUnitId}
                        onChange={(e) => setSelectedParentUnitId(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                        required
                      >
                        <option value="">
                          Selecione a {modalSelectedDeptStructure === 'REGIONAL' ? 'Regional' : 'Divisão'}...
                        </option>
                        {modalAvailableParents.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.sigla ? `${p.name} (${p.sigla})` : p.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

              {/* Sede da Coordenadoria pai (quando criando ou editando Coordenação em dept COORDENACAO) */}
              {unitModalType === 'COORDENACAO' && modalSelectedDeptStructure === 'COORDENACAO' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                      Sede da Coordenadoria Pertencente *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg('');
                        setShowInlineSedeForm((prev) => !prev);
                      }}
                      className="text-[11px] font-bold text-indigo-300 hover:text-indigo-200 bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 px-2.5 py-1 rounded-lg flex items-center gap-1 transition"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{showInlineSedeForm ? 'Fechar Cadastro da Sede' : 'Criar Sede da Coordenadoria'}</span>
                    </button>
                  </div>

                  {modalAvailableParents.length === 0 ? (
                    <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex flex-col gap-2">
                      <span>
                        Nenhuma Sede da Coordenadoria cadastrada neste departamento ainda. Crie a Sede da Coordenadoria abaixo para vincular esta Coordenação.
                      </span>
                      {!showInlineSedeForm && (
                        <button
                          type="button"
                          onClick={() => setShowInlineSedeForm(true)}
                          className="self-start bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg flex items-center gap-1 transition"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Criar Sede da Coordenadoria Agora</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <select
                      value={selectedParentUnitId}
                      onChange={(e) => setSelectedParentUnitId(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                      required
                    >
                      <option value="">Selecione a Sede da Coordenadoria...</option>
                      {modalAvailableParents.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sigla ? `${p.name} (${p.sigla})` : p.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {showInlineSedeForm && (
                    <div className="p-3.5 bg-indigo-950/40 border border-indigo-500/40 rounded-xl space-y-3">
                      <div>
                        <div className="text-xs font-bold text-indigo-200">
                          Nova Sede da Coordenadoria
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Pertencerá ao departamento{' '}
                          <strong className="text-slate-200">
                            {modalSelectedDept?.name} ({modalSelectedDept?.code})
                          </strong>{' '}
                          e será selecionada automaticamente para esta Coordenação.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                            Nome da Sede *
                          </label>
                          <input
                            type="text"
                            value={inlineSedeName}
                            onChange={(e) => setInlineSedeName(e.target.value)}
                            placeholder="Ex: Sede da Coordenadoria de Operações Estratégicas"
                            className="w-full bg-slate-950 border border-indigo-500/40 rounded-lg px-3 py-1.5 text-xs text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                            Sigla *
                          </label>
                          <input
                            type="text"
                            value={inlineSedeSigla}
                            onChange={(e) => setInlineSedeSigla(e.target.value)}
                            placeholder="Ex: SEDE COE"
                            className="w-full bg-slate-950 border border-indigo-500/40 rounded-lg px-3 py-1.5 text-xs text-slate-100 font-mono"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowInlineSedeForm(false);
                            setInlineSedeName('');
                            setInlineSedeSigla('');
                          }}
                          className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 hover:text-slate-200"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleCreateInlineSede}
                          disabled={savingInlineSede}
                          className="bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white font-bold text-[11px] px-3.5 py-1.5 rounded-lg transition"
                        >
                          {savingInlineSede ? 'Salvando...' : 'Criar Sede e Vincular'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Nome completo */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Nome Completo da {getUnitOrgTypeLabel(unitModalType)} *
                </label>
                <input
                  type="text"
                  value={unitName}
                  onChange={(e) => setUnitName(e.target.value)}
                  placeholder={
                    unitModalType === 'REGIONAL'
                      ? 'Ex: 1ª Delegacia Regional de Polícia Civil'
                      : unitModalType === 'DIVISAO'
                        ? 'Ex: Divisão Especializada de Investigação'
                        : unitModalType === 'SEDE_COORDENADORIA'
                          ? 'Ex: Sede da Coordenadoria de Operações Estratégicas'
                          : unitModalType === 'COORDENACAO'
                            ? 'Ex: Coordenação Aerotática'
                            : 'Ex: 1ª Delegacia de Polícia Civil'
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                  required
                />
              </div>

              {/* Sigla (para Regional, Divisão, Sede da Coordenadoria, Coordenação e Unidades fora da Academia) */}
              {(unitModalType !== 'UNIDADE' || !modalSelectedDeptIsAcadepol) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Sigla{' '}
                    {unitModalType !== 'UNIDADE' ||
                    modalSelectedDeptStructure === 'REGIONAL' ||
                    modalSelectedDeptStructure === 'DIVISAO'
                      ? '*'
                      : '(Opcional)'}
                  </label>
                  <input
                    type="text"
                    value={unitSigla}
                    onChange={(e) => setUnitSigla(e.target.value)}
                    placeholder={
                      unitModalType === 'REGIONAL'
                        ? 'Ex: 1ª DRPC'
                        : unitModalType === 'DIVISAO'
                          ? 'Ex: DEIC (pode ser a mesma sigla do departamento)'
                          : unitModalType === 'SEDE_COORDENADORIA'
                            ? 'Ex: SEDE COE'
                            : unitModalType === 'COORDENACAO'
                              ? 'Ex: CAT, CORE, COC, CAP'
                              : 'Ex: 1ª DP'
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono"
                    required={
                      unitModalType !== 'UNIDADE' ||
                      modalSelectedDeptStructure === 'REGIONAL' ||
                      modalSelectedDeptStructure === 'DIVISAO'
                    }
                  />
                </div>
              )}

              {/* Ordem de Exibição */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Ordem de Exibição (Opcional)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={unitOrdemExibicao}
                  onChange={(e) => setUnitOrdemExibicao(e.target.value)}
                  placeholder="Automática (ou informe 1, 2, 3...)"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Define a sequência em que esta unidade aparece em Unidades e em Relatórios por Unidade.
                </p>
              </div>

              {/* Endereço Completo da Unidade (Base) + Coordenadas */}
              <div className="p-3.5 bg-slate-950/70 border border-slate-700/80 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    Endereço Completo da Base / Unidade
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={geocodingUnitAddr || (!unitEndereco.trim() && !unitCidade.trim())}
                      onClick={async () => {
                        setErrorMsg('');
                        setGeocodingUnitAddr(true);
                        try {
                          const query = unitEndereco.trim() || `${unitCidade.trim()}, ${unitEstado}`;
                          const res = await storage.geocodeAddressForPop(query, {
                            cidade: unitCidade.trim(),
                            uf: unitEstado
                          });
                          if (res.success && res.lat != null && res.lng != null) {
                            setUnitLat(res.lat);
                            setUnitLng(res.lng);
                            if (res.formattedAddress) setUnitEndereco(res.formattedAddress);
                            const topCandidate = res.candidates?.[0];
                            if (topCandidate?.city) setUnitCidade(topCandidate.city);
                            if (topCandidate?.state && topCandidate.state.length === 2) {
                              setUnitEstado(topCandidate.state.toUpperCase());
                            }
                          } else {
                            setErrorMsg(res.error || 'Não foi possível localizar o endereço informado. Use "Marcar no Mapa".');
                          }
                        } finally {
                          setGeocodingUnitAddr(false);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                    >
                      {geocodingUnitAddr ? <Loader2 className="w-3 h-3 animate-spin" /> : <Search className="w-3 h-3" />}
                      Localizar
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowUnitMapPicker(true)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold flex items-center gap-1"
                    >
                      <MapIcon className="w-3 h-3" />
                      Marcar no Mapa
                    </button>
                  </div>
                </div>
                <div>
                  <input
                    type="text"
                    value={unitEndereco}
                    onChange={(e) => setUnitEndereco(e.target.value)}
                    placeholder="Ex: Rua Exemplo, 123, Bairro Centro, Belo Horizonte - MG, CEP 30000-000"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Este endereço é utilizado como ponto de saída e retorno à base no cálculo de distâncias das operações.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                      Cidade da Unidade{' '}
                      {unitModalType === 'UNIDADE' &&
                        !modalSelectedDeptIsAcadepol &&
                        (modalSelectedDeptStructure === 'REGIONAL' ||
                          modalSelectedDeptStructure === 'DIVISAO') &&
                        '*'}
                    </label>
                    <input
                      type="text"
                      value={unitCidade}
                      onChange={(e) => setUnitCidade(e.target.value)}
                      placeholder="Ex: Belo Horizonte"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                      required={
                        unitModalType === 'UNIDADE' &&
                        !modalSelectedDeptIsAcadepol &&
                        (modalSelectedDeptStructure === 'REGIONAL' ||
                          modalSelectedDeptStructure === 'DIVISAO')
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                      Estado (UF){' '}
                      {unitModalType === 'UNIDADE' &&
                        !modalSelectedDeptIsAcadepol &&
                        (modalSelectedDeptStructure === 'REGIONAL' ||
                          modalSelectedDeptStructure === 'DIVISAO') &&
                        '*'}
                    </label>
                    <select
                      value={unitEstado}
                      onChange={(e) => setUnitEstado(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-100"
                      required={
                        unitModalType === 'UNIDADE' &&
                        !modalSelectedDeptIsAcadepol &&
                        (modalSelectedDeptStructure === 'REGIONAL' ||
                          modalSelectedDeptStructure === 'DIVISAO')
                      }
                    >
                      {BRAZILIAN_STATES.map((uf) => (
                        <option key={uf} value={uf}>
                          {uf}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {unitLat != null && unitLng != null && (
                  <div className="text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span>
                      Coordenadas da base: <strong>{unitLat.toFixed(6)}, {unitLng.toFixed(6)}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setUnitLat(null);
                        setUnitLng(null);
                      }}
                      className="text-slate-400 hover:text-red-300 text-[10px] underline"
                    >
                      Limpar
                    </button>
                  </div>
                )}
              </div>

              {/* Pergunta sobre Aeronaves (todas as unidades/estruturas, liberada somente se o Departamento / Coordenadoria / Academia possuir aeronaves) */}
              {modalSelectedDept?.possuiAeronaves ? (
                <div className="p-3 bg-sky-500/10 border border-sky-500/30 rounded-xl flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-sky-200 flex items-center gap-1.5">
                      <Plane className="w-3.5 h-3.5 text-sky-400" />
                      <span>
                        Esta {getUnitOrgTypeLabel(unitModalType)} possui aeronaves?
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Se Sim, permitirá cadastrar aeronaves, habilitações de tripulação/pilotos em Usuários e relatórios aerotáticos. Caso contrário, somente viaturas policiais.
                    </p>
                  </div>
                  <select
                    value={unitPossuiAeronaves ? 'sim' : 'nao'}
                    onChange={(e) => setUnitPossuiAeronaves(e.target.value === 'sim')}
                    className="bg-slate-950 border border-sky-500/40 rounded-xl px-3 py-1.5 text-xs font-bold text-sky-200 shrink-0"
                  >
                    <option value="nao">Não</option>
                    <option value="sim">Sim</option>
                  </select>
                </div>
              ) : (
                <div className="p-3 rounded-xl border bg-slate-950/60 border-slate-800 text-slate-400 text-[11px] flex items-center gap-2">
                  <Car className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>
                    A opção de <strong>Aeronaves</strong> só é liberada quando o Departamento, Coordenadoria ou Academia de Polícia estiver configurado com &ldquo;Possui unidade contendo aeronaves = Sim&rdquo;.
                  </span>
                </div>
              )}

              {/* Pergunta sobre Canil (todas as unidades/estruturas, liberada somente se o Departamento / Coordenadoria / Academia possuir canil) */}
              {modalSelectedDept?.possuiCanil ? (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                      <Dog className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        Esta {getUnitOrgTypeLabel(unitModalType)} possui canil?
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Se Sim, os integrantes desta unidade terão acesso ao módulo Canil (dados da própria unidade), perfil Operador Canino em Usuários e relatórios/aba Animais no padrão COC.
                    </p>
                  </div>
                  <select
                    value={unitPossuiCanil ? 'sim' : 'nao'}
                    onChange={(e) => setUnitPossuiCanil(e.target.value === 'sim')}
                    className="bg-slate-950 border border-amber-500/40 rounded-xl px-3 py-1.5 text-xs font-bold text-amber-200 shrink-0"
                  >
                    <option value="nao">Não</option>
                    <option value="sim">Sim</option>
                  </select>
                </div>
              ) : (
                <div className="p-3 rounded-xl border bg-slate-950/60 border-slate-800 text-slate-400 text-[11px] flex items-center gap-2">
                  <Dog className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>
                    A opção de <strong>Canil</strong> só é liberada quando o Departamento, Coordenadoria ou Academia de Polícia estiver configurado com &ldquo;Possui unidade contendo canil = Sim&rdquo;.
                  </span>
                </div>
              )}

              {/* Pergunta sobre Plantão (Patrimonial ou Operacional) */}
              <div className="p-3 bg-cyan-500/10 border border-cyan-500/30 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-cyan-200 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-cyan-400" />
                      <span>
                        Esta {getUnitOrgTypeLabel(unitModalType)} possui plantão?
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Somente unidades com plantão ficam disponíveis no módulo Relatório de Plantão e no Gerenciamento de Plantão.
                    </p>
                  </div>
                  <select
                    value={unitPossuiPlantao ? 'sim' : 'nao'}
                    onChange={(e) => {
                      const has = e.target.value === 'sim';
                      setUnitPossuiPlantao(has);
                      if (!has) setUnitTipoPlantao('');
                      else if (!unitTipoPlantao) setUnitTipoPlantao('OPERACIONAL');
                    }}
                    className="bg-slate-950 border border-cyan-500/40 rounded-xl px-3 py-1.5 text-xs font-bold text-cyan-200 shrink-0"
                  >
                    <option value="nao">Não</option>
                    <option value="sim">Sim</option>
                  </select>
                </div>
                {unitPossuiPlantao && (
                  <div className="pt-2 border-t border-cyan-500/20 flex items-center justify-between gap-3">
                    <label className="text-xs font-semibold text-cyan-200">
                      Tipo de Plantão *
                    </label>
                    <select
                      value={unitTipoPlantao}
                      onChange={(e) => setUnitTipoPlantao(e.target.value as TipoPlantao | '')}
                      className="bg-slate-950 border border-cyan-500/40 rounded-xl px-3 py-1.5 text-xs font-bold text-cyan-200 shrink-0"
                      required
                    >
                      <option value="">Selecione...</option>
                      <option value="PATRIMONIAL">Patrimonial</option>
                      <option value="OPERACIONAL">Operacional</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Chefia e Ocupações Estratégicas da Unidade / Coordenação */}
              {(() => {
                const candidatePool = allUsersCache
                  .filter((u) => !selectedDeptId || u.departmentId === selectedDeptId)
                  .slice()
                  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
                const delegadosPool = candidatePool.filter((u) =>
                  String(u.cargo || '').toUpperCase().includes('DELEGADO')
                );
                const nonDelegadosPool = candidatePool.filter(
                  (u) => !String(u.cargo || '').toUpperCase().includes('DELEGADO')
                );
                const isCoordNode =
                  unitModalType === 'SEDE_COORDENADORIA' ||
                  unitModalType === 'COORDENACAO' ||
                  unitPossuiCanil;
                const titularLabel =
                  unitModalType === 'DIVISAO'
                    ? 'Divisionário (Delegado)'
                    : unitModalType === 'REGIONAL'
                    ? 'Delegado Regional'
                    : 'Delegado Titular';
                const subinspetorLabel =
                  unitModalType === 'DIVISAO'
                    ? 'Inspetor de Divisão'
                    : unitModalType === 'REGIONAL'
                    ? 'Inspetor da Regional'
                    : 'Subinspetor';
                return (
                  <div className="p-3.5 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2.5">
                    <div>
                      <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                        Chefia da {getUnitOrgTypeLabel(unitModalType)} (Opcional)
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {unitPossuiCanil
                          ? 'Unidades com Canil utilizam o Coordenador e Subcoordenador para receber diretamente os POPs de Gerência com apoio canino.'
                          : 'Vincule os responsáveis estratégicos desta unidade/estrutura.'}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(unitModalType === 'UNIDADE' ||
                        unitModalType === 'DIVISAO' ||
                        unitModalType === 'REGIONAL') && (
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-300 uppercase mb-1">
                            {titularLabel}
                          </label>
                          <select
                            value={unitDelegadoTitularId}
                            onChange={(e) => setUnitDelegadoTitularId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                          >
                            <option value="">Não definido</option>
                            {delegadosPool.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {isCoordNode && (
                        <>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-300 uppercase mb-1">
                              {unitModalType === 'COORDENACAO'
                                ? 'Coordenador de Coordenação'
                                : 'Coordenador'}
                            </label>
                            <select
                              value={unitCoordenadorId}
                              onChange={(e) => setUnitCoordenadorId(e.target.value)}
                              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                            >
                              <option value="">Não definido</option>
                              {candidatePool.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name} ({u.cargo})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-300 uppercase mb-1">
                              {unitModalType === 'COORDENACAO'
                                ? 'Subcoordenador de Coordenação'
                                : 'Subcoordenador'}
                            </label>
                            <select
                              value={unitSubcoordenadorId}
                              onChange={(e) => setUnitSubcoordenadorId(e.target.value)}
                              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                            >
                              <option value="">Não definido</option>
                              {candidatePool.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name} ({u.cargo})
                                </option>
                              ))}
                            </select>
                          </div>
                        </>
                      )}
                      {unitModalType !== 'SEDE_COORDENADORIA' && (
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-300 uppercase mb-1">
                            {subinspetorLabel}
                          </label>
                          <select
                            value={unitSubinspetorId}
                            onChange={(e) => setUnitSubinspetorId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                          >
                            <option value="">Não definido</option>
                            {nonDelegadosPool.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.cargo})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Logo */}
              {(() => {
                const parentObj = selectedParentUnitId ? unitById.get(selectedParentUnitId) : null;
                const inheritedLogo = getSystemLogo(null, modalSelectedDept, parentObj);
                const activePreview =
                  unitLogoUrl && unitLogoUrl.trim() ? unitLogoUrl.trim() : inheritedLogo;

                return (
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2.5">
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                      Logo da {getUnitOrgTypeLabel(unitModalType)} (Opcional)
                    </label>
                    <p className="text-[11px] text-slate-400">
                      Se não enviar imagem, herdará a logo superior ou a <strong>Logo Padrão</strong>.
                    </p>

                    <div className="flex items-center space-x-3 pt-1">
                      <div className="relative shrink-0">
                        <img
                          src={activePreview}
                          alt="Prévia Logo"
                          className="w-14 h-14 object-contain rounded-xl bg-slate-900 p-1 border border-amber-500/40 shadow-inner"
                        />
                      </div>
                      <div className="flex-1 space-y-1.5">
                        <label className="inline-flex items-center space-x-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs px-3 py-1.5 rounded-lg border border-slate-700 cursor-pointer transition">
                          <Upload className="w-3.5 h-3.5 text-amber-400" />
                          <span>Selecionar Imagem...</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleImageUpload(file, setUnitLogoUrl);
                            }}
                          />
                        </label>

                        {unitLogoUrl ? (
                          <button
                            type="button"
                            onClick={() => setUnitLogoUrl('')}
                            className="block text-[11px] text-red-400 hover:text-red-300 underline"
                          >
                            Remover Logo (Usar Logo Herdada / Padrão)
                          </button>
                        ) : (
                          <span className="block text-[10px] text-slate-400 italic">
                            Utilizando logo herdada / padrão
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="pt-2 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowUnitModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-5 py-2 rounded-xl"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Viatura */}
      {showViaturaModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-2">
                <Car className="w-5 h-5 text-cyan-400" />
                <h3 className="text-lg font-bold text-slate-100">
                  {editingViatura ? 'Editar Viatura' : 'Cadastrar Nova Viatura'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowViaturaModal(false)}
                className="p-1 text-slate-400 hover:text-slate-200 rounded-lg"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveViatura} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Lotação Pertencente *
                </label>
                <select
                  value={viaturaUnitId}
                  onChange={(e) => setViaturaUnitId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  required
                >
                  <option value="">Selecione...</option>
                  {visibleUnits
                    .slice()
                    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
                    .map((u) => {
                      const d = deptById.get(u.departmentId);
                      return (
                        <option key={u.id} value={u.id}>
                          {u.name} [{getUnitOrgTypeLabel(u.tipoUnidade)}]
                          {d ? ` — ${d.code || d.name}` : ''}
                        </option>
                      );
                    })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Placa da Viatura (Padrão Mercosul AAA-XAXX) *
                </label>
                <input
                  type="text"
                  value={viaturaPlaca}
                  onChange={(e) => setViaturaPlaca(formatPlacaViatura(e.target.value))}
                  maxLength={8}
                  placeholder="Ex.: ABC-1D23"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono uppercase focus:outline-none focus:border-cyan-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Descrição (Marca e Modelo) *
                </label>
                <input
                  type="text"
                  value={viaturaDescricao}
                  onChange={(e) => setViaturaDescricao(e.target.value.slice(0, 160))}
                  maxLength={160}
                  placeholder="Ex.: GM Trailblazer 4x4 Caracterizada"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Perfil *
                </label>
                <select
                  value={viaturaPerfil}
                  onChange={(e) =>
                    setViaturaPerfil(
                      e.target.value === 'Descaracterizada' ? 'Descaracterizada' : 'Caracterizada'
                    )
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  required
                >
                  <option value="Caracterizada">Caracterizada</option>
                  <option value="Descaracterizada">Descaracterizada</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Ocupação Máxima (pessoas) *
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={viaturaOcupacaoMaxima}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setViaturaOcupacaoMaxima(
                      Number.isFinite(val) ? Math.max(1, Math.min(50, val)) : 1
                    );
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  required
                />
              </div>

              <div className="pt-2 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowViaturaModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingViatura}
                  className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs px-5 py-2 rounded-xl disabled:opacity-50"
                >
                  {savingViatura
                    ? 'Salvando...'
                    : editingViatura
                      ? 'Salvar Alterações'
                      : 'Cadastrar Viatura'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Aeronave */}
      {showAeronaveModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-2">
                <Plane className="w-5 h-5 text-sky-400" />
                <h3 className="text-lg font-bold text-slate-100">
                  {editingAeronave ? 'Editar Aeronave' : 'Cadastrar Nova Aeronave'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAeronaveModal(false)}
                className="p-1 text-slate-400 hover:text-slate-200 rounded-lg"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAeronave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Lotação Pertencente
                </label>
                <div className="w-full bg-slate-950/70 border border-sky-500/30 rounded-xl px-3.5 py-2 text-sm text-sky-300 font-bold">
                  {units.find((u) => u.id === aeronaveUnitId)?.name || 'Lotação selecionada'}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Tipo da Aeronave *
                </label>
                <select
                  value={aeronaveTipo}
                  onChange={(e) => setAeronaveTipo(e.target.value as '' | TipoAeronave)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                  required
                >
                  <option value="">Selecione o tipo...</option>
                  <option value="AVIÃO">AVIÃO</option>
                  <option value="HELICÓPTERO">HELICÓPTERO</option>
                </select>
              </div>

              {aeronaveTipo && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                      Prefixo da Aeronave *
                    </label>
                    <input
                      type="text"
                      value={aeronavePrefixo}
                      onChange={(e) =>
                        setAeronavePrefixo(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9\- ]/g, '').slice(0, 24)
                        )
                      }
                      maxLength={24}
                      placeholder={
                        aeronaveTipo === 'HELICÓPTERO' ? 'Ex.: PP-EIM / PR-PCG' : 'Ex.: PT-PCG'
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono uppercase focus:outline-none focus:border-sky-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                      Descrição da Aeronave *
                    </label>
                    <input
                      type="text"
                      value={aeronaveDescricao}
                      onChange={(e) => setAeronaveDescricao(e.target.value.slice(0, 200))}
                      maxLength={200}
                      placeholder={
                        aeronaveTipo === 'HELICÓPTERO'
                          ? 'Ex.: Airbus H125 Esquilo B3e — Carcará 01'
                          : 'Ex.: Cessna 208B Grand Caravan'
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                      required
                    />
                  </div>
                </>
              )}

              <div className="pt-2 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowAeronaveModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAeronave || !aeronaveTipo}
                  className="bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs px-5 py-2 rounded-xl disabled:opacity-50"
                >
                  {savingAeronave
                    ? 'Salvando...'
                    : editingAeronave
                      ? 'Salvar Alterações'
                      : 'Cadastrar Aeronave'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Ordenar Unidades do Departamento */}
      {reorderDept && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
                  <ArrowUpDown className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-100 truncate">
                    Ordenar Unidades — {reorderDept.code || reorderDept.name}
                  </h3>
                  <p className="text-[11px] text-slate-400 truncate">
                    A ordem abaixo será aplicada em Unidades e em Relatórios por Unidade
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (savingReorder) return;
                  setReorderDept(null);
                  setReorderList([]);
                }}
                className="text-slate-400 hover:text-slate-200 p-1 rounded-lg hover:bg-slate-800 transition"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-2">
              {reorderList.length === 0 ? (
                <p className="text-xs text-slate-500 italic text-center py-6">
                  Nenhuma unidade encontrada neste departamento.
                </p>
              ) : (
                reorderList.map((u, idx) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-3 bg-slate-950/80 border border-slate-800 rounded-xl px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 text-amber-400 font-mono font-bold text-xs flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {u.sigla && (
                            <span className="text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded">
                              {u.sigla}
                            </span>
                          )}
                          <span className="text-xs font-bold text-slate-100 truncate">
                            {u.name}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400">
                          {getUnitOrgTypeLabel(u.tipoUnidade)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveReorderItem(idx, -1)}
                        disabled={idx === 0 || savingReorder}
                        title="Mover para cima"
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed text-slate-200 border border-slate-700 transition"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveReorderItem(idx, 1)}
                        disabled={idx === reorderList.length - 1 || savingReorder}
                        title="Mover para baixo"
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed text-slate-200 border border-slate-700 transition"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-800 flex items-center justify-end gap-3 bg-slate-900/90">
              <button
                type="button"
                disabled={savingReorder}
                onClick={() => {
                  setReorderDept(null);
                  setReorderList([]);
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingReorder || reorderList.length === 0}
                onClick={handleSaveReorder}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-5 py-2 rounded-xl disabled:opacity-50 transition"
              >
                {savingReorder ? 'Salvando...' : 'Salvar Ordem'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Map Picker for Unit Base Address */}
      {showUnitMapPicker && (
        <PopMapPickerModal
          title="Selecionar Localização Exata da Base / Unidade"
          initialAddress={unitEndereco}
          initialCity={unitCidade}
          initialUf={unitEstado}
          initialLat={unitLat}
          initialLng={unitLng}
          onClose={() => setShowUnitMapPicker(false)}
          onConfirm={(res) => {
            setUnitLat(res.lat);
            setUnitLng(res.lng);
            if (res.formattedAddress) setUnitEndereco(res.formattedAddress);
            if (res.cidade) setUnitCidade(res.cidade);
            if (res.uf) setUnitEstado(res.uf);
            setShowUnitMapPicker(false);
          }}
        />
      )}

      {/* Confirm Delete Modal */}
      <ConfirmDeleteModal
        isOpen={!!deleteTarget}
        title="Confirmar Exclusão"
        message={`Deseja realmente excluir ${deleteTarget?.name || 'este item'}?`}
        onConfirm={confirmExecutionDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
