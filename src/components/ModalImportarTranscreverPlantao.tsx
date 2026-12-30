import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Clock,
  FileSpreadsheet,
  FileText,
  FileUp,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X
} from 'lucide-react';
import {
  EquipeUnidade,
  PlantaoEscalaConfig,
  RelatorioPlantaoImagem,
  RelatorioPlantaoRecord,
  RelatorioPlantaoTurno,
  User,
  UsuarioAfastamento,
  UsuarioFerias,
  ViaturaUnidade
} from '../types';
import { storage } from '../services/storage';
import { formatDateBr } from '../utils/plantaoSchedule';
import { formatMasp } from '../utils/masks';
import {
  MAX_RELATORIO_PLANTAO_IMAGES,
  ParsedDivergentMember,
  ParsedRelatorioPlantaoShift,
  ParsedScalePreviousShiftOption,
  extractDocumentForRelatorioPlantao,
  extractImagesFromPastedHtml,
  parseRelatorioPlantaoContent,
  readImageFilesToRelatorioPlantaoImagens
} from '../utils/relatorioPlantaoParser';

interface ModalImportarTranscreverPlantaoProps {
  open: boolean;
  mode: 'IMPORTAR' | 'TRANSCREVER';
  unitId: string;
  unitLabel: string;
  unitEquipes: EquipeUnidade[];
  unitUsers: User[];
  allUsers: User[];
  unitViaturas: ViaturaUnidade[];
  availableTopics: string[];
  existingReports: RelatorioPlantaoRecord[];
  feriasList?: UsuarioFerias[];
  afastamentosList?: UsuarioAfastamento[];
  unitEscalas?: PlantaoEscalaConfig[];
  isOperacionalUnit?: boolean;
  onClose: () => void;
  onLoadSingleIntoForm: (shift: ParsedRelatorioPlantaoShift, origem: 'IMPORTACAO' | 'TRANSCRICAO') => void;
  onOpenExistingReportForEdit?: (report: RelatorioPlantaoRecord) => void;
  onSavedSuccessfully: (info: { count: number; isBatch: boolean; message: string }) => Promise<void> | void;
}

export const ModalImportarTranscreverPlantao: React.FC<ModalImportarTranscreverPlantaoProps> = ({
  open,
  mode,
  unitId,
  unitLabel,
  unitEquipes,
  unitUsers,
  allUsers,
  unitViaturas,
  availableTopics,
  existingReports,
  feriasList = [],
  afastamentosList = [],
  unitEscalas = [],
  isOperacionalUnit = false,
  onClose,
  onLoadSingleIntoForm,
  onOpenExistingReportForEdit,
  onSavedSuccessfully
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pasteImageInputRef = useRef<HTMLInputElement | null>(null);
  const shiftImageInputRef = useRef<HTMLInputElement | null>(null);
  const [activeImageTargetShiftId, setActiveImageTargetShiftId] = useState<string | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [pastedImages, setPastedImages] = useState<RelatorioPlantaoImagem[]>([]);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [globalWarnings, setGlobalWarnings] = useState<string[]>([]);
  const [shifts, setShifts] = useState<ParsedRelatorioPlantaoShift[]>([]);
  const [expandedShiftIds, setExpandedShiftIds] = useState<Record<string, boolean>>({});
  const [batchResult, setBatchResult] = useState<{
    createdCount: number;
    skipped: Array<{ dataPlantao: string; turno: string; motivo: string }>;
  } | null>(null);

  const isMultiShift = shifts.length > 1;
  const selectedShifts = useMemo(() => shifts.filter((s) => s.selected), [shifts]);

  if (!open) return null;

  const resetAnalysis = () => {
    setShifts([]);
    setGlobalWarnings([]);
    setErrorMsg('');
    setBatchResult(null);
    setExpandedShiftIds({});
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setBatchResult(null);
    setProcessing(true);
    setSelectedFileName(file.name);
    try {
      const extracted = await extractDocumentForRelatorioPlantao(file, unitId);
      const parsed = parseRelatorioPlantaoContent({
        text: extracted.text,
        tabularRows: extracted.tabularRows,
        images: extracted.images,
        sourceName: extracted.fileName,
        unitEquipes,
        unitUsers,
        allUsers,
        unitViaturas,
        availableTopics,
        existingReports,
        feriasList,
        afastamentosList,
        unitEscalas,
        isOperacionalUnit,
        extraWarnings: extracted.warnings
      });
      if (parsed.shifts.length === 0) {
        setErrorMsg('Não foi possível extrair informações de plantão deste documento.');
        setShifts([]);
      } else {
        setShifts(parsed.shifts);
        setGlobalWarnings(parsed.globalWarnings);
        if (parsed.shifts.length === 1) {
          setExpandedShiftIds({ [parsed.shifts[0].tempId]: true });
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao processar o documento selecionado.');
      setShifts([]);
    } finally {
      setProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePasteInTextarea = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const cd = e.clipboardData;
    if (!cd) return;

    // 1. Direct pasted image files from clipboard
    const imageFiles: File[] = [];
    for (let i = 0; i < cd.items.length; i++) {
      const item = cd.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      const { images, errors } = await readImageFilesToRelatorioPlantaoImagens(imageFiles, pastedImages.length);
      if (images.length > 0) {
        setPastedImages((prev) => [...prev, ...images].slice(0, MAX_RELATORIO_PLANTAO_IMAGES));
      }
      if (errors.length > 0) setErrorMsg(errors[0]);
    }

    // 2. Embedded data:image/* inside rich HTML paste (e.g., copied from Word/SEI)
    const html = cd.getData('text/html');
    if (html && html.includes('<img')) {
      const extractedHtmlImgs = extractImagesFromPastedHtml(html);
      if (extractedHtmlImgs.length > 0) {
        setPastedImages((prev) => [...prev, ...extractedHtmlImgs].slice(0, MAX_RELATORIO_PLANTAO_IMAGES));
      }
    }
  };

  const handleAddPastedImageFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErrorMsg('');
    const { images, errors } = await readImageFilesToRelatorioPlantaoImagens(files, pastedImages.length);
    if (images.length > 0) {
      setPastedImages((prev) => [...prev, ...images].slice(0, MAX_RELATORIO_PLANTAO_IMAGES));
    }
    if (errors.length > 0) setErrorMsg(errors[0]);
    if (pasteImageInputRef.current) pasteImageInputRef.current.value = '';
  };

  const handleAddShiftImageFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    const targetId = activeImageTargetShiftId;
    if (!files || files.length === 0 || !targetId) return;
    setErrorMsg('');
    const targetShift = shifts.find((s) => s.tempId === targetId);
    const existingCount = targetShift?.imagensSinopse?.length || 0;
    const { images, errors } = await readImageFilesToRelatorioPlantaoImagens(files, existingCount);
    if (images.length > 0) {
      setShifts((prev) =>
        prev.map((s) =>
          s.tempId === targetId
            ? {
                ...s,
                imagensSinopse: [...(s.imagensSinopse || []), ...images].slice(0, MAX_RELATORIO_PLANTAO_IMAGES)
              }
            : s
        )
      );
    }
    if (errors.length > 0) setErrorMsg(errors[0]);
    if (shiftImageInputRef.current) shiftImageInputRef.current.value = '';
    setActiveImageTargetShiftId(null);
  };

  const handleRemoveShiftImage = (tempId: string, imageId: string) => {
    setShifts((prev) =>
      prev.map((s) =>
        s.tempId === tempId
          ? { ...s, imagensSinopse: (s.imagensSinopse || []).filter((img) => img.id !== imageId) }
          : s
      )
    );
  };

  const handleUpdateShiftImageLegenda = (tempId: string, imageId: string, legenda: string) => {
    setShifts((prev) =>
      prev.map((s) =>
        s.tempId === tempId
          ? {
              ...s,
              imagensSinopse: (s.imagensSinopse || []).map((img) =>
                img.id === imageId ? { ...img, legenda: legenda.slice(0, 240) } : img
              )
            }
          : s
      )
    );
  };

  const handleAnalyzePastedText = () => {
    setErrorMsg('');
    setBatchResult(null);
    if (!pastedText.trim() && pastedImages.length === 0) {
      setErrorMsg('Cole o texto do relatório de plantão (ou anexe imagens) na área acima para extrair as informações.');
      return;
    }
    setProcessing(true);
    try {
      const parsed = parseRelatorioPlantaoContent({
        text: pastedText,
        images: pastedImages,
        sourceName: 'Texto Transcrito',
        unitEquipes,
        unitUsers,
        allUsers,
        unitViaturas,
        availableTopics,
        existingReports,
        feriasList,
        afastamentosList,
        unitEscalas,
        isOperacionalUnit
      });
      if (parsed.shifts.length === 0) {
        setErrorMsg('Não foi possível identificar informações estruturadas no texto colado.');
      } else {
        setShifts(parsed.shifts);
        setGlobalWarnings(parsed.globalWarnings);
        if (parsed.shifts.length === 1) {
          setExpandedShiftIds({ [parsed.shifts[0].tempId]: true });
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao analisar o texto colado.');
    } finally {
      setProcessing(false);
    }
  };

  const findDuplicateExistingReport = (
    dataPlantao: string,
    turno: RelatorioPlantaoTurno,
    horaInicio: string,
    horaFim: string
  ): RelatorioPlantaoRecord | undefined =>
    existingReports.find(
      (r) =>
        r.dataPlantao === dataPlantao &&
        (r.turno === turno || (r.horaInicio === horaInicio && r.horaFim === horaFim))
    );

  const updateShiftField = <K extends keyof ParsedRelatorioPlantaoShift>(
    tempId: string,
    field: K,
    value: ParsedRelatorioPlantaoShift[K]
  ) => {
    setShifts((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        const next = { ...s, [field]: value };
        if (field === 'turno') {
          next.horaInicio = value === 'DIURNO' ? '07:00' : '19:00';
          next.horaFim = value === 'DIURNO' ? '19:00' : '07:00';
        }
        if (field === 'dataPlantao' || field === 'turno' || field === 'horaInicio' || field === 'horaFim') {
          const dup = findDuplicateExistingReport(
            next.dataPlantao,
            next.turno,
            next.horaInicio,
            next.horaFim
          );
          const filteredAvisos = next.avisosDuvidosos.filter((a) => a.campo !== 'Duplicidade');
          if (dup) {
            const dupHora = `${dup.horaInicio || next.horaInicio} às ${dup.horaFim || next.horaFim}`;
            filteredAvisos.push({
              campo: 'Duplicidade',
              nivel: 'ERRO',
              mensagem: `Já possui relatório para o dia ${formatDateBr(next.dataPlantao)} no horário ${dupHora} (${dup.comunicacaoNumero}). Não é permitido inserir dois relatórios para o mesmo dia e hora — caso necessário, realize a alteração no relatório já existente.`
            });
          }
          next.alreadyExistsComunicacao = dup?.comunicacaoNumero || null;
          next.alreadyExistsReportId = dup?.id || null;
          next.avisosDuvidosos = filteredAvisos;
          if (dup) next.selected = false;
        }
        return next;
      })
    );
  };

  const toggleShiftTopic = (tempId: string, topic: string) => {
    setShifts((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        const exists = s.topicos.includes(topic);
        return {
          ...s,
          topicos: exists ? s.topicos.filter((t) => t !== topic) : [...s.topicos, topic]
        };
      })
    );
  };

  const handleSelectTeamForShift = (tempId: string, equipeId: string) => {
    const eq = unitEquipes.find((item) => item.id === equipeId);
    setShifts((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        if (!eq) return { ...s, equipeId: null };
        return {
          ...s,
          equipeId: eq.id,
          equipeNome: eq.nome,
          equipeAbreviacao: eq.abreviacao || ''
        };
      })
    );
  };

  const handleResolveScaleMismatchWithDate = (
    tempId: string,
    option: ParsedScalePreviousShiftOption
  ) => {
    setShifts((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        const dup = existingReports.find(
          (r) => r.dataPlantao === option.dataPlantao && r.turno === option.turno
        );
        const filteredAvisos = s.avisosDuvidosos.filter(
          (a) => a.campo !== 'Escala / Equipe' && a.campo !== 'Duplicidade'
        );
        if (dup) {
          filteredAvisos.push({
            campo: 'Duplicidade',
            nivel: 'ERRO',
            mensagem: `Já existe um relatório salvo para ${formatDateBr(option.dataPlantao)} (${option.turno}) — ${dup.comunicacaoNumero}.`
          });
        }
        return {
          ...s,
          dataPlantao: option.dataPlantao,
          turno: option.turno,
          horaInicio: option.horaInicio,
          horaFim: option.horaFim,
          alreadyExistsComunicacao: dup?.comunicacaoNumero || null,
          avisosDuvidosos: filteredAvisos,
          scaleMismatch: s.scaleMismatch
            ? {
                ...s.scaleMismatch,
                resolution: 'USE_DATE',
                selectedDateOption: option
              }
            : null
        };
      })
    );
  };

  const handleResolveScaleMismatchAsTeamSubstitution = (tempId: string) => {
    setShifts((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        return {
          ...s,
          teveAlteracaoEquipe: true,
          avisosDuvidosos: s.avisosDuvidosos.filter((a) => a.campo !== 'Escala / Equipe'),
          scaleMismatch: s.scaleMismatch
            ? {
                ...s.scaleMismatch,
                resolution: 'TEAM_SUBSTITUTION',
                selectedDateOption: null
              }
            : null
        };
      })
    );
  };

  const handleResolveDivergentMember = (
    tempId: string,
    divId: string,
    resolution: ParsedDivergentMember['resolution'],
    replacedMemberUserId?: string | null
  ) => {
    setShifts((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        const currentDivs = s.divergentMembers || [];
        const targetDiv = currentDivs.find((d) => d.id === divId);
        if (!targetDiv) return s;

        const updatedDivs = currentDivs.map((d) =>
          d.id === divId
            ? { ...d, resolution, replacedMemberUserId: replacedMemberUserId || null }
            : d
        );

        let nextIntegrantes = [...s.integrantes];

        // Remove previous extra entry for this divergent member if switching resolution
        if (targetDiv.userId) {
          nextIntegrantes = nextIntegrantes.filter(
            (m) => !(m.userId === targetDiv.userId && m.isExtra)
          );
          // Clear previous substitution pointing to this divergent member
          nextIntegrantes = nextIntegrantes.map((m) =>
            m.substitutoUserId === targetDiv.userId
              ? {
                  ...m,
                  status: 'AUSENTE',
                  substitutoUserId: undefined,
                  substitutoNome: undefined,
                  substitutoMasp: undefined
                }
              : m
          );
        }

        if (resolution === 'ADICIONAR_EXTRA' && targetDiv.userId) {
          const alreadyIn = nextIntegrantes.some((m) => m.userId === targetDiv.userId);
          if (!alreadyIn) {
            nextIntegrantes.push({
              userId: targetDiv.userId,
              name: targetDiv.name,
              masp: formatMasp(targetDiv.masp || ''),
              cargo: targetDiv.cargo || '',
              ocupacaoEstrategica: null,
              isChefeOriginal: false,
              isSegundoChefeOriginal: false,
              isExtra: true,
              status: 'PRESENTE',
              observacao: 'Incluído no relatório após revisão da tabela MEMBROS.'
            });
          }
        } else if (resolution === 'SUBSTITUIR' && targetDiv.userId && replacedMemberUserId) {
          nextIntegrantes = nextIntegrantes.map((m) =>
            m.userId === replacedMemberUserId
              ? {
                  ...m,
                  status: 'SUBSTITUIDO',
                  substitutoUserId: targetDiv.userId!,
                  substitutoNome: targetDiv.name,
                  substitutoMasp: formatMasp(targetDiv.masp || ''),
                  observacao: `Substituído por ${targetDiv.name} (MASP ${formatMasp(targetDiv.masp || '')})`
                }
              : m
          );
        }

        const anyPending = updatedDivs.some((d) => d.resolution === 'PENDING');
        const nextAvisos = anyPending
          ? s.avisosDuvidosos
          : s.avisosDuvidosos.filter(
              (a) => a.campo !== 'Divergência na Equipe (MEMBROS)' && a.campo !== 'Divergência na Equipe'
            );

        return {
          ...s,
          teveAlteracaoEquipe: true,
          integrantes: nextIntegrantes,
          divergentMembers: updatedDivs,
          avisosDuvidosos: nextAvisos
        };
      })
    );
  };

  const handleUpdateViaturaInShift = (
    tempId: string,
    viaturaId: string,
    patch: { empregada?: boolean; teveAlteracao?: boolean; alteracaoDescricao?: string }
  ) => {
    setShifts((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        const nextVtrs = s.viaturas.map((v) => {
          if (v.viaturaId !== viaturaId) return v;
          const merged = { ...v, ...patch };
          if (patch.teveAlteracao === false) {
            merged.alteracaoDescricao = '';
          }
          if (patch.teveAlteracao === true) {
            merged.empregada = true;
          }
          return merged;
        });
        return {
          ...s,
          viaturas: nextVtrs,
          viaturasEmpregadasOuAlteracoes: nextVtrs.some((v) => v.empregada || v.teveAlteracao)
        };
      })
    );
  };

  const getUnresolvedBlockReason = (shift: ParsedRelatorioPlantaoShift): string | null => {
    if (shift.alreadyExistsComunicacao) {
      return `Já possui relatório para o dia ${formatDateBr(shift.dataPlantao)} no horário ${shift.horaInicio} às ${shift.horaFim} (${shift.alreadyExistsComunicacao}). Caso necessário, realize a alteração no relatório já existente.`;
    }
    if (!isOperacionalUnit && shift.scaleMismatch?.detected && shift.scaleMismatch.resolution === 'PENDING') {
      return 'Resolva a divergência entre a equipe do documento e a escala de plantão antes de salvar.';
    }
    const pendingDiv = (shift.divergentMembers || []).find((d) => d.resolution === 'PENDING');
    if (pendingDiv) {
      return `Resolva a divergência do integrante "${pendingDiv.name}" na tabela MEMBROS antes de salvar.`;
    }
    return null;
  };

  const handleConfirmSingleSave = async (encerrarAgora: boolean) => {
    const shift = shifts[0];
    if (!shift) return;
    const dupLocal = findDuplicateExistingReport(
      shift.dataPlantao,
      shift.turno,
      shift.horaInicio,
      shift.horaFim
    );
    if (dupLocal) {
      setErrorMsg(
        `Já possui relatório para o dia ${formatDateBr(shift.dataPlantao)} no horário ${dupLocal.horaInicio || shift.horaInicio} às ${dupLocal.horaFim || shift.horaFim} (${dupLocal.comunicacaoNumero}). Caso necessário, realize a alteração no relatório já existente.`
      );
      return;
    }
    const blockReason = getUnresolvedBlockReason(shift);
    if (blockReason) {
      setErrorMsg(blockReason);
      return;
    }
    if (!shift.dataPlantao || !/^\d{4}-\d{2}-\d{2}$/.test(shift.dataPlantao)) {
      setErrorMsg('Informe uma data válida para o plantão antes de salvar.');
      return;
    }
    if (!shift.equipeNome.trim()) {
      setErrorMsg('Informe o nome da equipe de plantão antes de salvar.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const origemRegistro = mode === 'IMPORTAR' ? 'IMPORTACAO' : 'TRANSCRICAO';
      const res = await storage.createRelatorioPlantao({
        unitId,
        dataPlantao: shift.dataPlantao,
        turno: shift.turno,
        horaInicio: shift.horaInicio,
        horaFim: shift.horaFim,
        importedNumeroSequencial: shift.importedNumeroSequencial || null,
        importedAno: shift.importedAno || null,
        equipeId: shift.equipeId,
        equipeNome: shift.equipeNome.trim(),
        equipeAbreviacao: shift.equipeAbreviacao || undefined,
        teveAlteracaoEquipe: shift.teveAlteracaoEquipe,
        chefeEfetivoId: shift.chefeEfetivoId,
        chefeEfetivoNome: shift.chefeEfetivoNome,
        chefeEfetivoMasp: shift.chefeEfetivoMasp,
        chefeEfetivoMotivo: shift.chefeEfetivoMotivo,
        integrantes: shift.integrantes,
        viaturasEmpregadasOuAlteracoes:
          shift.viaturasEmpregadasOuAlteracoes ??
          shift.viaturas.some((v) => v.empregada || v.teveAlteracao),
        viaturas: shift.viaturas.map((v) => ({
          ...v,
          alteracaoDescricao: v.teveAlteracao
            ? (v.alteracaoDescricao || 'Alteração registrada na importação.').slice(0, 200)
            : ''
        })),
        topicos: shift.topicos,
        sinopseModo: shift.sinopseModo,
        sinopseGeral: shift.sinopseGeral,
        sinopsesPorTopico: shift.sinopsesPorTopico,
        imagensSinopse: shift.imagensSinopse || [],
        encerrarAgora,
        origemRegistro,
        avisosImportacao: shift.avisosDuvidosos
      });
      if (!res.success || !res.data) {
        setErrorMsg(res.error || 'Erro ao salvar relatório importado.');
        return;
      }
      await onSavedSuccessfully({
        count: 1,
        isBatch: false,
        message: encerrarAgora
          ? `${res.data.comunicacaoNumero} importado e encerrado com sucesso.`
          : `${res.data.comunicacaoNumero} salvo no banco como rascunho.`
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmBatchSave = async (encerrarAgora: boolean) => {
    if (selectedShifts.length === 0) {
      setErrorMsg('Selecione ao menos um plantão da lista para salvar.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const origemRegistro = mode === 'IMPORTAR' ? 'IMPORTACAO_LOTE' : 'TRANSCRICAO_LOTE';
      const res = await storage.createRelatoriosPlantaoLote({
        unitId,
        origemRegistro,
        encerrarAgora,
        itens: selectedShifts.map((shift) => ({
          dataPlantao: shift.dataPlantao,
          turno: shift.turno,
          horaInicio: shift.horaInicio,
          horaFim: shift.horaFim,
          importedNumeroSequencial: shift.importedNumeroSequencial || null,
          importedAno: shift.importedAno || null,
          equipeId: shift.equipeId,
          equipeNome: shift.equipeNome.trim() || 'Equipe Importada',
          equipeAbreviacao: shift.equipeAbreviacao || undefined,
          teveAlteracaoEquipe: shift.teveAlteracaoEquipe,
          chefeEfetivoId: shift.chefeEfetivoId,
          chefeEfetivoNome: shift.chefeEfetivoNome,
          chefeEfetivoMasp: shift.chefeEfetivoMasp,
          chefeEfetivoMotivo: shift.chefeEfetivoMotivo,
          integrantes: shift.integrantes,
          viaturasEmpregadasOuAlteracoes:
            shift.viaturasEmpregadasOuAlteracoes ??
            shift.viaturas.some((v) => v.empregada || v.teveAlteracao),
          viaturas: shift.viaturas.map((v) => ({
            ...v,
            alteracaoDescricao: v.teveAlteracao
              ? (v.alteracaoDescricao || 'Alteração registrada na importação.').slice(0, 200)
              : ''
          })),
          topicos: shift.topicos,
          sinopseModo: shift.sinopseModo,
          sinopseGeral: shift.sinopseGeral,
          sinopsesPorTopico: shift.sinopsesPorTopico,
          imagensSinopse: shift.imagensSinopse || [],
          avisosImportacao: shift.avisosDuvidosos
        }))
      });

      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao importar lote de plantões.');
        return;
      }

      const createdCount = res.created?.length || 0;
      const skipped = res.skipped || [];
      setBatchResult({ createdCount, skipped });
      await onSavedSuccessfully({
        count: createdCount,
        isBatch: true,
        message: `${createdCount} relatório(s) salvo(s) no histórico da unidade${
          !encerrarAgora ? ' (prazo de 30 dias para correção antes do encerramento automático)' : ''
        }.${skipped.length > 0 ? ` ${skipped.length} turno(s) ignorado(s).` : ''}`
      });
      if (skipped.length === 0) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const singleShift = !isMultiShift && shifts.length === 1 ? shifts[0] : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
              {mode === 'IMPORTAR' ? <FileUp className="w-5 h-5" /> : <ClipboardPaste className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black text-white truncate">
                {mode === 'IMPORTAR'
                  ? 'Importar Documento de Relatório de Plantão'
                  : 'Transcrever Documento de Plantão'}
              </h3>
              <p className="text-xs text-slate-400 truncate">
                Unidade: <strong className="text-slate-200">{unitLabel}</strong> •{' '}
                {mode === 'IMPORTAR'
                  ? 'Word (.docx, .doc), Excel (.xlsx, .xls, .csv) ou PDF (.pdf)'
                  : 'Cole o texto copiado para vincular campos, tópicos, equipes e viaturas automaticamente'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {batchResult && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-2">
              <p className="text-sm font-bold text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                Importação concluída: {batchResult.createdCount} relatório(s) salvo(s) no histórico.
              </p>
              {batchResult.skipped.length > 0 && (
                <div className="text-xs text-amber-200 space-y-1">
                  <p className="font-semibold">Turnos ignorados ({batchResult.skipped.length}):</p>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {batchResult.skipped.map((sk, i) => (
                      <li key={i}>
                        {formatDateBr(sk.dataPlantao)} ({sk.turno}): {sk.motivo}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs hover:bg-emerald-400"
                >
                  Ir para o Histórico
                </button>
              </div>
            </div>
          )}

          {/* Step 1: Upload or Paste Input */}
          {shifts.length === 0 && !batchResult && (
            <>
              {mode === 'IMPORTAR' ? (
                <div className="border-2 border-dashed border-slate-700 hover:border-amber-500/60 rounded-2xl p-8 text-center bg-slate-950/50 transition-colors space-y-4">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".docx,.doc,.xlsx,.xls,.csv,.pdf,.txt,.png,.jpg,.jpeg,.webp,.gif"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400">
                    {processing ? <Loader2 className="w-7 h-7 animate-spin" /> : <Upload className="w-7 h-7" />}
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-white">
                      {processing
                        ? `Processando "${selectedFileName}"...`
                        : 'Selecione o documento de relatório de plantão'}
                    </p>
                    <p className="text-xs text-slate-400 max-w-xl mx-auto">
                      Aceita arquivos <strong>Word (.docx, .doc)</strong>, <strong>Excel (.xlsx, .xls, .csv)</strong>,{' '}
                      <strong>PDF (.pdf)</strong> ou <strong>Imagens (.png, .jpg)</strong> com um ou vários plantões.
                      Cabeçalhos institucionais, logos da unidade, rodapés e QR Code do SEI são desconsiderados automaticamente, e
                      imagens do corpo do relatório são vinculadas à sinopse.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-400">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-sky-400" /> Word (.docx / .doc)
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 flex items-center gap-1.5">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" /> Excel (.xlsx / .xls / .csv)
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-rose-400" /> PDF (.pdf)
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-amber-400" /> Imagens (.png / .jpg)
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm transition-colors inline-flex items-center gap-2"
                  >
                    <FileUp className="w-4 h-4" />
                    Escolher Arquivo
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                      Cole aqui o texto copiado do relatório (pode conter um ou vários plantões e imagens)
                    </label>
                    <input
                      ref={pasteImageInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      multiple
                      onChange={handleAddPastedImageFiles}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => pasteImageInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      Anexar Imagens à Sinopse ({pastedImages.length}/{MAX_RELATORIO_PLANTAO_IMAGES})
                    </button>
                  </div>
                  <textarea
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    onPaste={handlePasteInTextarea}
                    rows={11}
                    placeholder={`Cole o conteúdo do relatório (inclusive copiado direto do SEI ou Word — imagens coladas serão anexadas automaticamente à sinopse).\n\nExemplo:\nQXW-4E37 Km final:  Alteração: Sim ( ) Não ( X )\nTEF0B42 Km final:  Alteração : Sim (X) Não ( ) Necessário reparo no Giroflex\nSenhor Inspetor,\nDurante o plantão...\nNada mais havendo a relatar. Respeitosamente,`}
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-500 outline-none p-4 text-sm text-slate-100 placeholder:text-slate-600 font-mono leading-relaxed"
                  />
                  {pastedImages.length > 0 && (
                    <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                      <p className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5" />
                        {pastedImages.length} imagem(ns) pronta(s) para inserção na sinopse
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {pastedImages.map((img) => (
                          <div
                            key={img.id}
                            className="relative rounded-lg overflow-hidden border border-slate-700 bg-slate-900 p-1.5"
                          >
                            <img
                              src={img.dataUrl}
                              alt={img.nome}
                              className="w-full h-20 object-cover rounded"
                            />
                            <button
                              type="button"
                              onClick={() => setPastedImages((prev) => prev.filter((item) => item.id !== img.id))}
                              className="absolute top-2 right-2 p-1 rounded-md bg-rose-600/90 hover:bg-rose-500 text-white"
                              title="Remover imagem"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                            <p className="text-[10px] text-slate-400 truncate mt-1">{img.nome}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">
                      {pastedText.trim().length} caracteres colados
                      {pastedImages.length > 0 ? ` • ${pastedImages.length} imagem(ns)` : ''}
                    </span>
                    <button
                      type="button"
                      disabled={processing || (!pastedText.trim() && pastedImages.length === 0)}
                      onClick={handleAnalyzePastedText}
                      className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm inline-flex items-center gap-2"
                    >
                      {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      Analisar e Extrair Informações
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Step 2: Review & Confirmation */}
          {shifts.length > 0 && !batchResult && (
            <div className="space-y-4">
              {/* Top action bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-bold">
                    {isMultiShift
                      ? `${shifts.length} plantões identificados`
                      : '1 plantão identificado — Prévia e Revisão'}
                  </span>
                  {selectedFileName && (
                    <span className="text-xs text-slate-400 font-mono truncate max-w-[260px]">
                      {selectedFileName}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={resetAnalysis}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
                >
                  {mode === 'IMPORTAR' ? 'Importar Outro Arquivo' : 'Voltar e Editar Texto Colado'}
                </button>
              </div>

              {globalWarnings.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200 text-xs space-y-1">
                  {globalWarnings.map((gw, i) => (
                    <p key={i} className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>{gw}</span>
                    </p>
                  ))}
                </div>
              )}

              {/* SINGLE SHIFT DETAILED PREVIEW + DOUBTFUL ITEMS + INLINE FIX */}
              {singleShift && (
                <div className="space-y-4">
                  {/* Prominent Duplicate Same Day/Time Alert */}
                  {singleShift.alreadyExistsComunicacao && (() => {
                    const existingRepObj =
                      existingReports.find((r) => r.id === singleShift.alreadyExistsReportId) ||
                      findDuplicateExistingReport(
                        singleShift.dataPlantao,
                        singleShift.turno,
                        singleShift.horaInicio,
                        singleShift.horaFim
                      );
                    return (
                      <div className="p-4 rounded-xl bg-rose-500/15 border-2 border-rose-500/50 space-y-2.5">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                          <div className="space-y-1 text-xs text-rose-100">
                            <p className="font-black text-rose-200 uppercase tracking-wider">
                              Já possui relatório para o dia {formatDateBr(singleShift.dataPlantao)} no horário{' '}
                              {existingRepObj?.horaInicio || singleShift.horaInicio} às{' '}
                              {existingRepObj?.horaFim || singleShift.horaFim}
                            </p>
                            <p className="text-rose-100/90">
                              O sistema não permite cadastrar dois relatórios para o mesmo dia e hora (já registrado:{' '}
                              <strong className="font-mono text-white">{singleShift.alreadyExistsComunicacao}</strong>).
                              Caso necessário, realize a alteração no relatório já existente.
                            </p>
                          </div>
                        </div>
                        {existingRepObj && onOpenExistingReportForEdit && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                onOpenExistingReportForEdit(existingRepObj);
                                onClose();
                              }}
                              className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition"
                            >
                              Abrir Relatório Existente para Alterar
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Doubtful / Warning Section */}
                  {singleShift.avisosDuvidosos.length > 0 ? (
                    <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400" />
                        Partes Duvidosas / Possíveis Erros de Interpretação ({singleShift.avisosDuvidosos.length})
                      </h4>
                      <p className="text-[11px] text-amber-200/80">
                        Revise e corrija os pontos abaixo diretamente nos campos desta prévia (ou clique em &ldquo;Carregar no Formulário&rdquo; para ajustes completos) antes de salvar.
                      </p>
                      <ul className="space-y-1.5">
                        {singleShift.avisosDuvidosos.map((av, idx) => (
                          <li
                            key={idx}
                            className={`text-xs px-3 py-2 rounded-lg border flex items-start gap-2 ${
                              av.nivel === 'ERRO'
                                ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                                : 'bg-slate-950/70 border-amber-500/25 text-amber-100'
                            }`}
                          >
                            <span className="font-bold shrink-0">[{av.campo}]</span>
                            <span>{av.mensagem}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-emerald-200 text-xs flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        Todos os campos principais foram vinculados sem pendências duvidosas. Confira a prévia abaixo e confirme para salvar.
                      </span>
                    </div>
                  )}

                  {/* Visual Preview Card with Inline Correction */}
                  <div className="rounded-2xl border border-slate-700 bg-slate-950/70 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                      <div>
                        <p className="text-[10px] font-mono uppercase tracking-wider text-amber-400">
                          Prévia de como o relatório ficará salvo
                        </p>
                        <h4 className="text-sm sm:text-base font-black text-white">
                          DATA {formatDateBr(singleShift.dataPlantao)} • HORÁRIO: {singleShift.horaInicio} às {singleShift.horaFim} ({singleShift.turno === 'DIURNO' ? 'Diurno' : 'Noturno'})
                        </h4>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        Sem exigência de assinaturas
                      </span>
                    </div>

                    {/* Scale Mismatch Resolver */}
                    {singleShift.scaleMismatch?.detected && (
                      <div
                        className={`p-4 rounded-xl border space-y-3 ${
                          singleShift.scaleMismatch.resolution === 'PENDING'
                            ? 'bg-rose-950/35 border-rose-500/50'
                            : 'bg-emerald-950/25 border-emerald-500/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <p className="text-xs font-black text-rose-200 flex items-center gap-1.5">
                              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                              Equipe não coincide com o plantão, deseja informar a data do plantão ou alteração da equipe?
                            </p>
                            <p className="text-[11px] text-slate-300">
                              Na escala oficial de <strong>{formatDateBr(singleShift.dataPlantao)}</strong> ({singleShift.turno}) está prevista a equipe{' '}
                              <strong className="text-amber-300">{singleShift.scaleMismatch.scheduledTeamName}</strong>, mas o documento informa a equipe{' '}
                              <strong className="text-cyan-300">{singleShift.scaleMismatch.parsedTeamName}</strong>.
                            </p>
                          </div>
                          {singleShift.scaleMismatch.resolution !== 'PENDING' && (
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
                              {singleShift.scaleMismatch.resolution === 'USE_DATE'
                                ? 'Data ajustada pela escala'
                                : 'Substituição de equipe confirmada'}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-700 space-y-2">
                            <p className="text-[11px] font-bold text-cyan-300 uppercase tracking-wider">
                              1. Selecionar um plantão anterior da equipe {singleShift.scaleMismatch.parsedTeamName}
                            </p>
                            {singleShift.scaleMismatch.previousShiftsForParsedTeam.length > 0 ? (
                              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                                {singleShift.scaleMismatch.previousShiftsForParsedTeam.map((opt) => {
                                  const isPicked =
                                    singleShift.scaleMismatch?.resolution === 'USE_DATE' &&
                                    singleShift.dataPlantao === opt.dataPlantao &&
                                    singleShift.turno === opt.turno;
                                  return (
                                    <button
                                      key={`${opt.dataPlantao}-${opt.turno}`}
                                      type="button"
                                      onClick={() => handleResolveScaleMismatchWithDate(singleShift.tempId, opt)}
                                      className={`w-full text-left px-3 py-1.5 rounded-lg border text-xs font-semibold transition flex items-center justify-between ${
                                        isPicked
                                          ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-black'
                                          : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-200'
                                      }`}
                                    >
                                      <span>
                                        {formatDateBr(opt.dataPlantao)} — {opt.turno === 'DIURNO' ? 'Diurno' : 'Noturno'} ({opt.horaInicio} às {opt.horaFim})
                                      </span>
                                      {isPicked && <Check className="w-3.5 h-3.5" />}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="text-[11px] text-slate-400">
                                Nenhum plantão anterior desta equipe foi encontrado nos últimos meses da escala.
                              </p>
                            )}
                          </div>

                          <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-700 flex flex-col justify-between gap-2">
                            <div className="space-y-1">
                              <p className="text-[11px] font-bold text-amber-300 uppercase tracking-wider">
                                2. Informar substituição da equipe
                              </p>
                              <p className="text-[11px] text-slate-400">
                                Mantém a data <strong>{formatDateBr(singleShift.dataPlantao)}</strong> ({singleShift.turno}) e registra que a equipe{' '}
                                <strong>{singleShift.scaleMismatch.parsedTeamName}</strong> substituiu{' '}
                                <strong>{singleShift.scaleMismatch.scheduledTeamName}</strong>.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleResolveScaleMismatchAsTeamSubstitution(singleShift.tempId)}
                              className={`w-full px-3 py-2 rounded-lg text-xs font-black transition ${
                                singleShift.scaleMismatch.resolution === 'TEAM_SUBSTITUTION'
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              }`}
                            >
                              {singleShift.scaleMismatch.resolution === 'TEAM_SUBSTITUTION'
                                ? '✓ Substituição de Equipe Confirmada'
                                : 'Confirmar Substituição da Equipe'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Número Único da Comunicação (importado) */}
                    <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-amber-300 mb-1">
                          Número Único da Comunicação (Seq.)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={singleShift.importedNumeroSequencial ?? ''}
                          onChange={(e) => {
                            const val = Number.parseInt(e.target.value, 10);
                            updateShiftField(
                              singleShift.tempId,
                              'importedNumeroSequencial',
                              Number.isFinite(val) && val > 0 ? val : null
                            );
                          }}
                          placeholder="Auto"
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="block text-[10px] font-bold uppercase text-amber-300 mb-1">
                          Ano
                        </label>
                        <input
                          type="number"
                          min={2020}
                          max={2100}
                          value={singleShift.importedAno ?? ''}
                          onChange={(e) => {
                            const val = Number.parseInt(e.target.value, 10);
                            updateShiftField(
                              singleShift.tempId,
                              'importedAno',
                              Number.isFinite(val) ? val : null
                            );
                          }}
                          placeholder={String(new Date().getFullYear())}
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                        />
                      </div>
                      <div className="sm:col-span-3 flex flex-col justify-center">
                        <span className="text-[10px] font-bold uppercase text-slate-400">
                          Prévia da Numeração
                        </span>
                        <p className="text-xs font-mono font-bold text-cyan-300 truncate mt-1">
                          {singleShift.importedNumeroSequencial && singleShift.importedAno
                            ? `Nº ${String(singleShift.importedNumeroSequencial).padStart(2, '0')}/${singleShift.importedAno} (extraído do documento)`
                            : 'Será atribuído automaticamente pela sequência da unidade'}
                        </p>
                      </div>
                    </div>

                    {/* Editable Core Metadata */}
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                          Data do Plantão
                        </label>
                        <input
                          type="date"
                          value={singleShift.dataPlantao}
                          onChange={(e) => updateShiftField(singleShift.tempId, 'dataPlantao', e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                          Turno
                        </label>
                        <select
                          value={singleShift.turno}
                          onChange={(e) =>
                            updateShiftField(singleShift.tempId, 'turno', e.target.value as RelatorioPlantaoTurno)
                          }
                          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                        >
                          <option value="DIURNO">Diurno (07:00 às 19:00)</option>
                          <option value="NOTURNO">Noturno (19:00 às 07:00)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                          Equipe Vinculada
                        </label>
                        <select
                          value={singleShift.equipeId || ''}
                          onChange={(e) => handleSelectTeamForShift(singleShift.tempId, e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                        >
                          <option value="">Personalizada / Não vinculada</option>
                          {unitEquipes.map((eq) => (
                            <option key={eq.id} value={eq.id}>
                              {eq.nome} {eq.abreviacao ? `(${eq.abreviacao})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                          Nome da Equipe
                        </label>
                        <input
                          type="text"
                          value={singleShift.equipeNome}
                          onChange={(e) => updateShiftField(singleShift.tempId, 'equipeNome', e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                      </div>
                    </div>

                    {/* Divergent Members from MEMBROS Table */}
                    {(singleShift.divergentMembers || []).length > 0 && (
                      <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/45 space-y-3">
                        <div>
                          <p className="text-xs font-black text-amber-200 flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-amber-400 shrink-0" />
                            Divergência de Integrantes (Tabela MEMBROS × Equipe da Escala)
                          </p>
                          <p className="text-[11px] text-amber-200/80 mt-0.5">
                            Escolha o que fazer com cada policial divergente encontrado na tabela MEMBROS (a decisão altera apenas este relatório).
                          </p>
                        </div>
                        <div className="space-y-2.5">
                          {(singleShift.divergentMembers || []).map((div) => (
                            <div
                              key={div.id}
                              className="p-3 rounded-lg bg-slate-950/80 border border-slate-700 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-xs font-bold text-white">
                                    {div.name}{' '}
                                    {div.masp && (
                                      <span className="font-mono text-amber-300">({formatMasp(div.masp)})</span>
                                    )}
                                  </p>
                                  <p className="text-[11px] text-slate-400">
                                    {div.reason === 'FORA_DA_EQUIPE'
                                      ? `${div.cargo || 'Policial'} cadastrado no sistema, mas não pertence à equipe "${singleShift.equipeNome}".`
                                      : `Não localizado no cadastro do sistema (linha: "${div.rawRowText}").`}
                                  </p>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    div.resolution === 'PENDING'
                                      ? 'bg-rose-500/20 text-rose-300'
                                      : 'bg-emerald-500/20 text-emerald-300'
                                  }`}
                                >
                                  {div.resolution === 'PENDING'
                                    ? 'Pendente'
                                    : div.resolution === 'SUBSTITUIR'
                                    ? 'Substituindo integrante'
                                    : div.resolution === 'ADICIONAR_EXTRA'
                                    ? 'Incluído como extra'
                                    : 'Excluído do relatório'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {div.userId && singleShift.integrantes.length > 0 && (
                                  <div className="flex items-center gap-1.5">
                                    <select
                                      value={div.resolution === 'SUBSTITUIR' ? div.replacedMemberUserId || '' : ''}
                                      onChange={(e) => {
                                        if (e.target.value) {
                                          handleResolveDivergentMember(
                                            singleShift.tempId,
                                            div.id,
                                            'SUBSTITUIR',
                                            e.target.value
                                          );
                                        }
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-600 text-[11px] text-slate-100"
                                    >
                                      <option value="">Substituir integrante da equipe...</option>
                                      {singleShift.integrantes
                                        .filter((m) => !m.isExtra)
                                        .map((m) => (
                                          <option key={m.userId} value={m.userId}>
                                            Substituir {m.name} ({m.status})
                                          </option>
                                        ))}
                                    </select>
                                  </div>
                                )}
                                {div.userId && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleResolveDivergentMember(singleShift.tempId, div.id, 'ADICIONAR_EXTRA')
                                    }
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                                      div.resolution === 'ADICIONAR_EXTRA'
                                        ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                                        : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-cyan-300'
                                    }`}
                                  >
                                    Incluir como Extra no Relatório
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleResolveDivergentMember(singleShift.tempId, div.id, 'EXCLUIR')
                                  }
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                                    div.resolution === 'EXCLUIR'
                                      ? 'bg-rose-500 text-white border-rose-400'
                                      : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-rose-300'
                                  }`}
                                >
                                  Excluir do Relatório
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Removed Parenthetical Members Transparency */}
                    {(singleShift.removedParentheticalMembers || []).length > 0 && (
                      <div className="p-3 rounded-xl bg-sky-950/30 border border-sky-500/35 space-y-1.5">
                        <p className="text-xs font-bold text-sky-300">
                          Integrantes com observação entre parênteses retirados da equipe e inseridos na sinopse ({singleShift.removedParentheticalMembers!.length}):
                        </p>
                        <ul className="space-y-1 text-[11px] text-sky-100/90">
                          {singleShift.removedParentheticalMembers!.map((rm, idx) => (
                            <li key={idx} className="font-mono">
                              • {rm.sinopseLine}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Integrantes & Viaturas Summary */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
                        <p className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-amber-400" />
                          Integrantes Ativos no Relatório ({singleShift.integrantes.length})
                        </p>
                        {singleShift.chefeEfetivoNome && (
                          <p className="text-[11px] text-amber-300">
                            Chefe no Plantão: <strong>{singleShift.chefeEfetivoNome}</strong>
                          </p>
                        )}
                        {singleShift.integrantes.length === 0 ? (
                          <p className="text-[11px] text-slate-500">
                            Nenhum integrante vinculado automaticamente. Use &ldquo;Carregar no Formulário&rdquo; se desejar ajustar.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                            {singleShift.integrantes.map((m) => (
                              <span
                                key={m.userId}
                                className={`px-2 py-0.5 rounded-md border text-[11px] ${
                                  m.status === 'FERIAS'
                                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                                    : m.status === 'SUBSTITUIDO'
                                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                                    : m.status !== 'PRESENTE'
                                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                                    : 'bg-slate-800 border-slate-700 text-slate-200'
                                }`}
                              >
                                {m.name} {m.masp ? `(${formatMasp(m.masp)})` : ''}{' '}
                                {m.status === 'FERIAS'
                                  ? `— ${m.observacao || 'Férias'}`
                                  : m.status === 'SUBSTITUIDO' && m.substitutoNome
                                  ? `→ Subst.: ${m.substitutoNome}`
                                  : m.status !== 'PRESENTE'
                                  ? `— ${m.status}`
                                  : m.isExtra
                                  ? '— EXTRA'
                                  : ''}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
                        <p className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                          <Car className="w-3.5 h-3.5 text-cyan-400" />
                          Viaturas ({singleShift.viaturas.filter((v) => v.empregada).length} empregada(s) de {singleShift.viaturas.length})
                        </p>
                        {singleShift.viaturas.length === 0 ? (
                          <p className="text-[11px] text-slate-500">Nenhuma viatura cadastrada na unidade.</p>
                        ) : (
                          <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                            {singleShift.viaturas.map((v) => (
                              <div
                                key={v.viaturaId}
                                className={`p-2 rounded-lg border text-[11px] space-y-1.5 ${
                                  v.empregada
                                    ? 'bg-slate-950/90 border-cyan-500/35'
                                    : 'bg-slate-950/40 border-slate-800 opacity-75'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <label className="flex items-center gap-1.5 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(v.empregada)}
                                      onChange={(e) =>
                                        handleUpdateViaturaInShift(singleShift.tempId, v.viaturaId, {
                                          empregada: e.target.checked
                                        })
                                      }
                                      className="accent-cyan-500"
                                    />
                                    <span className="font-mono text-slate-100 font-bold">{v.placa}</span>
                                    <span className="text-[10px] text-slate-400">
                                      ({String(v.perfil || '').toUpperCase() === 'DESCARACTERIZADA' ? 'Descaract.' : 'Caract.'})
                                    </span>
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateViaturaInShift(singleShift.tempId, v.viaturaId, {
                                        teveAlteracao: !v.teveAlteracao
                                      })
                                    }
                                    className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                      v.teveAlteracao
                                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    }`}
                                  >
                                    {v.teveAlteracao ? 'Alteração: SIM' : 'Alteração: NÃO'}
                                  </button>
                                </div>
                                {v.teveAlteracao && (
                                  <input
                                    type="text"
                                    maxLength={200}
                                    value={v.alteracaoDescricao || ''}
                                    onChange={(e) =>
                                      handleUpdateViaturaInShift(singleShift.tempId, v.viaturaId, {
                                        alteracaoDescricao: e.target.value
                                      })
                                    }
                                    placeholder="Descreva a alteração da viatura..."
                                    className="w-full px-2 py-1 rounded bg-slate-900 border border-amber-500/40 text-[11px] text-amber-100"
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Topics Toggle */}
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-slate-200">
                        Tópicos Identificados ({singleShift.topicos.length}) — clique para ajustar
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {availableTopics.map((topic) => {
                          const active = singleShift.topicos.includes(topic);
                          return (
                            <button
                              key={topic}
                              type="button"
                              onClick={() => toggleShiftTopic(singleShift.tempId, topic)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                active
                                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                                  : 'bg-slate-900 text-slate-400 border-slate-700 hover:border-slate-500'
                              }`}
                            >
                              {active ? '✓ ' : '+ '}
                              {topic}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Synopsis Preview & Edit + Images */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-200">
                          Sinopse Extraída ({singleShift.sinopseModo === 'POR_TOPICO' ? 'Por Tópico' : 'Sinopse Única'})
                        </p>
                        <input
                          ref={shiftImageInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          multiple
                          onChange={handleAddShiftImageFiles}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setActiveImageTargetShiftId(singleShift.tempId);
                            shiftImageInputRef.current?.click();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1.5"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          Inserir Imagem na Sinopse ({(singleShift.imagensSinopse || []).length}/{MAX_RELATORIO_PLANTAO_IMAGES})
                        </button>
                      </div>
                      {singleShift.sinopseModo === 'POR_TOPICO' && singleShift.topicos.length > 0 ? (
                        <div className="space-y-2">
                          {singleShift.topicos.map((t) => (
                            <div key={t} className="space-y-1">
                              <label className="text-[11px] font-bold text-amber-300">{t}</label>
                              <textarea
                                rows={3}
                                value={singleShift.sinopsesPorTopico[t] || ''}
                                onChange={(e) =>
                                  updateShiftField(singleShift.tempId, 'sinopsesPorTopico', {
                                    ...singleShift.sinopsesPorTopico,
                                    [t]: e.target.value
                                  })
                                }
                                className="w-full rounded-lg bg-slate-900 border border-slate-700 p-2.5 text-xs text-slate-100"
                              />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <textarea
                          rows={6}
                          value={singleShift.sinopseGeral}
                          onChange={(e) => updateShiftField(singleShift.tempId, 'sinopseGeral', e.target.value)}
                          className="w-full rounded-lg bg-slate-900 border border-slate-700 p-3 text-xs text-slate-100 leading-relaxed"
                        />
                      )}

                      {(singleShift.imagensSinopse || []).length > 0 && (
                        <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
                          <p className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                            <ImageIcon className="w-3.5 h-3.5" />
                            Imagens da Sinopse ({singleShift.imagensSinopse.length})
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {singleShift.imagensSinopse.map((img) => (
                              <div
                                key={img.id}
                                className="relative rounded-lg border border-slate-700 bg-slate-950 p-2 space-y-1.5"
                              >
                                <img
                                  src={img.dataUrl}
                                  alt={img.legenda || img.nome}
                                  className="w-full h-28 object-contain rounded bg-slate-900"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRemoveShiftImage(singleShift.tempId, img.id)}
                                  className="absolute top-3 right-3 p-1 rounded-md bg-rose-600/90 hover:bg-rose-500 text-white"
                                  title="Remover imagem"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                                <input
                                  type="text"
                                  value={img.legenda || ''}
                                  onChange={(e) =>
                                    handleUpdateShiftImageLegenda(singleShift.tempId, img.id, e.target.value)
                                  }
                                  placeholder="Legenda opcional da imagem..."
                                  className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* MULTI-SHIFT BATCH LIST */}
              {isMultiShift && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>
                      <strong>{selectedShifts.length}</strong> de <strong>{shifts.length}</strong> plantões selecionados para salvar no histórico
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setShifts((prev) =>
                            prev.map((s) => ({ ...s, selected: !s.alreadyExistsComunicacao }))
                          )
                        }
                        className="text-amber-400 hover:underline font-semibold"
                      >
                        Selecionar Válidos
                      </button>
                      <span className="text-slate-600">|</span>
                      <button
                        type="button"
                        onClick={() => setShifts((prev) => prev.map((s) => ({ ...s, selected: false })))}
                        className="text-slate-400 hover:underline"
                      >
                        Desmarcar Todos
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5 max-h-[46vh] overflow-y-auto pr-1">
                    {shifts.map((sh) => {
                      const isExpanded = Boolean(expandedShiftIds[sh.tempId]);
                      const errCount = sh.avisosDuvidosos.filter((a) => a.nivel === 'ERRO').length;
                      const warnCount = sh.avisosDuvidosos.filter((a) => a.nivel === 'AVISO').length;
                      return (
                        <div
                          key={sh.tempId}
                          className={`rounded-xl border transition-colors ${
                            sh.alreadyExistsComunicacao
                              ? 'bg-rose-950/20 border-rose-500/30'
                              : sh.selected
                              ? 'bg-slate-950/80 border-amber-500/35'
                              : 'bg-slate-950/40 border-slate-800 opacity-75'
                          }`}
                        >
                          <div className="p-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                checked={sh.selected}
                                disabled={Boolean(sh.alreadyExistsComunicacao)}
                                onChange={(e) => updateShiftField(sh.tempId, 'selected', e.target.checked)}
                                className="w-4 h-4 accent-amber-500 rounded"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-black text-white flex items-center gap-1">
                                    <Calendar className="w-3.5 h-3.5 text-amber-400" />
                                    {formatDateBr(sh.dataPlantao)}
                                  </span>
                                  <span className="text-[11px] font-mono text-slate-300 flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-slate-400" />
                                    {sh.horaInicio} às {sh.horaFim} ({sh.turno})
                                  </span>
                                  <span className="text-xs font-semibold text-sky-300">
                                    {sh.equipeNome}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                  {sh.sourceLabel} • {sh.topicos.length} tópico(s) • {sh.integrantes.length} policial(is)
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              {sh.alreadyExistsComunicacao ? (
                                <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 text-[10px] font-bold">
                                  Já existe ({sh.alreadyExistsComunicacao})
                                </span>
                              ) : (
                                <>
                                  {errCount > 0 && (
                                    <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 text-[10px] font-bold">
                                      {errCount} erro(s)
                                    </span>
                                  )}
                                  {warnCount > 0 && (
                                    <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                                      {warnCount} aviso(s)
                                    </span>
                                  )}
                                  {errCount === 0 && warnCount === 0 && (
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                                      OK
                                    </span>
                                  )}
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedShiftIds((prev) => ({ ...prev, [sh.tempId]: !prev[sh.tempId] }))
                                }
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                                title="Expandir prévia e corrigir"
                              >
                                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="px-4 pb-4 pt-2 border-t border-slate-800/80 space-y-3">
                              {sh.avisosDuvidosos.length > 0 && (
                                <div className="space-y-1">
                                  {sh.avisosDuvidosos.map((av, i) => (
                                    <p
                                      key={i}
                                      className={`text-[11px] px-2.5 py-1.5 rounded-lg ${
                                        av.nivel === 'ERRO'
                                          ? 'bg-rose-500/10 text-rose-200 border border-rose-500/25'
                                          : 'bg-amber-500/10 text-amber-200 border border-amber-500/25'
                                      }`}
                                    >
                                      <strong>[{av.campo}]</strong> {av.mensagem}
                                    </p>
                                  ))}
                                </div>
                              )}
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <input
                                  type="date"
                                  value={sh.dataPlantao}
                                  onChange={(e) => updateShiftField(sh.tempId, 'dataPlantao', e.target.value)}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                                />
                                <select
                                  value={sh.turno}
                                  onChange={(e) =>
                                    updateShiftField(sh.tempId, 'turno', e.target.value as RelatorioPlantaoTurno)
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                                >
                                  <option value="DIURNO">Diurno (07:00 às 19:00)</option>
                                  <option value="NOTURNO">Noturno (19:00 às 07:00)</option>
                                </select>
                                <input
                                  type="text"
                                  value={sh.equipeNome}
                                  onChange={(e) => updateShiftField(sh.tempId, 'equipeNome', e.target.value)}
                                  placeholder="Equipe"
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                                />
                              </div>
                              <textarea
                                rows={3}
                                value={sh.sinopseGeral}
                                onChange={(e) => updateShiftField(sh.tempId, 'sinopseGeral', e.target.value)}
                                className="w-full rounded-lg bg-slate-900 border border-slate-700 p-2.5 text-xs text-slate-200"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {shifts.length > 0 && !batchResult && (
          <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
            >
              Cancelar
            </button>

            {singleShift ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] text-slate-400 mr-1 hidden lg:inline">
                  Após salvo: exclusão em até 2h • edição em até 24h após o término do plantão
                </span>
                <button
                  type="button"
                  disabled={saving || Boolean(singleShift.alreadyExistsComunicacao)}
                  onClick={() => {
                    if (singleShift.alreadyExistsComunicacao) return;
                    onLoadSingleIntoForm(singleShift, mode === 'IMPORTAR' ? 'IMPORTACAO' : 'TRANSCRICAO');
                    onClose();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-45 border border-slate-600 text-slate-100 text-xs font-bold"
                >
                  Carregar no Formulário para Ajustar
                </button>
                <button
                  type="button"
                  disabled={
                    saving ||
                    Boolean(singleShift.alreadyExistsComunicacao) ||
                    Boolean(getUnresolvedBlockReason(singleShift))
                  }
                  onClick={() => handleConfirmSingleSave(false)}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Confirmar e Salvar Rascunho
                </button>
                <button
                  type="button"
                  disabled={
                    saving ||
                    Boolean(singleShift.alreadyExistsComunicacao) ||
                    Boolean(getUnresolvedBlockReason(singleShift))
                  }
                  onClick={() => handleConfirmSingleSave(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-black inline-flex items-center gap-1.5"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                  Confirmar e Encerrar Plantão
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving || selectedShifts.length === 0}
                  onClick={() => handleConfirmBatchSave(false)}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-black inline-flex items-center gap-1.5"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
                  Salvar {selectedShifts.length} Plantão(ões) no Histórico (30 dias p/ revisão)
                </button>
                <button
                  type="button"
                  disabled={saving || selectedShifts.length === 0}
                  onClick={() => handleConfirmBatchSave(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-black inline-flex items-center gap-1.5"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  Salvar e Já Encerrar Todos
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
