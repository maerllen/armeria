import React, { useMemo, useState } from 'react';
import {
  Material,
  VaultSpace,
  Weapon,
  WEAPON_ACCESSORY_OPTIONS
} from '../types';
import { Plus, Trash2, Package, Wrench, Check, X } from 'lucide-react';

export interface CautelaAddedVaultAccessoryDraft {
  materialId: string;
  materialNome: string;
  tipoAcessorio?: string;
  localGuarda?: string | null;
  numeroSerie?: string | null;
  quantidade: number;
  maxDisponivel: number;
}

interface CautelaAcessoriosEditorProps {
  weapon?: Weapon | null;
  materials: Material[];
  vaultSpaces: VaultSpace[];
  retiradosArma: string[];
  onChangeRetiradosArma: (next: string[]) => void;
  adicionadosCofre: CautelaAddedVaultAccessoryDraft[];
  onChangeAdicionadosCofre: (next: CautelaAddedVaultAccessoryDraft[]) => void;
  accent?: 'amber' | 'cyan';
}

const normTxt = (v?: string | null) =>
  String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const ACCESSORY_KEYWORDS = [
  'bandoleira',
  'reddot',
  'red dot',
  'lpvo',
  'holograf',
  'supressor',
  'bipe',
  'acessorio',
  'mira',
  'luneta',
  'otico',
  'lanterna',
  'empunhadura'
];

function inferAccessoryCategory(name?: string | null, tipoNome?: string | null): string {
  const txt = `${normTxt(name)} ${normTxt(tipoNome)}`;
  if (txt.includes('bandoleira')) return 'Bandoleira';
  if (txt.includes('reddot') || txt.includes('red dot')) return 'Reddot';
  if (txt.includes('lpvo')) return 'LPVO';
  if (txt.includes('holograf')) return 'Holográfica';
  if (txt.includes('supressor')) return 'Supressor';
  if (txt.includes('bipe')) return 'Bipé';
  return 'Bandoleira';
}

function isLikelyAccessoryMaterial(m: Material): boolean {
  const txt = `${normTxt(m.nome)} ${normTxt(m.tipoMaterialNome)} ${normTxt(m.observacoes)}`;
  return ACCESSORY_KEYWORDS.some((kw) => txt.includes(kw));
}

export const CautelaAcessoriosEditor: React.FC<CautelaAcessoriosEditorProps> = ({
  weapon,
  materials,
  vaultSpaces,
  retiradosArma,
  onChangeRetiradosArma,
  adicionadosCofre,
  onChangeAdicionadosCofre,
  accent = 'amber'
}) => {
  const [selectedMaterialId, setSelectedMaterialId] = useState('');
  const [selectedTipoAcessorio, setSelectedTipoAcessorio] = useState<string>('Bandoleira');
  const [qtyInput, setQtyInput] = useState<number>(1);
  const [localError, setLocalError] = useState('');

  const weaponAccessories = useMemo(() => {
    if (!weapon) return [];
    return Array.isArray(weapon.acessorios) ? weapon.acessorios : [];
  }, [weapon]);

  const availableVaultMaterials = useMemo(() => {
    const unitId = weapon?.unitId;
    const deptId = weapon?.departmentId;
    const list = (materials || []).filter((m) => {
      if (Number(m.quantidadeDisponivel || 0) <= 0) return false;
      if (unitId && m.unidadeId && m.unidadeId !== unitId) {
        if (deptId && m.departamentoId === deptId) return true;
        return false;
      }
      return true;
    });

    const prioritized = list.filter(isLikelyAccessoryMaterial);
    const others = list.filter((m) => !isLikelyAccessoryMaterial(m));
    return { prioritized, others, all: [...prioritized, ...others] };
  }, [materials, weapon?.unitId, weapon?.departmentId]);

  const selectedMatObj = useMemo(
    () => availableVaultMaterials.all.find((m) => m.id === selectedMaterialId) || null,
    [availableVaultMaterials.all, selectedMaterialId]
  );

  const alreadyAddedQtyForSelected = useMemo(() => {
    if (!selectedMaterialId) return 0;
    return adicionadosCofre
      .filter((a) => a.materialId === selectedMaterialId)
      .reduce((acc, a) => acc + a.quantidade, 0);
  }, [adicionadosCofre, selectedMaterialId]);

  const remainingForSelected = selectedMatObj
    ? Math.max(0, Number(selectedMatObj.quantidadeDisponivel || 0) - alreadyAddedQtyForSelected)
    : 0;

  const toggleRemoveWeaponAccessory = (acc: string) => {
    if (retiradosArma.includes(acc)) {
      onChangeRetiradosArma(retiradosArma.filter((a) => a !== acc));
    } else {
      onChangeRetiradosArma([...retiradosArma, acc]);
    }
  };

  const handleAddFromVault = () => {
    setLocalError('');
    if (!selectedMatObj) {
      setLocalError('Selecione um item disponível no cofre de materiais.');
      return;
    }
    const qty = Math.max(1, Math.trunc(Number(qtyInput || 1)));
    if (qty > remainingForSelected) {
      setLocalError(
        `Saldo insuficiente no cofre de materiais para "${selectedMatObj.nome}" (disponível restante: ${remainingForSelected} un.).`
      );
      return;
    }

    const vaultObj = vaultSpaces.find((v) => v.id === selectedMatObj.vaultSpaceId);
    const localCode = vaultObj?.code || selectedMatObj.localGuarda || 'Cofre de Materiais';

    const existingIdx = adicionadosCofre.findIndex((a) => a.materialId === selectedMatObj.id);
    if (existingIdx >= 0) {
      const next = [...adicionadosCofre];
      next[existingIdx] = {
        ...next[existingIdx],
        quantidade: next[existingIdx].quantidade + qty,
        tipoAcessorio: selectedTipoAcessorio || next[existingIdx].tipoAcessorio
      };
      onChangeAdicionadosCofre(next);
    } else {
      onChangeAdicionadosCofre([
        ...adicionadosCofre,
        {
          materialId: selectedMatObj.id,
          materialNome: selectedMatObj.nome,
          tipoAcessorio: selectedTipoAcessorio,
          localGuarda: localCode,
          numeroSerie: selectedMatObj.numeroSerie || null,
          quantidade: qty,
          maxDisponivel: Number(selectedMatObj.quantidadeDisponivel || 0)
        }
      ]);
    }
    setSelectedMaterialId('');
    setQtyInput(1);
  };

  const handleRemoveVaultAccessory = (materialId: string) => {
    onChangeAdicionadosCofre(adicionadosCofre.filter((a) => a.materialId !== materialId));
  };

  const borderClass = accent === 'cyan' ? 'border-cyan-700/50' : 'border-amber-600/40';
  const titleClass = accent === 'cyan' ? 'text-cyan-300' : 'text-amber-300';

  if (!weapon) return null;

  return (
    <div className={`bg-slate-950 p-3.5 rounded-xl border ${borderClass} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
        <div className="flex items-center gap-2">
          <Wrench className={`w-4 h-4 ${titleClass}`} />
          <span className={`text-xs font-bold uppercase tracking-wider ${titleClass}`}>
            Acessórios da Arma e Cofre de Materiais
          </span>
        </div>
        {weapon.patrimonio && (
          <span className="text-[11px] font-mono text-slate-300 bg-slate-900 border border-slate-700 px-2 py-0.5 rounded-md">
            Patrimônio: <strong>{weapon.patrimonio}</strong>
          </span>
        )}
      </div>

      {weapon.detalhes && (
        <div className="text-[11px] text-slate-300 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
          <span className="text-slate-400 font-semibold uppercase text-[10px] mr-1.5">Detalhes da Arma:</span>
          <span>{weapon.detalhes}</span>
        </div>
      )}

      {/* 1. Acessórios já cadastrados na arma (Armeiro pode retirar para esta cautela) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
            Acessórios acoplados à arma
          </span>
          {weaponAccessories.length > 0 && (
            <span className="text-[10px] text-slate-400">
              Clique em um acessório para retirá-lo nesta cautela
            </span>
          )}
        </div>

        {weaponAccessories.length === 0 ? (
          <p className="text-xs text-slate-500 italic">
            Esta arma não possui acessórios cadastrados.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {weaponAccessories.map((acc) => {
              const isRemoved = retiradosArma.includes(acc);
              return (
                <button
                  key={acc}
                  type="button"
                  onClick={() => toggleRemoveWeaponAccessory(acc)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                    isRemoved
                      ? 'bg-red-950/40 border-red-500/50 text-red-300 line-through'
                      : 'bg-emerald-950/40 border-emerald-500/50 text-emerald-200 hover:bg-emerald-900/40'
                  }`}
                  title={isRemoved ? 'Clique para manter este acessório na arma' : 'Clique para retirar este acessório nesta cautela'}
                >
                  {isRemoved ? <X className="w-3.5 h-3.5 text-red-400" /> : <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  <span>{acc}</span>
                  <span className="text-[10px] opacity-80 no-underline">
                    ({isRemoved ? 'Retirado' : 'Mantido'})
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Acrescentar acessório proveniente do Cofre de Materiais */}
      <div className="pt-2.5 border-t border-slate-800/80 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-emerald-400" />
            <span>Acrescentar acessório do Cofre de Materiais</span>
          </span>
          <span className="text-[10px] text-slate-400">
            {availableVaultMaterials.all.length} item(ns) disponível(is)
          </span>
        </div>

        {availableVaultMaterials.all.length === 0 ? (
          <p className="text-[11px] text-slate-500 italic">
            Não há itens disponíveis no cofre de materiais desta unidade/departamento.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <div className="sm:col-span-3">
              <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                Tipo Acessório
              </label>
              <select
                value={selectedTipoAcessorio}
                onChange={(e) => setSelectedTipoAcessorio(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
              >
                {WEAPON_ACCESSORY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-5">
              <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                Item do Cofre de Materiais
              </label>
              <select
                value={selectedMaterialId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedMaterialId(id);
                  setLocalError('');
                  const mat = availableVaultMaterials.all.find((m) => m.id === id);
                  if (mat) {
                    setSelectedTipoAcessorio(inferAccessoryCategory(mat.nome, mat.tipoMaterialNome));
                  }
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="">Selecione um item do cofre...</option>
                {availableVaultMaterials.prioritized.length > 0 && (
                  <optgroup label="Acessórios / Óticos / Compatíveis">
                    {availableVaultMaterials.prioritized.map((m) => {
                      const vCode = vaultSpaces.find((v) => v.id === m.vaultSpaceId)?.code || m.localGuarda || 'Cofre';
                      return (
                        <option key={m.id} value={m.id}>
                          {m.nome} • Cofre: {vCode} (Disp.: {m.quantidadeDisponivel}){m.numeroSerie ? ` • S/N: ${m.numeroSerie}` : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
                {availableVaultMaterials.others.length > 0 && (
                  <optgroup label="Outros Materiais do Cofre">
                    {availableVaultMaterials.others.map((m) => {
                      const vCode = vaultSpaces.find((v) => v.id === m.vaultSpaceId)?.code || m.localGuarda || 'Cofre';
                      return (
                        <option key={m.id} value={m.id}>
                          {m.nome} • Cofre: {vCode} (Disp.: {m.quantidadeDisponivel}){m.numeroSerie ? ` • S/N: ${m.numeroSerie}` : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                Qtd.
              </label>
              <input
                type="number"
                min={1}
                max={Math.max(1, remainingForSelected)}
                value={qtyInput}
                onChange={(e) => setQtyInput(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-mono"
              />
            </div>

            <div className="sm:col-span-2 flex items-end">
              <button
                type="button"
                onClick={handleAddFromVault}
                disabled={!selectedMaterialId || remainingForSelected <= 0}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-xs px-2.5 py-1.5 rounded-lg transition flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Incluir</span>
              </button>
            </div>
          </div>
        )}

        {localError && (
          <p className="text-[11px] text-red-400 font-medium">{localError}</p>
        )}

        {adicionadosCofre.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {adicionadosCofre.map((item) => (
              <div
                key={item.materialId}
                className="flex items-center justify-between gap-2 bg-slate-900 border border-emerald-500/35 rounded-lg px-3 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-emerald-300">{item.quantidade}x {item.materialNome}</span>
                  {item.tipoAcessorio && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-200 text-[10px] font-semibold">
                      {item.tipoAcessorio}
                    </span>
                  )}
                  <span className="block text-[10px] text-slate-400 font-mono">
                    Origem: {item.localGuarda || 'Cofre de Materiais'}
                    {item.numeroSerie ? ` • Série/Pat.: ${item.numeroSerie}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveVaultAccessory(item.materialId)}
                  className="text-red-400 hover:text-red-300 p-1 rounded hover:bg-red-500/10 shrink-0"
                  title="Remover acessório da cautela"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <p className="text-[10px] text-slate-400">
              Ao confirmar a cautela, o saldo será baixado temporariamente do Cofre de Materiais e retornado automaticamente quando a arma for devolvida.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
