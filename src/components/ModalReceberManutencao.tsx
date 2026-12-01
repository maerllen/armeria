import React, { useState, useEffect, useMemo } from 'react';
import { User, Weapon, WeaponMaintenance, VaultSpace, GestaoCursosPaneArma } from '../types';
import { storage } from '../services/storage';
import {
  CheckCircle2,
  X,
  Calendar,
  UserCheck,
  Wrench,
  Building,
  AlertTriangle,
  ShieldCheck,
  Shield
} from 'lucide-react';
import { formatTimestamp } from '../utils/masks';
import { TopLayerAlert } from './TopLayerAlert';

export interface ReceiveMaintenanceResult {
  paneConcluida?: boolean;
  tirosAdicionados?: number;
  totalShotsAfter?: number;
}

interface ModalReceberManutencaoProps {
  weapon: Weapon;
  currentUser: User;
  vaultSpaces: VaultSpace[];
  onClose: () => void;
  onSuccess: (result?: ReceiveMaintenanceResult) => void;
}

export const ModalReceberManutencao: React.FC<ModalReceberManutencaoProps> = ({
  weapon,
  currentUser,
  vaultSpaces,
  onClose,
  onSuccess
}) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [activeMaint, setActiveMaint] = useState<WeaponMaintenance | null>(null);
  const [activePane, setActivePane] = useState<GestaoCursosPaneArma | null>(null);
  const [returnDate, setReturnDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [returnArmorerName, setReturnArmorerName] = useState<string>(currentUser.name || '');
  const [registeredArmorers, setRegisteredArmorers] = useState<User[]>([]);
  const [selectedArmorerUserId, setSelectedArmorerUserId] = useState<string>('');
  const [selectedVaultId, setSelectedVaultId] = useState<string>(
    weapon.previousVaultSpaceId || weapon.vaultSpaceId || ''
  );
  const [serviceDescription, setServiceDescription] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    loadActiveMaintenance();
    // Carregar armeiros cadastrados
    const users = storage.getUsers();
    const armorers = users.filter(u =>
      u.role === 'Armeiro' ||
      u.role === 'Geral' ||
      u.role === 'Administrador' ||
      (u.cargo && u.cargo.toLowerCase().includes('armeiro'))
    );
    const list = armorers.length > 0 ? armorers : users;
    setRegisteredArmorers(list);

    if (currentUser) {
      const match = list.find(u => u.id === currentUser.id || u.name === currentUser.name);
      if (match) {
        setSelectedArmorerUserId(match.id);
        if (!returnArmorerName) setReturnArmorerName(match.name);
      }
    }
  }, [weapon.id]);

  const loadActiveMaintenance = async () => {
    try {
      setLoading(true);
      const list = await storage.getMaintenances(weapon.id);
      // Nunca reutilizar manutenção já CONCLUIDA — apenas EM_ANDAMENTO
      const ongoing = list.find(m => m.status === 'EM_ANDAMENTO') || null;
      setActiveMaint(ongoing);

      const pane =
        storage
          .getGestaoCursosPanes()
          .find(p => p.armaId === weapon.id && p.statusPane !== 'MANUTENCAO_CONCLUIDA') || null;
      setActivePane(pane);

      const defaultVault =
        ongoing?.originalVaultSpaceId || weapon.previousVaultSpaceId || weapon.vaultSpaceId || '';
      setSelectedVaultId(defaultVault);
    } catch (err: any) {
      console.error('Erro ao buscar manutenção:', err);
    } finally {
      setLoading(false);
    }
  };

  const isPaneFlow = Boolean(
    activePane ||
      (activeMaint?.sentDescription &&
        activeMaint.sentDescription.toLowerCase().startsWith('pane em aula'))
  );

  // Cofres de armas da mesma unidade para seleção opcional no retorno de pane
  const selectableVaults = useMemo(() => {
    const unitVaults = vaultSpaces.filter(
      v => v.unitId === weapon.unitId && (!v.type || v.type === 'ARMAS')
    );
    return unitVaults.length > 0 ? unitVaults : vaultSpaces.filter(v => !v.type || v.type === 'ARMAS');
  }, [vaultSpaces, weapon.unitId]);

  // Cofre de retorno efetivo
  const effectiveVaultId =
    selectedVaultId || activeMaint?.originalVaultSpaceId || weapon.previousVaultSpaceId || weapon.vaultSpaceId;
  const targetVaultCode =
    vaultSpaces.find(v => v.id === effectiveVaultId)?.code || effectiveVaultId || 'Cofre Principal';

  const handleConfirmReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!serviceDescription.trim()) {
      setErrorMsg('Informe o tipo de serviço que foi realizado na arma.');
      return;
    }
    if (!returnArmorerName.trim()) {
      setErrorMsg('Informe o armeiro responsável pelo recebimento.');
      return;
    }

    // Identificador unificado: manutenção em andamento > pane legada > fallback pela arma
    const targetReceiveId = activeMaint?.id
      ? activeMaint.id
      : activePane?.id
      ? `pane:${activePane.id}`
      : `weapon:${weapon.id}`;

    try {
      setSubmitting(true);
      const res = await storage.receiveWeaponFromMaintenance(targetReceiveId, {
        returnDate,
        returnArmorerName: returnArmorerName.trim(),
        returnServiceDescription: serviceDescription.trim(),
        targetVaultSpaceId: selectedVaultId || undefined
      });

      onSuccess(res);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao concluir manutenção da arma.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 w-full max-w-xl max-h-[92vh] overflow-y-auto shadow-2xl space-y-4 my-auto">

        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center space-x-3">
            <div
              className={`p-2.5 rounded-xl border ${
                isPaneFlow
                  ? 'bg-red-500/15 border-red-500/35 text-red-400'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              }`}
            >
              {isPaneFlow ? <AlertTriangle className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">
                {isPaneFlow
                  ? 'Receber Arma com Pane e Concluir Manutenção'
                  : 'Receber Arma da Manutenção'}
              </h3>
              <p className="text-xs text-slate-400 font-mono">
                {weapon.manufacturer} {weapon.model} • Nº de Série:{' '}
                <span className="text-amber-400 font-bold">{weapon.serialNumber}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-100 p-1.5 rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <TopLayerAlert type="error" message={errorMsg} onClose={() => setErrorMsg('')} />

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Localizando registro de manutenção...
          </div>
        ) : (
          <form onSubmit={handleConfirmReceive} className="space-y-4">

            {/* Resumo: Pane em Aula vs. Envio para Manutenção */}
            {activePane ? (
              <div className="p-3.5 bg-red-950/20 border border-red-500/30 rounded-xl space-y-2.5 text-xs">
                <div className="flex items-center justify-between border-b border-red-500/20 pb-2">
                  <span className="font-bold text-red-300 uppercase tracking-wider text-[11px] flex items-center space-x-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Dados da Pane Registrada em Aula</span>
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/15 text-red-300 border border-red-500/35">
                    Pane em Aula CFTP
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Defeito Relatado:</span>
                    <span className="text-red-300 font-bold">{activePane.defeitoTipo}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Professor que Relatou:</span>
                    <span className="text-slate-200 font-semibold">{activePane.professorRelatoNome}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Data do Registro:</span>
                    <span className="font-mono text-slate-200 font-semibold">
                      {activePane.createdAt ? formatTimestamp(activePane.createdAt) : 'Recente'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Caixa de Origem:</span>
                    <span className="text-slate-200 font-semibold">{activePane.caixaNome || 'N/I'}</span>
                  </div>

                  {activePane.defeitoDescricao && (
                    <div className="col-span-2 bg-slate-950/70 p-2 rounded-lg border border-slate-800 text-slate-300">
                      <span className="text-slate-400 block text-[10px] font-bold uppercase mb-0.5">
                        Observação do Professor:
                      </span>
                      <p className="italic">{activePane.defeitoDescricao}</p>
                    </div>
                  )}

                  <div className="col-span-2 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 text-amber-200 flex items-center justify-between gap-2">
                    <span>Tiros acumulados a somar automaticamente no histórico da arma:</span>
                    <strong className="font-mono text-amber-300 text-xs shrink-0">
                      +{activePane.tirosAcumuladosTotal} disparo(s)
                    </strong>
                  </div>
                </div>
              </div>
            ) : activeMaint ? (
              <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl space-y-2 text-xs">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="font-bold text-amber-400 uppercase tracking-wider text-[11px] flex items-center space-x-1.5">
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Dados do Envio para Manutenção</span>
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                    {activeMaint.type === 'Externa' ? 'Manutenção Externa' : 'Manutenção Interna'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Data de Envio:</span>
                    <span className="font-mono text-slate-200 font-semibold">
                      {activeMaint.sentDate ? formatTimestamp(activeMaint.sentDate) : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Armeiro do Envio:</span>
                    <span className="text-slate-200 font-semibold">{activeMaint.sentArmorerName || 'N/A'}</span>
                  </div>
                  {activeMaint.type === 'Externa' && activeMaint.workshopName && (
                    <div className="col-span-2 p-2.5 bg-purple-950/20 border border-purple-900/30 rounded-lg space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-purple-300 font-bold text-[11px] flex items-center space-x-1.5">
                          <Building className="w-3.5 h-3.5" />
                          <span>
                            Armeria: {activeMaint.workshopName}{' '}
                            {activeMaint.workshopCity ? `(${activeMaint.workshopCity} - ${activeMaint.workshopState})` : ''}
                          </span>
                        </span>
                        {activeMaint.workshopCredenciamentoPf && (
                          <span className="text-[10px] text-purple-300 font-mono bg-purple-900/40 px-2 py-0.5 rounded border border-purple-700/50 flex items-center space-x-1">
                            <Shield className="w-3 h-3 text-purple-400" />
                            <span>Cred. PF: {activeMaint.workshopCredenciamentoPf}</span>
                          </span>
                        )}
                      </div>
                      {activeMaint.workshopArmorerName && (
                        <div className="text-[11px] text-slate-300 flex items-center space-x-1">
                          <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            Armeiro da Armeria: <strong className="text-slate-100">{activeMaint.workshopArmorerName}</strong>
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  {activeMaint.sentDescription && activeMaint.type === 'Interna' && (
                    <div className="col-span-2 bg-slate-900/60 p-2 rounded-lg border border-slate-800 text-slate-300">
                      <span className="text-slate-400 block text-[10px] font-bold uppercase mb-0.5">
                        Descrição Informada no Envio:
                      </span>
                      <p className="italic">{activeMaint.sentDescription}</p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-200 space-y-1">
                <div className="font-bold flex items-center space-x-1.5">
                  <Wrench className="w-4 h-4 text-amber-400" />
                  <span>Manutenção em aberto sem ficha prévia de envio</span>
                </div>
                <p className="text-[11px] text-amber-200/80">
                  {(weapon as any).locationNote
                    ? `Observação atual: ${(weapon as any).locationNote}`
                    : 'Ao confirmar abaixo, o serviço realizado será gravado no histórico de manutenções e a arma retornará ao cofre.'}
                </p>
              </div>
            )}

            {/* Target Vault Restoration Notice */}
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2.5">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-bold text-emerald-300">
                      {isPaneFlow ? 'Retorno ao Cofre (Fora da Caixa)' : 'Retorno Automático ao Cofre'}
                    </div>
                    <div className="text-[11px] text-emerald-400/80">
                      {isPaneFlow ? (
                        <>
                          O armamento voltará ao cofre{' '}
                          <strong className="text-emerald-300 font-mono">{targetVaultCode}</strong> e não retornará
                          automaticamente à caixa de aula até inclusão manual.
                        </>
                      ) : (
                        <>
                          O armamento retornará automaticamente para o local de guarda:{' '}
                          <strong className="text-emerald-300 font-mono">{targetVaultCode}</strong>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] uppercase font-bold px-2 py-1 bg-emerald-500/20 text-emerald-300 rounded font-mono shrink-0">
                  STATUS: No Cofre
                </span>
              </div>

              {isPaneFlow && selectableVaults.length > 0 && (
                <div className="pt-2 border-t border-emerald-500/20">
                  <label className="block text-[10px] font-semibold text-emerald-300 uppercase tracking-wider mb-1">
                    Cofre de Destino após Manutenção
                  </label>
                  <select
                    value={selectedVaultId}
                    onChange={(e) => setSelectedVaultId(e.target.value)}
                    className="w-full bg-slate-950 border border-emerald-500/30 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                  >
                    <option value="">Cofre de origem original ({targetVaultCode})</option>
                    {selectableVaults.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.code} {v.shortDescription ? `— ${v.shortDescription}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Form Inputs: Armeiro, Data, Tipo de Serviço Realizado */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Data de Recebimento *
                </label>
                <div className="relative">
                  <input
                    type="date"
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs font-mono text-slate-100 focus:border-amber-500 focus:outline-none"
                    required
                  />
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-3" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                    Armeiro que Recebeu *
                  </label>
                  <span className="text-[10px] text-slate-400">Selecione ou digite</span>
                </div>
                <div className="space-y-1.5">
                  <select
                    value={selectedArmorerUserId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedArmorerUserId(val);
                      if (val !== 'MANUAL' && val) {
                        const found = registeredArmorers.find(u => u.id === val);
                        if (found) setReturnArmorerName(found.name);
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none font-medium"
                  >
                    <option value="">-- Selecionar da lista de Armeiros Cadastrados --</option>
                    {registeredArmorers.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.name} (MASP: {u.masp} • {u.cargo || u.role})
                      </option>
                    ))}
                    <option value="MANUAL">Digitar armeiro manualmente...</option>
                  </select>

                  <div className="relative">
                    <input
                      type="text"
                      value={returnArmorerName}
                      onChange={(e) => {
                        setReturnArmorerName(e.target.value);
                        if (selectedArmorerUserId !== 'MANUAL') {
                          const matches =
                            registeredArmorers.find(u => u.id === selectedArmorerUserId)?.name === e.target.value;
                          if (!matches) setSelectedArmorerUserId('MANUAL');
                        }
                      }}
                      placeholder="Nome do armeiro que recebeu..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                      required
                    />
                    <UserCheck className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  </div>
                </div>
              </div>
            </div>

            {/* Campo de texto: Descrição da Manutenção Realizada */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Descrição da Manutenção Realizada *
              </label>
              <textarea
                rows={4}
                value={serviceDescription}
                onChange={(e) => setServiceDescription(e.target.value)}
                placeholder={
                  isPaneFlow
                    ? 'Ex: Substituição da mola do extrator, limpeza de câmara e teste funcional em estande sem novas panes; arma liberada para retorno ao cofre.'
                    : 'Ex: Realizada troca do percursor e mola recuperadora; efetuado ajuste no extrator; arma testada com 20 disparos em estande sem ocorrência de pane; aprovada para retorno ao serviço operacional.'
                }
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none leading-relaxed"
                required
              />
              <span className="text-[10px] text-slate-400 block mt-1">
                Informe o laudo técnico do serviço efetuado, trocas efetuadas e observações de testes pela armeria para retorno ao cofre.
              </span>
            </div>

            {/* Actions */}
            <div className="pt-3 border-t border-slate-800 flex items-center justify-end space-x-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200 transition"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition flex items-center space-x-1.5 shadow"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Confirmando...'
                    : isPaneFlow
                    ? 'Concluir Manutenção da Pane e Retornar ao Cofre'
                    : 'Confirmar Recebimento e Retornar ao Cofre'}
                </span>
              </button>
            </div>

          </form>
        )}

      </div>
    </div>
  );
};
