import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FileText,
  FileUp,
  HelpCircle,
  Loader2,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  X
} from 'lucide-react';
import { DesempenhoGrupo, DesempenhoMarcador, ResultadoAptoInapto } from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import {
  calculateDistributedScore,
  isAptoInaptoMarker,
  isTierApto
} from '../utils/desempenhoScoring';
import {
  extractRawTafPdfFromBuffer,
  parseQuotedTimeToSeconds,
  RawPdfOfficerRecord
} from '../utils/desempenhoPdfImport';
import {
  buildTafImportPreview,
  recomputePreviewRowState,
  TafImportRowStatus,
  TafMatchStatus,
  TafPreviewRow
} from '../utils/tafImportMatcher';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

interface ModalImportarTafPdfProps {
  open: boolean;
  onClose: () => void;
  activeGroup: DesempenhoGrupo;
  onSavedToDatabase: (info: {
    fileName: string;
    savedCount: number;
    matchedUsersCount: number;
    unmatchedGroupUsersCount: number;
    recognizedColumns: string[];
  }) => Promise<void>;
  onApplyToGridOnly: (rows: TafPreviewRow[], fileName: string) => void;
  notify: (type: 'success' | 'error', message: string) => void;
}

type PreviewFilterTab =
  | 'TODOS_GRUPO'
  | 'COM_DADO_PDF'
  | 'CONFERENCIA'
  | 'JA_EXISTENTES'
  | 'SEM_DADO_PDF'
  | 'FORA_GRUPO';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function parseTimeInputToSecondsLocal(raw: string): number | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  if (clean.includes(':')) {
    const parts = clean.split(':').map(p => Number(p.trim().replace(',', '.')));
    if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      return Math.max(0, Math.round(parts[0] * 60 + parts[1]));
    }
    return null;
  }
  const quoted = parseQuotedTimeToSeconds(clean);
  if (quoted !== null) return quoted;
  const n = Number(clean.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function matchStatusMeta(status: TafMatchStatus): { label: string; className: string } {
  switch (status) {
    case 'CORRESPONDENCIA_CONFIRMADA':
      return {
        label: 'Correspondência confirmada',
        className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
      };
    case 'CORRESPONDENCIA_APROXIMADA':
      return {
        label: 'Correspondência aproximada',
        className: 'bg-sky-500/15 text-sky-300 border-sky-500/35'
      };
    case 'NECESSITA_CONFERENCIA':
      return {
        label: 'Necessita de conferência',
        className: 'bg-amber-500/15 text-amber-300 border-amber-500/40'
      };
    case 'RESULTADO_ILEGIVEL':
      return {
        label: 'Resultado ilegível',
        className: 'bg-rose-500/15 text-rose-300 border-rose-500/40'
      };
    case 'INDICE_NAO_LOCALIZADO':
      return {
        label: 'Índice não localizado',
        className: 'bg-orange-500/15 text-orange-300 border-orange-500/40'
      };
    case 'REGISTRO_JA_EXISTENTE':
      return {
        label: 'Registro já existente',
        className: 'bg-violet-500/15 text-violet-300 border-violet-500/40'
      };
    case 'SEM_DADO_PDF':
      return {
        label: 'Sem dado no PDF',
        className: 'bg-slate-700/40 text-slate-300 border-slate-600/50'
      };
  }
}

function importStatusMeta(status: TafImportRowStatus): { label: string; className: string } {
  switch (status) {
    case 'PRONTO_IMPORTAR':
      return {
        label: 'Pronto para importar',
        className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      };
    case 'SUBSTITUICAO_AUTORIZADA':
      return {
        label: 'Substituição autorizada',
        className: 'bg-violet-500/20 text-violet-200 border-violet-500/45'
      };
    case 'IGNORADO_JA_EXISTE':
      return {
        label: 'Ignorado (já existe)',
        className: 'bg-slate-800 text-violet-300 border-violet-500/25'
      };
    case 'BLOQUEADO_CONFERENCIA':
      return {
        label: 'Bloqueado (conferência)',
        className: 'bg-amber-500/10 text-amber-300 border-amber-500/30'
      };
    case 'SEM_DADO':
      return {
        label: 'Sem resultado no PDF',
        className: 'bg-slate-800/80 text-slate-400 border-slate-700'
      };
    case 'DESMARCADO':
      return {
        label: 'Não selecionado',
        className: 'bg-slate-800 text-slate-400 border-slate-700'
      };
    case 'SALVO':
      return {
        label: 'Salvo no banco',
        className: 'bg-emerald-600/25 text-emerald-200 border-emerald-400/40'
      };
  }
}

export const ModalImportarTafPdf: React.FC<ModalImportarTafPdfProps> = ({
  open,
  onClose,
  activeGroup,
  onSavedToDatabase,
  onApplyToGridOnly,
  notify
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [engineMode, setEngineMode] = useState<'AI' | 'LOCAL'>('AI');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisStepLabel, setAnalysisStepLabel] = useState('');
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisMeta, setAnalysisMeta] = useState<{
    mode: 'AI' | 'LOCAL';
    pagesScanned: number;
    recognizedColumns: string[];
    modelUsed?: string;
  } | null>(null);

  const [groupRows, setGroupRows] = useState<TafPreviewRow[]>([]);
  const [outsideGroupRows, setOutsideGroupRows] = useState<TafPreviewRow[]>([]);
  const [activeFilter, setActiveFilter] = useState<PreviewFilterTab>('TODOS_GRUPO');
  const [searchTerm, setSearchTerm] = useState('');
  const [savingToDb, setSavingToDb] = useState(false);

  const resetAndDiscardPdf = () => {
    setSelectedFile(null);
    setAnalyzing(false);
    setAnalysisStepLabel('');
    setAnalysisError(null);
    setAnalysisMeta(null);
    setGroupRows([]);
    setOutsideGroupRows([]);
    setActiveFilter('TODOS_GRUPO');
    setSearchTerm('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleCloseAndDiscard = () => {
    resetAndDiscardPdf();
    onClose();
  };

  const runExtractionOnFile = async (file: File, mode: 'AI' | 'LOCAL') => {
    setSelectedFile(file);
    setAnalyzing(true);
    setAnalysisError(null);
    setGroupRows([]);
    setOutsideGroupRows([]);
    setAnalysisMeta(null);

    try {
      const arrayBuffer = await file.arrayBuffer();
      let rawRecords: RawPdfOfficerRecord[] = [];
      let pagesScanned = 1;
      let recognizedColumns: string[] = [];
      let modelUsed: string | undefined;

      if (mode === 'AI') {
        setAnalysisStepLabel('1/3 Enviando PDF para leitura integral por IA...');
        const base64 = arrayBufferToBase64(arrayBuffer);
        setAnalysisStepLabel('2/3 IA interpretando tabelas de TAF e resultados entre parênteses...');
        const aiRes = await storage.analyzeTafPdfWithAi(activeGroup.id, base64);
        if (!aiRes.success) {
          setAnalysisError(aiRes.error || 'Não foi possível concluir a leitura do PDF por IA.');
          return;
        }
        rawRecords = aiRes.records || [];
        pagesScanned = aiRes.pagesDetected || 1;
        modelUsed = aiRes.modelUsed;
        recognizedColumns = Array.from(
          new Set(
            rawRecords.flatMap(r => r.resultados.map(ex => ex.exercicio)).filter(Boolean)
          )
        );
      } else {
        setAnalysisStepLabel('1/3 Extraindo estrutura espacial do PDF digital...');
        const localOut = await extractRawTafPdfFromBuffer(arrayBuffer, pdfWorkerUrl);
        if (localOut.totalTextItems === 0) {
          setAnalysisError(
            'Não foi possível extrair texto selecionável deste PDF (pode ser um arquivo escaneado como imagem). Utilize o modo "Leitura Inteligente por IA".'
          );
          return;
        }
        rawRecords = localOut.records;
        pagesScanned = localOut.pagesScanned;
        recognizedColumns = localOut.recognizedColumns;
      }

      setAnalysisStepLabel('3/3 Identificando policiais, associando índices e verificando duplicidades...');
      const preview = buildTafImportPreview(
        rawRecords,
        activeGroup.participantes,
        activeGroup.marcadores,
        activeGroup.resultados
      );

      setGroupRows(preview.groupRows);
      setOutsideGroupRows(preview.outsideGroupRows);
      setAnalysisMeta({
        mode,
        pagesScanned,
        recognizedColumns,
        modelUsed
      });
      setActiveFilter('TODOS_GRUPO');
    } catch (err: any) {
      setAnalysisError(err?.message || 'Erro inesperado ao processar o arquivo PDF.');
    } finally {
      setAnalyzing(false);
      setAnalysisStepLabel('');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setAnalysisError('Selecione um arquivo válido no formato PDF (.pdf).');
      return;
    }
    await runExtractionOnFile(file, engineMode);
  };

  const updateRow = (rowId: string, updater: (row: TafPreviewRow) => TafPreviewRow) => {
    setGroupRows(prev =>
      prev.map(r => {
        if (r.rowId !== rowId) return r;
        const updated = updater(r);
        return recomputePreviewRowState(
          updated,
          activeGroup.participantes,
          activeGroup.marcadores,
          activeGroup.resultados
        );
      })
    );
  };

  const promoteOutsideRowToGroup = (outsideRow: TafPreviewRow, targetUsuarioId: string) => {
    if (!targetUsuarioId) return;
    const promoted = recomputePreviewRowState(
      {
        ...outsideRow,
        isGroupRow: true,
        usuarioId: targetUsuarioId,
        manualOverride: true,
        selected: true
      },
      activeGroup.participantes,
      activeGroup.marcadores,
      activeGroup.resultados
    );
    setOutsideGroupRows(prev => prev.filter(r => r.rowId !== outsideRow.rowId));
    setGroupRows(prev => {
      // Replace any empty SEM_DADO_PDF placeholder for the same (usuarioId, marcadorId)
      const withoutPlaceholder = promoted.marcadorId
        ? prev.filter(
            r =>
              !(
                r.matchStatus === 'SEM_DADO_PDF' &&
                r.usuarioId === promoted.usuarioId &&
                r.marcadorId === promoted.marcadorId
              )
          )
        : prev;
      return [promoted, ...withoutPlaceholder];
    });
    setActiveFilter('TODOS_GRUPO');
  };

  const liveStats = useMemo(() => {
    const confirmados = groupRows.filter(r => r.matchStatus === 'CORRESPONDENCIA_CONFIRMADA').length;
    const aproximados = groupRows.filter(r => r.matchStatus === 'CORRESPONDENCIA_APROXIMADA').length;
    const conferencia = groupRows.filter(
      r =>
        r.matchStatus === 'NECESSITA_CONFERENCIA' ||
        r.matchStatus === 'RESULTADO_ILEGIVEL' ||
        r.matchStatus === 'INDICE_NAO_LOCALIZADO'
    ).length;
    const jaExistentes = groupRows.filter(r => r.matchStatus === 'REGISTRO_JA_EXISTENTE').length;
    const semDadoPdf = groupRows.filter(r => r.matchStatus === 'SEM_DADO_PDF').length;
    const selecionados = groupRows.filter(
      r =>
        r.selected &&
        (r.importStatus === 'PRONTO_IMPORTAR' || r.importStatus === 'SUBSTITUICAO_AUTORIZADA')
    ).length;
    return {
      total: groupRows.length,
      comDado: groupRows.length - semDadoPdf,
      confirmados,
      aproximados,
      conferencia,
      jaExistentes,
      semDadoPdf,
      selecionados,
      foraGrupo: outsideGroupRows.length
    };
  }, [groupRows, outsideGroupRows]);

  const displayedRows = useMemo(() => {
    const base = activeFilter === 'FORA_GRUPO' ? outsideGroupRows : groupRows;
    const q = searchTerm.trim().toLowerCase();
    return base.filter(row => {
      if (activeFilter === 'COM_DADO_PDF' && row.matchStatus === 'SEM_DADO_PDF') return false;
      if (
        activeFilter === 'CONFERENCIA' &&
        row.matchStatus !== 'NECESSITA_CONFERENCIA' &&
        row.matchStatus !== 'RESULTADO_ILEGIVEL' &&
        row.matchStatus !== 'INDICE_NAO_LOCALIZADO' &&
        row.matchStatus !== 'CORRESPONDENCIA_APROXIMADA'
      ) {
        return false;
      }
      if (activeFilter === 'JA_EXISTENTES' && row.matchStatus !== 'REGISTRO_JA_EXISTENTE') return false;
      if (activeFilter === 'SEM_DADO_PDF' && row.matchStatus !== 'SEM_DADO_PDF') return false;

      if (q) {
        const hay = `${row.pdfNome} ${row.usuarioNome} ${row.pdfMasp} ${row.usuarioMasp} ${row.pdfExercicio} ${row.marcadorNome} ${row.valorEditado}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeFilter, groupRows, outsideGroupRows, searchTerm]);

  const getSelectedValidRows = (): { rows: TafPreviewRow[]; duplicateError?: string } => {
    const chosen = groupRows.filter(
      r =>
        r.selected &&
        r.usuarioId &&
        r.marcadorId &&
        (r.importStatus === 'PRONTO_IMPORTAR' || r.importStatus === 'SUBSTITUICAO_AUTORIZADA')
    );

    const seenKeys = new Map<string, TafPreviewRow>();
    for (const row of chosen) {
      const k = `${row.usuarioId}__${row.marcadorId}`;
      if (seenKeys.has(k)) {
        return {
          rows: [],
          duplicateError: `Duplicidade detectada na seleção para "${row.usuarioNome}" no índice "${row.marcadorNome}". Desmarque um dos registros repetidos antes de confirmar.`
        };
      }
      seenKeys.set(k, row);
    }
    return { rows: chosen };
  };

  const handleSelectAllConfirmed = () => {
    setGroupRows(prev =>
      prev.map(r => {
        if (
          r.matchStatus === 'CORRESPONDENCIA_CONFIRMADA' ||
          r.matchStatus === 'CORRESPONDENCIA_APROXIMADA'
        ) {
          return recomputePreviewRowState(
            { ...r, selected: true },
            activeGroup.participantes,
            activeGroup.marcadores,
            activeGroup.resultados
          );
        }
        return r;
      })
    );
  };

  const handleDeselectAll = () => {
    setGroupRows(prev =>
      prev.map(r =>
        recomputePreviewRowState(
          { ...r, selected: false, allowOverwrite: false },
          activeGroup.participantes,
          activeGroup.marcadores,
          activeGroup.resultados
        )
      )
    );
  };

  const handleConfirmAndSaveToDatabase = async () => {
    const { rows: chosen, duplicateError } = getSelectedValidRows();
    if (duplicateError) {
      notify('error', duplicateError);
      return;
    }
    if (chosen.length === 0) {
      notify('error', 'Selecione ao menos um resultado válido para confirmar e salvar no banco de dados.');
      return;
    }

    const markersById = new Map<string, DesempenhoMarcador>(
      activeGroup.marcadores.map(m => [m.id, m])
    );

    const payload: Array<{
      usuarioId: string;
      marcadorId: string;
      valorMarca?: number | null;
      tempoSegundos?: number | null;
      notaObtida: number;
      resultadoApto?: ResultadoAptoInapto | null;
      ausente?: boolean;
      ausenciaInformada?: boolean | null;
      tirosEfetuados?: number | null;
      acertosTiros?: number | null;
      observacoes?: string | null;
    }> = [];

    const missingManualScoreMarkers: string[] = [];

    for (const row of chosen) {
      const m = row.marcadorId ? markersById.get(row.marcadorId) : undefined;
      if (!m || !row.usuarioId) continue;

      const isAptoMarker = isAptoInaptoMarker(m);
      const hasAutoDist = Boolean(
        m.usaDistribuicaoNota &&
          m.fatorDistribuicao &&
          m.regrasDistribuicao &&
          m.regrasDistribuicao.length > 0
      );
      const isMixedDriver = hasAutoDist && m.fatorDistribuicao === 'MARCA_TEMPO';
      const acceptsTime = Boolean(m.usaTempo || isMixedDriver || m.fatorDistribuicao === 'TEMPO');

      let valorMarca: number | null =
        row.valorMarca !== undefined && row.valorMarca !== '' && Number.isFinite(Number(row.valorMarca))
          ? Number(row.valorMarca)
          : null;
      let tempoSegundos: number | null =
        acceptsTime && row.tempoInput ? parseTimeInputToSecondsLocal(row.tempoInput) : null;
      let resultadoApto: ResultadoAptoInapto | null = row.resultadoApto || null;

      // For Apto/Inapto markers with auto-distribution tiers, fill tier guide inputs if needed
      if (resultadoApto && isAptoMarker && hasAutoDist && m.regrasDistribuicao) {
        const targetMarcaApto = (row.natacao50m || resultadoApto) === 'APTO';
        const targetTempoApto = (row.flutuacao5m || resultadoApto) === 'APTO';
        if ((m.fatorDistribuicao === 'MARCA' || isMixedDriver) && valorMarca === null) {
          const marcaTier = m.regrasDistribuicao.find(
            t =>
              (t.tipo === 'MARCA' || (!t.tipo && !isMixedDriver)) &&
              isTierApto(t) === targetMarcaApto
          );
          if (marcaTier && Number.isFinite(Number(marcaTier.valor))) {
            valorMarca = Number(marcaTier.valor);
          }
        }
        if ((m.fatorDistribuicao === 'TEMPO' || isMixedDriver) && tempoSegundos === null) {
          const tempoTier = m.regrasDistribuicao.find(
            t =>
              (t.tipo === 'TEMPO' || (!t.tipo && !isMixedDriver)) &&
              isTierApto(t) === targetTempoApto
          );
          const sec =
            tempoTier?.tempoSegundos != null
              ? Number(tempoTier.tempoSegundos)
              : tempoTier?.valor != null
              ? Number(tempoTier.valor)
              : null;
          if (sec !== null && Number.isFinite(sec)) {
            tempoSegundos = sec;
          }
        }
      }

      let notaObtida: number | null = null;
      if (hasAutoDist) {
        const dist = calculateDistributedScore(m, valorMarca, tempoSegundos, null);
        if (dist.hasInput && dist.nota !== null) {
          notaObtida = dist.nota;
          if (isAptoMarker && dist.resultadoApto) {
            resultadoApto = dist.resultadoApto;
          }
        }
      }

      if (notaObtida === null) {
        if (isAptoMarker && resultadoApto) {
          notaObtida = resultadoApto === 'APTO' ? 1 : 0;
        } else {
          // Existing marker has no automatic distribution table: do NOT invent a score; fill on grid instead
          missingManualScoreMarkers.push(`${row.usuarioNome} — ${m.nome}`);
          continue;
        }
      }

      payload.push({
        usuarioId: row.usuarioId,
        marcadorId: m.id,
        valorMarca,
        tempoSegundos,
        notaObtida,
        resultadoApto,
        ausente: false,
        ausenciaInformada: null,
        tirosEfetuados: null,
        acertosTiros: null,
        observacoes: row.pdfObservacao || null
      });
    }

    if (payload.length === 0 && missingManualScoreMarkers.length > 0) {
      // Apply to grid so user can review/complete manual scores if marker has no distribution table
      onApplyToGridOnly(chosen, selectedFile?.name || 'TAF.pdf');
      notify(
        'error',
        'Os marcadores selecionados não possuem tabela de pontuação automática. Os valores foram preenchidos na grade para você revisar a nota e clicar em Salvar Resultados.'
      );
      handleCloseAndDiscard();
      return;
    }

    setSavingToDb(true);
    try {
      const res = await storage.saveDesempenhoGrupoResultados(activeGroup.id, payload);
      if (!res.success) {
        notify('error', res.error || 'Erro ao gravar resultados importados no banco de dados.');
        return;
      }

      // Also apply any remaining items without auto-score to grid if mixed
      if (missingManualScoreMarkers.length > 0) {
        onApplyToGridOnly(chosen, selectedFile?.name || 'TAF.pdf');
      }

      const uniqueUsers = new Set(payload.map(p => p.usuarioId));
      const savedFileName = selectedFile?.name || 'TAF.pdf';
      const cols = analysisMeta?.recognizedColumns || [];

      // Step 9: Discard PDF ONLY after confirmation and database save succeeded!
      resetAndDiscardPdf();

      await onSavedToDatabase({
        fileName: savedFileName,
        savedCount: res.savedCount || payload.length,
        matchedUsersCount: uniqueUsers.size,
        unmatchedGroupUsersCount: Math.max(0, activeGroup.participantes.length - uniqueUsers.size),
        recognizedColumns: cols
      });

      onClose();
    } finally {
      setSavingToDb(false);
    }
  };

  const handleApplyToGrid = () => {
    const { rows: chosen, duplicateError } = getSelectedValidRows();
    if (duplicateError) {
      notify('error', duplicateError);
      return;
    }
    if (chosen.length === 0) {
      notify('error', 'Selecione ao menos um resultado válido para aplicar na grade.');
      return;
    }
    onApplyToGridOnly(chosen, selectedFile?.name || 'TAF.pdf');
    resetAndDiscardPdf();
    onClose();
  };

  if (!open) return null;

  const hasPreviewData = groupRows.length > 0 || outsideGroupRows.length > 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-slate-900 border border-slate-700 w-full max-w-[96vw] xl:max-w-7xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/35 flex items-center justify-center shrink-0">
              <FileUp className="w-5 h-5 text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-white tracking-tight truncate">
                IMPORTAR RESULTADOS DE TAF POR PDF
              </h3>
              <p className="text-xs text-slate-400 truncate">
                Grupo: <strong className="text-slate-200">{activeGroup.nomeGrupo}</strong> •{' '}
                {activeGroup.participantes.length} policial(is) • {activeGroup.marcadores.length} índice(s) do grupo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseAndDiscard}
            disabled={savingToDb}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            title="Fechar e descartar PDF"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Etapa 1: Upload / Engine selector */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={analyzing || savingToDb}
                  onClick={() => setEngineMode('AI')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    engineMode === 'AI'
                      ? 'bg-indigo-600/20 border-indigo-400/60 text-indigo-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Leitura Inteligente por IA (Recomendado)</span>
                </button>
                <button
                  type="button"
                  disabled={analyzing || savingToDb}
                  onClick={() => setEngineMode('LOCAL')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    engineMode === 'LOCAL'
                      ? 'bg-emerald-600/20 border-emerald-400/60 text-emerald-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Leitura Estruturada Local (PDF Digital)</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={analyzing || savingToDb}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <FileUp className="w-4 h-4" />
                  <span>{selectedFile ? 'Selecionar Outro PDF' : 'Selecionar Arquivo PDF do TAF'}</span>
                </button>

                {selectedFile && !analyzing && (
                  <button
                    type="button"
                    disabled={savingToDb}
                    onClick={() => runExtractionOnFile(selectedFile, engineMode)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-semibold transition cursor-pointer"
                  >
                    <span>Reprocessar ({engineMode === 'AI' ? 'IA' : 'Local'})</span>
                  </button>
                )}
              </div>
            </div>

            {selectedFile && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-xs">
                <div className="flex items-center gap-2 text-slate-300 min-w-0">
                  <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="font-semibold text-white truncate">{selectedFile.name}</span>
                  <span className="text-slate-500">
                    ({(selectedFile.size / 1024 / 1024).toFixed(2)} MB)
                  </span>
                  {analysisMeta && (
                    <span className="text-slate-400">
                      • {analysisMeta.pagesScanned} página(s) analisada(s) via{' '}
                      <strong className="text-indigo-300">
                        {analysisMeta.mode === 'AI' ? 'IA Gemini' : 'Extrator Local'}
                      </strong>
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-slate-400">
                  O PDF permanece em memória apenas durante a conferência e será descartado após salvar ou cancelar.
                </span>
              </div>
            )}

            {!selectedFile && !analyzing && (
              <div className="text-xs text-slate-400 leading-relaxed pt-1">
                Envie o relatório oficial do TAF em PDF. O sistema extrai exclusivamente os valores individuais registrados entre parênteses <code className="text-amber-300 font-mono">( )</code> na linha de cada policial, associa semanticamente aos índices cadastrados neste grupo (mostrando <strong>todos os índices do grupo</strong> na conferência, mesmo os que não constarem no PDF) e protege contra duplicidades e substituições sem autorização.
              </div>
            )}
          </div>

          {/* Loading state */}
          {analyzing && (
            <div className="bg-indigo-950/30 border border-indigo-500/35 rounded-xl p-8 flex flex-col items-center justify-center text-center gap-3">
              <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
              <div className="text-sm font-bold text-white">Analisando relatório TAF em PDF...</div>
              <div className="text-xs text-indigo-200">{analysisStepLabel || 'Processando documento...'}</div>
            </div>
          )}

          {/* Error state (never silently masked!) */}
          {analysisError && !analyzing && (
            <div className="bg-rose-950/40 border border-rose-500/45 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-rose-100">Falha na leitura do PDF</div>
                  <p className="mt-0.5 leading-relaxed">{analysisError}</p>
                </div>
              </div>
              {selectedFile && engineMode === 'AI' && (
                <button
                  type="button"
                  onClick={() => {
                    setEngineMode('LOCAL');
                    runExtractionOnFile(selectedFile, 'LOCAL');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Tentar Leitura Local (PDF Digital)
                </button>
              )}
            </div>
          )}

          {/* Etapa 2: Pré-visualização e Conferência */}
          {hasPreviewData && !analyzing && (
            <>
              {/* KPI Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                    Índices do Grupo
                  </div>
                  <div className="text-lg font-black text-white mt-0.5">{liveStats.total}</div>
                  <div className="text-[10px] text-slate-500">
                    {liveStats.comDado} com dado • {liveStats.semDadoPdf} sem dado
                  </div>
                </div>
                <div className="bg-emerald-950/25 border border-emerald-500/30 rounded-xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">
                    Confirmados
                  </div>
                  <div className="text-lg font-black text-emerald-300 mt-0.5">{liveStats.confirmados}</div>
                  <div className="text-[10px] text-emerald-400/70">Prontos para importar</div>
                </div>
                <div className="bg-sky-950/25 border border-sky-500/30 rounded-xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-sky-300 font-bold">
                    Aproximados
                  </div>
                  <div className="text-lg font-black text-sky-300 mt-0.5">{liveStats.aproximados}</div>
                  <div className="text-[10px] text-sky-400/70">Revisar similaridade</div>
                </div>
                <div className="bg-amber-950/25 border border-amber-500/30 rounded-xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                    Conferência / Alertas
                  </div>
                  <div className="text-lg font-black text-amber-300 mt-0.5">{liveStats.conferencia}</div>
                  <div className="text-[10px] text-amber-400/70">Bloqueados até revisão</div>
                </div>
                <div className="bg-violet-950/25 border border-violet-500/30 rounded-xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-violet-300 font-bold">
                    Já Existentes
                  </div>
                  <div className="text-lg font-black text-violet-300 mt-0.5">{liveStats.jaExistentes}</div>
                  <div className="text-[10px] text-violet-400/70">Protegidos contra sobrescrita</div>
                </div>
                <div className="bg-indigo-950/35 border border-indigo-500/40 rounded-xl px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-indigo-300 font-bold">
                    Selecionados
                  </div>
                  <div className="text-lg font-black text-indigo-200 mt-0.5">{liveStats.selecionados}</div>
                  <div className="text-[10px] text-indigo-300/80">Serão inseridos ao confirmar</div>
                </div>
              </div>

              {/* Filter tabs + Search + Bulk selection */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'TODOS_GRUPO', label: `Todos do Grupo (${liveStats.total})` },
                      { id: 'COM_DADO_PDF', label: `Com Dado no PDF (${liveStats.comDado})` },
                      { id: 'CONFERENCIA', label: `Conferência (${liveStats.conferencia + liveStats.aproximados})` },
                      { id: 'JA_EXISTENTES', label: `Já Existentes (${liveStats.jaExistentes})` },
                      { id: 'SEM_DADO_PDF', label: `Sem Dado no PDF (${liveStats.semDadoPdf})` },
                      ...(liveStats.foraGrupo > 0
                        ? [{ id: 'FORA_GRUPO', label: `Outros no PDF (${liveStats.foraGrupo})` }]
                        : [])
                    ] as Array<{ id: PreviewFilterTab; label: string }>
                  ).map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                        activeFilter === tab.id
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      placeholder="Filtrar policial, MASP ou índice..."
                      className="bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400 w-56"
                    />
                  </div>
                  {activeFilter !== 'FORA_GRUPO' && (
                    <>
                      <button
                        type="button"
                        onClick={handleSelectAllConfirmed}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 text-[11px] font-bold cursor-pointer"
                      >
                        Marcar Válidos
                      </button>
                      <button
                        type="button"
                        onClick={handleDeselectAll}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[11px] font-bold cursor-pointer"
                      >
                        Desmarcar Todos
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Main Preview & Manual Review Table */}
              <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/60">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[1100px]">
                    <thead>
                      <tr className="bg-slate-950 text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-800">
                        <th className="p-2.5 w-10 text-center">Sel.</th>
                        <th className="p-2.5">Nome identificado no PDF</th>
                        <th className="p-2.5">Usuário localizado no sistema</th>
                        <th className="p-2.5">MASP</th>
                        <th className="p-2.5">Exercício identificado</th>
                        <th className="p-2.5">Índice de destino</th>
                        <th className="p-2.5">Valor extraído</th>
                        <th className="p-2.5">Status da correspondência</th>
                        <th className="p-2.5">Status da importação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 text-xs">
                      {displayedRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="p-8 text-center text-slate-400">
                            Nenhum registro encontrado para o filtro atual.
                          </td>
                        </tr>
                      ) : (
                        displayedRows.map(row => {
                          const mMeta = matchStatusMeta(row.matchStatus);
                          const iMeta = importStatusMeta(row.importStatus);
                          const isOutside = activeFilter === 'FORA_GRUPO';
                          const isBlocked =
                            row.matchStatus === 'NECESSITA_CONFERENCIA' ||
                            row.matchStatus === 'RESULTADO_ILEGIVEL' ||
                            row.matchStatus === 'INDICE_NAO_LOCALIZADO' ||
                            row.matchStatus === 'SEM_DADO_PDF';
                          const isExisting = row.matchStatus === 'REGISTRO_JA_EXISTENTE';
                          const pdfMaspDigits = row.pdfMasp.replace(/\D/g, '');
                          const sysMaspDigits = row.usuarioMasp.replace(/\D/g, '');
                          const maspConflict =
                            pdfMaspDigits.length >= 5 &&
                            sysMaspDigits.length >= 5 &&
                            pdfMaspDigits !== sysMaspDigits;

                          return (
                            <tr
                              key={row.rowId}
                              className={`align-top transition-colors ${
                                row.selected
                                  ? 'bg-emerald-950/15 hover:bg-emerald-950/25'
                                  : row.matchStatus === 'SEM_DADO_PDF'
                                  ? 'bg-slate-950/30 hover:bg-slate-900/50 opacity-85'
                                  : 'hover:bg-slate-900/70'
                              }`}
                            >
                              {/* Checkbox */}
                              <td className="p-2.5 text-center pt-3">
                                {!isOutside ? (
                                  <input
                                    type="checkbox"
                                    checked={row.selected}
                                    disabled={isBlocked}
                                    onChange={e => {
                                      const checked = e.target.checked;
                                      updateRow(row.rowId, cur => ({
                                        ...cur,
                                        selected: checked,
                                        allowOverwrite: isExisting ? checked : cur.allowOverwrite
                                      }));
                                    }}
                                    title={
                                      isBlocked
                                        ? 'Corrija ou valide o registro antes de selecionar'
                                        : isExisting
                                        ? 'Marque para autorizar substituição do registro existente'
                                        : 'Incluir na importação'
                                    }
                                    className="rounded border-slate-600 text-emerald-500 focus:ring-emerald-500 disabled:opacity-35 cursor-pointer"
                                  />
                                ) : (
                                  <span className="text-[10px] text-slate-500">—</span>
                                )}
                              </td>

                              {/* Nome identificado no PDF */}
                              <td className="p-2.5 max-w-[180px]">
                                <div className="font-semibold text-white leading-snug">
                                  {row.pdfNome || '—'}
                                </div>
                                {row.pdfPagina && (
                                  <div className="text-[10px] text-slate-500 mt-0.5">
                                    Pág. {row.pdfPagina}
                                  </div>
                                )}
                                {row.alertReasons.length > 0 && row.matchStatus !== 'SEM_DADO_PDF' && (
                                  <div className="mt-1 space-y-0.5">
                                    {row.alertReasons.map((reason, rIdx) => (
                                      <div
                                        key={rIdx}
                                        className="text-[10px] text-amber-300/90 leading-tight flex items-start gap-1"
                                      >
                                        <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                        <span>{reason}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>

                              {/* Usuário localizado no sistema (editável) */}
                              <td className="p-2.5 min-w-[190px]">
                                {isOutside ? (
                                  <select
                                    value=""
                                    onChange={e => promoteOutsideRowToGroup(row, e.target.value)}
                                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-400"
                                  >
                                    <option value="">Vincular a policial do grupo...</option>
                                    {activeGroup.participantes.map(p => (
                                      <option key={p.usuarioId} value={p.usuarioId}>
                                        {p.usuarioNome}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <select
                                    value={row.usuarioId || ''}
                                    onChange={e => {
                                      const nextUid = e.target.value || null;
                                      updateRow(row.rowId, cur => ({
                                        ...cur,
                                        usuarioId: nextUid,
                                        manualOverride: true,
                                        selected: Boolean(nextUid && cur.marcadorId && cur.valorEditado.trim())
                                      }));
                                    }}
                                    className={`w-full bg-slate-900 border rounded-lg px-2 py-1.5 text-xs focus:outline-none ${
                                      !row.usuarioId || row.officerMatchKind === 'CONFLITO_MASP_NOME' || row.officerMatchKind === 'MULTIPLOS_USUARIOS'
                                        ? 'border-amber-500/60 text-amber-200'
                                        : 'border-slate-700 text-white'
                                    }`}
                                  >
                                    <option value="">— Selecionar policial do grupo —</option>
                                    {activeGroup.participantes.map(p => (
                                      <option key={p.usuarioId} value={p.usuarioId}>
                                        {p.usuarioNome}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </td>

                              {/* MASP */}
                              <td className="p-2.5 whitespace-nowrap font-mono text-[11px]">
                                <div className={maspConflict ? 'text-rose-300 font-bold' : 'text-slate-200'}>
                                  {row.usuarioMasp ? formatMasp(row.usuarioMasp) : '—'}
                                </div>
                                {row.pdfMasp && (
                                  <div
                                    className={`text-[10px] mt-0.5 ${
                                      maspConflict ? 'text-amber-300 font-bold' : 'text-slate-500'
                                    }`}
                                  >
                                    PDF: {row.pdfMasp}
                                  </div>
                                )}
                              </td>

                              {/* Exercício identificado */}
                              <td className="p-2.5 max-w-[165px]">
                                <div
                                  className={`font-semibold leading-snug ${
                                    row.matchStatus === 'SEM_DADO_PDF' ? 'text-slate-500 italic' : 'text-slate-200'
                                  }`}
                                >
                                  {row.pdfExercicio}
                                </div>
                                {row.pdfColunaOrigem && row.pdfColunaOrigem !== row.pdfExercicio && (
                                  <div className="text-[10px] text-slate-500 mt-0.5 truncate" title={row.pdfColunaOrigem}>
                                    {row.pdfColunaOrigem}
                                  </div>
                                )}
                              </td>

                              {/* Índice de destino (editável) */}
                              <td className="p-2.5 min-w-[200px]">
                                <select
                                  value={row.marcadorId || ''}
                                  disabled={isOutside}
                                  onChange={e => {
                                    const nextMid = e.target.value || null;
                                    updateRow(row.rowId, cur => ({
                                      ...cur,
                                      marcadorId: nextMid,
                                      manualOverride: true,
                                      selected: Boolean(cur.usuarioId && nextMid && cur.valorEditado.trim())
                                    }));
                                  }}
                                  className={`w-full bg-slate-900 border rounded-lg px-2 py-1.5 text-xs focus:outline-none ${
                                    !row.marcadorId
                                      ? 'border-orange-500/60 text-orange-200'
                                      : 'border-slate-700 text-indigo-200 font-medium'
                                  }`}
                                >
                                  <option value="">— Selecionar índice do grupo —</option>
                                  {activeGroup.marcadores.map(m => (
                                    <option key={m.id} value={m.id}>
                                      {m.nome}
                                    </option>
                                  ))}
                                </select>
                              </td>

                              {/* Valor extraído (editável) */}
                              <td className="p-2.5 min-w-[140px]">
                                <input
                                  type="text"
                                  value={row.valorEditado}
                                  disabled={isOutside}
                                  placeholder={row.matchStatus === 'SEM_DADO_PDF' ? 'Sem dado' : 'Valor'}
                                  onChange={e => {
                                    const val = e.target.value;
                                    updateRow(row.rowId, cur => ({
                                      ...cur,
                                      valorEditado: val,
                                      manualOverride: true,
                                      selected: Boolean(val.trim() && cur.usuarioId && cur.marcadorId && !cur.existingRecord?.hasSavedRecord)
                                    }));
                                  }}
                                  className={`w-28 bg-slate-900 border rounded-lg px-2 py-1.5 font-mono text-xs font-bold focus:outline-none ${
                                    row.matchStatus === 'RESULTADO_ILEGIVEL'
                                      ? 'border-rose-500/60 text-rose-300'
                                      : row.valorEditado
                                      ? 'border-emerald-500/40 text-emerald-300'
                                      : 'border-slate-700 text-slate-400'
                                  }`}
                                />
                                {row.pdfValorBruto && row.pdfValorBruto !== row.valorEditado && (
                                  <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                                    PDF: ({row.pdfValorBruto})
                                  </div>
                                )}
                                {row.existingRecord?.hasSavedRecord && (
                                  <div className="text-[10px] text-violet-300 mt-1 font-semibold">
                                    Atual no BD: {row.existingRecord.displayValue}
                                  </div>
                                )}
                              </td>

                              {/* Status da correspondência */}
                              <td className="p-2.5">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-bold whitespace-nowrap ${mMeta.className}`}
                                >
                                  {row.matchStatus === 'CORRESPONDENCIA_CONFIRMADA' && (
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  )}
                                  {row.matchStatus === 'CORRESPONDENCIA_APROXIMADA' && (
                                    <UserCheck className="w-3 h-3 shrink-0" />
                                  )}
                                  {(row.matchStatus === 'NECESSITA_CONFERENCIA' ||
                                    row.matchStatus === 'RESULTADO_ILEGIVEL' ||
                                    row.matchStatus === 'INDICE_NAO_LOCALIZADO') && (
                                    <ShieldAlert className="w-3 h-3 shrink-0" />
                                  )}
                                  {row.matchStatus === 'SEM_DADO_PDF' && (
                                    <HelpCircle className="w-3 h-3 shrink-0" />
                                  )}
                                  <span>{mMeta.label}</span>
                                </span>
                                {row.matchStatus === 'NECESSITA_CONFERENCIA' && !isOutside && row.usuarioId && row.marcadorId && row.valorEditado.trim() && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateRow(row.rowId, cur => ({
                                        ...cur,
                                        manualOverride: true,
                                        selected: true
                                      }))
                                    }
                                    className="block mt-1 text-[10px] font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer"
                                  >
                                    Validar manualmente
                                  </button>
                                )}
                              </td>

                              {/* Status da importação */}
                              <td className="p-2.5">
                                <span
                                  className={`inline-flex items-center px-2 py-1 rounded-md border text-[10px] font-bold whitespace-nowrap ${iMeta.className}`}
                                >
                                  {iMeta.label}
                                </span>
                                {isExisting && !isOutside && (
                                  <label className="mt-1.5 flex items-center gap-1.5 text-[10px] text-violet-200 cursor-pointer select-none">
                                    <input
                                      type="checkbox"
                                      checked={row.allowOverwrite && row.selected}
                                      onChange={e => {
                                        const auth = e.target.checked;
                                        updateRow(row.rowId, cur => ({
                                          ...cur,
                                          allowOverwrite: auth,
                                          selected: auth
                                        }));
                                      }}
                                      className="rounded border-violet-500 text-violet-500 focus:ring-violet-500"
                                    />
                                    <span>Autorizar substituição</span>
                                  </label>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            {hasPreviewData ? (
              <span>
                <strong className="text-emerald-300">{liveStats.selecionados}</strong> resultado(s) autorizado(s) para gravação no grupo.
                {liveStats.jaExistentes > 0 && ' Registros já existentes só serão substituídos se autorizados.'}
              </span>
            ) : (
              <span>Nenhum resultado será gravado sem sua conferência e confirmação.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={savingToDb}
              onClick={handleCloseAndDiscard}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Descartar PDF</span>
            </button>

            {hasPreviewData && (
              <>
                <button
                  type="button"
                  disabled={savingToDb || liveStats.selecionados === 0}
                  onClick={handleApplyToGrid}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-45 border border-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer"
                >
                  <span>Apenas Preencher na Grade</span>
                </button>

                <button
                  type="button"
                  disabled={savingToDb || liveStats.selecionados === 0}
                  onClick={handleConfirmAndSaveToDatabase}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
                >
                  {savingToDb ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>
                    {savingToDb
                      ? 'Salvando e descartando PDF...'
                      : `Confirmar e Salvar no Banco (${liveStats.selecionados})`}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
