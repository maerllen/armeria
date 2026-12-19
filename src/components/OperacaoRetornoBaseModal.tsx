import React, { useMemo, useState } from 'react';
import { Clock, X, Save, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { storage } from '../services/storage';
import { computeTravelMinutes } from './OperacaoPopLogisticaSection';

export interface OperacaoRetornoBaseModalProps {
  tipo: 'POLICIAL' | 'CAT' | 'CANIL';
  reportId: string;
  reportTitle?: string;
  dataSaidaBase?: string;
  horaSaidaBase?: string;
  initialData?: string;
  initialHora?: string;
  createdAt?: string;
  isGeral?: boolean;
  onClose: () => void;
  onSaved: (updated: {
    dataRetornoBase: string;
    horaRetornoBase: string;
    tempoViagemIntegralMin: number | null;
    horasDisponiveisOperacao: number | null;
    retornoBaseAtualizadoEm: string;
  }) => void;
}

const WINDOW_96H_MS = 96 * 60 * 60 * 1000;

export function getRetornoBaseRemainingHours(createdAt?: string): {
  withinWindow: boolean;
  remainingHours: number;
} {
  if (!createdAt) return { withinWindow: true, remainingHours: 96 };
  const ms = Date.parse(createdAt);
  if (!Number.isFinite(ms)) return { withinWindow: true, remainingHours: 96 };
  const diff = WINDOW_96H_MS - (Date.now() - ms);
  if (diff <= 0) return { withinWindow: false, remainingHours: 0 };
  return {
    withinWindow: true,
    remainingHours: Math.max(1, Math.ceil(diff / (60 * 60 * 1000)))
  };
}

export const OperacaoRetornoBaseModal: React.FC<OperacaoRetornoBaseModalProps> = ({
  tipo,
  reportId,
  reportTitle,
  dataSaidaBase,
  horaSaidaBase,
  initialData,
  initialHora,
  createdAt,
  isGeral = false,
  onClose,
  onSaved
}) => {
  const todayBr = useMemo(() => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const map: Record<string, string> = {};
    for (const p of parts) map[p.type] = p.value;
    return `${map.year}-${map.month}-${map.day}`;
  }, []);

  const [dataRetorno, setDataRetorno] = useState<string>(
    initialData ? String(initialData).slice(0, 10) : todayBr
  );
  const [horaRetorno, setHoraRetorno] = useState<string>(
    initialHora ? String(initialHora).slice(0, 5) : ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const windowInfo = useMemo(() => getRetornoBaseRemainingHours(createdAt), [createdAt]);
  const previewTravel = useMemo(
    () => computeTravelMinutes(dataSaidaBase, horaSaidaBase, dataRetorno, horaRetorno),
    [dataSaidaBase, horaSaidaBase, dataRetorno, horaRetorno]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!dataRetorno || !horaRetorno) {
      setError('Informe a data e a hora da chegada na base.');
      return;
    }
    if (!isGeral && !windowInfo.withinWindow) {
      setError('Prazo de 96 horas após o salvamento da operação expirado.');
      return;
    }

    setSaving(true);
    try {
      const res = await storage.updateOperationBaseArrival(tipo, reportId, {
        dataRetornoBase: dataRetorno,
        horaRetornoBase: horaRetorno
      });
      if (!res.success || !res.data) {
        setError(res.error || 'Erro ao atualizar chegada na base.');
        return;
      }
      onSaved(res.data);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden text-xs"
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-amber-400 uppercase tracking-wider flex items-center gap-2">
              <Clock className="w-4 h-4" />
              <span>Informar Chegada na Base</span>
            </h3>
            {reportTitle && <p className="text-[11px] text-slate-400 mt-0.5">{reportTitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-[11px] text-slate-300 space-y-1">
            {isGeral ? (
              <div className="text-emerald-300 font-bold">
                Perfil Geral: atualização liberada sem restrição de janela.
              </div>
            ) : windowInfo.withinWindow ? (
              <div className="text-amber-300 font-bold">
                Prazo restante para informar/atualizar chegada na base: ~{windowInfo.remainingHours}h (limite de 96 horas).
              </div>
            ) : (
              <div className="text-red-300 font-bold">
                O prazo de 96 horas após o salvamento desta operação já expirou.
              </div>
            )}
            {dataSaidaBase && (
              <div className="text-slate-400">
                Saída da Base registrada: <strong className="text-slate-200">{dataSaidaBase}</strong>
                {horaSaidaBase ? ` às ${horaSaidaBase}` : ''}
              </div>
            )}
          </div>

          {error && (
            <div className="bg-red-950/50 border border-red-500/40 rounded-xl p-3 text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">
                Data da Chegada na Base *
              </label>
              <input
                type="date"
                required
                value={dataRetorno}
                onChange={e => setDataRetorno(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">
                Hora da Chegada na Base *
              </label>
              <input
                type="time"
                required
                value={horaRetorno}
                onChange={e => setHoraRetorno(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
              />
            </div>
          </div>

          {previewTravel && (
            <div className="bg-emerald-950/30 border border-emerald-500/40 rounded-xl p-3 text-emerald-200 flex items-center gap-2 font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Tempo Integral Recalculado: {previewTravel.label}</span>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || (!isGeral && !windowInfo.withinWindow)}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold inline-flex items-center gap-1.5"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Salvar Chegada na Base</span>
          </button>
        </div>
      </form>
    </div>
  );
};
