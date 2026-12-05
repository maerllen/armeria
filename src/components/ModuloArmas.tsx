import React, { useState, useMemo, useEffect } from 'react';
import { User, Weapon, Caliber, VaultSpace, Department, Unit, Movement, WeaponTransfer, WeaponCustodyMovement, isUserExplosivista, WEAPON_ACCESSORY_OPTIONS, WeaponAccessoryType } from '../types';
import { formatTimestamp, formatPatrimonio, isValidPatrimonio } from '../utils/masks';
import { storage } from '../services/storage';
import { Crosshair, Plus, Edit2, Trash2, History, AlertCircle, AlertTriangle, Check, Wrench, Shield, Search, Info, Layers, X, Building, ChevronRight, Eye, Filter, ArrowRightLeft, FileText, Inbox, Clock, SlidersHorizontal, RotateCcw, Printer, CheckCircle2, ArrowUpRight, ArrowDownLeft, UserPlus } from 'lucide-react';
import { ConfirmDeleteModal } from './ModalConfirmarExclusao';
import { TransferWeaponModal } from './ModalTransferirArmas';
import { TransferReceiptModal } from './ModalReciboTransferencia';
import { TransferHistoryModal } from './ModalHistoricoTransferencias';
import { ReceiveTransferModal } from './ModalReceberTransferencia';
import { PrintArsenalModal } from './ModalImprimirArsenal';
import { ModalRegistrarTiros } from './ModalRegistrarTiros';
import { ModalManutencaoArma } from './ModalManutencaoArma';
import { ModalReceberManutencao } from './ModalReceberManutencao';
import { ModalHistoricoManutencoes } from './ModalHistoricoManutencoes';
import { ModalCadastrarArmeria } from './ModalCadastrarArmeria';
import { TopLayerAlert } from './TopLayerAlert';

interface WeaponModuleProps {
  currentUser: User;
  weapons: Weapon[];
  calibers: Caliber[];
  vaultSpaces: VaultSpace[];
  departments: Department[];
  units: Unit[];
  onStartCautela?: (weapon: Weapon) => void;
  onStartExternalCautela?: () => void;
  onRefresh: () => void;
}

export const WeaponModule: React.FC<WeaponModuleProps> = ({
  currentUser,
  weapons,
  calibers,
  vaultSpaces,
  departments,
  units,
  onStartCautela,
  onStartExternalCautela,
  onRefresh
}) => {
  const effectiveRole = currentUser.activeRole || currentUser.role;
  const isGeral = effectiveRole === 'Geral';
  const isArmeiro = effectiveRole === 'Armeiro';
  const isAdmin = effectiveRole === 'Administrador';
  const isPolicial = effectiveRole === 'Policial';
  const isDeptArmeiro = isArmeiro && currentUser.managementScope === 'department';
  const hasDeptWideScope = isGeral || isAdmin || isDeptArmeiro;

  // Navigation state: Department -> Unit -> Weapons
  const availableDepts = isGeral ? departments : departments.filter(d => d.id === currentUser.departmentId);
  const [selectedDeptId, setSelectedDeptId] = useState<string>(availableDepts[0]?.id || '');

  const availableUnits = useMemo(() => {
    if (selectedDeptId === 'ALL') {
      return isGeral ? units : units.filter(u => u.departmentId === currentUser.departmentId);
    }
    return units.filter(u => u.departmentId === selectedDeptId);
  }, [units, selectedDeptId, isGeral, currentUser.departmentId]);

  // Permission to select all units: Geral, Admin, or Armeiro with department-wide scope
  const canSelectAllUnits = hasDeptWideScope || availableUnits.length > 1;

  // Selected Unit ID: 'ALL' represents "Todas as Unidades", otherwise a specific unit ID
  const [selectedUnitId, setSelectedUnitId] = useState<string>(() => {
    return canSelectAllUnits ? 'ALL' : (availableUnits[0]?.id || '');
  });

  // Automatically select 'ALL' if permitted and empty, or first unit if restricted
  useEffect(() => {
    if (!selectedUnitId && availableUnits.length > 0) {
      setSelectedUnitId(canSelectAllUnits ? 'ALL' : availableUnits[0].id);
    }
  }, [selectedDeptId, availableUnits, selectedUnitId, canSelectAllUnits]);

  // Status Filter: All, No Cofre, Em Trânsito, Em Aula, Em Manutenção
  const [statusFilter, setStatusFilter] = useState<string>('TODOS');

  // Granular Weapon Filters: Type, Manufacturer, Model, Caliber
  const [filterType, setFilterType] = useState<string>('TODOS');
  const [filterManufacturer, setFilterManufacturer] = useState<string>('TODOS');
  const [filterModel, setFilterModel] = useState<string>('TODOS');
  const [filterCaliber, setFilterCaliber] = useState<string>('TODOS');

  // Search input
  const [searchTerm, setSearchTerm] = useState('');

  // Selected Weapon for Detail Modal
  const [selectedWeaponDetail, setSelectedWeaponDetail] = useState<Weapon | null>(null);

  // Modals state
  const [showWeaponModal, setShowWeaponModal] = useState(false);
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showTransitDetailModal, setShowTransitDetailModal] = useState(false);
  const [showPrintArsenalModal, setShowPrintArsenalModal] = useState(false);

  // Maintenance & Shots Modals
  const [showAddShotsModal, setShowAddShotsModal] = useState(false);
  const [weaponForShots, setWeaponForShots] = useState<Weapon | null>(null);
  const [showReceiveMaintenanceModal, setShowReceiveMaintenanceModal] = useState(false);
  const [weaponToReceive, setWeaponToReceive] = useState<Weapon | null>(null);
  const [showMaintenanceHistoryModal, setShowMaintenanceHistoryModal] = useState(false);
  const [maintenanceHistoryWeapon, setMaintenanceHistoryWeapon] = useState<Weapon | null>(null);
  const [showRegisterWorkshopModal, setShowRegisterWorkshopModal] = useState(false);

  // Transfer Modals state (Exclusive to Geral, Admin, and Armeiro)
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferInitialWeapon, setTransferInitialWeapon] = useState<Weapon | null>(null);
  const [showTransferHistoryModal, setShowTransferHistoryModal] = useState(false);
  const [selectedTransferForReceipt, setSelectedTransferForReceipt] = useState<WeaponTransfer | null>(null);
  const [transferToReceive, setTransferToReceive] = useState<WeaponTransfer | null>(null);

  const [selectedWeapon, setSelectedWeapon] = useState<Weapon | null>(null);
  const [weaponHistory, setWeaponHistory] = useState<Movement[]>([]);
  const [weaponCustodyHistory, setWeaponCustodyHistory] = useState<WeaponCustodyMovement[]>([]);
  const [transitMovement, setTransitMovement] = useState<Movement | null>(null);
  const [deleteTargetWeapon, setDeleteTargetWeapon] = useState<Weapon | null>(null);
  const [darEntradaTargetWeapon, setDarEntradaTargetWeapon] = useState<Weapon | null>(null);
  const [darEntradaShotsInput, setDarEntradaShotsInput] = useState('0');
  const [custodyActionLoading, setCustodyActionLoading] = useState(false);

  const canOperateWeaponCustody = isGeral || isArmeiro || isAdmin || Boolean(currentUser.canMoveWeapons);

  useEffect(() => {
    if (!selectedWeaponDetail) {
      setWeaponCustodyHistory([]);
      return;
    }
    const fresh = weapons.find(w => w.id === selectedWeaponDetail.id);
    if (fresh && (fresh.status !== selectedWeaponDetail.status || (fresh.shotCount || 0) !== (selectedWeaponDetail.shotCount || 0))) {
      setSelectedWeaponDetail(fresh);
    }
    setWeaponCustodyHistory(storage.getWeaponCustodyHistory(selectedWeaponDetail.id));
    let active = true;
    storage.fetchWeaponCustodyHistory(selectedWeaponDetail.id).then(rows => {
      if (active) setWeaponCustodyHistory(rows);
    });
    return () => { active = false; };
  }, [selectedWeaponDetail?.id, weapons]);

  // Weapon form states
  const [editingWeapon, setEditingWeapon] = useState<Weapon | null>(null);
  const [type, setType] = useState('Fuzil');
  const [serialNumber, setSerialNumber] = useState('');
  const [patrimonio, setPatrimonio] = useState('');
  const [detalhes, setDetalhes] = useState('');
  const [possuiAcessorios, setPossuiAcessorios] = useState(false);
  const [acessorios, setAcessorios] = useState<WeaponAccessoryType[]>([]);
  const [manufacturer, setManufacturer] = useState('Taurus');
  const [model, setModel] = useState('');
  const [caliber, setCaliber] = useState('');
  const [magazineQuantity, setMagazineQuantity] = useState(4);
  const [deptId, setDeptId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [vaultSpaceId, setVaultSpaceId] = useState('');

  // Maintenance form states
  const [maintDate, setMaintDate] = useState('');
  const [maintResponsible, setMaintResponsible] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [modalError, setModalError] = useState('');
  const [modalSuccess, setModalSuccess] = useState('');

  // Available Weapon Types modal states
  const [showAvailableWeaponsModal, setShowAvailableWeaponsModal] = useState(false);
  const [editingWeaponTypeId, setEditingWeaponTypeId] = useState<string | null>(null);
  const [typeNameInput, setTypeNameInput] = useState('');
  const [newModelInputs, setNewModelInputs] = useState<Record<string, string>>({});
  const [wtErrorMsg, setWtErrorMsg] = useState('');
  const [wtSuccessMsg, setWtSuccessMsg] = useState('');

  const availableWeaponTypes = storage.getAvailableWeaponTypes();

  const handleCreateOrUpdateWeaponType = async (e: React.FormEvent) => {
    e.preventDefault();
    setWtErrorMsg('');
    setWtSuccessMsg('');
    if (!typeNameInput.trim()) {
      setWtErrorMsg('Informe o nome do tipo de arma.');
      return;
    }
    try {
      if (editingWeaponTypeId) {
        const existing = availableWeaponTypes.find(wt => wt.id === editingWeaponTypeId);
        await storage.addOrUpdateAvailableWeaponType({
          id: editingWeaponTypeId,
          name: typeNameInput.trim(),
          models: existing ? existing.models : []
        });
        setWtSuccessMsg('Tipo de arma atualizado com sucesso!');
      } else {
        await storage.addOrUpdateAvailableWeaponType({
          name: typeNameInput.trim(),
          models: []
        });
        setWtSuccessMsg('Novo tipo de arma cadastrado!');
      }
      setTypeNameInput('');
      setEditingWeaponTypeId(null);
      onRefresh();
    } catch (err: any) {
      setWtErrorMsg(err.message || 'Erro ao salvar tipo de arma.');
    }
  };

  const handleAddModelToType = async (typeId: string) => {
    const modelName = (newModelInputs[typeId] || '').trim();
    if (!modelName) return;
    const wt = availableWeaponTypes.find(item => item.id === typeId);
    if (!wt) return;

    if (wt.models.includes(modelName)) {
      setWtErrorMsg(`O modelo "${modelName}" já está cadastrado para ${wt.name}.`);
      return;
    }

    try {
      setWtErrorMsg('');
      setWtSuccessMsg('');
      const updatedModels = [...wt.models, modelName];
      await storage.addOrUpdateAvailableWeaponType({
        id: wt.id,
        name: wt.name,
        models: updatedModels
      });
      setNewModelInputs(prev => ({ ...prev, [typeId]: '' }));
      setWtSuccessMsg(`Modelo "${modelName}" adicionado a ${wt.name}.`);
      onRefresh();
    } catch (err: any) {
      setWtErrorMsg(err.message || 'Erro ao adicionar modelo.');
    }
  };

  const handleRemoveModelFromType = async (typeId: string, modelName: string) => {
    const wt = availableWeaponTypes.find(item => item.id === typeId);
    if (!wt) return;
    try {
      setWtErrorMsg('');
      setWtSuccessMsg('');
      const updatedModels = wt.models.filter(m => m !== modelName);
      await storage.addOrUpdateAvailableWeaponType({
        id: wt.id,
        name: wt.name,
        models: updatedModels
      });
      setWtSuccessMsg(`Modelo "${modelName}" removido.`);
      onRefresh();
    } catch (err: any) {
      setWtErrorMsg(err.message || 'Erro ao remover modelo.');
    }
  };

  const handleDeleteWeaponType = async (typeId: string, typeName: string) => {
    if (!window.confirm(`Deseja realmente excluir o tipo de arma "${typeName}" e todos os seus modelos?`)) return;
    try {
      setWtErrorMsg('');
      setWtSuccessMsg('');
      await storage.deleteAvailableWeaponType(typeId);
      setWtSuccessMsg(`Tipo de arma "${typeName}" excluído.`);
      onRefresh();
    } catch (err: any) {
      setWtErrorMsg(err.message || 'Erro ao excluir tipo de arma.');
    }
  };

  const isExplosivista = isUserExplosivista(currentUser);
  const canAddEditWeapon = isGeral || isArmeiro || isAdmin || isExplosivista || (isPolicial && currentUser.canMoveWeapons);
  const canDeleteWeapon = isGeral || isArmeiro || isAdmin || isExplosivista;
  const canManageMaintenance = isGeral || isArmeiro || isExplosivista;
  const canTransferWeapons = isGeral || isAdmin || isArmeiro || isExplosivista;

  const weaponTransfers = canTransferWeapons 
    ? storage.getWeaponTransfers(currentUser, selectedUnitId && selectedUnitId !== 'ALL' ? selectedUnitId : undefined) 
    : [];
  const pendingTransfers = canTransferWeapons ? storage.getPendingIncomingTransfers(currentUser) : [];

  // Vault spaces for weapons: MUST BE TYPE ARMAS
  const weaponVaultSpaces = vaultSpaces.filter(v => v.type === 'ARMAS' && v.unitId === (unitId || currentUser.unitId));
  const availableUnitsForForm = hasDeptWideScope
    ? units.filter(u => u.departmentId === (deptId || currentUser.departmentId))
    : units.filter(u => u.id === currentUser.unitId);

  const handleOpenWeaponModal = (weap?: Weapon) => {
    setErrorMsg('');
    setSuccessMsg('');
    setModalError('');
    setModalSuccess('');
    if (weap) {
      setEditingWeapon(weap);
      setType(weap.type);
      setSerialNumber(weap.serialNumber);
      setPatrimonio(weap.patrimonio || '');
      setDetalhes(weap.detalhes || '');
      const existingAcessorios = Array.isArray(weap.acessorios) ? weap.acessorios : [];
      setPossuiAcessorios(Boolean(weap.possuiAcessorios || existingAcessorios.length > 0));
      setAcessorios([...existingAcessorios]);
      setManufacturer(weap.manufacturer);
      setModel(weap.model);
      const matchedUniqueName = uniqueWeaponCalibers.find(
        n => n.toLowerCase() === (weap.caliber || '').trim().toLowerCase()
      );
      setCaliber(matchedUniqueName || weap.caliber);
      setMagazineQuantity(weap.magazineQuantity);
      setDeptId(weap.departmentId);
      setUnitId(weap.unitId);
      setVaultSpaceId(weap.vaultSpaceId);
    } else {
      setEditingWeapon(null);
      setType('Fuzil');
      setSerialNumber('');
      setPatrimonio('');
      setDetalhes('');
      setPossuiAcessorios(false);
      setAcessorios([]);
      setManufacturer('Taurus');
      setModel('T4');
      setCaliber(uniqueWeaponCalibers[0] || calibers[0]?.name || '5,56x45mm');
      setMagazineQuantity(4);
      const initialDept = (selectedDeptId && selectedDeptId !== 'ALL')
        ? selectedDeptId
        : (isGeral ? (departments[0]?.id || '') : currentUser.departmentId);
      setDeptId(initialDept);
      const initialUnits = hasDeptWideScope
        ? units.filter(u => u.departmentId === initialDept)
        : units.filter(u => u.id === currentUser.unitId);
      const initialUnitId = (selectedUnitId && selectedUnitId !== 'ALL' && initialUnits.some(u => u.id === selectedUnitId))
        ? selectedUnitId
        : (currentUser.unitId && initialUnits.some(u => u.id === currentUser.unitId)
          ? currentUser.unitId
          : (initialUnits[0]?.id || ''));
      setUnitId(initialUnitId);
      const initialVaults = vaultSpaces.filter(v => v.type === 'ARMAS' && v.unitId === initialUnitId);
      setVaultSpaceId(initialVaults[0]?.id || '');
    }
    setShowWeaponModal(true);
  };

  const toggleWeaponAccessory = (acc: WeaponAccessoryType) => {
    setAcessorios(prev => (prev.includes(acc) ? prev.filter(a => a !== acc) : [...prev, acc]));
  };

  const handleSaveWeapon = async (e: React.FormEvent | React.MouseEvent, keepOpen: boolean = false) => {
    if (e) e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setModalError('');
    setModalSuccess('');

    if (!serialNumber.trim()) {
      setModalError('Informe o número de série da arma.');
      return;
    }
    if (!vaultSpaceId) {
      setModalError('Selecione um local do cofre para guardar a arma.');
      return;
    }

    const cleanPatrimonio = patrimonio.trim().toUpperCase();
    if (cleanPatrimonio && !isValidPatrimonio(cleanPatrimonio)) {
      setModalError('Patrimônio inválido: informe no máximo 12 caracteres, sendo o penúltimo caractere um traço (-) (ex.: 1234567890-1).');
      return;
    }

    const cleanDetalhes = detalhes.trim();
    if (cleanDetalhes.length > 200) {
      setModalError('O campo Detalhes deve ter no máximo 200 caracteres.');
      return;
    }

    if (possuiAcessorios && acessorios.length === 0) {
      setModalError('Selecione ao menos um acessório (Bandoleira, Reddot, LPVO, Holográfica, Supressor ou Bipé).');
      return;
    }

    const serials = serialNumber
      .split(/[\n,;]+/)
      .map(s => s.trim().toUpperCase())
      .filter(s => s.length > 0);

    if (serials.length === 0) {
      setModalError('Informe ao menos um número de série válido.');
      return;
    }

    try {
      if (editingWeapon) {
        await storage.updateWeapon(editingWeapon.id, {
          type,
          serialNumber: serials[0],
          patrimonio: cleanPatrimonio || null,
          detalhes: cleanDetalhes || null,
          possuiAcessorios,
          acessorios: possuiAcessorios ? acessorios : [],
          manufacturer: manufacturer.trim(),
          model: model.trim(),
          caliber,
          magazineQuantity,
          departmentId: deptId,
          unitId,
          vaultSpaceId
        });
        setSuccessMsg(`Arma ${serials[0]} atualizada com sucesso.`);
        setShowWeaponModal(false);
      } else {
        let addedCount = 0;
        const failedSerials: string[] = [];

        for (const s of serials) {
          try {
            await storage.addWeapon({
              type,
              serialNumber: s,
              patrimonio: cleanPatrimonio || null,
              detalhes: cleanDetalhes || null,
              possuiAcessorios,
              acessorios: possuiAcessorios ? acessorios : [],
              manufacturer: manufacturer.trim(),
              model: model.trim(),
              caliber,
              magazineQuantity,
              departmentId: deptId,
              unitId,
              vaultSpaceId
            });
            addedCount++;
          } catch (err: any) {
            failedSerials.push(`${s}: ${err.message || 'Erro'}`);
          }
        }

        if (failedSerials.length > 0) {
          if (addedCount > 0) {
            setModalError(`Cadastrada(s) ${addedCount} arma(s). Falha no(s) número(s) de série: ${failedSerials.join(' | ')}`);
          } else {
            setModalError(`Erro ao cadastrar arma(s): ${failedSerials.join(' | ')}`);
            return;
          }
        } else {
          const successText = serials.length === 1
            ? `Arma (Série: ${serials[0]}) cadastrada no acervo com sucesso.`
            : `${serials.length} armas cadastradas em lote no acervo com sucesso.`;

          if (keepOpen) {
            setModalSuccess(`✅ ${successText} Formulário mantido. Insira o próximo número de série.`);
          } else {
            setSuccessMsg(successText);
            setShowWeaponModal(false);
          }
        }

        setSerialNumber('');
        setPatrimonio('');
      }
      onRefresh();
    } catch (err: any) {
      setModalError(err.message || 'Erro ao salvar arma.');
    }
  };

  const handleDeleteWeapon = (weap: Weapon) => {
    setErrorMsg('');
    setSuccessMsg('');
    setDeleteTargetWeapon(weap);
  };

  const confirmExecuteDeleteWeapon = async () => {
    if (!deleteTargetWeapon) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await storage.deleteWeapon(deleteTargetWeapon.id);
      setSuccessMsg(`Arma ${deleteTargetWeapon.manufacturer} ${deleteTargetWeapon.model} (Série: ${deleteTargetWeapon.serialNumber}) excluída definitivamente.`);
      if (selectedWeaponDetail?.id === deleteTargetWeapon.id) {
        setSelectedWeaponDetail(null);
      }
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao excluir arma.');
    } finally {
      setDeleteTargetWeapon(null);
    }
  };

  // Open Maintenance Modal
  const handleOpenMaintenance = (weap: Weapon) => {
    setSelectedWeapon(weap);
    setShowMaintenanceModal(true);
  };

  // Open Custody History (HISTORICO_SAIDAS_ARMAS)
  const handleOpenHistory = async (weap: Weapon) => {
    setSelectedWeapon(weap);
    setWeaponHistory(storage.getWeaponMovementHistory(weap.id));
    setWeaponCustodyHistory(storage.getWeaponCustodyHistory(weap.id));
    setShowHistoryModal(true);
    const records = await storage.fetchWeaponCustodyHistory(weap.id);
    setWeaponCustodyHistory(records);
  };

  const getCustodyNamesForWeapon = (w: Weapon) => {
    const activeCaut = storage
      .getCautelasArmas()
      .find(c => c.weaponId === w.id && (c.status === 'AUTORIZADA' || c.status === 'DEVOLUCAO_PENDENTE'));
    const locNote = String((w as any).locationNote || '');
    const parsedName = locNote
      ? locNote.split('•')[0].replace(/^Acautelada com\s*/i, '').split('(MASP:')[0].trim()
      : '';
    return {
      activeCaut,
      custodyUserName: activeCaut?.requesterName || parsedName || 'Policial',
      authorizerUserName: activeCaut?.armorerName || currentUser.name
    };
  };

  const handleDarSaidaWeapon = async (w: Weapon) => {
    setErrorMsg('');
    setSuccessMsg('');
    setCustodyActionLoading(true);
    try {
      const { custodyUserName, authorizerUserName } = getCustodyNamesForWeapon(w);
      await storage.darSaidaArma(w.id, { custodyUserName, authorizerUserName });
      setSuccessMsg(`Saída registrada: ${w.type} ${w.model} (Série: ${w.serialNumber}) está agora "Com o Policial".`);
      if (selectedWeaponDetail?.id === w.id) {
        const rows = await storage.fetchWeaponCustodyHistory(w.id);
        setWeaponCustodyHistory(rows);
      }
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao dar saída na arma.');
    } finally {
      setCustodyActionLoading(false);
    }
  };

  const handleOpenDarEntradaModal = (w: Weapon) => {
    setErrorMsg('');
    setSuccessMsg('');
    setDarEntradaTargetWeapon(w);
    setDarEntradaShotsInput('0');
  };

  const handleConfirmDarEntrada = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!darEntradaTargetWeapon) return;
    setErrorMsg('');
    setSuccessMsg('');
    const shots = Math.max(0, parseInt(darEntradaShotsInput || '0', 10) || 0);
    const targetId = darEntradaTargetWeapon.id;
    setCustodyActionLoading(true);
    try {
      const res = await storage.darEntradaArma(targetId, shots);
      setSuccessMsg(
        `Entrada registrada: ${darEntradaTargetWeapon.type} ${darEntradaTargetWeapon.model} (Série: ${darEntradaTargetWeapon.serialNumber}) retornou para "Acautelada"${shots > 0 ? ` com +${shots} tiro(s) acrescentado(s) (Total: ${res.shotCount} tiros)` : ''}.`
      );
      setDarEntradaTargetWeapon(null);
      setDarEntradaShotsInput('0');
      if (selectedWeaponDetail?.id === targetId) {
        const rows = await storage.fetchWeaponCustodyHistory(targetId);
        setWeaponCustodyHistory(rows);
      }
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao dar entrada na arma.');
    } finally {
      setCustodyActionLoading(false);
    }
  };

  // View Transit Details
  const handleOpenTransitDetail = (weap: Weapon) => {
    if (weap.status !== 'Em Trânsito' || !weap.currentMovementId) return;

    const allMovs = storage.getMovements({ role: 'Geral' } as User);
    const mov = allMovs.find(m => m.id === weap.currentMovementId);
    if (mov) {
      setTransitMovement(mov);
      setSelectedWeapon(weap);
      setShowTransitDetailModal(true);
    }
  };

  // Weapons in the selected department / unit before attribute filtering (for dynamic option generation & counters)
  const baseWeaponsForOptions = useMemo(() => {
    return weapons.filter(w => {
      if (selectedUnitId && selectedUnitId !== 'ALL' && w.unitId !== selectedUnitId) return false;
      if ((!selectedUnitId || selectedUnitId === 'ALL') && selectedDeptId && selectedDeptId !== 'ALL' && w.departmentId !== selectedDeptId) return false;
      return true;
    });
  }, [weapons, selectedUnitId, selectedDeptId]);

  // Options for Tipo
  const availableTypes = useMemo(() => {
    const set = new Set<string>();
    availableWeaponTypes.forEach(t => { if (t.name) set.add(t.name.trim()); });
    baseWeaponsForOptions.forEach(w => { if (w.type) set.add(w.type.trim()); });
    if (set.size === 0) {
      weapons.forEach(w => { if (w.type) set.add(w.type.trim()); });
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [availableWeaponTypes, baseWeaponsForOptions, weapons]);

  // Options for Fabricante
  const availableManufacturers = useMemo(() => {
    const set = new Set<string>();
    baseWeaponsForOptions.forEach(w => { if (w.manufacturer) set.add(w.manufacturer.trim()); });
    if (set.size === 0) {
      weapons.forEach(w => { if (w.manufacturer) set.add(w.manufacturer.trim()); });
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [baseWeaponsForOptions, weapons]);

  // Options for Modelo (optionally refined by current type / manufacturer if selected)
  const availableModels = useMemo(() => {
    const set = new Set<string>();
    baseWeaponsForOptions.forEach(w => {
      if (filterType !== 'TODOS' && filterType && (w.type || '').toLowerCase() !== filterType.toLowerCase()) return;
      if (filterManufacturer !== 'TODOS' && filterManufacturer && (w.manufacturer || '').toLowerCase() !== filterManufacturer.toLowerCase()) return;
      if (w.model) set.add(w.model.trim());
    });
    if (filterType !== 'TODOS' && filterType) {
      const awt = availableWeaponTypes.find(t => t.name.toLowerCase() === filterType.toLowerCase());
      awt?.models?.forEach(m => { if (m) set.add(m.trim()); });
    }
    // Fallback if none matched
    if (set.size === 0) {
      baseWeaponsForOptions.forEach(w => { if (w.model) set.add(w.model.trim()); });
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [baseWeaponsForOptions, filterType, filterManufacturer, availableWeaponTypes]);

  // Unique caliber names registered in the system (no duplicates)
  const uniqueWeaponCalibers = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    calibers.forEach(c => {
      const name = (c.name || '').trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        list.push(name);
      }
    });
    return list.sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [calibers]);

  // Options for Calibre filter (unique caliber names)
  const availableCalibers = useMemo(() => {
    const list: Array<{ value: string; label: string; caliberName: string }> = [];
    const seenNames = new Set<string>();
    calibers.forEach(c => {
      if (!c.name) return;
      const cleanName = c.name.trim();
      if (!seenNames.has(cleanName.toLowerCase())) {
        seenNames.add(cleanName.toLowerCase());
        list.push({
          value: cleanName,
          label: cleanName,
          caliberName: cleanName
        });
      }
    });
    baseWeaponsForOptions.forEach(w => {
      const wCal = (w.caliber || '').trim();
      if (wCal && !seenNames.has(wCal.toLowerCase())) {
        seenNames.add(wCal.toLowerCase());
        list.push({ value: wCal, label: wCal, caliberName: wCal });
      }
    });
    return list.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  }, [calibers, baseWeaponsForOptions]);

  const hasActiveAttributeFilters =
    filterType !== 'TODOS' ||
    filterManufacturer !== 'TODOS' ||
    filterModel !== 'TODOS' ||
    filterCaliber !== 'TODOS';

  const clearAllFilters = () => {
    setFilterType('TODOS');
    setFilterManufacturer('TODOS');
    setFilterModel('TODOS');
    setFilterCaliber('TODOS');
    setStatusFilter('TODOS');
    setSearchTerm('');
  };

  // Filtered Weapons logic based on Department, Unit, Status, Type, Manufacturer, Model, Caliber, and Search query
  const unitWeapons = weapons.filter(w => {
    // Must belong to selected unit (if a specific unit is selected)
    if (selectedUnitId && selectedUnitId !== 'ALL' && w.unitId !== selectedUnitId) return false;
    // If all units, filter by selected department (if not ALL departments)
    if ((!selectedUnitId || selectedUnitId === 'ALL') && selectedDeptId && selectedDeptId !== 'ALL' && w.departmentId !== selectedDeptId) return false;

    // Status filter
    if (statusFilter !== 'TODOS') {
      if (statusFilter === 'NO_COFRE' && w.status !== 'No Cofre') return false;
      if (statusFilter === 'ACAUTELADA' && w.status !== 'Acautelada') return false;
      if (statusFilter === 'COM_O_POLICIAL' && w.status !== 'Com o Policial') return false;
      if (statusFilter === 'EM_MOVIMENTO' && w.status !== 'Em Trânsito' && w.status !== 'Em Transito') return false;
      if (statusFilter === 'EM_AULA' && w.status !== 'Em Aula' && w.status !== 'Em Sala de Aula') return false;
      if (statusFilter === 'EM_MANUTENCAO' && w.status !== 'Em Manutenção' && w.status !== 'Manutenção') return false;
      if (statusFilter === 'PENDENTE_RECIBO' && w.status !== 'Pendente de Recibo' && w.status !== 'Pendente Recibo') return false;
    }

    // Type Filter
    if (filterType !== 'TODOS' && filterType.trim()) {
      if ((w.type || '').trim().toLowerCase() !== filterType.trim().toLowerCase()) return false;
    }

    // Manufacturer Filter
    if (filterManufacturer !== 'TODOS' && filterManufacturer.trim()) {
      if ((w.manufacturer || '').trim().toLowerCase() !== filterManufacturer.trim().toLowerCase()) return false;
    }

    // Model Filter
    if (filterModel !== 'TODOS' && filterModel.trim()) {
      if ((w.model || '').trim().toLowerCase() !== filterModel.trim().toLowerCase()) return false;
    }

    // Caliber Filter
    if (filterCaliber !== 'TODOS' && filterCaliber.trim()) {
      const selectedOpt = availableCalibers.find(opt => opt.value === filterCaliber);
      const targetCalName = (selectedOpt?.caliberName || filterCaliber).trim().toLowerCase();
      if ((w.caliber || '').trim().toLowerCase() !== targetCalName) return false;
    }

    // Search term matching (Modelo, Fabricante, Número de série, Calibre, Tipo, Unidade, Cofre)
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase().trim();
      const unitObj = units.find(u => u.id === w.unitId);
      const vaultObj = vaultSpaces.find(v => v.id === w.vaultSpaceId);

      const matchesModel = (w.model || '').toLowerCase().includes(term);
      const matchesManufacturer = (w.manufacturer || '').toLowerCase().includes(term);
      const matchesSerial = (w.serialNumber || '').toLowerCase().includes(term);
      const matchesPatrimonio = (w.patrimonio || '').toLowerCase().includes(term);
      const matchesDetalhes = (w.detalhes || '').toLowerCase().includes(term);
      const matchesAcessorios = (w.acessorios || []).some(a => a.toLowerCase().includes(term));
      const matchesCaliber = (w.caliber || '').toLowerCase().includes(term);
      const matchesType = (w.type || '').toLowerCase().includes(term);
      const matchesUnit = unitObj ? unitObj.name.toLowerCase().includes(term) : false;
      const matchesVault = vaultObj ? vaultObj.code.toLowerCase().includes(term) : false;

      return (
        matchesModel ||
        matchesManufacturer ||
        matchesSerial ||
        matchesPatrimonio ||
        matchesDetalhes ||
        matchesAcessorios ||
        matchesCaliber ||
        matchesType ||
        matchesUnit ||
        matchesVault
      );
    }

    return true;
  });

  const selectedDepartmentObj = selectedDeptId === 'ALL' ? null : departments.find(d => d.id === selectedDeptId);
  const selectedUnitObj = selectedUnitId === 'ALL' || !selectedUnitId ? null : units.find(u => u.id === selectedUnitId);

  return (
    <div className="space-y-6">
      
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-xl">
            <Crosshair className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-100">Catálogo e Acervo de Armas</h1>
            <p className="text-xs text-slate-400">
              Escolha o Departamento e a Unidade para visualizar e detalhar as armas do acervo
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isGeral && (
            <button
              onClick={() => {
                setWtErrorMsg('');
                setWtSuccessMsg('');
                setShowAvailableWeaponsModal(true);
              }}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
            >
              <Layers className="w-4 h-4 text-amber-400" />
              <span>Armas Disponíveis (Tipos e Modelos)</span>
            </button>
          )}

          {(isArmeiro || isAdmin || isGeral) && onStartExternalCautela && (
            <button
              id="open-external-cautela-btn"
              onClick={onStartExternalCautela}
              className="bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold text-xs px-4 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
              title="Abrir guia de cautela de arma para pessoa fora do sistema"
            >
              <UserPlus className="w-4 h-4" />
              <span>Cautela Externa</span>
            </button>
          )}

          {canTransferWeapons && (
            <>
              <button
                id="open-transfer-history-btn"
                onClick={() => setShowTransferHistoryModal(true)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
              >
                <FileText className="w-4 h-4 text-amber-400" />
                <span>Histórico Transferências</span>
                {weaponTransfers.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold">
                    {weaponTransfers.length}
                  </span>
                )}
              </button>

              <button
                id="open-transfer-weapons-btn"
                onClick={() => {
                  setTransferInitialWeapon(null);
                  setShowTransferModal(true);
                }}
                className="bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
              >
                <ArrowRightLeft className="w-4 h-4" />
                <span>Transferir Armas entre Unidades</span>
              </button>
            </>
          )}

          {/* Print Arsenal Button */}
          <button
            id="open-print-arsenal-btn"
            onClick={() => setShowPrintArsenalModal(true)}
            className="bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
            title="Imprimir relatório e inventário das armas disponíveis na unidade"
          >
            <Printer className="w-4 h-4 text-amber-400" />
            <span>Imprimir Arsenal</span>
          </button>

          {/* Histórico Geral de Manutenções */}
          <button
            id="open-general-maintenance-btn"
            onClick={() => {
              setMaintenanceHistoryWeapon(null);
              setShowMaintenanceHistoryModal(true);
            }}
            className="bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
            title="Visualizar histórico geral de todas as manutenções de armas"
          >
            <Wrench className="w-4 h-4 text-amber-400" />
            <span>Histórico de Manutenções</span>
          </button>

          {/* Atalho Exclusivo: Perfil "Geral" para Cadastrar Armeria */}
          {isGeral && (
            <button
              id="open-register-workshop-btn"
              onClick={() => setShowRegisterWorkshopModal(true)}
              className="bg-purple-950/80 hover:bg-purple-900 text-purple-200 border border-purple-800/80 hover:border-purple-600 font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
              title="Atalho exclusivo para perfil Geral: Cadastrar e gerenciar armerias e oficinas externas"
            >
              <Building className="w-4 h-4 text-purple-400" />
              <span>Cadastrar Armeria</span>
            </button>
          )}

          {canAddEditWeapon && (
            <button
              onClick={() => handleOpenWeaponModal()}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Cadastrar Nova Arma</span>
            </button>
          )}
        </div>
      </div>

      <TopLayerAlert type="success" message={successMsg} onClose={() => setSuccessMsg('')} />
      <TopLayerAlert type="error" message={errorMsg} onClose={() => setErrorMsg('')} />

      {/* Pending Incoming Transfers Alert Banner */}
      {pendingTransfers.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-500/20 pb-3">
            <div className="flex items-center space-x-2.5">
              <div className="p-2 bg-amber-500 text-slate-950 rounded-xl font-bold">
                <Inbox className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-amber-300">
                  {isGeral
                    ? `${pendingTransfers.length} Transferência(s) Pendente(s) de Recebimento no Sistema`
                    : `${pendingTransfers.length} Transferência(s) com Destino à sua Unidade Pendente(s) de Recebimento`}
                </h3>
                <p className="text-xs text-amber-200/80">
                  O armamento foi despachado e aguarda confirmação de entrada no cofre para liberação do recibo de recebimento.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {pendingTransfers.map((ptrf) => (
              <div
                key={ptrf.id}
                className="bg-slate-900/90 border border-amber-500/30 rounded-xl p-3.5 flex flex-col justify-between space-y-2.5 shadow-sm"
              >
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-amber-400 text-xs">
                      {ptrf.protocolNumber || ptrf.id}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {formatTimestamp(ptrf.transferDate || ptrf.createdAt)}
                    </span>
                  </div>

                  <div className="text-slate-300 text-xs">
                    <span className="text-slate-400 font-semibold">Origem:</span> {ptrf.originUnitName} ({ptrf.originDepartmentName})
                  </div>

                  <div className="text-slate-300 text-xs">
                    <span className="text-slate-400 font-semibold">Destino:</span> {ptrf.destinationUnitName}
                  </div>

                  <div className="text-slate-400 text-[11px]">
                    Transportador: <strong className="text-slate-200">{ptrf.receiverOrTransporterName}</strong> (MASP: {ptrf.receiverOrTransporterMasp})
                  </div>

                  <div className="text-[11px] text-amber-400/90 font-mono">
                    {ptrf.totalWeapons || ptrf.weapons?.length || 1} arma(s): {(ptrf.weapons || []).map(w => w.serialNumber).join(', ')}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setTransferToReceive(ptrf)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition shadow-md shadow-emerald-950/40"
                  >
                    <Inbox className="w-3.5 h-3.5" />
                    <span>Receber no Cofre</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* STEP 1: Department Selection Grid / Selector */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex items-center space-x-2 text-amber-400 font-bold text-xs">
          <Building className="w-4 h-4" />
          <span>1. Selecione o Departamento</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
          {isGeral && (
            <button
              onClick={() => {
                setSelectedDeptId('ALL');
                setSelectedUnitId('ALL');
              }}
              className={`p-3 rounded-xl border text-left transition flex flex-col justify-between space-y-1 ${
                selectedDeptId === 'ALL'
                  ? 'bg-amber-500/10 border-amber-500/50 text-slate-100 ring-1 ring-amber-500/30'
                  : 'bg-slate-950/80 border-slate-800 hover:border-slate-700 text-slate-300'
              }`}
            >
              <div>
                <span className="text-[10px] font-mono font-bold text-amber-400 block uppercase">ESTADO</span>
                <span className="text-xs font-bold block truncate" title="Todos os Departamentos da Polícia Civil">Todos os Departamentos</span>
              </div>
              <span className="text-[10px] text-slate-400 font-mono block">
                {weapons.length} arma(s)
              </span>
            </button>
          )}

          {availableDepts.map((d) => {
            const isSelected = d.id === selectedDeptId;
            const deptWeaponCount = weapons.filter(w => w.departmentId === d.id).length;

            return (
              <button
                key={d.id}
                onClick={() => {
                  setSelectedDeptId(d.id);
                  const firstUnit = units.find(u => u.departmentId === d.id);
                  setSelectedUnitId(canSelectAllUnits ? 'ALL' : (firstUnit ? firstUnit.id : ''));
                }}
                className={`p-3 rounded-xl border text-left transition flex flex-col justify-between space-y-1 ${
                  isSelected
                    ? 'bg-amber-500/10 border-amber-500/50 text-slate-100 ring-1 ring-amber-500/30'
                    : 'bg-slate-950/80 border-slate-800 hover:border-slate-700 text-slate-300'
                }`}
              >
                <div>
                  <span className="text-[10px] font-mono font-bold text-amber-400 block uppercase">{d.code}</span>
                  <span className="text-xs font-bold block truncate" title={d.name}>{d.name}</span>
                </div>
                <span className="text-[10px] text-slate-400 font-mono block">
                  {deptWeaponCount} arma(s)
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* STEP 2: Unit Selection for Selected Department */}
      {selectedDeptId && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2 text-amber-400 font-bold text-xs">
              <ChevronRight className="w-4 h-4" />
              <span>2. Selecione a Unidade em <strong className="text-slate-100">{selectedDeptId === 'ALL' ? 'Todos os Departamentos' : (selectedDepartmentObj?.name || 'Departamento')}</strong></span>
            </div>
            <span className="text-xs text-slate-400 font-mono">
              {availableUnits.length} unidade(s) encontrada(s)
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {canSelectAllUnits && (
              <button
                id="select-all-units-btn"
                onClick={() => setSelectedUnitId('ALL')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 border ${
                  selectedUnitId === 'ALL' || selectedUnitId === ''
                    ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                <Building className="w-3.5 h-3.5" />
                <span>Todas as Unidades</span>
                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                  selectedUnitId === 'ALL' || selectedUnitId === '' ? 'bg-slate-950/30 text-slate-950 font-black' : 'bg-slate-900 text-amber-400 border border-slate-800'
                }`}>
                  {weapons.filter(w => selectedDeptId === 'ALL' || !selectedDeptId ? true : w.departmentId === selectedDeptId).length}
                </span>
              </button>
            )}

            {availableUnits.map((u) => {
              const isSelected = u.id === selectedUnitId;
              const unitWeaponCount = weapons.filter(w => w.unitId === u.id).length;

              return (
                <button
                  key={u.id}
                  onClick={() => setSelectedUnitId(u.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 border ${
                    isSelected
                      ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <span>{u.name}</span>
                  <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    isSelected ? 'bg-slate-950/30 text-slate-950 font-black' : 'bg-slate-900 text-amber-400 border border-slate-800'
                  }`}>
                    {unitWeaponCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* STEP 3: Weapon List & Filters for Selected Unit / Department */}
      {selectedDeptId ? (
        <div className="space-y-4">
          
          {/* Status Quick Filters, Granular Filters & Search Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3.5">
            
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              
              {/* Status Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mr-1 flex items-center space-x-1">
                  <Filter className="w-3.5 h-3.5 text-amber-400" />
                  <span>Status:</span>
                </span>

                <button
                  onClick={() => setStatusFilter('TODOS')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    statusFilter === 'TODOS'
                      ? 'bg-slate-100 text-slate-950'
                      : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-700'
                  }`}
                >
                  Todos
                </button>

                <button
                  onClick={() => setStatusFilter('NO_COFRE')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    statusFilter === 'NO_COFRE'
                      ? 'bg-emerald-950 text-emerald-400 border border-emerald-600'
                      : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-700'
                  }`}
                >
                  No Cofre
                </button>

                <button
                  onClick={() => setStatusFilter('ACAUTELADA')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    statusFilter === 'ACAUTELADA'
                      ? 'bg-purple-950 text-purple-300 border border-purple-600'
                      : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-700'
                  }`}
                >
                  Acautelada
                </button>

                <button
                  onClick={() => setStatusFilter('COM_O_POLICIAL')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    statusFilter === 'COM_O_POLICIAL'
                      ? 'bg-sky-950 text-sky-300 border border-sky-600'
                      : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-700'
                  }`}
                >
                  Com o Policial
                </button>

                <button
                  onClick={() => setStatusFilter('EM_MOVIMENTO')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    statusFilter === 'EM_MOVIMENTO'
                      ? 'bg-amber-950 text-amber-400 border border-amber-600'
                      : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-700'
                  }`}
                >
                  Em Trânsito / Movimento
                </button>

                <button
                  onClick={() => setStatusFilter('PENDENTE_RECIBO')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1 ${
                    statusFilter === 'PENDENTE_RECIBO'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  <span>Pendente de Recibo</span>
                </button>

                <button
                  onClick={() => setStatusFilter('EM_AULA')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    statusFilter === 'EM_AULA'
                      ? 'bg-blue-950 text-blue-400 border border-blue-600'
                      : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-700'
                  }`}
                >
                  Em Aula
                </button>

                <button
                  onClick={() => setStatusFilter('EM_MANUTENCAO')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    statusFilter === 'EM_MANUTENCAO'
                      ? 'bg-purple-950 text-purple-300 border border-purple-600'
                      : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-700'
                  }`}
                >
                  Em Manutenção
                </button>
              </div>

              {/* Counter & Print Arsenal Action */}
              <div className="flex items-center space-x-3">
                <button
                  type="button"
                  onClick={() => setShowPrintArsenalModal(true)}
                  className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-amber-200 border border-amber-500/40 text-xs font-bold px-3 py-1.5 rounded-xl transition flex items-center space-x-1.5 shadow-sm"
                  title="Abrir painel para filtrar, selecionar e imprimir armas disponíveis na unidade"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir Armas ({unitWeapons.length})</span>
                </button>

                <span className="text-xs text-slate-400 font-medium">
                  Exibindo <strong className="text-amber-400 font-mono">{unitWeapons.length}</strong> arma(s)
                </span>
              </div>

            </div>

            {/* Search Input matching (Modelo, Fabricante, Numero de serie, Calibre, Tipo, Unidade e Cofre) */}
            <div className="relative w-full">
              <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-500" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por Modelo, Fabricante, Nº de Série, Calibre, Tipo, Unidade ou Cofre..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* Granular Filters: Tipo, Fabricante, Modelo, Calibre */}
            <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider flex items-center space-x-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
                  <span>Filtros do Acervo (Tipo, Fabricante, Modelo, Calibre):</span>
                </span>

                {(hasActiveAttributeFilters || statusFilter !== 'TODOS' || searchTerm) && (
                  <button
                    onClick={clearAllFilters}
                    className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold flex items-center space-x-1 transition hover:underline"
                    title="Limpar todos os filtros aplicados"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Limpar Filtros</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {/* 1. Tipo */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    Tipo de Arma:
                  </label>
                  <select
                    value={filterType}
                    onChange={(e) => {
                      setFilterType(e.target.value);
                      setFilterModel('TODOS');
                    }}
                    className={`w-full text-xs rounded-xl px-3 py-2 border transition focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                      filterType !== 'TODOS'
                        ? 'bg-amber-500/10 border-amber-500/60 text-amber-300 font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-200'
                    }`}
                  >
                    <option value="TODOS" className="bg-slate-900 text-slate-200">
                      Todos os Tipos ({baseWeaponsForOptions.length})
                    </option>
                    {availableTypes.map((t) => {
                      const count = baseWeaponsForOptions.filter(w => (w.type || '').toLowerCase() === t.toLowerCase()).length;
                      return (
                        <option key={t} value={t} className="bg-slate-900 text-slate-200">
                          {t} {count > 0 ? `(${count})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* 2. Fabricante */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    Fabricante:
                  </label>
                  <select
                    value={filterManufacturer}
                    onChange={(e) => {
                      setFilterManufacturer(e.target.value);
                      setFilterModel('TODOS');
                    }}
                    className={`w-full text-xs rounded-xl px-3 py-2 border transition focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                      filterManufacturer !== 'TODOS'
                        ? 'bg-amber-500/10 border-amber-500/60 text-amber-300 font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-200'
                    }`}
                  >
                    <option value="TODOS" className="bg-slate-900 text-slate-200">
                      Todos os Fabricantes
                    </option>
                    {availableManufacturers.map((m) => {
                      const count = baseWeaponsForOptions.filter(w => (w.manufacturer || '').toLowerCase() === m.toLowerCase()).length;
                      return (
                        <option key={m} value={m} className="bg-slate-900 text-slate-200">
                          {m} {count > 0 ? `(${count})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* 3. Modelo */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    Modelo:
                  </label>
                  <select
                    value={filterModel}
                    onChange={(e) => setFilterModel(e.target.value)}
                    className={`w-full text-xs rounded-xl px-3 py-2 border transition focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                      filterModel !== 'TODOS'
                        ? 'bg-amber-500/10 border-amber-500/60 text-amber-300 font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-200'
                    }`}
                  >
                    <option value="TODOS" className="bg-slate-900 text-slate-200">
                      Todos os Modelos
                    </option>
                    {availableModels.map((m) => {
                      const count = baseWeaponsForOptions.filter(w => (w.model || '').toLowerCase() === m.toLowerCase()).length;
                      return (
                        <option key={m} value={m} className="bg-slate-900 text-slate-200">
                          {m} {count > 0 ? `(${count})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* 4. Calibre */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    Calibre:
                  </label>
                  <select
                    value={filterCaliber}
                    onChange={(e) => setFilterCaliber(e.target.value)}
                    className={`w-full text-xs rounded-xl px-3 py-2 border transition focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                      filterCaliber !== 'TODOS'
                        ? 'bg-amber-500/10 border-amber-500/60 text-amber-300 font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-200'
                    }`}
                  >
                    <option value="TODOS" className="bg-slate-900 text-slate-200">
                      Todos os Calibres
                    </option>
                    {availableCalibers.map((c) => {
                      const count = baseWeaponsForOptions.filter(w => (w.caliber || '').trim().toLowerCase() === c.caliberName.toLowerCase()).length;
                      return (
                        <option key={c.value} value={c.value} className="bg-slate-900 text-slate-200">
                          {c.label} {count > 0 ? `(${count})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {/* Active Filter Badges */}
              {hasActiveAttributeFilters && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
                  <span className="text-[10px] text-slate-400 font-semibold">Filtros ativos:</span>
                  {filterType !== 'TODOS' && (
                    <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 border border-amber-500/40 text-amber-300">
                      <span>Tipo: {filterType}</span>
                      <button onClick={() => setFilterType('TODOS')} className="hover:text-amber-100 ml-1">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                  {filterManufacturer !== 'TODOS' && (
                    <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 border border-amber-500/40 text-amber-300">
                      <span>Fabricante: {filterManufacturer}</span>
                      <button onClick={() => setFilterManufacturer('TODOS')} className="hover:text-amber-100 ml-1">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                  {filterModel !== 'TODOS' && (
                    <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 border border-amber-500/40 text-amber-300">
                      <span>Modelo: {filterModel}</span>
                      <button onClick={() => setFilterModel('TODOS')} className="hover:text-amber-100 ml-1">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                  {filterCaliber !== 'TODOS' && (
                    <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 border border-amber-500/40 text-amber-300">
                      <span>Calibre: {availableCalibers.find(c => c.value === filterCaliber)?.label || filterCaliber}</span>
                      <button onClick={() => setFilterCaliber('TODOS')} className="hover:text-amber-100 ml-1">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                </div>
              )}
            </div>

          </div>

          {/* Weapons Cards List */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {unitWeapons.length === 0 ? (
              <div className="col-span-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-slate-500 text-xs italic">
                Nenhuma arma encontrada {selectedUnitObj ? `na unidade ${selectedUnitObj.name}` : (selectedDeptId === 'ALL' ? 'no acervo geral de armas' : `no departamento ${selectedDepartmentObj?.name || ''}`)} para os critérios selecionados.
              </div>
            ) : (
              unitWeapons.map((w) => {
                const vault = vaultSpaces.find(v => v.id === w.vaultSpaceId);
                const weaponUnit = units.find(u => u.id === w.unitId);
                const activeCautela = storage.getCautelasArmas().find(c => c.weaponId === w.id && c.status === 'AUTORIZADA');
                const lastVaultCode = vaultSpaces.find(v => v.id === (w.previousVaultSpaceId || activeCautela?.vaultSpaceId))?.code || (vault ? vault.code : 'Cofre Padrão');
                const officerName = activeCautela ? activeCautela.requesterName : (((w as any).locationNote ? (w as any).locationNote.split('•')[0].replace('Acautelada com ', '').split('(MASP:')[0].trim() : 'Policial'));
                const officerMasp = activeCautela ? activeCautela.requesterMasp : (((w as any).locationNote && (w as any).locationNote.includes('MASP:')) ? (w as any).locationNote.split('MASP:')[1].split(')')[0].trim() : '');
                const officerDisplay = officerMasp ? `${officerName} (MASP: ${officerMasp})` : officerName;

                const isEmAulaWeapon = w.status === 'Em Aula' || (w.status as string) === 'Em Sala de Aula';
                const emAulaBox = isEmAulaWeapon
                  ? storage
                      .getGestaoCursosCaixas()
                      .find(b => b.status === 'Em Aula' && (b.itens || []).some(it => it.tipoItem === 'ARMA' && it.armaId === w.id))
                  : undefined;
                const locNoteStr = String(w.locationNote || '');
                const emAulaTurma =
                  emAulaBox?.turmaAtual ||
                  (locNoteStr.match(/Turma:\s*([^|]+)/i)?.[1]?.trim() || 'Em Instrução');
                const emAulaProfessores =
                  emAulaBox?.professoresAtuais ||
                  (locNoteStr.match(/Professores?:\s*([^|]+)/i)?.[1]?.trim() || 'Equipe MEAF');

                const isCustodyActive = w.status === 'Acautelada' || w.status === 'Com o Policial';
                const canDarSaida = canOperateWeaponCustody && (w.status === 'Acautelada' || (Boolean(activeCautela) && w.status !== 'Com o Policial' && w.status !== 'Manutenção' && w.status !== 'Em Manutenção'));
                const canDarEntrada = canOperateWeaponCustody && w.status === 'Com o Policial';

                return (
                  <div
                    key={w.id}
                    onClick={() => setSelectedWeaponDetail(w)}
                    className="bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-4 space-y-3 cursor-pointer transition shadow-sm flex flex-col justify-between group"
                  >
                    <div>
                      {/* Status Badge */}
                      <div className="flex items-center justify-between mb-2">
                        {isEmAulaWeapon ? (
                          <div className="relative group/emaula inline-block" onClick={e => e.stopPropagation()}>
                            <span
                              className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-md border bg-sky-950 text-sky-300 border-sky-600/70 cursor-help"
                              title={`Turma: ${emAulaTurma} | Professores: ${emAulaProfessores}`}
                            >
                              Em Aula
                            </span>
                            <div className="pointer-events-none opacity-0 group-hover/emaula:opacity-100 transition-opacity duration-150 absolute left-0 top-full mt-1.5 z-40 w-64 rounded-xl bg-slate-950 border border-sky-500/50 p-2.5 shadow-2xl text-left">
                              <div className="text-[10px] font-mono uppercase text-sky-400 font-bold mb-1">
                                Armamento Em Aula
                              </div>
                              <div className="text-[11px] text-slate-200">
                                <span className="text-slate-400">Turma:</span>{' '}
                                <strong className="text-amber-300">{emAulaTurma}</strong>
                              </div>
                              <div className="text-[11px] text-slate-200 mt-0.5">
                                <span className="text-slate-400">Professores:</span>{' '}
                                <strong className="text-slate-100">{emAulaProfessores}</strong>
                              </div>
                              {emAulaBox?.nome && (
                                <div className="text-[10px] text-slate-400 mt-1 font-mono">
                                  Caixa: {emAulaBox.nome}
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (() => {
                          const activePaneCard =
                            w.status === 'Manutenção' || w.status === 'Em Manutenção'
                              ? storage.getGestaoCursosPanes().find(p => p.armaId === w.id && p.statusPane !== 'MANUTENCAO_CONCLUIDA')
                              : null;
                          return (
                            <span className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-md border ${
                              w.status === 'No Cofre'
                                ? 'bg-emerald-950 text-emerald-400 border-emerald-800'
                                : w.status === 'Cautela Pendente'
                                ? 'bg-amber-950 text-amber-300 border-amber-800 animate-pulse'
                                : w.status === 'Com o Policial'
                                ? 'bg-sky-950 text-sky-300 border-sky-700 max-w-[280px] truncate'
                                : w.status === 'Acautelada'
                                ? 'bg-purple-950 text-purple-300 border-purple-800 max-w-[280px] truncate'
                                : w.status === 'Em Trânsito'
                                ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                                : w.status === 'Pendente de Recibo'
                                ? 'bg-amber-500/30 text-amber-300 border-amber-500/50'
                                : activePaneCard
                                ? 'bg-red-500/20 text-red-300 border-red-500/45'
                                : w.status === 'Manutenção' || w.status === 'Em Manutenção'
                                ? 'bg-amber-500/25 text-amber-300 border-amber-500/50'
                                : 'bg-purple-950 text-purple-300 border-purple-800'
                            }`} title={activePaneCard ? `Pane em aula: ${activePaneCard.defeitoTipo}` : isCustodyActive ? `${w.status} — ${officerDisplay}` : w.status}>
                              {activePaneCard
                                ? 'Manutenção (Pane)'
                                : isCustodyActive
                                ? `${w.status} — ${officerDisplay}`
                                : w.status}
                            </span>
                          );
                        })()}

                        <div className="flex items-center space-x-1">
                          {(w.shotCount || 0) > 0 && (
                            <span className="text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded font-mono font-bold" title="Quantidade de tiros efetuados">
                              {w.shotCount} tiros
                            </span>
                          )}
                          <span className="text-[10px] bg-slate-950 text-slate-400 px-2 py-0.5 rounded border border-slate-800 font-mono">
                            {w.type}
                          </span>
                        </div>
                      </div>

                      {/* Main Weapon Title */}
                      <h3 className="text-sm font-bold text-slate-100 group-hover:text-amber-400 transition">
                        {w.manufacturer} {w.model}
                      </h3>

                      <p className="text-xs font-mono font-bold text-amber-400 mt-0.5">
                        Série: {w.serialNumber}
                        {w.patrimonio ? <span className="text-slate-300 font-normal"> • Pat.: {w.patrimonio}</span> : null}
                      </p>

                      {w.possuiAcessorios && (w.acessorios || []).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {(w.acessorios || []).map((acc) => (
                            <span
                              key={acc}
                              className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300"
                            >
                              {acc}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="text-[11px] text-slate-400 mt-2 space-y-0.5 font-mono">
                        {(selectedUnitId === 'ALL' || !selectedUnitId) && (
                          <p className="text-slate-300 font-semibold truncate flex items-center space-x-1">
                            <Building className="w-3 text-amber-400 shrink-0" />
                            <span>{weaponUnit?.name || 'Unidade'}</span>
                          </p>
                        )}
                        <p>Calibre: <strong className="text-slate-200">{w.caliber}</strong></p>
                        {isCustodyActive ? (
                          <div className="mt-2 pt-1.5 border-t border-purple-900/40 text-[11px] font-sans">
                            <p className={`${w.status === 'Com o Policial' ? 'text-sky-300' : 'text-purple-300'} font-semibold flex items-center space-x-1`}>
                              <Shield className={`w-3.5 h-3.5 ${w.status === 'Com o Policial' ? 'text-sky-400' : 'text-purple-400'} shrink-0`} />
                              <span>{w.status === 'Com o Policial' ? 'Com o Policial:' : 'Acautelada com:'} <strong className="text-slate-100">{officerName}</strong> {officerMasp ? <span className="font-mono font-bold">(MASP: {officerMasp})</span> : null}</span>
                            </p>
                            <p className="text-[10px] text-purple-300/80 font-mono mt-0.5">
                              {officerMasp ? `MASP: ${officerMasp} • ` : ''}Último cofre: <strong className="text-purple-200">{lastVaultCode}</strong>
                            </p>
                          </div>
                        ) : (
                          <p>
                            Cofre: <strong className="text-slate-200">
                              {w.status === 'Manutenção' || w.status === 'Em Manutenção'
                                ? 'Em Manutenção'
                                : vault ? vault.code : (w.status === 'Pendente de Recibo' ? 'Aguardando Recebimento' : 'Em Trânsito')}
                            </strong>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs">
                      <span className="text-[11px] text-slate-400 font-medium flex items-center space-x-1 group-hover:text-amber-400">
                        <Eye className="w-3.5 h-3.5" />
                        <span>Ver Detalhes</span>
                      </span>
                      <div className="flex items-center space-x-1.5">
                        {canDarSaida && (
                          <button
                            type="button"
                            disabled={custodyActionLoading}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDarSaidaWeapon(w);
                            }}
                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition shadow-sm disabled:opacity-50"
                            title="Dar saída da arma para o policial"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                            <span>Dar Saída</span>
                          </button>
                        )}
                        {canDarEntrada && (
                          <button
                            type="button"
                            disabled={custodyActionLoading}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenDarEntradaModal(w);
                            }}
                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition shadow-sm disabled:opacity-50"
                            title="Dar entrada da arma e informar tiros disparados"
                          >
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                            <span>Dar Entrada</span>
                          </button>
                        )}
                        <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-amber-400 transition" />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-400 text-xs italic">
          Por favor, selecione um Departamento para visualizar o acervo de armas.
        </div>
      )}

      {/* WEAPON DETAIL MODAL (Opens ONLY when a weapon is clicked/selected) */}
      {selectedWeaponDetail && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-xl shadow-2xl space-y-5 my-8">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-xl">
                  <Crosshair className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-100">
                    {selectedWeaponDetail.manufacturer} {selectedWeaponDetail.model}
                  </h3>
                  <p className="text-xs font-mono text-amber-400 font-bold">
                    Nº de Série: {selectedWeaponDetail.serialNumber}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setSelectedWeaponDetail(null)}
                className="text-slate-400 hover:text-slate-100 font-bold p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Weapon Information Grid */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                Especificações e Localização
              </h4>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono">
                <div>
                  <span className="text-slate-400 text-[10px] block">TIPO:</span>
                  <span className="font-bold text-slate-100">{selectedWeaponDetail.type}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">FABRICANTE:</span>
                  <span className="font-bold text-slate-100">{selectedWeaponDetail.manufacturer}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">MODELO:</span>
                  <span className="font-bold text-slate-100">{selectedWeaponDetail.model}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">CALIBRE:</span>
                  <span className="font-bold text-amber-400">{selectedWeaponDetail.caliber}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">CARREGADORES:</span>
                  <span className="font-bold text-slate-100">{selectedWeaponDetail.magazineQuantity} un</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">PATRIMÔNIO:</span>
                  <span className="font-bold text-slate-100">{selectedWeaponDetail.patrimonio || 'Não informado'}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">STATUS ATUAL:</span>
                  <span className={`font-bold ${
                    selectedWeaponDetail.status === 'No Cofre'
                      ? 'text-emerald-400'
                      : selectedWeaponDetail.status === 'Com o Policial'
                      ? 'text-sky-400'
                      : selectedWeaponDetail.status === 'Acautelada'
                      ? 'text-purple-400'
                      : 'text-amber-400'
                  }`}>
                    {(selectedWeaponDetail.status === 'Acautelada' || selectedWeaponDetail.status === 'Com o Policial')
                      ? `${selectedWeaponDetail.status} — ${(() => {
                          const activeCautelaDetail = storage.getCautelasArmas().find(c => c.weaponId === selectedWeaponDetail.id && c.status === 'AUTORIZADA');
                          const name = activeCautelaDetail ? activeCautelaDetail.requesterName : (((selectedWeaponDetail as any).locationNote ? (selectedWeaponDetail as any).locationNote.split('•')[0].replace('Acautelada com ', '').split('(MASP:')[0].trim() : 'Policial'));
                          const masp = activeCautelaDetail ? activeCautelaDetail.requesterMasp : (((selectedWeaponDetail as any).locationNote && (selectedWeaponDetail as any).locationNote.includes('MASP:')) ? (selectedWeaponDetail as any).locationNote.split('MASP:')[1].split(')')[0].trim() : '');
                          return masp ? `${name} (MASP: ${masp})` : name;
                        })()}`
                      : selectedWeaponDetail.status}
                  </span>
                </div>
              </div>

              {/* Acessórios e Detalhes */}
              <div className="pt-2 border-t border-slate-800 space-y-2 text-xs">
                <div>
                  <span className="text-slate-400 text-[10px] block font-mono mb-1">ACESSÓRIOS DA ARMA:</span>
                  {selectedWeaponDetail.possuiAcessorios && (selectedWeaponDetail.acessorios || []).length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {(selectedWeaponDetail.acessorios || []).map((acc) => (
                        <span
                          key={acc}
                          className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 font-semibold text-[11px]"
                        >
                          {acc}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-slate-500 font-mono">Não possui acessórios cadastrados</span>
                  )}
                </div>
                {selectedWeaponDetail.detalhes && (
                  <div>
                    <span className="text-slate-400 text-[10px] block font-mono">DETALHES:</span>
                    <p className="text-slate-200 mt-0.5 whitespace-pre-wrap break-words">{selectedWeaponDetail.detalhes}</p>
                  </div>
                )}
              </div>

              {(selectedWeaponDetail.status === 'Acautelada' || selectedWeaponDetail.status === 'Com o Policial') && (() => {
                const activeCautelaDetail = storage.getCautelasArmas().find(c => c.weaponId === selectedWeaponDetail.id && c.status === 'AUTORIZADA');
                const lastVault = vaultSpaces.find(v => v.id === (selectedWeaponDetail.previousVaultSpaceId || activeCautelaDetail?.vaultSpaceId));
                const isComOPolicial = selectedWeaponDetail.status === 'Com o Policial';
                return (
                  <div className={`p-3 rounded-xl text-xs space-y-1 border ${isComOPolicial ? 'bg-sky-950/40 border-sky-800/60 text-sky-200' : 'bg-purple-950/40 border-purple-800/60 text-purple-200'}`}>
                    <div className={`font-bold flex items-center space-x-1.5 ${isComOPolicial ? 'text-sky-300' : 'text-purple-300'}`}>
                      <Shield className={`w-4 h-4 ${isComOPolicial ? 'text-sky-400' : 'text-purple-400'}`} />
                      <span>{isComOPolicial ? 'Armamento em Posse Externa (Com o Policial)' : 'Armamento Acautelado com Policial'}</span>
                    </div>
                    <p>
                      Servidor Responsável: <strong>{activeCautelaDetail?.requesterName || ((selectedWeaponDetail as any).locationNote ? (selectedWeaponDetail as any).locationNote.split('•')[0].replace('Acautelada com ', '') : 'Policial')}</strong> {activeCautelaDetail?.requesterMasp ? `(MASP: ${activeCautelaDetail.requesterMasp})` : ''}
                    </p>
                    <p className="text-[11px] opacity-85">
                      Último cofre registrado antes da saída: <strong className="text-slate-100">{lastVault ? lastVault.code : 'No Cofre de Origem'}</strong>
                    </p>
                  </div>
                );
              })()}

              {(selectedWeaponDetail.status === 'Manutenção' || selectedWeaponDetail.status === 'Em Manutenção') && (() => {
                const detailActivePane = storage
                  .getGestaoCursosPanes()
                  .find(p => p.armaId === selectedWeaponDetail.id && p.statusPane !== 'MANUTENCAO_CONCLUIDA');
                if (!detailActivePane) return null;
                return (
                  <div className="p-3 rounded-xl text-xs space-y-1 border bg-red-950/35 border-red-500/40 text-red-200">
                    <div className="font-bold flex items-center space-x-1.5 text-red-300">
                      <AlertTriangle className="w-4 h-4 text-red-400" />
                      <span>Arma Retirada por Pane em Aula — Aguardando Manutenção</span>
                    </div>
                    <p>
                      Defeito relatado: <strong className="text-red-100">{detailActivePane.defeitoTipo}</strong>
                      {detailActivePane.caixaNome ? ` • Caixa: ${detailActivePane.caixaNome}` : ''}
                    </p>
                    <p className="text-[11px] opacity-90">
                      Relatado por: <strong>{detailActivePane.professorRelatoNome}</strong> • Tiros acumulados para computar no retorno:{' '}
                      <strong className="font-mono text-amber-300">+{detailActivePane.tirosAcumuladosTotal}</strong>
                    </p>
                  </div>
                );
              })()}

              <div className="pt-2 border-t border-slate-800 grid grid-cols-2 gap-3 text-xs font-mono">
                <div>
                  <span className="text-slate-400 text-[10px] block">DEPARTAMENTO:</span>
                  <span className="font-bold text-slate-200">
                    {departments.find(d => d.id === selectedWeaponDetail.departmentId)?.name || 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">UNIDADE:</span>
                  <span className="font-bold text-slate-200">
                    {units.find(u => u.id === selectedWeaponDetail.unitId)?.name || 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">LOCAL NO COFRE:</span>
                  <span className="font-bold text-amber-400">
                    {(selectedWeaponDetail.status === 'Acautelada' || selectedWeaponDetail.status === 'Com o Policial')
                      ? `${selectedWeaponDetail.status} (Cofre: ${vaultSpaces.find(v => v.id === (selectedWeaponDetail.previousVaultSpaceId || selectedWeaponDetail.vaultSpaceId))?.code || 'Cofre'})`
                      : vaultSpaces.find(v => v.id === selectedWeaponDetail.vaultSpaceId)?.code || (selectedWeaponDetail.status === 'Manutenção' ? 'Em Manutenção' : 'Em Trânsito')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">ÚLTIMA MANUTENÇÃO:</span>
                  <span className="font-bold text-slate-200">
                    {selectedWeaponDetail.lastMaintenanceDate || 'Sem registro'}
                  </span>
                </div>
              </div>

              {/* Quantidade de Tiros / Disparos Efetuados */}
              <div className="pt-2.5 border-t border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-slate-400 text-[10px] block font-mono">QUANTIDADE DE TIROS / DISPAROS:</span>
                  <div className="flex items-center space-x-1.5 mt-0.5">
                    <span className="text-amber-400 font-bold font-mono text-sm">
                      {(selectedWeaponDetail.shotCount || 0).toLocaleString('pt-BR')}
                    </span>
                    <span className="text-slate-400 text-xs">tiros disparados</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setWeaponForShots(selectedWeaponDetail);
                    setShowAddShotsModal(true);
                  }}
                  className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-xs font-semibold px-3 py-1.5 rounded-xl transition flex items-center space-x-1.5 shadow-sm"
                  title="Registrar disparos efetuados pela arma em treinamento ou estande"
                >
                  <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                  <span>Registrar Tiros</span>
                </button>
              </div>
            </div>

            {/* Histórico de Saídas e Retornos (Tabela dependente da arma) */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center space-x-1.5">
                  <History className="w-4 h-4" />
                  <span>Histórico de Saídas e Entradas</span>
                </h4>
                <span className="text-[11px] font-mono text-slate-400">
                  {weaponCustodyHistory.length} registro(s)
                </span>
              </div>

              {weaponCustodyHistory.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-2 text-center">
                  Nenhuma saída ou entrada registrada para esta arma até o momento.
                </p>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {weaponCustodyHistory.map((rec) => (
                    <div key={rec.id} className="bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-bold text-slate-100">
                          {rec.weaponName} <span className="text-amber-400 font-mono">({rec.weaponSerialNumber})</span>
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                          rec.returnDate
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                        }`}>
                          {rec.returnDate ? 'Retornou' : 'Com o Policial'}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-slate-300">
                        <p>Usuário Cautela: <strong className="text-slate-100">{rec.custodyUserName}</strong></p>
                        <p>Autorizado por: <strong className="text-slate-100">{rec.authorizerUserName}</strong></p>
                        <p>Saída: <span className="font-mono text-amber-300">{new Date(rec.exitDate).toLocaleString('pt-BR')}</span></p>
                        <p>
                          Retorno:{' '}
                          {rec.returnDate ? (
                            <span className="font-mono text-emerald-300">{new Date(rec.returnDate).toLocaleString('pt-BR')}</span>
                          ) : (
                            <span className="italic text-sky-300">Em aberto</span>
                          )}
                        </p>
                        <p>Tiros disparados: <strong className="font-mono text-amber-400">{rec.shotsFired || 0}</strong></p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Actions Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              
              <div className="flex flex-wrap items-center gap-2">
                {/* Iniciar Cautela */}
                {onStartCautela && !isAdmin && selectedWeaponDetail.status === 'No Cofre' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedWeaponDetail;
                      setSelectedWeaponDetail(null);
                      onStartCautela(target);
                    }}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-3.5 py-2 rounded-xl transition flex items-center space-x-1.5 shadow"
                    title="Iniciar solicitação ou autorização de cautela para esta arma"
                  >
                    <Shield className="w-4 h-4" />
                    <span>Iniciar Cautela</span>
                  </button>
                )}

                {/* Dar Saída / Dar Entrada */}
                {canOperateWeaponCustody && (() => {
                  const activeCaut = storage.getCautelasArmas().find(c => c.weaponId === selectedWeaponDetail.id && c.status === 'AUTORIZADA');
                  const canDarSaida = selectedWeaponDetail.status === 'Acautelada' || (Boolean(activeCaut) && selectedWeaponDetail.status !== 'Com o Policial' && selectedWeaponDetail.status !== 'Manutenção' && selectedWeaponDetail.status !== 'Em Manutenção');
                  const canDarEntrada = selectedWeaponDetail.status === 'Com o Policial';
                  return (
                    <>
                      {canDarSaida && (
                        <button
                          type="button"
                          disabled={custodyActionLoading}
                          onClick={() => handleDarSaidaWeapon(selectedWeaponDetail)}
                          className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-3 py-2 rounded-xl transition flex items-center space-x-1.5 shadow disabled:opacity-50"
                        >
                          <ArrowUpRight className="w-4 h-4" />
                          <span>Dar Saída</span>
                        </button>
                      )}
                      {canDarEntrada && (
                        <button
                          type="button"
                          disabled={custodyActionLoading}
                          onClick={() => handleOpenDarEntradaModal(selectedWeaponDetail)}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3 py-2 rounded-xl transition flex items-center space-x-1.5 shadow disabled:opacity-50"
                        >
                          <ArrowDownLeft className="w-4 h-4" />
                          <span>Dar Entrada</span>
                        </button>
                      )}
                    </>
                  );
                })()}

                {/* Movement History Button */}
                <button
                  onClick={() => handleOpenHistory(selectedWeaponDetail)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold px-3 py-2 rounded-xl transition flex items-center space-x-1.5"
                >
                  <History className="w-4 h-4 text-amber-400" />
                  <span>Histórico</span>
                </button>

                {/* Maintenance History Button for this Weapon */}
                <button
                  onClick={() => {
                    setMaintenanceHistoryWeapon(selectedWeaponDetail);
                    setShowMaintenanceHistoryModal(true);
                  }}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold px-3 py-2 rounded-xl transition flex items-center space-x-1.5"
                  title="Histórico de manutenções deste armamento"
                >
                  <Wrench className="w-4 h-4 text-amber-400" />
                  <span>Histórico Manutenções</span>
                </button>

                {/* Transfer Weapon Button (Geral, Admin, Armeiro) */}
                {canTransferWeapons && (() => {
                  const isWeaponFromMyUnit =
                    isGeral ||
                    !currentUser.unitId ||
                    selectedWeaponDetail.unitId === currentUser.unitId ||
                    (hasDeptWideScope && (
                      selectedWeaponDetail.departmentId === currentUser.departmentId ||
                      availableUnits.some(u => u.id === selectedWeaponDetail.unitId)
                    ));
                  const isTransferDisabled = !isWeaponFromMyUnit || selectedWeaponDetail.status === 'Em Trânsito' || selectedWeaponDetail.status === 'Em Aula' || selectedWeaponDetail.status === 'Pendente de Recibo' || selectedWeaponDetail.status === 'Manutenção';
                  
                  return (
                    <button
                      id="detail-transfer-weapon-btn"
                      disabled={isTransferDisabled}
                      onClick={() => {
                        setTransferInitialWeapon(selectedWeaponDetail);
                        setSelectedWeaponDetail(null);
                        setShowTransferModal(true);
                      }}
                      title={
                        !isWeaponFromMyUnit
                          ? (hasDeptWideScope ? 'Você só pode transferir armas pertencentes às unidades do seu departamento.' : 'Você só pode transferir armas pertencentes à sua própria unidade.')
                          : selectedWeaponDetail.status === 'Em Trânsito' || selectedWeaponDetail.status === 'Em Aula' || selectedWeaponDetail.status === 'Pendente de Recibo' || selectedWeaponDetail.status === 'Manutenção'
                          ? `Arma com status "${selectedWeaponDetail.status}". Não é possível transferir no momento.`
                          : 'Transferir esta arma para outra unidade'
                      }
                      className="bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:border-slate-800 disabled:cursor-not-allowed text-white text-xs font-semibold px-3 py-2 rounded-xl border border-amber-500/30 transition flex items-center space-x-1.5"
                    >
                      <ArrowRightLeft className="w-4 h-4" />
                      <span>Transferir Arma</span>
                    </button>
                  );
                })()}

                {/* Maintenance Actions: Send to Maintenance vs Receive from Maintenance / Pane */}
                {canManageMaintenance && (selectedWeaponDetail.status === 'Manutenção' || selectedWeaponDetail.status === 'Em Manutenção') ? (() => {
                  const detailActivePane = storage
                    .getGestaoCursosPanes()
                    .find(p => p.armaId === selectedWeaponDetail.id && p.statusPane !== 'MANUTENCAO_CONCLUIDA');
                  return (
                    <button
                      onClick={() => {
                        setWeaponToReceive(selectedWeaponDetail);
                        setShowReceiveMaintenanceModal(true);
                      }}
                      className={
                        detailActivePane
                          ? 'bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs px-3 py-2 rounded-xl border border-amber-400/40 transition flex items-center space-x-1.5 shadow-lg shadow-amber-950/40'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3 py-2 rounded-xl border border-emerald-500/40 transition flex items-center space-x-1.5 shadow-lg shadow-emerald-950/40'
                      }
                      title={
                        detailActivePane
                          ? 'Concluir manutenção da arma com pane, computar tiros acumulados e retornar ao cofre'
                          : 'Confirmar retorno da arma ao cofre e registrar tipo de serviço realizado'
                      }
                    >
                      {detailActivePane ? (
                        <Wrench className="w-4 h-4 text-amber-100" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                      )}
                      <span>
                        {detailActivePane ? 'Concluir Manutenção (Pane)' : 'Receber da Manutenção'}
                      </span>
                    </button>
                  );
                })() : canManageMaintenance && selectedWeaponDetail.status === 'No Cofre' ? (
                  <button
                    onClick={() => handleOpenMaintenance(selectedWeaponDetail)}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold px-3 py-2 rounded-xl transition flex items-center space-x-1.5"
                  >
                    <Wrench className="w-4 h-4 text-amber-400" />
                    <span>Manutenção</span>
                  </button>
                ) : null}

                {/* Transit Details if in transit */}
                {selectedWeaponDetail.status === 'Em Trânsito' && (
                  <button
                    onClick={() => handleOpenTransitDetail(selectedWeaponDetail)}
                    className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 border border-amber-500/40 text-xs font-semibold px-3 py-2 rounded-xl transition flex items-center space-x-1.5"
                  >
                    <Info className="w-4 h-4" />
                    <span>Quem está com a arma</span>
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-2">
                {/* Edit Button */}
                {canAddEditWeapon && (
                  <button
                    onClick={() => {
                      setSelectedWeaponDetail(null);
                      handleOpenWeaponModal(selectedWeaponDetail);
                    }}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold px-3 py-2 rounded-xl border border-slate-700 transition flex items-center space-x-1"
                  >
                    <Edit2 className="w-3.5 h-3.5 text-slate-300" />
                    <span>Editar</span>
                  </button>
                )}

                {/* Delete Button */}
                {canDeleteWeapon && (
                  <button
                    onClick={() => handleDeleteWeapon(selectedWeaponDetail)}
                    className="bg-red-950 hover:bg-red-900 text-red-300 text-xs font-bold px-3 py-2 rounded-xl border border-red-800 transition flex items-center space-x-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Excluir</span>
                  </button>
                )}
              </div>

            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setSelectedWeaponDetail(null)}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-5 py-2.5 rounded-xl shadow"
              >
                Fechar Detalhes
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Modal Add / Edit Weapon */}
      {showWeaponModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-lg shadow-2xl my-8">
            <h3 className="text-lg font-bold text-slate-100 mb-4 pb-2 border-b border-slate-800 flex items-center justify-between">
              <span>{editingWeapon ? 'Editar Arma' : 'Cadastrar Nova Arma'}</span>
              {!editingWeapon && (
                <span className="text-[11px] font-normal text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/30">
                  Modo Cadastro Rápido / Lote
                </span>
              )}
            </h3>

            <TopLayerAlert type="success" message={modalSuccess} onClose={() => setModalSuccess('')} />
            <TopLayerAlert type="error" message={modalError} onClose={() => setModalError('')} />

            <form onSubmit={(e) => handleSaveWeapon(e, false)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                
                {/* Tipo */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Tipo de Arma
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                  >
                    <option value="Fuzil">Fuzil</option>
                    <option value="Pistola">Pistola</option>
                    <option value="Submetralhadora">Submetralhadora</option>
                    <option value="Espingarda">Espingarda</option>
                    <option value="Carabina">Carabina</option>
                    <option value="Revólver">Revólver</option>
                  </select>
                </div>

                {/* Número de Série */}
                <div className={editingWeapon ? '' : 'sm:col-span-2'}>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Número de Série</span>
                    {!editingWeapon && (
                      <span className="text-[10px] text-amber-400 font-normal">
                        (Aceita múltiplos números separando por vírgula ou linha)
                      </span>
                    )}
                  </label>
                  {editingWeapon ? (
                    <input
                      type="text"
                      value={serialNumber}
                      onChange={(e) => setSerialNumber(e.target.value)}
                      placeholder="Ex: EKG-5486"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono"
                      required
                    />
                  ) : (
                    <div>
                      <textarea
                        rows={2}
                        value={serialNumber}
                        onChange={(e) => setSerialNumber(e.target.value)}
                        placeholder="Ex: EKG-5486 ou EKG-5486, EKG-5487, EKG-5488"
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono resize-none focus:border-amber-500 focus:outline-none"
                        required
                      />
                      <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                        <Info className="w-3.5 h-3.5 inline shrink-0 text-amber-400" />
                        <span>Você pode informar vários números de série para criar armas idênticas em lote de uma vez só.</span>
                      </p>
                    </div>
                  )}
                </div>

                {/* Fabricante */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Fabricante
                  </label>
                  <input
                    type="text"
                    value={manufacturer}
                    onChange={(e) => setManufacturer(e.target.value)}
                    placeholder="Ex: Taurus, Imbel, Glock"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                    required
                  />
                </div>

                {/* Modelo */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Modelo
                  </label>
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="Ex: T4, PT92, IA2"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono"
                    required
                  />
                </div>

                {/* Calibre */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Calibre
                  </label>
                  <select
                    value={caliber}
                    onChange={(e) => setCaliber(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono"
                  >
                    {uniqueWeaponCalibers.map((calName) => (
                      <option key={calName} value={calName}>
                        {calName}
                      </option>
                    ))}
                    {caliber && !uniqueWeaponCalibers.some(c => c.toLowerCase() === caliber.trim().toLowerCase()) && (
                      <option value={caliber}>{caliber}</option>
                    )}
                  </select>
                </div>

                {/* Qtd Carregadores */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Qtd. Carregadores
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={magazineQuantity}
                    onChange={(e) => setMagazineQuantity(parseInt(e.target.value) || 0)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono"
                    required
                  />
                </div>

                {/* Departamento */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Departamento
                  </label>
                  <select
                    value={deptId}
                    onChange={(e) => {
                      setDeptId(e.target.value);
                      const depUnits = units.filter(u => u.departmentId === e.target.value);
                      const newUnitId = depUnits[0]?.id || '';
                      setUnitId(newUnitId);
                      const newVaults = vaultSpaces.filter(v => v.type === 'ARMAS' && v.unitId === newUnitId);
                      setVaultSpaceId(newVaults[0]?.id || '');
                    }}
                    disabled={!isGeral}
                    className={`w-full border rounded-xl px-3.5 py-2 text-sm ${
                      !isGeral
                        ? 'bg-slate-950/60 border-slate-800 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-950 border-slate-700 text-slate-100'
                    }`}
                  >
                    {availableDepts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Unidade */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Unidade
                  </label>
                  <select
                    value={unitId}
                    disabled={!hasDeptWideScope && Boolean(currentUser.unitId)}
                    onChange={(e) => {
                      setUnitId(e.target.value);
                      const newVaults = vaultSpaces.filter(v => v.type === 'ARMAS' && v.unitId === e.target.value);
                      setVaultSpaceId(newVaults[0]?.id || '');
                    }}
                    className={`w-full border rounded-xl px-3.5 py-2 text-sm ${
                      !hasDeptWideScope && Boolean(currentUser.unitId)
                        ? 'bg-slate-950/60 border-slate-800 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-950 border-slate-700 text-slate-100'
                    }`}
                  >
                    {availableUnitsForForm.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

              </div>

              {/* Local do Cofre */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Localização no Cofre (Apenas cofres do tipo ARMAS)
                </label>
                <select
                  value={vaultSpaceId}
                  onChange={(e) => setVaultSpaceId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono"
                  required
                >
                  {weaponVaultSpaces.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.code} (Espaço de Armas)
                    </option>
                  ))}
                </select>
              </div>

              {/* Patrimônio e Detalhes */}
              <div className="pt-2 border-t border-slate-800 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Patrimônio</span>
                    <span className="text-[10px] font-normal text-slate-400">
                      Máx. 12 caracteres (penúltimo caractere "-")
                    </span>
                  </label>
                  <input
                    type="text"
                    maxLength={12}
                    value={patrimonio}
                    onChange={(e) => setPatrimonio(formatPatrimonio(e.target.value))}
                    placeholder="Ex: 1234567890-1"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Detalhes</span>
                    <span className={`text-[10px] font-mono ${detalhes.length >= 200 ? 'text-amber-400 font-bold' : 'text-slate-400'}`}>
                      {detalhes.length}/200
                    </span>
                  </label>
                  <textarea
                    rows={2}
                    maxLength={200}
                    value={detalhes}
                    onChange={(e) => setDetalhes(e.target.value.slice(0, 200))}
                    placeholder="Detalhes adicionais da arma (até 200 caracteres)..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 resize-none focus:border-amber-500 focus:outline-none"
                  />
                </div>

                {/* Possui Acessórios */}
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                      Possui acessórios?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPossuiAcessorios(false);
                          setAcessorios([]);
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold border transition ${
                          !possuiAcessorios
                            ? 'bg-slate-700 text-slate-100 border-slate-500'
                            : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                        }`}
                      >
                        Não
                      </button>
                      <button
                        type="button"
                        onClick={() => setPossuiAcessorios(true)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold border transition ${
                          possuiAcessorios
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/60'
                            : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                        }`}
                      >
                        Sim
                      </button>
                    </div>
                  </div>

                  {possuiAcessorios && (
                    <div className="space-y-2 pt-2 border-t border-slate-800/80">
                      <p className="text-[11px] text-amber-300/90">
                        Selecione um ou mais acessórios acoplados à arma:
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {WEAPON_ACCESSORY_OPTIONS.map((acc) => {
                          const checked = acessorios.includes(acc);
                          return (
                            <label
                              key={acc}
                              className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                                checked
                                  ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleWeaponAccessory(acc)}
                                className="w-3.5 h-3.5 rounded text-amber-500 focus:ring-amber-500 bg-slate-950 border-slate-700"
                              />
                              <span>{acc}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowWeaponModal(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200 transition"
                >
                  Cancelar
                </button>

                {!editingWeapon && (
                  <button
                    type="button"
                    onClick={(e) => handleSaveWeapon(e, true)}
                    className="bg-slate-800 hover:bg-slate-700 border border-amber-500/40 text-amber-400 font-semibold text-xs px-4 py-2.5 rounded-xl transition flex items-center space-x-1.5 shadow"
                    title="Cadastra esta arma, mantém o formulário preenchido e limpa apenas o número de série"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Salvar e Cadastrar Outra</span>
                  </button>
                )}

                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-5 py-2.5 rounded-xl shadow transition"
                >
                  {editingWeapon ? 'Atualizar Arma' : 'Salvar e Concluir'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Registrar Tiros */}
      {showAddShotsModal && weaponForShots && (
        <ModalRegistrarTiros
          weapon={weaponForShots}
          currentUser={currentUser}
          onClose={() => {
            setShowAddShotsModal(false);
            setWeaponForShots(null);
          }}
          onSuccess={(newTotal) => {
            setSuccessMsg(`Disparos registrados com sucesso! Total acumulado da arma: ${newTotal.toLocaleString('pt-BR')} tiros.`);
            onRefresh();
            if (selectedWeaponDetail && selectedWeaponDetail.id === weaponForShots.id) {
              setSelectedWeaponDetail({ ...selectedWeaponDetail, shotCount: newTotal });
            }
          }}
        />
      )}

      {/* Modal Enviar para Manutenção (Interna ou Externa) */}
      {showMaintenanceModal && selectedWeapon && (
        <ModalManutencaoArma
          weapon={selectedWeapon}
          currentUser={currentUser}
          vaultSpaces={vaultSpaces}
          onClose={() => {
            setShowMaintenanceModal(false);
            setSelectedWeapon(null);
          }}
          onSuccess={() => {
            setSuccessMsg(`Arma ${selectedWeapon.serialNumber} enviada para manutenção. O status foi alterado para "Manutenção".`);
            setShowMaintenanceModal(false);
            setSelectedWeapon(null);
            setSelectedWeaponDetail(null);
            onRefresh();
          }}
        />
      )}

      {/* Modal Receber da Manutenção */}
      {showReceiveMaintenanceModal && weaponToReceive && (
        <ModalReceberManutencao
          weapon={weaponToReceive}
          currentUser={currentUser}
          vaultSpaces={vaultSpaces}
          onClose={() => {
            setShowReceiveMaintenanceModal(false);
            setWeaponToReceive(null);
          }}
          onSuccess={(result) => {
            if (result?.paneConcluida) {
              const shotsNote =
                result.tirosAdicionados && result.tirosAdicionados > 0
                  ? ` +${result.tirosAdicionados} tiros acumulados foram somados ao histórico (total: ${result.totalShotsAfter || 0}).`
                  : '';
              setSuccessMsg(
                `Manutenção da arma com pane ${weaponToReceive.serialNumber} concluída!${shotsNote} Arma retornada ao cofre (fora da caixa até inclusão manual).`
              );
            } else {
              setSuccessMsg(`Arma ${weaponToReceive.serialNumber} recebida da manutenção e retornada ao cofre de origem com sucesso.`);
            }
            setShowReceiveMaintenanceModal(false);
            setWeaponToReceive(null);
            setSelectedWeaponDetail(null);
            onRefresh();
          }}
        />
      )}

      {/* Modal Histórico de Manutenções (Individual por arma ou Geral) */}
      {showMaintenanceHistoryModal && (
        <ModalHistoricoManutencoes
          weapon={maintenanceHistoryWeapon}
          weapons={weapons}
          departments={departments}
          units={units}
          vaultSpaces={vaultSpaces}
          currentUser={currentUser}
          onClose={() => {
            setShowMaintenanceHistoryModal(false);
            setMaintenanceHistoryWeapon(null);
          }}
        />
      )}

      {/* Modal Cadastrar Armeria (Exclusivo: Geral) */}
      {showRegisterWorkshopModal && isGeral && (
        <ModalCadastrarArmeria
          currentUser={currentUser}
          onClose={() => setShowRegisterWorkshopModal(false)}
          onSuccess={() => {
            setSuccessMsg('Armeria externa salva com sucesso!');
          }}
        />
      )}

      {/* Modal History (Registros de Saídas e Entradas da Arma) */}
      {showHistoryModal && selectedWeapon && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-xl shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-100 flex items-center space-x-2">
                <History className="w-5 h-5 text-amber-400" />
                <span>Histórico de Saídas e Entradas</span>
              </h3>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="text-slate-400 hover:text-slate-200 font-bold text-lg"
              >
                &times;
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-3">
              Arma: <strong className="text-amber-400 font-mono">{selectedWeapon.type} {selectedWeapon.manufacturer} {selectedWeapon.model} - Série {selectedWeapon.serialNumber}</strong>
            </p>

            <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
              {weaponCustodyHistory.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-4 text-center">
                  Nenhum registro de saída ou retorno encontrado para esta arma.
                </p>
              ) : (
                weaponCustodyHistory.map((rec) => (
                  <div key={rec.id} className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold text-slate-100">{rec.weaponName} <span className="font-mono text-amber-400">({rec.weaponSerialNumber})</span></span>
                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                        rec.returnDate
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                      }`}>
                        {rec.returnDate ? 'Retornou ao Cofre' : 'Com o Policial'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-slate-300">
                      <p>Usuário com a cautela: <strong className="text-slate-100">{rec.custodyUserName}</strong></p>
                      <p>Autorizou a cautela: <strong className="text-slate-100">{rec.authorizerUserName}</strong></p>
                      <p>Data de saída: <span className="text-amber-300 font-mono">{formatTimestamp(rec.exitDate)}</span></p>
                      <p>
                        Data de retorno:{' '}
                        {rec.returnDate ? (
                          <span className="text-emerald-300 font-mono">{formatTimestamp(rec.returnDate)}</span>
                        ) : (
                          <span className="text-sky-300 italic">Em curso / Com o Policial</span>
                        )}
                      </p>
                      <p>Tiros disparados: <strong className="text-amber-400 font-mono">{rec.shotsFired || 0}</strong></p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Transit Detail Modal */}
      {showTransitDetailModal && transitMovement && selectedWeapon && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-md shadow-2xl">
            <div className="flex items-center space-x-3 text-amber-400 mb-4 pb-2 border-b border-slate-800">
              <Info className="w-6 h-6 shrink-0" />
              <div>
                <h3 className="text-base font-bold text-slate-100">Arma em Trânsito</h3>
                <p className="text-xs text-slate-400">Detalhamento do policial em posse do armamento</p>
              </div>
            </div>

            <div className="space-y-3 text-xs bg-slate-950 p-4 rounded-xl border border-slate-800">
              <div>
                <span className="text-slate-400">Arma:</span>
                <p className="font-bold text-amber-400 text-sm">{selectedWeapon.type} {selectedWeapon.model} ({selectedWeapon.serialNumber})</p>
              </div>

              <div className="pt-2 border-t border-slate-800">
                <span className="text-slate-400">Policial com a arma:</span>
                <p className="font-bold text-slate-100 text-sm">{transitMovement.requesterName}</p>
                <p className="text-slate-400 font-mono">MASP: {transitMovement.requesterMasp}</p>
              </div>

              <div className="pt-2 border-t border-slate-800">
                <span className="text-slate-400">Data e hora da retirada:</span>
                <p className="font-mono text-slate-200 font-bold">{formatTimestamp(transitMovement.approvalDate || transitMovement.createdAt)}</p>
              </div>

              <div className="pt-2 border-t border-slate-800">
                <span className="text-slate-400">Autorizado por:</span>
                <p className="font-bold text-emerald-400">{transitMovement.approvedByUserName || 'N/A'}</p>
              </div>

              <div className="pt-2 border-t border-slate-800 flex justify-between text-slate-300 font-mono">
                <span>Munições levadas: <strong>{transitMovement.ammunitionCount}</strong></span>
                <span>Carregadores: <strong>{transitMovement.magazineCount}</strong></span>
              </div>
            </div>

            <div className="pt-4 flex justify-end">
              <button
                onClick={() => setShowTransitDetailModal(false)}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-5 py-2 rounded-xl"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Armas Disponíveis Modal - Geral */}
      {showAvailableWeaponsModal && isGeral && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-2xl shadow-2xl space-y-5 my-8">
            
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center space-x-2 text-amber-400">
                <Layers className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold text-slate-100">Armas Disponíveis - Tipos e Modelos</h3>
              </div>
              <button
                onClick={() => setShowAvailableWeaponsModal(false)}
                className="text-slate-400 hover:text-slate-200 font-bold"
              >
                &times;
              </button>
            </div>

            {wtSuccessMsg && (
              <div className="bg-emerald-950/80 border border-emerald-800 text-emerald-200 text-xs p-3 rounded-xl flex items-center space-x-2">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{wtSuccessMsg}</span>
              </div>
            )}

            {wtErrorMsg && (
              <div className="bg-red-950/80 border border-red-800 text-red-200 text-xs p-3 rounded-xl flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{wtErrorMsg}</span>
              </div>
            )}

            {/* Form de Tipo de Arma */}
            <form onSubmit={handleCreateOrUpdateWeaponType} className="bg-slate-950 border border-slate-800 p-4 rounded-xl space-y-3">
              <label className="block text-xs font-bold text-amber-400 uppercase tracking-wider">
                {editingWeaponTypeId ? 'Editar Tipo de Arma' : 'Cadastrar Novo Tipo de Arma'}
              </label>
              <div className="flex items-center space-x-2">
                <input
                  type="text"
                  value={typeNameInput}
                  onChange={(e) => setTypeNameInput(e.target.value)}
                  placeholder="Ex: Fuzil, Pistola, Submetralhadora, Carabina..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-100"
                  required
                />
                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl shrink-0 shadow"
                >
                  {editingWeaponTypeId ? 'Atualizar' : 'Cadastrar Tipo'}
                </button>
                {editingWeaponTypeId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingWeaponTypeId(null);
                      setTypeNameInput('');
                    }}
                    className="text-xs text-slate-400 hover:text-slate-200 px-2"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>

            {/* Lista de Tipos e seus Modelos */}
            <div className="space-y-4">
              {availableWeaponTypes.map((wt) => (
                <div key={wt.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="font-bold text-slate-100 text-sm flex items-center space-x-2">
                      <span className="text-amber-400">{wt.name}</span>
                      <span className="text-[10px] text-slate-500 font-mono">({wt.models.length} modelos)</span>
                    </span>

                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => {
                          setEditingWeaponTypeId(wt.id);
                          setTypeNameInput(wt.name);
                        }}
                        className="p-1 text-slate-400 hover:text-amber-400 transition"
                        title="Editar Nome do Tipo"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteWeaponType(wt.id, wt.name)}
                        className="p-1 text-slate-400 hover:text-red-400 transition"
                        title="Excluir Tipo de Arma"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* List of Models */}
                  <div className="flex flex-wrap gap-1.5">
                    {wt.models.length === 0 ? (
                      <span className="text-[11px] text-slate-500 italic">Nenhum modelo cadastrado para este tipo.</span>
                    ) : (
                      wt.models.map((modelName) => (
                        <span
                          key={modelName}
                          className="bg-slate-900 border border-slate-800 text-slate-200 text-xs px-2.5 py-1 rounded-lg font-mono flex items-center space-x-1.5"
                        >
                          <span>{modelName}</span>
                          <button
                            onClick={() => handleRemoveModelFromType(wt.id, modelName)}
                            className="text-slate-500 hover:text-red-400 ml-1 font-bold"
                            title="Remover Modelo"
                          >
                            &times;
                          </button>
                        </span>
                      ))
                    )}
                  </div>

                  {/* Add Model Input */}
                  <div className="flex items-center space-x-2 pt-1">
                    <input
                      type="text"
                      value={newModelInputs[wt.id] || ''}
                      onChange={(e) => setNewModelInputs(prev => ({ ...prev, [wt.id]: e.target.value }))}
                      placeholder={`Adicionar novo modelo de ${wt.name}...`}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-100 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddModelToType(wt.id)}
                      className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs px-3 py-1.5 rounded-lg border border-slate-700 shrink-0"
                    >
                      + Modelo
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowAvailableWeaponsModal(false)}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-5 py-2.5 rounded-xl shadow"
              >
                Concluído
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Transfer Weapon Modal (Armeiro, Administrador, Geral) */}
      {showTransferModal && canTransferWeapons && (
        <TransferWeaponModal
          currentUser={currentUser}
          weapons={weapons}
          departments={departments}
          units={units}
          vaultSpaces={vaultSpaces}
          initialWeapon={transferInitialWeapon}
          selectedUnitId={selectedUnitId !== 'ALL' ? selectedUnitId : undefined}
          onClose={() => {
            setShowTransferModal(false);
            setTransferInitialWeapon(null);
          }}
          onSuccess={(createdTransfer) => {
            setShowTransferModal(false);
            setTransferInitialWeapon(null);
            onRefresh();
            setSuccessMsg(`Transferência registrada com sucesso sob protocolo ${createdTransfer.protocolNumber || createdTransfer.id}. A Guia de Trânsito / Recibo de Envio está pronta para impressão.`);
            if (createdTransfer) {
              setSelectedTransferForReceipt(createdTransfer);
            }
          }}
        />
      )}

      {/* Transfer Receipt Modal (PDF / Print) */}
      {selectedTransferForReceipt && (
        <TransferReceiptModal
          transfer={selectedTransferForReceipt}
          onClose={() => setSelectedTransferForReceipt(null)}
        />
      )}

      {/* Transfer History Modal */}
      {showTransferHistoryModal && canTransferWeapons && (
        <TransferHistoryModal
          transfers={weaponTransfers}
          currentUser={currentUser}
          selectedUnitId={selectedUnitId}
          onClose={() => setShowTransferHistoryModal(false)}
          onSelectTransfer={(trf) => setSelectedTransferForReceipt(trf)}
          onReceiveTransfer={(trf) => setTransferToReceive(trf)}
          onRefresh={onRefresh}
          onOpenNewTransfer={() => {
            setTransferInitialWeapon(null);
            setShowTransferModal(true);
          }}
        />
      )}

      {/* Receive Transfer Modal */}
      {transferToReceive && (
        <ReceiveTransferModal
          transfer={transferToReceive}
          vaultSpaces={vaultSpaces}
          currentUser={currentUser}
          onClose={() => setTransferToReceive(null)}
          onSuccess={(receivedTransfer) => {
            setTransferToReceive(null);
            onRefresh();
            setSuccessMsg('Transferência recebida com sucesso! O armamento foi incorporado ao cofre da unidade de destino e o recibo está disponível para impressão.');
            if (receivedTransfer) {
              setSelectedTransferForReceipt(receivedTransfer);
            }
          }}
        />
      )}

      {/* Confirm Delete Modal */}
      <ConfirmDeleteModal
        isOpen={!!deleteTargetWeapon}
        title="Confirmar Exclusão de Arma"
        message={`Deseja realmente apagar permanentemente a arma ${deleteTargetWeapon?.manufacturer} ${deleteTargetWeapon?.model} (Série: ${deleteTargetWeapon?.serialNumber}) do sistema?`}
        onConfirm={confirmExecuteDeleteWeapon}
        onCancel={() => setDeleteTargetWeapon(null)}
      />

      {/* Print Arsenal Modal */}
      {showPrintArsenalModal && (
        <PrintArsenalModal
          currentUser={currentUser}
          weapons={weapons}
          departments={departments}
          units={units}
          vaultSpaces={vaultSpaces}
          initialUnitId={selectedUnitId}
          initialDeptId={selectedDeptId}
          onClose={() => setShowPrintArsenalModal(false)}
        />
      )}

      {/* Modal Dar Entrada (Informar Tiros Disparados) */}
      {darEntradaTargetWeapon && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 z-[60] overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-emerald-500/15 border border-emerald-500/30 rounded-xl text-emerald-400">
                  <ArrowDownLeft className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-100">Dar Entrada no Armamento</h3>
                  <p className="text-xs font-mono text-amber-400 font-bold">
                    {darEntradaTargetWeapon.type} {darEntradaTargetWeapon.manufacturer} {darEntradaTargetWeapon.model} • {darEntradaTargetWeapon.serialNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDarEntradaTargetWeapon(null)}
                className="text-slate-400 hover:text-slate-100 p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmDarEntrada} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Quantidade de tiros disparados no retorno
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={darEntradaShotsInput}
                  onChange={(e) => setDarEntradaShotsInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-slate-100 focus:outline-none focus:border-emerald-500"
                  placeholder="0"
                  autoFocus
                />
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Caso tenham sido realizados disparos, a quantidade será acrescentada automaticamente ao total de tiros do armamento ({darEntradaTargetWeapon.shotCount || 0} atualmente).
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setDarEntradaTargetWeapon(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200 rounded-xl hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={custodyActionLoading}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow flex items-center space-x-1.5 disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>{custodyActionLoading ? 'Salvando...' : 'Confirmar Entrada'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
