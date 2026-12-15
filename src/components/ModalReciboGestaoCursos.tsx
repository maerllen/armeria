import React, { useMemo } from 'react';
import {
  GestaoCursosRemessa,
  DEFAULT_SYSTEM_LOGO
} from '../types';
import { formatMasp, formatTimestamp } from '../utils/masks';
import {
  printDocumentInPage,
  escapeHtmlText,
  buildStandardDocumentTitle
} from '../utils/printHelper';
import { resolveRemessaCftpScheduleLabel } from '../utils/cftpScheduleFormat';
import { formatCftpTurmaDisplay } from '../utils/cftpTurmaDisplay';
import { storage } from '../services/storage';
import {
  X,
  Printer,
  FileCheck2,
  ShieldCheck,
  Clock,
  Crosshair,
  Package,
  Disc,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';

interface ModalReciboGestaoCursosProps {
  remessa: GestaoCursosRemessa;
  logoUrl?: string;
  onClose: () => void;
}

function pluralizeWeaponType(rawType: string, qty: number): string {
  const clean = String(rawType || 'Arma').trim();
  if (qty <= 1) return clean;
  const lower = clean.toLowerCase();
  if (lower.endsWith('s')) return clean;
  if (lower.endsWith('r')) return `${clean}es`; // Revólver -> Revólveres
  if (lower.endsWith('il')) return `${clean.slice(0, -2)}is`; // Fuzil -> Fuzis
  if (lower.endsWith('al')) return `${clean.slice(0, -2)}ais`;
  if (lower.endsWith('el')) return `${clean.slice(0, -2)}éis`;
  if (lower.endsWith('ol')) return `${clean.slice(0, -2)}óis`;
  if (lower.endsWith('ul')) return `${clean.slice(0, -2)}uis`;
  if (lower.endsWith('m')) return `${clean.slice(0, -1)}ns`;
  return `${clean}s`; // Pistola -> Pistolas, Carabina -> Carabinas, Espingarda -> Espingardas
}

function normKey(v?: string | null): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface AggregatedWeaponReceiptLine {
  key: string;
  boxNames: string[];
  boxLabel: string;
  totalQty: number;
  caliber: string;
  type: string;
  manufacturer: string;
  model: string;
  formattedDescription: string;
}

export interface AggregatedMaterialReceiptLine {
  key: string;
  boxNames: string[];
  boxLabel: string;
  totalQty: number;
  fullDescription: string;
  formattedDescription: string;
}

export function buildGestaoCursosReceiptLines(remessa: GestaoCursosRemessa): {
  weaponLines: AggregatedWeaponReceiptLine[];
  materialLines: AggregatedMaterialReceiptLine[];
} {
  const weaponMap = new Map<
    string,
    {
      boxNames: Set<string>;
      totalQty: number;
      caliber: string;
      type: string;
      manufacturer: string;
      model: string;
    }
  >();

  const materialMap = new Map<
    string,
    {
      boxNames: Set<string>;
      totalQty: number;
      fullDescription: string;
    }
  >();

  for (const caixa of remessa.caixas || []) {
    const items = Array.isArray(caixa.itensSnapshot) ? caixa.itensSnapshot : [];
    for (const item of items) {
      if (item.tipoItem === 'ARMA') {
        const caliber = String(item.weaponCaliber || 'N/I').trim();
        const type = String(item.weaponType || 'Arma').trim();
        const manufacturer = String(item.weaponManufacturer || 'N/I').trim();
        const model = String(item.weaponModel || 'N/I').trim();
        const key = `${normKey(caliber)}|${normKey(type)}|${normKey(manufacturer)}|${normKey(model)}`;
        const existing = weaponMap.get(key) || {
          boxNames: new Set<string>(),
          totalQty: 0,
          caliber,
          type,
          manufacturer,
          model
        };
        existing.boxNames.add(caixa.caixaNome);
        existing.totalQty += Math.max(1, Number(item.quantidade || 1));
        weaponMap.set(key, existing);
      } else {
        const fullDesc = String(
          item.materialDescricaoCompleta ||
            (item.materialTipoNome && item.materialNome
              ? `${item.materialTipoNome} - ${item.materialNome}`
              : item.materialNome || 'Material')
        ).trim();
        const key = normKey(fullDesc);
        const existing = materialMap.get(key) || {
          boxNames: new Set<string>(),
          totalQty: 0,
          fullDescription: fullDesc
        };
        existing.boxNames.add(caixa.caixaNome);
        existing.totalQty += Math.max(1, Number(item.quantidade || 1));
        materialMap.set(key, existing);
      }
    }
  }

  const weaponLines: AggregatedWeaponReceiptLine[] = Array.from(weaponMap.entries()).map(([key, g]) => {
    const boxNames = Array.from(g.boxNames);
    const typeLabel = pluralizeWeaponType(g.type, g.totalQty);
    return {
      key,
      boxNames,
      boxLabel: boxNames.join(', '),
      totalQty: g.totalQty,
      caliber: g.caliber,
      type: g.type,
      manufacturer: g.manufacturer,
      model: g.model,
      formattedDescription: `${g.totalQty} ${typeLabel} - ${g.caliber} - ${g.manufacturer} - ${g.model}`
    };
  });

  const materialLines: AggregatedMaterialReceiptLine[] = Array.from(materialMap.entries()).map(([key, g]) => {
    const boxNames = Array.from(g.boxNames);
    return {
      key,
      boxNames,
      boxLabel: boxNames.length > 0 ? `Caixa materiais (${boxNames.join(', ')})` : 'Caixa materiais',
      totalQty: g.totalQty,
      fullDescription: g.fullDescription,
      formattedDescription: `${g.totalQty} ${g.fullDescription}`
    };
  });

  return { weaponLines, materialLines };
}

export const ModalReciboGestaoCursos: React.FC<ModalReciboGestaoCursosProps> = ({
  remessa,
  logoUrl = DEFAULT_SYSTEM_LOGO,
  onClose
}) => {
  const { weaponLines, materialLines } = useMemo(
    () => buildGestaoCursosReceiptLines(remessa),
    [remessa]
  );

  const totalArmas = useMemo(
    () => weaponLines.reduce((acc, line) => acc + line.totalQty, 0),
    [weaponLines]
  );
  const totalMateriais = useMemo(
    () => materialLines.reduce((acc, line) => acc + line.totalQty, 0),
    [materialLines]
  );
  const totalMunicoes = useMemo(
    () => (remessa.municoes || []).reduce((acc, m) => acc + Number(m.quantidadeEnviada || 0), 0),
    [remessa.municoes]
  );

  const isDualSigned = Boolean(remessa.assinaturaRemetenteHash && remessa.assinaturaProfessorHash);

  const scheduleResolved = useMemo(
    () => resolveRemessaCftpScheduleLabel(remessa, storage.getAcademyCourses()),
    [remessa]
  );
  const cftpScheduleLine = [
    scheduleResolved.fullLabel,
    scheduleResolved.salaAula ? `Sala/Local: ${scheduleResolved.salaAula}` : ''
  ]
    .filter(Boolean)
    .join(' • ');

  const handlePrint = () => {
    const docTitle = buildStandardDocumentTitle(
      'Recibo de Remessa de Aula (Gestão de Cursos MEAF)',
      remessa.protocolo,
      remessa.professorNome
    );

    const weaponRowsHtml =
      weaponLines.length > 0
        ? weaponLines
            .map(
              (line) => `
          <tr>
            <td style="font-weight:700;">${escapeHtmlText(line.boxLabel)}</td>
            <td style="text-align:center;font-weight:700;">${line.totalQty}</td>
            <td>${escapeHtmlText(line.formattedDescription)}</td>
          </tr>
        `
            )
            .join('')
        : `<tr><td colspan="3" style="text-align:center;color:#64748b;font-style:italic;">Nenhuma caixa de armamento incluída nesta remessa.</td></tr>`;

    const materialRowsHtml =
      materialLines.length > 0
        ? materialLines
            .map(
              (line) => `
          <tr>
            <td style="font-weight:700;">Caixa materiais${line.boxNames.length > 0 ? `<div style="font-size:9px;font-weight:400;color:#475569;">${escapeHtmlText(line.boxNames.join(', '))}</div>` : ''}</td>
            <td style="text-align:center;font-weight:700;">${line.totalQty}</td>
            <td>${escapeHtmlText(line.formattedDescription)}</td>
          </tr>
        `
            )
            .join('')
        : '';

    const ammoRowsHtml =
      (remessa.municoes || []).length > 0
        ? remessa.municoes
            .map(
              (m) => `
          <tr>
            <td style="font-weight:700;">${escapeHtmlText(m.calibreNome)}</td>
            <td>${escapeHtmlText(m.cofreCodigo || 'Cofre Munições')}</td>
            <td>${escapeHtmlText([m.fabricante, m.tipoMunicao, m.lote ? `Lote ${m.lote}` : ''].filter(Boolean).join(' • ') || '—')}</td>
            <td style="text-align:center;font-weight:700;">${Number(m.quantidadeEnviada || 0)} un.</td>
            <td style="text-align:center;">${m.debitadaCofre ? 'Debitada do Cofre' : 'Aguardando Assinatura'}</td>
          </tr>
        `
            )
            .join('')
        : '';

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlText(docTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 11px; line-height: 1.4; }
    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
    .header-left { display: flex; align-items: center; gap: 12px; }
    .header img { width: 54px; height: 54px; object-fit: contain; }
    .header h1 { margin: 0; font-size: 14px; text-transform: uppercase; letter-spacing: 0.4px; }
    .header p { margin: 2px 0 0; font-size: 10px; color: #334155; }
    .proto-box { text-align: right; border: 1px solid #cbd5e1; background: #f8fafc; padding: 6px 10px; border-radius: 6px; }
    .proto-box .label { font-size: 9px; text-transform: uppercase; color: #475569; font-weight: 700; }
    .proto-box .val { font-family: "Courier New", monospace; font-size: 12px; font-weight: 900; color: #0f172a; }
    .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 14px; }
    .meta-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 7px 9px; background: #ffffff; }
    .meta-card .k { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .meta-card .v { font-size: 11px; font-weight: 700; color: #0f172a; margin-top: 2px; }
    h2 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; background: #f1f5f9; border-left: 3px solid #0f172a; padding: 5px 8px; margin: 14px 0 8px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f8fafc; font-size: 10px; text-transform: uppercase; color: #334155; }
    .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 22px; page-break-inside: avoid; }
    .sig-box { border: 1px solid #94a3b8; border-radius: 6px; padding: 10px 12px; background: #f8fafc; }
    .sig-role { font-size: 9px; text-transform: uppercase; font-weight: 700; color: #475569; margin-bottom: 4px; }
    .sig-name { font-size: 11px; font-weight: 800; color: #0f172a; }
    .sig-meta { font-size: 9.5px; color: #334155; margin-top: 2px; font-family: "Courier New", monospace; }
    .sig-line { border-top: 1px solid #334155; margin-top: 26px; padding-top: 4px; font-size: 9px; text-align: center; color: #475569; }
    .status-pill { display: inline-block; padding: 2px 7px; border-radius: 4px; font-size: 9px; font-weight: 700; text-transform: uppercase; border: 1px solid #0f172a; }
    .obs-box { border: 1px dashed #94a3b8; padding: 8px 10px; border-radius: 6px; background: #fffbeb; margin-top: 10px; font-size: 10px; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      <img src="${escapeHtmlText(logoUrl)}" alt="Brasão PCMG" />
      <div>
        <h1>Polícia Civil de Minas Gerais • ACADEPOL / MEAF</h1>
        <p><strong>RECIBO DE REMESSA DE MATERIAIS DE AULA — GESTÃO DE CURSOS</strong></p>
        <p>${escapeHtmlText(remessa.tipoCurso)} • Controle de Armamento, Materiais e Munições em Instrução</p>
      </div>
    </div>
    <div class="proto-box">
      <div class="label">Protocolo</div>
      <div class="val">${escapeHtmlText(remessa.protocolo)}</div>
      <div style="margin-top:4px;"><span class="status-pill">${escapeHtmlText(isDualSigned ? 'DUPLA ASSINATURA CONFIRMADA' : 'AGUARDANDO ASSINATURA DO PROFESSOR')}</span></div>
    </div>
  </div>

  <div class="meta-grid">
    <div class="meta-card">
      <div class="k">Curso</div>
      <div class="v">${escapeHtmlText(remessa.cursoNome || '—')}</div>
    </div>
    <div class="meta-card">
      <div class="k">Turma / Alunos</div>
      <div class="v">${escapeHtmlText(formatCftpTurmaDisplay(remessa.turmaCodigo, remessa.cursoId))} (${remessa.quantidadeAlunos} aluno(s))</div>
    </div>
    <div class="meta-card">
      <div class="k">Aula</div>
      <div class="v">Aula ${remessa.numeroAula}${remessa.tituloAula ? ` — ${escapeHtmlText(remessa.tituloAula)}` : ''}</div>
    </div>
    <div class="meta-card" style="grid-column: span 3;">
      <div class="k">Data e Horário da Aula (CFTP)</div>
      <div class="v">${escapeHtmlText(cftpScheduleLine)}</div>
    </div>
    <div class="meta-card">
      <div class="k">Remetente (Coordenação MEAF)</div>
      <div class="v">${escapeHtmlText(remessa.remetenteNome)} • MASP ${escapeHtmlText(formatMasp(remessa.remetenteMasp))}</div>
    </div>
    <div class="meta-card">
      <div class="k">Professor Recebedor</div>
      <div class="v">${escapeHtmlText(remessa.professorNome)} • MASP ${escapeHtmlText(formatMasp(remessa.professorMasp))}</div>
    </div>
    <div class="meta-card">
      <div class="k">Professores da Equipe</div>
      <div class="v">${escapeHtmlText(remessa.professoresEquipeNomes || remessa.professorNome)}</div>
    </div>
  </div>

  <h2>1. Caixas de Armamento (${totalArmas} arma(s))</h2>
  <table>
    <thead>
      <tr>
        <th style="width:28%;">Caixa(s)</th>
        <th style="width:12%;text-align:center;">Qtd.</th>
        <th>Descrição (Quantidade - Calibre - Tipo - Fabricante - Modelo)</th>
      </tr>
    </thead>
    <tbody>
      ${weaponRowsHtml}
    </tbody>
  </table>

  ${
    materialLines.length > 0
      ? `
  <h2>2. Caixas de Materiais (${totalMateriais} item(ns))</h2>
  <table>
    <thead>
      <tr>
        <th style="width:28%;">Identificação</th>
        <th style="width:12%;text-align:center;">Qtd.</th>
        <th>Descrição Completa</th>
      </tr>
    </thead>
    <tbody>
      ${materialRowsHtml}
    </tbody>
  </table>
  `
      : ''
  }

  ${
    ammoRowsHtml
      ? `
  <h2>${materialLines.length > 0 ? '3' : '2'}. Munições Retiradas do Cofre Munições (${totalMunicoes} un.)</h2>
  <table>
    <thead>
      <tr>
        <th>Calibre</th>
        <th>Cofre Origem</th>
        <th>Especificação / Lote</th>
        <th style="text-align:center;">Quantidade</th>
        <th style="text-align:center;">Situação</th>
      </tr>
    </thead>
    <tbody>
      ${ammoRowsHtml}
    </tbody>
  </table>
  `
      : ''
  }

  ${
    remessa.observacoes
      ? `<div class="obs-box"><strong>Observações:</strong> ${escapeHtmlText(remessa.observacoes)}</div>`
      : ''
  }

  <div class="sig-grid">
    <div class="sig-box">
      <div class="sig-role">1ª Assinatura — Remetente (MEAF)</div>
      <div class="sig-name">${escapeHtmlText(remessa.remetenteNome)}</div>
      <div class="sig-meta">MASP: ${escapeHtmlText(formatMasp(remessa.remetenteMasp))}</div>
      <div class="sig-meta">Assinado em: ${escapeHtmlText(formatTimestamp(remessa.assinaturaRemetenteEm))}</div>
      <div class="sig-meta">Hash: ${escapeHtmlText(remessa.assinaturaRemetenteHash)}</div>
      <div class="sig-line">Assinatura Eletrônica / Física do Remetente</div>
    </div>
    <div class="sig-box">
      <div class="sig-role">2ª Assinatura — Professor Recebedor</div>
      <div class="sig-name">${escapeHtmlText(remessa.professorNome)}</div>
      <div class="sig-meta">MASP: ${escapeHtmlText(formatMasp(remessa.professorMasp))}</div>
      <div class="sig-meta">${
        remessa.assinaturaProfessorEm
          ? `Assinado em: ${escapeHtmlText(formatTimestamp(remessa.assinaturaProfessorEm))}`
          : 'PENDENTE DE ASSINATURA ELETRÔNICA'
      }</div>
      <div class="sig-meta">${
        remessa.assinaturaProfessorHash
          ? `Hash: ${escapeHtmlText(remessa.assinaturaProfessorHash)}`
          : 'Movimentação não efetivada até assinatura'
      }</div>
      <div class="sig-line">Assinatura Eletrônica / Física do Professor Recebedor</div>
    </div>
  </div>
</body>
</html>`;

    printDocumentInPage(html, docTitle);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl my-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-100 truncate">
                Recibo de Remessa de Aula — {remessa.protocolo}
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {remessa.cursoNome || remessa.tipoCurso} • Turma {formatCftpTurmaDisplay(remessa.turmaCodigo, remessa.cursoId)} • Aula {remessa.numeroAula}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 transition"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir Recibo</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
              aria-label="Fechar recibo"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Status Banner */}
          <div
            className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
              isDualSigned
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
          >
            <div className="flex items-center gap-2.5 text-xs font-semibold">
              {isDualSigned ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <span>
                {isDualSigned
                  ? 'Dupla assinatura eletrônica confirmada — Caixas em aula e munições debitadas do cofre.'
                  : 'Pendente de assinatura do professor recebedor — Nenhuma movimentação foi debitada ainda.'}
              </span>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-300">
              {remessa.quantidadeAlunos} aluno(s) na turma
            </span>
          </div>

          {/* Metadata Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                Curso / Turma
              </span>
              <p className="text-xs font-bold text-slate-100 mt-1">{remessa.cursoNome || remessa.tipoCurso}</p>
              <p className="text-[11px] text-amber-400 font-mono mt-0.5">
                Turma {formatCftpTurmaDisplay(remessa.turmaCodigo, remessa.cursoId)} • Aula {remessa.numeroAula}
                {remessa.tituloAula ? ` (${remessa.tituloAula})` : ''}
              </p>
              <p className="text-[11px] text-slate-200 font-semibold mt-1">
                {cftpScheduleLine}
              </p>
            </div>
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                Remetente (MEAF)
              </span>
              <p className="text-xs font-bold text-slate-100 mt-1">{remessa.remetenteNome}</p>
              <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                MASP: {formatMasp(remessa.remetenteMasp)}
              </p>
            </div>
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                Professor(es) em Aula
              </span>
              <p className="text-xs font-bold text-slate-100 mt-1">{remessa.professorNome}</p>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate" title={remessa.professoresEquipeNomes || remessa.professorNome}>
                Equipe: {remessa.professoresEquipeNomes || remessa.professorNome}
              </p>
            </div>
          </div>

          {/* Weapon Boxes Aggregated */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                <Crosshair className="w-4 h-4 text-amber-400" />
                <span>Caixas de Armamento (Agrupadas por Material Idêntico)</span>
              </div>
              <span className="text-[11px] font-mono font-bold text-amber-400 tabular-nums">
                {totalArmas} arma(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/50 text-[10px] uppercase font-mono text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5 w-1/3">Caixa(s)</th>
                    <th className="px-4 py-2.5 w-20 text-center">Qtd.</th>
                    <th className="px-4 py-2.5">Descrição Consolidada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {weaponLines.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-4 text-center text-slate-500 italic">
                        Nenhuma caixa de armamento nesta remessa.
                      </td>
                    </tr>
                  ) : (
                    weaponLines.map((line) => (
                      <tr key={line.key} className="hover:bg-slate-900/40">
                        <td className="px-4 py-3 font-bold text-amber-300">{line.boxLabel}</td>
                        <td className="px-4 py-3 text-center font-mono font-bold text-slate-100 tabular-nums">
                          {line.totalQty}
                        </td>
                        <td className="px-4 py-3 text-slate-100 font-medium">{line.formattedDescription}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Material Boxes Aggregated */}
          {materialLines.length > 0 && (
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                  <Package className="w-4 h-4 text-cyan-400" />
                  <span>Caixa Materiais</span>
                </div>
                <span className="text-[11px] font-mono font-bold text-cyan-400 tabular-nums">
                  {totalMateriais} item(ns)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/50 text-[10px] uppercase font-mono text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-4 py-2.5 w-1/3">Caixa</th>
                      <th className="px-4 py-2.5 w-20 text-center">Qtd.</th>
                      <th className="px-4 py-2.5">Descrição Completa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {materialLines.map((line) => (
                      <tr key={line.key} className="hover:bg-slate-900/40">
                        <td className="px-4 py-3">
                          <span className="font-bold text-cyan-300 block">Caixa materiais</span>
                          {line.boxNames.length > 0 && (
                            <span className="text-[11px] text-slate-400">{line.boxNames.join(', ')}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-bold text-slate-100 tabular-nums">
                          {line.totalQty}
                        </td>
                        <td className="px-4 py-3 text-slate-100 font-medium">{line.formattedDescription}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Ammunition Table */}
          {(remessa.municoes || []).length > 0 && (
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                  <Disc className="w-4 h-4 text-emerald-400" />
                  <span>Munições — Cofre Munições</span>
                </div>
                <span className="text-[11px] font-mono font-bold text-emerald-400 tabular-nums">
                  {totalMunicoes} munições
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/50 text-[10px] uppercase font-mono text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-4 py-2.5">Calibre</th>
                      <th className="px-4 py-2.5">Cofre Origem</th>
                      <th className="px-4 py-2.5">Lote / Fabricante</th>
                      <th className="px-4 py-2.5 text-center">Qtd.</th>
                      <th className="px-4 py-2.5 text-right">Status Cofre</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {remessa.municoes.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-900/40">
                        <td className="px-4 py-2.5 font-bold text-slate-100">{m.calibreNome}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-300">{m.cofreCodigo || 'Cofre Munições'}</td>
                        <td className="px-4 py-2.5 text-slate-400">
                          {[m.fabricante, m.tipoMunicao, m.lote ? `Lote ${m.lote}` : ''].filter(Boolean).join(' • ') || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono font-bold text-emerald-300 tabular-nums">
                          {m.quantidadeEnviada}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {m.debitadaCofre ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3" /> Debitada
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                              <Clock className="w-3 h-3" /> Pendente
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-slate-950 border border-emerald-500/30 rounded-xl p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold">
                  1ª Assinatura • Remetente (MEAF)
                </span>
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xs font-bold text-slate-100">{remessa.remetenteNome}</p>
              <p className="text-[11px] font-mono text-slate-400">
                MASP: {formatMasp(remessa.remetenteMasp)} • {formatTimestamp(remessa.assinaturaRemetenteEm)}
              </p>
              <p className="text-[10px] font-mono text-slate-500 truncate">
                Hash: {remessa.assinaturaRemetenteHash}
              </p>
            </div>

            <div
              className={`bg-slate-950 border rounded-xl p-3.5 space-y-1 ${
                remessa.assinaturaProfessorHash ? 'border-emerald-500/30' : 'border-amber-500/30'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-[10px] font-mono uppercase tracking-wider font-bold ${
                    remessa.assinaturaProfessorHash ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  2ª Assinatura • Professor Recebedor
                </span>
                {remessa.assinaturaProfessorHash ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Clock className="w-4 h-4 text-amber-400" />
                )}
              </div>
              <p className="text-xs font-bold text-slate-100">{remessa.professorNome}</p>
              <p className="text-[11px] font-mono text-slate-400">
                MASP: {formatMasp(remessa.professorMasp)}
                {remessa.assinaturaProfessorEm ? ` • ${formatTimestamp(remessa.assinaturaProfessorEm)}` : ''}
              </p>
              <p className="text-[10px] font-mono text-slate-500 truncate">
                {remessa.assinaturaProfessorHash
                  ? `Hash: ${remessa.assinaturaProfessorHash}`
                  : 'Aguardando confirmação com senha pelo professor'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
