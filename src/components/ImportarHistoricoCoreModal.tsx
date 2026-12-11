import React, { useMemo, useRef, useState } from 'react';
import {
  EquipeUnidade,
  RelatorioOperacaoPolicial,
  User
} from '../types';
import { storage } from '../services/storage';
import {
  ParsedCoreHistoricoRow,
  ParsedCoreHistoricoWorkbook,
  parseCoreHistoricoWorkbookFromBuffer
} from '../utils/coreHistoricoImport';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Search,
  Upload,
  Users,
  X
} from 'lucide-react';

interface ImportarHistoricoCoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  unitId: string;
  departmentId?: string;
  unitName: string;
  allUsers: User[];
  existingTeams: EquipeUnidade[];
  existingReports: RelatorioOperacaoPolicial[];
  onImported: () => void;
}

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

const formatDateBr = (iso?: string): string => {
  if (!iso || iso.length < 10) return '-';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

export const ImportarHistoricoCoreModal: React.FC<ImportarHistoricoCoreModalProps> = ({
  isOpen,
  onClose,
  unitId,
  departmentId,
  unitName,
  allUsers,
  existingTeams,
  existingReports,
  onImported
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [workbook, setWorkbook] = useState<ParsedCoreHistoricoWorkbook | null>(null);
  const [selectedSheetName, setSelectedSheetName] = useState<string>('');
  const [autoCreateTeams, setAutoCreateTeams] = useState<boolean>(true);
  const [onlyNewFilter, setOnlyNewFilter] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [importResult, setImportResult] = useState<{
    importedCount: number;
    skippedDuplicatesCount: number;
    linkedOperatorsCount: number;
    totalOperatorsCount: number;
    createdTeams: string[];
    errors: string[];
  } | null>(null);

  const existingHashes = useMemo(() => {
    const set = new Set<string>();
    for (const r of existingReports) {
      if (r.unitId === unitId && r.importHash) {
        set.add(r.importHash);
      }
    }
    return set;
  }, [existingReports, unitId]);

  const activeSheet = useMemo(() => {
    if (!workbook) return null;
    return (
      workbook.sheets.find(s => s.sheetName === selectedSheetName) ||
      workbook.sheets[0] ||
      null
    );
  }, [workbook, selectedSheetName]);

  const enrichedRows = useMemo(() => {
    if (!activeSheet) return [];
    const seenInFile = new Set<string>();
    return activeSheet.validRows.map(row => {
      const alreadyInDb = Boolean(row.importHash && existingHashes.has(row.importHash));
      const duplicateInFile = Boolean(row.importHash && seenInFile.has(row.importHash));
      if (row.importHash) seenInFile.add(row.importHash);
      return {
        ...row,
        isDuplicate: alreadyInDb || duplicateInFile,
        duplicateReason: alreadyInDb ? 'Já importado no banco' : duplicateInFile ? 'Duplicado na planilha' : ''
      };
    });
  }, [activeSheet, existingHashes]);

  const stats = useMemo(() => {
    let readyCount = 0;
    let duplicateCount = 0;
    let linkedOps = 0;
    let totalOps = 0;
    const newTeamNames = new Set<string>();
    const existingTeamNames = new Set<string>();
    const cidades = new Set<string>();

    for (const row of enrichedRows) {
      if (row.isDuplicate) {
        duplicateCount++;
      } else {
        readyCount++;
      }
      cidades.add(`${row.municipioOperacao}/${row.estadoOperacao}`);
      for (const op of row.operadores) {
        totalOps++;
        if (op.matchedUser) linkedOps++;
      }
      for (const eq of row.equipes) {
        if (eq.matchedExisting) existingTeamNames.add(eq.nome);
        else newTeamNames.add(eq.nome);
      }
    }

    return {
      totalValid: enrichedRows.length,
      readyCount,
      duplicateCount,
      linkedOps,
      totalOps,
      existingTeamNames: Array.from(existingTeamNames),
      newTeamNames: Array.from(newTeamNames),
      cidadesCount: cidades.size
    };
  }, [enrichedRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedRows.filter(row => {
      if (onlyNewFilter && row.isDuplicate) return false;
      if (!q) return true;
      const haystack = [
        row.dataOperacao,
        row.municipioOperacao,
        row.estadoOperacao,
        row.enderecoFato,
        row.tipoAtendimento,
        row.tipoHistorico,
        row.unidadeSolicitante,
        row.reds,
        row.sinopse,
        row.operadoresRawHistorico,
        ...row.equipes.map(e => e.nome),
        ...row.operadores.map(o => o.name)
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [enrichedRows, onlyNewFilter, searchQuery]);

  if (!isOpen) return null;

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setImportResult(null);

    if (file.size > MAX_FILE_BYTES) {
      setParseError('O arquivo excede o limite de 15 MB. Reduza o tamanho da planilha e tente novamente.');
      return;
    }

    const lowerName = file.name.toLowerCase();
    if (
      !lowerName.endsWith('.xlsx') &&
      !lowerName.endsWith('.xls') &&
      !lowerName.endsWith('.xml') &&
      !lowerName.endsWith('.csv')
    ) {
      setParseError('Formato não suportado. Selecione um arquivo .xlsx, .xls, .xml (Excel) ou .csv.');
      return;
    }

    setIsParsing(true);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseCoreHistoricoWorkbookFromBuffer(
        buffer,
        file.name,
        allUsers,
        existingTeams,
        unitId
      );

      const hasAnyValid = parsed.sheets.some(s => s.validRows.length > 0);
      if (!hasAnyValid) {
        setParseError(
          'Nenhuma linha válida de operação foi reconhecida na planilha. Verifique se o cabeçalho contém colunas como DATA, TIPO, CIDADE, HISTÓRICO e OPERADORES.'
        );
        setWorkbook(null);
        return;
      }

      setWorkbook(parsed);
      setSelectedSheetName(parsed.recommendedSheetName);
    } catch (err: any) {
      setParseError(`Não foi possível ler o arquivo selecionado: ${err?.message || 'erro inesperado'}`);
      setWorkbook(null);
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = async () => {
    const rowsToSend: ParsedCoreHistoricoRow[] = enrichedRows.filter(r => !r.isDuplicate);
    if (rowsToSend.length === 0) {
      setParseError('Todos os registros desta aba já constam importados no banco de dados.');
      return;
    }

    setIsImporting(true);
    setParseError(null);
    try {
      const res = await storage.importarHistoricoOperacoesCore({
        unitId,
        departmentId,
        unitName,
        autoCreateTeams,
        rows: rowsToSend
      });

      if (!res.success) {
        setParseError(res.error || 'Falha ao importar histórico de operações.');
        return;
      }

      setImportResult({
        importedCount: res.importedCount ?? 0,
        skippedDuplicatesCount: res.skippedDuplicatesCount ?? 0,
        linkedOperatorsCount: res.linkedOperatorsCount ?? 0,
        totalOperatorsCount: res.totalOperatorsCount ?? 0,
        createdTeams: res.createdTeams ?? [],
        errors: res.errors ?? []
      });
      onImported();
    } finally {
      setIsImporting(false);
    }
  };

  const handleResetAndClose = () => {
    if (isImporting) return;
    setWorkbook(null);
    setSelectedSheetName('');
    setParseError(null);
    setImportResult(null);
    setSearchQuery('');
    onClose();
  };

  const previewRows = filteredRows.slice(0, 100);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-6">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-100 uppercase tracking-wide font-mono">
                Importar Histórico de Operações — {unitName}
              </h3>
              <p className="text-xs text-slate-400">
                Selecione a planilha (.xlsx, .xls ou .xml) para relacionar automaticamente equipes, operadores, municípios, tipos de atendimento, REDS e prisões.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            disabled={isImporting}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition disabled:opacity-50"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Upload area */}
          <div className="bg-slate-950/70 border border-dashed border-slate-700 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-200">
                {workbook ? `Arquivo carregado: ${workbook.fileName}` : 'Selecione o arquivo XLSX do histórico da unidade'}
              </p>
              <p className="text-[11px] text-slate-400">
                Formatos aceitos: <span className="font-mono text-slate-300">.xlsx</span>,{' '}
                <span className="font-mono text-slate-300">.xls</span>,{' '}
                <span className="font-mono text-slate-300">.xml</span> (Planilha Excel) e{' '}
                <span className="font-mono text-slate-300">.csv</span>. Registros já importados são ignorados automaticamente.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.xml,.csv"
                onChange={handleFileSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isParsing || isImporting}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center gap-2 shadow-lg transition disabled:opacity-50"
              >
                {isParsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>{workbook ? 'Trocar Arquivo' : 'Selecionar Planilha XLSX'}</span>
              </button>
            </div>
          </div>

          {/* Erro de leitura ou importação */}
          {parseError && (
            <div className="bg-rose-500/10 border border-rose-500/40 rounded-xl p-3.5 flex items-start gap-2.5 text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <p className="text-xs">{parseError}</p>
            </div>
          )}

          {/* Resultado da importação */}
          {importResult && (
            <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-4 space-y-2 text-emerald-100">
              <div className="flex items-center gap-2 font-bold text-sm text-emerald-300">
                <CheckCircle2 className="w-5 h-5" />
                <span>Importação concluída com sucesso!</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                <div className="bg-slate-950/60 border border-emerald-500/30 rounded-lg p-2.5">
                  <div className="text-[10px] uppercase text-slate-400 font-bold">Importados</div>
                  <div className="text-lg font-black text-emerald-300 font-mono">{importResult.importedCount}</div>
                </div>
                <div className="bg-slate-950/60 border border-slate-700 rounded-lg p-2.5">
                  <div className="text-[10px] uppercase text-slate-400 font-bold">Duplicados Ignorados</div>
                  <div className="text-lg font-black text-slate-300 font-mono">{importResult.skippedDuplicatesCount}</div>
                </div>
                <div className="bg-slate-950/60 border border-cyan-500/30 rounded-lg p-2.5">
                  <div className="text-[10px] uppercase text-slate-400 font-bold">Operadores Vinculados</div>
                  <div className="text-lg font-black text-cyan-300 font-mono">
                    {importResult.linkedOperatorsCount}/{importResult.totalOperatorsCount}
                  </div>
                </div>
                <div className="bg-slate-950/60 border border-amber-500/30 rounded-lg p-2.5">
                  <div className="text-[10px] uppercase text-slate-400 font-bold">Equipes Criadas</div>
                  <div className="text-lg font-black text-amber-300 font-mono">{importResult.createdTeams.length}</div>
                </div>
              </div>
              {importResult.createdTeams.length > 0 && (
                <p className="text-[11px] text-emerald-200">
                  Equipes criadas automaticamente na unidade: <strong>{importResult.createdTeams.join(', ')}</strong>.
                </p>
              )}
              {importResult.errors.length > 0 && (
                <div className="bg-rose-950/60 border border-rose-500/40 rounded-lg p-2.5 text-[11px] text-rose-200 space-y-1">
                  <div className="font-bold">Avisos/erros em {importResult.errors.length} linha(s):</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {importResult.errors.slice(0, 8).map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Pré-visualização da planilha */}
          {workbook && activeSheet && (
            <>
              {/* Seletor de aba + opções */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  {workbook.sheets.length > 1 && (
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] font-bold text-slate-400 uppercase">Aba da Planilha:</label>
                      <select
                        value={activeSheet.sheetName}
                        onChange={e => setSelectedSheetName(e.target.value)}
                        className="bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-amber-500"
                      >
                        {workbook.sheets.map(s => (
                          <option key={s.sheetName} value={s.sheetName}>
                            {s.sheetName} ({s.validRows.length} registros)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <label className="flex items-center gap-2 cursor-pointer text-slate-300">
                    <input
                      type="checkbox"
                      checked={autoCreateTeams}
                      onChange={e => setAutoCreateTeams(e.target.checked)}
                      className="rounded border-slate-600 bg-slate-800 text-emerald-500 focus:ring-emerald-500"
                    />
                    <span className="text-[11px]">
                      Criar automaticamente equipes não cadastradas na unidade
                      {stats.newTeamNames.length > 0 ? ` (${stats.newTeamNames.join(', ')})` : ''}
                    </span>
                  </label>
                </div>

                <div className="text-[11px] text-slate-400">
                  Colunas detectadas:{' '}
                  <span className="text-slate-200 font-semibold">
                    {Object.keys(activeSheet.detectedColumns).length}
                  </span>
                </div>
              </div>

              {/* Cards de resumo */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Registros Lidos</div>
                  <div className="text-lg font-black text-slate-100 font-mono">{stats.totalValid}</div>
                  <div className="text-[10px] text-slate-500">{stats.cidadesCount} municípios/UFs</div>
                </div>
                <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3">
                  <div className="text-[10px] font-bold uppercase text-emerald-300">Novos p/ Importar</div>
                  <div className="text-lg font-black text-emerald-300 font-mono">{stats.readyCount}</div>
                  <div className="text-[10px] text-emerald-400/80">Serão salvos no histórico</div>
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Duplicados</div>
                  <div className="text-lg font-black text-slate-300 font-mono">{stats.duplicateCount}</div>
                  <div className="text-[10px] text-slate-500">Ignorados automaticamente</div>
                </div>
                <div className="bg-cyan-500/10 border border-cyan-500/30 rounded-xl p-3">
                  <div className="text-[10px] font-bold uppercase text-cyan-300 flex items-center gap-1">
                    <Users className="w-3 h-3" />
                    <span>Operadores Vinculados</span>
                  </div>
                  <div className="text-lg font-black text-cyan-200 font-mono">
                    {stats.linkedOps} / {stats.totalOps}
                  </div>
                  <div className="text-[10px] text-cyan-300/80">Via Nº Operador ou Nome</div>
                </div>
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                  <div className="text-[10px] font-bold uppercase text-amber-300">Equipes</div>
                  <div className="text-lg font-black text-amber-200 font-mono">
                    {stats.existingTeamNames.length + stats.newTeamNames.length}
                  </div>
                  <div className="text-[10px] text-amber-300/80">
                    {stats.existingTeamNames.length} existentes • {stats.newTeamNames.length} novas
                  </div>
                </div>
              </div>

              {/* Barra de filtro da prévia */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Filtrar prévia por cidade, tipo, REDS, equipe, operador..."
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyNewFilter}
                      onChange={e => setOnlyNewFilter(e.target.checked)}
                      className="rounded border-slate-600 bg-slate-800 text-amber-500"
                    />
                    <span>Mostrar apenas novos</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Exibindo {previewRows.length} de {filteredRows.length}
                  </span>
                </div>
              </div>

              {/* Tabela de prévia */}
              <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/60">
                <div className="overflow-x-auto max-h-80">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="bg-slate-900 sticky top-0 z-10 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="px-3 py-2">Linha / Status</th>
                        <th className="px-3 py-2">Data</th>
                        <th className="px-3 py-2">Local / Endereço</th>
                        <th className="px-3 py-2">Tipo Mapeado</th>
                        <th className="px-3 py-2">Equipe(s)</th>
                        <th className="px-3 py-2">Operadores</th>
                        <th className="px-3 py-2">Indicadores</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {previewRows.map(row => (
                        <tr
                          key={`${row.rowNumber}-${row.importHash}`}
                          className={row.isDuplicate ? 'opacity-50 bg-slate-900/40' : 'hover:bg-slate-900/60'}
                        >
                          <td className="px-3 py-2 align-top whitespace-nowrap">
                            <div className="font-mono text-slate-400">#{row.rowNumber}</div>
                            {row.isDuplicate ? (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[9px] font-bold uppercase">
                                {row.duplicateReason}
                              </span>
                            ) : (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[9px] font-bold uppercase">
                                Novo
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 align-top font-mono text-slate-200 whitespace-nowrap">
                            {formatDateBr(row.dataOperacao)}
                          </td>
                          <td className="px-3 py-2 align-top max-w-[200px]">
                            <div className="font-bold text-slate-200">
                              {row.municipioOperacao}/{row.estadoOperacao}
                            </div>
                            {row.enderecoFato && (
                              <div className="text-[10px] text-slate-400 truncate" title={row.enderecoFato}>
                                {row.enderecoFato}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 align-top max-w-[220px]">
                            <div className="font-semibold text-amber-200">{row.tipoAtendimento}</div>
                            {row.tipoHistorico && (
                              <div className="text-[10px] text-slate-400 truncate" title={row.tipoHistorico}>
                                Orig.: {row.tipoHistorico}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 align-top">
                            <div className="flex flex-wrap gap-1">
                              {row.equipes.length === 0 ? (
                                <span className="text-slate-500">-</span>
                              ) : (
                                row.equipes.map((eq, i) => (
                                  <span
                                    key={i}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                      eq.matchedExisting
                                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                        : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                                    }`}
                                    title={eq.matchedExisting ? 'Equipe já cadastrada na unidade' : 'Será criada na unidade'}
                                  >
                                    {eq.nome}
                                  </span>
                                ))
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 align-top max-w-[220px]">
                            <div className="flex flex-wrap gap-1">
                              {row.operadores.length === 0 ? (
                                <span className="text-slate-500">-</span>
                              ) : (
                                row.operadores.slice(0, 6).map((op, i) => (
                                  <span
                                    key={i}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                                      op.matchedUser
                                        ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200 font-bold'
                                        : 'bg-slate-800 border-slate-700 text-slate-300'
                                    }`}
                                    title={
                                      op.matchedUser
                                        ? `Vinculado ao usuário: ${op.name} (MASP ${op.masp || 'N/A'})`
                                        : `Preservado como histórico: ${op.name}`
                                    }
                                  >
                                    {op.numeroOperador ? `#${op.numeroOperador}` : op.rawToken}
                                  </span>
                                ))
                              )}
                              {row.operadores.length > 6 && (
                                <span className="text-[10px] text-slate-400">+{row.operadores.length - 6}</span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 align-top whitespace-nowrap">
                            <div className="flex flex-wrap gap-1">
                              {row.reds && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 font-mono text-[9px]">
                                  REDS {row.reds}
                                </span>
                              )}
                              {typeof row.quantidadePresosHistorico === 'number' && row.quantidadePresosHistorico > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[9px] font-bold">
                                  {row.quantidadePresosHistorico} preso(s)
                                </span>
                              )}
                              {row.houveFlagrante === true && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[9px] font-bold">
                                  Flagrante
                                </span>
                              )}
                              {row.utilizouDrone === true && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-[9px] font-bold">
                                  Drone
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {previewRows.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                            Nenhum registro encontrado com o filtro atual.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[11px] text-slate-400">
            Os registros importados entram imediatamente no histórico, relatórios da unidade e indicadores dos operadores vinculados.
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleResetAndClose}
              disabled={isImporting}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl text-xs transition disabled:opacity-50"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={!workbook || stats.readyCount === 0 || isImporting || isParsing}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-xl text-xs flex items-center gap-2 shadow-lg transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isImporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Importando...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>
                    Importar {stats.readyCount > 0 ? `${stats.readyCount} Operação(ões)` : 'Histórico'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
