import React, { useMemo } from 'react';
import {
  GestaoCursosRemessa,
  GestaoCursosPaneArma,
  DEFAULT_SYSTEM_LOGO
} from '../types';
import { formatMasp, formatTimestamp } from '../utils/masks';
import {
  printDocumentInPage,
  escapeHtmlText,
  buildStandardDocumentTitle
} from '../utils/printHelper';
import { buildGestaoCursosReceiptLines } from './ModalReciboGestaoCursos';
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
  AlertTriangle,
  MapPin
} from 'lucide-react';

interface ModalRecibosMovimentacaoAulaProps {
  remessas: GestaoCursosRemessa[];
  allPanes?: GestaoCursosPaneArma[];
  logoUrl?: string;
  tituloModal?: string;
  onClose: () => void;
}

function getTipoReciboLabel(tipo?: string): string {
  if (tipo === 'PANE_MANUTENCAO') return 'RECIBO DE ARMAMENTO COM PANE — MANUTENÇÃO (SETOR MEAF)';
  if (tipo === 'ARMAS_MATERIAIS') return 'RECIBO DE ARMAMENTO E MATERIAIS DE AULA';
  if (tipo === 'MUNICOES') return 'RECIBO DE MUNIÇÕES DE AULA';
  if (tipo === 'SOBRA_MUNICOES') return 'RECIBO DE SOBRA DE MUNIÇÕES';
  return 'RECIBO DE REMESSA DE MATERIAIS DE AULA';
}

function getLocalEntregaLabel(local?: string): string {
  if (local === 'COFRE_ESTANDE') return 'COFRE DO ESTANDE';
  if (local === 'SETOR_MEAF') return 'SETOR FÍSICO MEAF';
  return 'EM MÃOS';
}

function formatBrDateSafe(iso?: string | null): string {
  if (!iso) return '—';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return String(iso);
}

export function buildPaneReceiptSentence(pane: GestaoCursosPaneArma): string {
  const tipo = pane.tipoArma || 'Arma';
  const numero = pane.numeroSerieArma || 'N/I';
  const calibre = pane.calibreArma || 'N/I';
  const defeito = pane.defeitoTipo || 'Desconhecido';
  const tiros = Math.max(0, Math.trunc(Number(pane.tirosAulaPane || 0)));
  const prof = pane.professorRelatoNome || 'Professor';
  return `A ${tipo}, de número ${numero}, calibre ${calibre}, apresentou defeito (${defeito}) após aprox. ${tiros} tiro(s) e foi separada da caixa para manutenção no Setor MEAF pelo professor ${prof}.`;
}

function renderSingleReceiptHtml(
  remessa: GestaoCursosRemessa,
  panes: GestaoCursosPaneArma[],
  logoUrl: string,
  pageIndex: number,
  totalPages: number
): string {
  const isPaneReceipt = remessa.tipoRecibo === 'PANE_MANUTENCAO';
  const { weaponLines, materialLines } = buildGestaoCursosReceiptLines(remessa);
  const totalArmas = weaponLines.reduce((acc, l) => acc + l.totalQty, 0);
  const totalMateriais = materialLines.reduce((acc, l) => acc + l.totalQty, 0);
  const totalMunicoes = (remessa.municoes || []).reduce(
    (acc, m) => acc + Number(m.quantidadeEnviada || 0),
    0
  );
  const isSobraTransfer = remessa.tipoRecibo === 'SOBRA_MUNICOES' && remessa.localEntrega !== 'SETOR_MEAF';
  const isDualSigned = Boolean(remessa.assinaturaRemetenteHash && remessa.assinaturaProfessorHash);
  const localLabel = getLocalEntregaLabel(remessa.localEntrega);
  const tipoTitle = getTipoReciboLabel(remessa.tipoRecibo);

  const showWeaponsSection =
    !isPaneReceipt &&
    (remessa.tipoRecibo === 'ARMAS_MATERIAIS' ||
      remessa.tipoRecibo === 'COMPLETO' ||
      !remessa.tipoRecibo ||
      weaponLines.length > 0);
  const showMaterialsSection = !isPaneReceipt && materialLines.length > 0;
  const showAmmoSection =
    !isPaneReceipt &&
    (remessa.tipoRecibo === 'MUNICOES' ||
      remessa.tipoRecibo === 'SOBRA_MUNICOES' ||
      (remessa.municoes || []).length > 0);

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
      : `<tr><td colspan="3" style="text-align:center;color:#64748b;font-style:italic;">Nenhuma caixa de armamento incluída neste recibo.</td></tr>`;

  const materialRowsHtml = materialLines
    .map(
      (line) => `
        <tr>
          <td style="font-weight:700;">Caixa materiais${
            line.boxNames.length > 0
              ? `<div style="font-size:9px;font-weight:400;color:#475569;">${escapeHtmlText(line.boxNames.join(', '))}</div>`
              : ''
          }</td>
          <td style="text-align:center;font-weight:700;">${line.totalQty}</td>
          <td>${escapeHtmlText(line.formattedDescription)}</td>
        </tr>
      `
    )
    .join('');

  const ammoRowsHtml = (remessa.municoes || [])
    .map(
      (m) => `
        <tr>
          <td style="font-weight:700;">${escapeHtmlText(m.calibreNome)}</td>
          <td>${escapeHtmlText(m.cofreCodigo || 'Cofre Munições')}</td>
          <td>${escapeHtmlText(
            [m.fabricante, m.tipoMunicao, m.lote ? `Lote ${m.lote}` : ''].filter(Boolean).join(' • ') || '—'
          )}</td>
          <td style="text-align:center;font-weight:700;">${Number(m.quantidadeEnviada || 0)} un.</td>
          <td style="text-align:center;">${
            isSobraTransfer
              ? 'Sobra recebida em mãos'
              : m.debitadaCofre
                ? 'Debitada do Cofre'
                : 'Aguardando Assinatura'
          }</td>
        </tr>
      `
    )
    .join('');

  const paneItemsFromSnapshot = isPaneReceipt
    ? (remessa.caixas || []).flatMap((cx) => cx.itensSnapshot || [])
    : [];

  const paneTableHtml = isPaneReceipt
    ? `
      <h2 style="border-left-color:#dc2626;background:#fef2f2;color:#991b1b;">
        Armamento Separado por Pane — Encaminhamento Obrigatório ao Setor MEAF (Manutenção)
      </h2>
      <table>
        <thead>
          <tr>
            <th>Nº de Série</th>
            <th>Armamento / Calibre</th>
            <th>Caixa de Origem</th>
            <th>Tipo / Descrição da Pane</th>
            <th style="text-align:center;">Tiros Aprox. Antes da Pane</th>
          </tr>
        </thead>
        <tbody>
          ${(panes.length > 0
            ? panes.map(
                (p) => `
              <tr>
                <td style="font-family:'Courier New',monospace;font-weight:800;">${escapeHtmlText(p.numeroSerieArma)}</td>
                <td>${escapeHtmlText([p.tipoArma, p.modeloArma, p.calibreArma].filter(Boolean).join(' • '))}</td>
                <td>${escapeHtmlText(p.caixaNome || 'N/I')}</td>
                <td><strong>${escapeHtmlText(p.defeitoTipo)}</strong>${p.defeitoDescricao ? `<div style="font-size:9.5px;color:#475569;">${escapeHtmlText(p.defeitoDescricao)}</div>` : ''}</td>
                <td style="text-align:center;font-weight:700;">${Math.max(0, Math.trunc(Number(p.tirosAulaPane || 0)))}</td>
              </tr>
            `
              )
            : paneItemsFromSnapshot.map(
                (it) => `
              <tr>
                <td style="font-family:'Courier New',monospace;font-weight:800;">${escapeHtmlText(it.weaponSerialNumber || 'N/I')}</td>
                <td>${escapeHtmlText([it.weaponType, it.weaponModel, it.weaponCaliber].filter(Boolean).join(' • '))}</td>
                <td>${escapeHtmlText(it.caixaOrigemNome || 'N/I')}</td>
                <td><strong>${escapeHtmlText(it.paneDefeito || 'Pane')}</strong>${it.paneDescricao ? `<div style="font-size:9.5px;color:#475569;">${escapeHtmlText(it.paneDescricao)}</div>` : ''}</td>
                <td style="text-align:center;font-weight:700;">${Math.max(0, Math.trunc(Number(it.paneTirosAula || 0)))}</td>
              </tr>
            `
              )
          ).join('')}
        </tbody>
      </table>
    `
    : '';

  const paneBlockHtml =
    !isPaneReceipt && panes.length > 0
      ? `
      <div class="pane-box">
        <div class="pane-title">OCORRÊNCIAS DE DEFEITO / RETIRADA DE ARMAMENTO DA CAIXA (RECIBO SEPARADO PARA SETOR MEAF)</div>
        ${panes
          .map(
            (p) => `
          <p style="margin:4px 0;">
            <strong>•</strong> ${escapeHtmlText(buildPaneReceiptSentence(p))}
            ${p.defeitoDescricao ? ` <em>(Obs.: ${escapeHtmlText(p.defeitoDescricao)})</em>` : ''}
          </p>
        `
          )
          .join('')}
      </div>
    `
      : '';

  // Regra crítica: no recibo de SOBRA_MUNICOES recebida do professor anterior,
  // constam as informações dos dois professores, SEM campo de assinatura para o professor anterior!
  const signatureSectionHtml = isSobraTransfer
    ? `
      <div class="info-prev-prof">
        <div class="sig-role">Professor Anterior (Origem da Sobra de Munições — Repasse já realizado)</div>
        <div class="sig-name">${escapeHtmlText(remessa.professorAnteriorNome || remessa.remetenteNome)}</div>
        <div class="sig-meta">MASP: ${escapeHtmlText(formatMasp(remessa.professorAnteriorMasp || remessa.remetenteMasp))} • Registrado em: ${escapeHtmlText(formatTimestamp(remessa.assinaturaRemetenteEm))}</div>
      </div>
      <div class="sig-grid-single">
        <div class="sig-box">
          <div class="sig-role">Assinatura — Professor Recebedor da Sobra (Em Mãos)</div>
          <div class="sig-name">${escapeHtmlText(remessa.professorNome)}</div>
          <div class="sig-meta">MASP: ${escapeHtmlText(formatMasp(remessa.professorMasp))}</div>
          <div class="sig-meta">${
            remessa.assinaturaProfessorEm
              ? `Assinado em: ${escapeHtmlText(formatTimestamp(remessa.assinaturaProfessorEm))}`
              : 'PENDENTE DE ASSINATURA'
          }</div>
          <div class="sig-meta">${
            remessa.assinaturaProfessorHash
              ? `Hash: ${escapeHtmlText(remessa.assinaturaProfessorHash)}`
              : ''
          }</div>
          <div class="sig-line">Assinatura Eletrônica / Física do Professor Recebedor</div>
        </div>
      </div>
    `
    : `
      <div class="sig-grid">
        <div class="sig-box">
          <div class="sig-role">1ª Assinatura — Remetente</div>
          <div class="sig-name">${escapeHtmlText(remessa.remetenteNome)}</div>
          <div class="sig-meta">MASP: ${escapeHtmlText(formatMasp(remessa.remetenteMasp))}</div>
          <div class="sig-meta">Assinado em: ${escapeHtmlText(formatTimestamp(remessa.assinaturaRemetenteEm))}</div>
          <div class="sig-meta">Hash: ${escapeHtmlText(remessa.assinaturaRemetenteHash)}</div>
          <div class="sig-line">Assinatura Eletrônica / Física do Remetente</div>
        </div>
        <div class="sig-box">
          <div class="sig-role">2ª Assinatura — Professor Recebedor (${escapeHtmlText(localLabel)})</div>
          <div class="sig-name">${escapeHtmlText(remessa.professorNome)}</div>
          <div class="sig-meta">MASP: ${escapeHtmlText(formatMasp(remessa.professorMasp))}</div>
          <div class="sig-meta">${
            remessa.assinaturaProfessorEm
              ? `Assinado em: ${escapeHtmlText(formatTimestamp(remessa.assinaturaProfessorEm))}`
              : remessa.localEntrega === 'COFRE_ESTANDE'
                ? 'COFRE DO ESTANDE — ASSINATURA AO ABRIR A PRÓXIMA AULA'
                : 'PENDENTE DE ASSINATURA ELETRÔNICA'
          }</div>
          <div class="sig-meta">${
            remessa.assinaturaProfessorHash
              ? `Hash: ${escapeHtmlText(remessa.assinaturaProfessorHash)}`
              : 'Carga transferida somente mediante confirmação eletrônica'
          }</div>
          <div class="sig-line">Assinatura Eletrônica / Física do Professor Recebedor</div>
        </div>
      </div>
    `;

  const courses = storage.getAcademyCourses();
  const { fullLabel: cftpDateSlotLabel, salaAula: resolvedSala } = resolveRemessaCftpScheduleLabel(
    remessa,
    courses
  );
  const scheduleInfo = [
    cftpDateSlotLabel,
    resolvedSala ? `Sala/Local: ${resolvedSala}` : ''
  ]
    .filter(Boolean)
    .join(' • ');

  return `
    <div class="receipt-page ${pageIndex < totalPages - 1 ? 'page-break' : ''}">
      <div class="header">
        <div class="header-left">
          <img src="${escapeHtmlText(logoUrl)}" alt="Brasão PCMG" />
          <div>
            <h1>Polícia Civil de Minas Gerais • ACADEPOL / MEAF</h1>
            <p><strong>${escapeHtmlText(tipoTitle)}</strong></p>
            <p>${escapeHtmlText(remessa.tipoCurso || 'Formação')} • Folha ${pageIndex + 1} de ${totalPages}</p>
          </div>
        </div>
        <div class="proto-box">
          <div class="label">Protocolo</div>
          <div class="val">${escapeHtmlText(remessa.protocolo)}</div>
          <div style="margin-top:4px;display:flex;gap:4px;justify-content:flex-end;flex-wrap:wrap;">
            <span class="loc-pill">${escapeHtmlText(localLabel)}</span>
            <span class="status-pill">${escapeHtmlText(
              remessa.status === 'AGUARDANDO_RECEBIMENTO_MEAF'
                ? 'AGUARDANDO RECEBIMENTO MEAF'
                : isDualSigned
                  ? 'ASSINADO'
                  : 'AGUARDANDO RECEBEDOR'
            )}</span>
          </div>
        </div>
      </div>

      <div class="meta-grid">
        <div class="meta-card">
          <div class="k">Curso / Turma</div>
          <div class="v">${escapeHtmlText(remessa.cursoNome || 'Curso de Formação')} • Turma ${escapeHtmlText(formatCftpTurmaDisplay(remessa.turmaCodigo, remessa.cursoId))}</div>
        </div>
        <div class="meta-card">
          <div class="k">Aula / Disciplina</div>
          <div class="v">Aula ${remessa.numeroAula}${remessa.siglaDisciplina ? ` (${escapeHtmlText(remessa.siglaDisciplina)})` : ''}${remessa.tituloAula ? ` — ${escapeHtmlText(remessa.tituloAula)}` : ''}</div>
        </div>
        <div class="meta-card">
          <div class="k">Data e Horário da Aula (CFTP)</div>
          <div class="v">${escapeHtmlText(scheduleInfo || 'Conforme grade CFTP')}</div>
        </div>
        <div class="meta-card">
          <div class="k">Modalidade de Entrega</div>
          <div class="v">${escapeHtmlText(localLabel)}</div>
        </div>
        <div class="meta-card">
          <div class="k">Professor Recebedor</div>
          <div class="v">${escapeHtmlText(remessa.professorNome)} • MASP ${escapeHtmlText(formatMasp(remessa.professorMasp))}</div>
        </div>
        <div class="meta-card">
          <div class="k">Equipe de Professores</div>
          <div class="v">${escapeHtmlText(remessa.professoresConfirmados || remessa.professoresEquipeNomes || remessa.professorNome)}</div>
        </div>
      </div>

      ${
        showWeaponsSection
          ? `
        <h2>Caixas de Armamento (${totalArmas} arma(s))</h2>
        <table>
          <thead>
            <tr>
              <th style="width:28%;">Caixa(s)</th>
              <th style="width:12%;text-align:center;">Qtd.</th>
              <th>Descrição Consolidada</th>
            </tr>
          </thead>
          <tbody>${weaponRowsHtml}</tbody>
        </table>
      `
          : ''
      }

      ${
        showMaterialsSection
          ? `
        <h2>Caixas de Materiais (${totalMateriais} item(ns))</h2>
        <table>
          <thead>
            <tr>
              <th style="width:28%;">Caixa</th>
              <th style="width:12%;text-align:center;">Qtd.</th>
              <th>Descrição Completa</th>
            </tr>
          </thead>
          <tbody>${materialRowsHtml}</tbody>
        </table>
      `
          : ''
      }

      ${
        showAmmoSection && ammoRowsHtml
          ? `
        <h2>${isSobraTransfer ? 'Sobra de Munições Recebida em Mãos' : 'Munições da Aula'} (${totalMunicoes} un.)</h2>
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
          <tbody>${ammoRowsHtml}</tbody>
        </table>
      `
          : ''
      }

      ${paneTableHtml}
      ${paneBlockHtml}

      ${
        remessa.observacoes
          ? `<div class="obs-box"><strong>Observações:</strong> ${escapeHtmlText(remessa.observacoes)}</div>`
          : ''
      }

      ${signatureSectionHtml}
    </div>
  `;
}

export const ModalRecibosMovimentacaoAula: React.FC<ModalRecibosMovimentacaoAulaProps> = ({
  remessas,
  allPanes = [],
  logoUrl = DEFAULT_SYSTEM_LOGO,
  tituloModal,
  onClose
}) => {
  const panesByRemessaId = useMemo(() => {
    const map = new Map<string, GestaoCursosPaneArma[]>();
    for (const r of remessas) {
      const fromRem = Array.isArray(r.panes) ? r.panes : [];
      const fromPaneReceipt = allPanes.filter((p) => p.reciboPaneRemessaId === r.id);
      const fromOrigin =
        r.tipoRecibo !== 'PANE_MANUTENCAO' && r.remessaOrigemId
          ? allPanes.filter((p) => p.remessaId === r.remessaOrigemId)
          : [];
      const combined = new Map<string, GestaoCursosPaneArma>();
      for (const p of [...fromRem, ...fromPaneReceipt, ...allPanes.filter((x) => x.remessaId === r.id), ...fromOrigin]) {
        combined.set(p.id, p);
      }
      map.set(r.id, Array.from(combined.values()));
    }
    return map;
  }, [remessas, allPanes]);

  const handlePrintAll = () => {
    const docTitle = buildStandardDocumentTitle(
      remessas.length > 1 ? 'Recibos de Movimentação de Aulas (Separados por Folha)' : 'Recibo de Movimentação de Aula',
      remessas[0]?.protocolo || 'CFTP',
      remessas[0]?.professorNome || 'MEAF'
    );

    const pagesHtml = remessas
      .map((rem, idx) =>
        renderSingleReceiptHtml(rem, panesByRemessaId.get(rem.id) || [], logoUrl, idx, remessas.length)
      )
      .join('');

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlText(docTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 11px; line-height: 1.4; }
    .receipt-page { width: 100%; }
    .page-break { page-break-after: always; break-after: page; }
    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; }
    .header-left { display: flex; align-items: center; gap: 12px; }
    .header img { width: 52px; height: 52px; object-fit: contain; }
    .header h1 { margin: 0; font-size: 13.5px; text-transform: uppercase; letter-spacing: 0.4px; }
    .header p { margin: 2px 0 0; font-size: 10px; color: #334155; }
    .proto-box { text-align: right; border: 1px solid #cbd5e1; background: #f8fafc; padding: 6px 10px; border-radius: 6px; }
    .proto-box .label { font-size: 9px; text-transform: uppercase; color: #475569; font-weight: 700; }
    .proto-box .val { font-family: "Courier New", monospace; font-size: 12px; font-weight: 900; color: #0f172a; }
    .loc-pill { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 8.5px; font-weight: 800; text-transform: uppercase; background: #0f172a; color: #ffffff; }
    .status-pill { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 8.5px; font-weight: 700; text-transform: uppercase; border: 1px solid #0f172a; }
    .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; margin-bottom: 12px; }
    .meta-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 8px; background: #ffffff; }
    .meta-card .k { font-size: 8.5px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .meta-card .v { font-size: 10.5px; font-weight: 700; color: #0f172a; margin-top: 2px; }
    h2 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.4px; background: #f1f5f9; border-left: 3px solid #0f172a; padding: 5px 8px; margin: 12px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 8px; text-align: left; vertical-align: top; }
    th { background: #f8fafc; font-size: 9.5px; text-transform: uppercase; color: #334155; }
    .pane-box { border: 1.5px solid #dc2626; background: #fef2f2; color: #7f1d1d; padding: 8px 10px; border-radius: 6px; margin-top: 10px; font-size: 10.5px; }
    .pane-title { font-weight: 800; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 4px; color: #991b1b; }
    .obs-box { border: 1px dashed #94a3b8; padding: 7px 10px; border-radius: 6px; background: #fffbeb; margin-top: 10px; font-size: 10px; }
    .info-prev-prof { border: 1px solid #94a3b8; border-radius: 6px; padding: 8px 12px; background: #f1f5f9; margin-top: 14px; }
    .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 18px; page-break-inside: avoid; }
    .sig-grid-single { display: grid; grid-template-columns: 1fr; margin-top: 12px; page-break-inside: avoid; }
    .sig-box { border: 1px solid #94a3b8; border-radius: 6px; padding: 10px 12px; background: #f8fafc; }
    .sig-role { font-size: 9px; text-transform: uppercase; font-weight: 700; color: #475569; margin-bottom: 4px; }
    .sig-name { font-size: 11px; font-weight: 800; color: #0f172a; }
    .sig-meta { font-size: 9.5px; color: #334155; margin-top: 2px; font-family: "Courier New", monospace; }
    .sig-line { border-top: 1px solid #334155; margin-top: 24px; padding-top: 4px; font-size: 9px; text-align: center; color: #475569; }
  </style>
</head>
<body>${pagesHtml}</body>
</html>`;

    printDocumentInPage(html, docTitle);
  };

  if (!remessas || remessas.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl my-auto">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-100 truncate">
                {tituloModal ||
                  (remessas.length > 1
                    ? `Recibos Separados por Folha (${remessas.length} documento(s))`
                    : `Recibo — ${remessas[0].protocolo}`)}
              </h3>
              <p className="text-xs text-slate-400 truncate">
                Cada recibo será impresso em uma folha A4 individual (armas/materiais, munições e sobras separados).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrintAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 transition"
            >
              <Printer className="w-4 h-4" />
              <span>
                {remessas.length > 1 ? `Imprimir Todos (${remessas.length} folhas)` : 'Imprimir Recibo'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
              aria-label="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {remessas.map((rem, idx) => {
            const { weaponLines, materialLines } = buildGestaoCursosReceiptLines(rem);
            const panes = panesByRemessaId.get(rem.id) || [];
            const isPaneReceipt = rem.tipoRecibo === 'PANE_MANUTENCAO';
            const isSobra = rem.tipoRecibo === 'SOBRA_MUNICOES' && rem.localEntrega !== 'SETOR_MEAF';
            const localLabel = getLocalEntregaLabel(rem.localEntrega);

            const { fullLabel: cftpDateSlotLabel, salaAula: resolvedSala } = resolveRemessaCftpScheduleLabel(
              rem,
              storage.getAcademyCourses()
            );

            return (
              <div
                key={rem.id}
                className={`rounded-2xl p-4 space-y-3 border ${
                  isPaneReceipt
                    ? 'bg-red-950/25 border-red-500/40'
                    : 'bg-slate-950/70 border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-mono uppercase tracking-wider font-bold ${
                          isPaneReceipt ? 'text-red-400' : 'text-amber-400'
                        }`}
                      >
                        Folha {idx + 1} de {remessas.length} • {rem.protocolo}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200">
                        <MapPin className="w-3 h-3 text-amber-400" />
                        {localLabel}
                      </span>
                    </div>
                    <h4 className={`text-sm font-bold mt-0.5 ${isPaneReceipt ? 'text-red-200' : 'text-slate-100'}`}>
                      {getTipoReciboLabel(rem.tipoRecibo)}
                    </h4>
                    <p className="text-xs text-slate-300 font-medium mt-0.5">
                      {cftpDateSlotLabel}
                      {resolvedSala ? ` • ${resolvedSala}` : ''}
                    </p>
                    <p className="text-xs text-slate-400">
                      Turma {formatCftpTurmaDisplay(rem.turmaCodigo, rem.cursoId)} • Aula {rem.numeroAula}
                      {rem.tituloAula ? ` — ${rem.tituloAula}` : ''}
                    </p>
                  </div>

                  <div className="text-right text-xs">
                    <p className="font-bold text-slate-100">{rem.professorNome}</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      MASP: {formatMasp(rem.professorMasp)}
                    </p>
                  </div>
                </div>

                {!isPaneReceipt && weaponLines.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-amber-400 flex items-center gap-1.5">
                      <Crosshair className="w-3.5 h-3.5" /> Armamento
                    </p>
                    {weaponLines.map((w) => (
                      <div
                        key={w.key}
                        className="flex items-center justify-between text-xs bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-1.5"
                      >
                        <span className="text-slate-200">
                          <strong className="text-amber-300">{w.boxLabel}:</strong> {w.formattedDescription}
                        </span>
                        <span className="font-mono font-bold text-slate-100 tabular-nums">{w.totalQty}</span>
                      </div>
                    ))}
                  </div>
                )}

                {!isPaneReceipt && materialLines.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-cyan-400 flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5" /> Materiais
                    </p>
                    {materialLines.map((m) => (
                      <div
                        key={m.key}
                        className="flex items-center justify-between text-xs bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-1.5"
                      >
                        <span className="text-slate-200">
                          <strong className="text-cyan-300">{m.boxLabel}:</strong> {m.formattedDescription}
                        </span>
                        <span className="font-mono font-bold text-slate-100 tabular-nums">{m.totalQty}</span>
                      </div>
                    ))}
                  </div>
                )}

                {!isPaneReceipt && (rem.municoes || []).length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-emerald-400 flex items-center gap-1.5">
                      <Disc className="w-3.5 h-3.5" />{' '}
                      {isSobra ? 'Sobra de Munições Recebida em Mãos' : 'Munições'}
                    </p>
                    {rem.municoes.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between text-xs bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-1.5"
                      >
                        <span className="text-slate-200">
                          <strong>{m.calibreNome}</strong> ({m.cofreCodigo || 'Cofre Munições'})
                          {m.lote ? ` • Lote ${m.lote}` : ''}
                        </span>
                        <span className="font-mono font-bold text-emerald-300 tabular-nums">
                          {m.quantidadeEnviada} un.
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {panes.length > 0 && (
                  <div className="rounded-xl bg-red-500/10 border border-red-500/35 p-3 space-y-1.5">
                    <p className="text-[11px] font-bold text-red-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />{' '}
                      {isPaneReceipt
                        ? 'Armamento(s) Separado(s) por Pane — Destino Obrigatório: Setor MEAF (Manutenção)'
                        : 'Ocorrência de Pane / Arma Separada da Caixa (Recibo Separado para MEAF)'}
                    </p>
                    {panes.map((p) => (
                      <div key={p.id} className="text-xs text-red-200 space-y-0.5">
                        <p>
                          {buildPaneReceiptSentence(p)}
                          {p.defeitoDescricao ? ` (${p.defeitoDescricao})` : ''}
                        </p>
                        {isPaneReceipt && (
                          <p className="text-[11px] font-mono text-red-300/90">
                            Caixa de origem: {p.caixaNome || 'N/I'} • Tiros aprox. antes da pane: {p.tirosAulaPane}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                    <span className="text-[10px] font-mono uppercase text-slate-400 block">
                      {isSobra
                        ? 'Professor Anterior (Sem campo de assinatura no impresso)'
                        : '1ª Assinatura • Remetente'}
                    </span>
                    <p className="font-bold text-slate-100 mt-0.5">
                      {isSobra ? rem.professorAnteriorNome || rem.remetenteNome : rem.remetenteNome}
                    </p>
                    <p className="font-mono text-slate-400">
                      MASP: {formatMasp(isSobra ? rem.professorAnteriorMasp || rem.remetenteMasp : rem.remetenteMasp)}
                    </p>
                  </div>
                  <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-mono uppercase text-slate-400 block">
                        {isSobra ? 'Assinatura • Professor Recebedor (Em Mãos)' : `2ª Assinatura • Professor (${localLabel})`}
                      </span>
                      <p className="font-bold text-slate-100 mt-0.5">{rem.professorNome}</p>
                      <p className="font-mono text-slate-400">
                        {rem.assinaturaProfessorEm
                          ? `Assinado em ${formatTimestamp(rem.assinaturaProfessorEm)}`
                          : rem.localEntrega === 'COFRE_ESTANDE'
                            ? 'Assinará ao abrir a próxima aula'
                            : 'Aguardando assinatura eletrônica'}
                      </p>
                    </div>
                    {rem.assinaturaProfessorHash ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
