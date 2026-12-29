import { RelatorioPlantaoIntegrante, RelatorioPlantaoRecord, UsuarioFerias, formatEscalaEspecialSinopseText } from '../types';
import { formatMasp } from './masks';
import {
  formatDateBr,
  formatFullNameWithBoldScaleNameHtml,
  isCustomScaleDisplayName
} from './plantaoSchedule';
import { getActiveFeriasForUserOnDate } from './relatorioPlantaoParser';

function escapeHtml(val: string | number | null | undefined): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateTimeBr(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR');
}

function getChefeMotivoLabel(motivo?: string | null): string {
  if (motivo === 'TITULAR') return 'Chefe de Equipe Titular';
  if (motivo === 'SEGUNDO_CHEFE') return '2º Chefe em Exercício (ausência do Chefe Titular)';
  if (motivo === 'MENOR_MASP') return 'Chefe em Exercício por Menor MASP (ausência do Chefe e 2º Chefe)';
  return 'Chefe de Equipe';
}

export function printRelatorioPlantao(params: {
  relatorio: RelatorioPlantaoRecord;
  unidadeNome: string;
  departamentoNome?: string;
  regionalNome?: string;
  geradoPorNome?: string;
  isPatrimonial?: boolean;
  scaleDisplayNamesByUserId?: Record<string, string>;
  feriasList?: UsuarioFerias[];
}): void {
  const {
    relatorio,
    unidadeNome,
    departamentoNome,
    regionalNome,
    geradoPorNome,
    isPatrimonial,
    scaleDisplayNamesByUserId = {},
    feriasList = []
  } = params;

  const resolveMemberFeriasLabel = (m: RelatorioPlantaoIntegrante): string | null => {
    const live = getActiveFeriasForUserOnDate(m.userId, relatorio.dataPlantao, feriasList);
    if (live) return live.label;
    if (m.feriasPeriodo) {
      const tipoLabel = m.feriasTipo === 'PREMIO' ? 'Férias-Prêmio' : 'Férias Regulamentares';
      return `${tipoLabel} (${m.feriasPeriodo})`;
    }
    return null;
  };

  const renderIntegranteRow = (m: RelatorioPlantaoIntegrante, isSupportTeam = false) => {
    const isEfetivo =
      !isSupportTeam && Boolean(relatorio.chefeEfetivoId && relatorio.chefeEfetivoId === m.userId);
    let statusLabel = 'Presente';
    let statusClass = 'badge-ok';
    if (m.status === 'FERIAS') {
      statusLabel = 'Férias';
      statusClass = 'badge-warn';
    } else if (m.status === 'AFASTADO') {
      statusLabel = 'Afastado';
      statusClass = 'badge-danger';
    } else if (m.status === 'AUSENTE') {
      statusLabel = 'Ausente';
      statusClass = 'badge-danger';
    } else if (m.status === 'SUBSTITUIDO') {
      statusLabel = 'Substituído';
      statusClass = 'badge-info';
    }

    const roleTags: string[] = [];
    if (isSupportTeam) roleTags.push('<strong>[APOIO]</strong>');
    if (isEfetivo) roleTags.push('<strong>[CHEFE DE EQUIPE NO PLANTÃO]</strong>');
    else if (!isSupportTeam && m.isChefeOriginal) roleTags.push('[Chefe Titular]');
    else if (!isSupportTeam && m.isSegundoChefeOriginal) roleTags.push('[2º Chefe]');
    if (m.isExtra) roleTags.push('[Permuta / Extra]');

    const feriasLabel = resolveMemberFeriasLabel(m);
    if (feriasLabel) {
      roleTags.push(`<span style="color:#92400e;font-weight:700;">[${escapeHtml(feriasLabel)}]</span>`);
    }

    const chosenScaleName = m.scaleDisplayName || scaleDisplayNamesByUserId[m.userId] || null;
    const memberNameHtml = isCustomScaleDisplayName(m.name, chosenScaleName)
      ? formatFullNameWithBoldScaleNameHtml(m.name, chosenScaleName)
      : `<strong>${escapeHtml(m.name)}</strong>`;

    const detailParts: string[] = [];
    if (m.status === 'SUBSTITUIDO' && m.substitutoUserName) {
      const subMasp = m.substitutoUserMasp ? ` (MASP ${formatMasp(m.substitutoUserMasp)})` : '';
      const subScaleName =
        m.substitutoScaleDisplayName ||
        (m.substitutoUserId ? scaleDisplayNamesByUserId[m.substitutoUserId] : null) ||
        null;
      const subNameHtml = isCustomScaleDisplayName(m.substitutoUserName, subScaleName)
        ? formatFullNameWithBoldScaleNameHtml(m.substitutoUserName, subScaleName)
        : `<strong>${escapeHtml(m.substitutoUserName)}</strong>`;
      detailParts.push(`Substituído por: ${subNameHtml}${escapeHtml(subMasp)}`);
    }
    if (feriasLabel && (!m.observacao || !m.observacao.includes(feriasLabel))) {
      detailParts.push(`<strong style="color:#92400e;">${escapeHtml(feriasLabel)}</strong>`);
    }
    if (m.observacao) {
      detailParts.push(escapeHtml(m.observacao));
    }

    return `
        <tr>
          <td>
            ${memberNameHtml}
            ${roleTags.length > 0 ? `<div class="sub-line">${roleTags.join(' ')}</div>` : ''}
          </td>
          <td style="font-family:monospace;text-align:center;">${escapeHtml(formatMasp(m.masp || ''))}</td>
          <td>${escapeHtml(m.cargo || '—')}</td>
          <td style="text-align:center;"><span class="badge ${statusClass}">${escapeHtml(statusLabel)}</span></td>
          <td>${detailParts.length > 0 ? detailParts.join('<br/>') : '<span class="muted">—</span>'}</td>
        </tr>
      `;
  };

  const integrantesRows = (relatorio.integrantes || [])
    .map((m) => renderIntegranteRow(m, false))
    .join('');

  const equipesApoioList = Array.isArray(relatorio.equipesApoio) ? relatorio.equipesApoio : [];
  const equipesApoioHtml =
    equipesApoioList.length > 0
      ? equipesApoioList
          .map(
            (eq) => `
          <div class="sub-line" style="font-weight:800;margin:10px 0 4px 0;color:#4338ca;text-transform:uppercase;">
            POLICIAIS / FUNÇÃO — APOIO • ${escapeHtml(eq.equipeNome)}${eq.equipeAbreviacao ? ` (${escapeHtml(eq.equipeAbreviacao)})` : ''}
          </div>
          <table>
            <thead>
              <tr>
                <th style="width:32%;">Policiais / Função — APOIO</th>
                <th style="width:14%;text-align:center;">MASP</th>
                <th style="width:18%;">Cargo</th>
                <th style="width:12%;text-align:center;">Situação</th>
                <th style="width:24%;">Substituição / Observação</th>
              </tr>
            </thead>
            <tbody>
              ${
                (eq.integrantes || []).length > 0
                  ? (eq.integrantes || []).map((m) => renderIntegranteRow(m, true)).join('')
                  : '<tr><td colspan="5" class="muted">Nenhum integrante registrado nesta equipe de apoio.</td></tr>'
              }
            </tbody>
          </table>
        `
          )
          .join('')
      : '';

  const renderViaturaRow = (v: RelatorioPlantaoRecord['viaturas'][number]) => {
    const isAlt = Boolean(v.teveAlteracao);
    const isEmpregada = Boolean(v.empregada);
    return `
        <tr${isAlt ? ' class="viatura-alterada"' : ''}>
          <td style="font-family:monospace;font-weight:700;text-align:center;">${escapeHtml(v.placa || '—')}</td>
          <td>${isAlt ? `<strong>${escapeHtml(v.descricao || '—')}</strong>` : escapeHtml(v.descricao || '—')}${v.perfil ? `<div class="sub-line">${isAlt ? `<strong>${escapeHtml(v.perfil)}</strong>` : escapeHtml(v.perfil)}</div>` : ''}</td>
          ${
            !isPatrimonial
              ? `<td style="text-align:center;"><span class="badge ${isEmpregada ? 'badge-info' : 'badge-ok'}">${isEmpregada ? 'SIM' : 'NÃO'}</span></td>`
              : ''
          }
          <td style="text-align:center;">
            <span class="badge ${isAlt ? 'badge-warn' : 'badge-ok'}">
              ${isAlt ? 'SIM' : 'NÃO'}
            </span>
          </td>
          <td>${
            isAlt
              ? `<strong>${escapeHtml(v.alteracaoDescricao || 'Alteração registrada.')}</strong>`
              : '<span class="muted">Sem alterações</span>'
          }</td>
        </tr>
      `;
  };

  const viaturasList = relatorio.viaturas || [];
  const viaturasCaracterizadas = viaturasList.filter(
    (v) => String(v.perfil || 'Caracterizada').toLowerCase() !== 'descaracterizada'
  );
  const viaturasDescaracterizadas = viaturasList.filter(
    (v) => String(v.perfil || '').toLowerCase() === 'descaracterizada'
  );

  const viaturaHeaderCols = isPatrimonial
    ? `
                     <th style="width:16%;text-align:center;">Placa</th>
                     <th style="width:30%;">Viatura / Modelo</th>
                     <th style="width:12%;text-align:center;">Alteração?</th>
                     <th style="width:42%;">Descrição da Alteração</th>`
    : `
                     <th style="width:15%;text-align:center;">Placa</th>
                     <th style="width:27%;">Viatura / Modelo</th>
                     <th style="width:12%;text-align:center;">Empregada?</th>
                     <th style="width:12%;text-align:center;">Alteração?</th>
                     <th style="width:34%;">Descrição da Alteração</th>`;

  const viaturasSectionHtml =
    viaturasList.length === 0
      ? isPatrimonial
        ? '<p class="muted">Não há viaturas sob guarda neste plantão patrimonial.</p>'
        : '<p class="muted">Nenhuma viatura empregada ou com alteração registrada neste plantão.</p>'
      : `
        ${
          viaturasCaracterizadas.length > 0
            ? `<div class="sub-line" style="font-weight:800;margin:4px 0;">Viaturas Caracterizadas (${viaturasCaracterizadas.length})</div>
               <table>
                 <thead>
                   <tr>${viaturaHeaderCols}
                   </tr>
                 </thead>
                 <tbody>${viaturasCaracterizadas.map(renderViaturaRow).join('')}</tbody>
               </table>`
            : ''
        }
        ${
          viaturasDescaracterizadas.length > 0
            ? `<div class="sub-line" style="font-weight:800;margin:6px 0 4px 0;">Viaturas Descaracterizadas (${viaturasDescaracterizadas.length})</div>
               <table>
                 <thead>
                   <tr>${viaturaHeaderCols}
                   </tr>
                 </thead>
                 <tbody>${viaturasDescaracterizadas.map(renderViaturaRow).join('')}</tbody>
               </table>`
            : ''
        }
      `;

  const topicosHtml =
    (relatorio.topicos || []).length > 0
      ? `<div class="topics-wrap">${relatorio.topicos
          .map((t) => `<span class="topic-chip">${escapeHtml(t)}</span>`)
          .join('')}</div>`
      : '<p class="muted">Nenhum tópico específico selecionado.</p>';

  const hasViaturaAlteracao = viaturasList.some((v) => Boolean(v.teveAlteracao));
  const alteredViaturaPlacas = new Set(
    viaturasList
      .filter((v) => v.teveAlteracao)
      .map((v) => String(v.placa || '').trim().toUpperCase())
      .filter(Boolean)
  );

  const formatSinopseTextHtml = (rawText: string): string => {
    const adjusted = hasViaturaAlteracao
      ? rawText.replace(
          /transcorreu normalmente,\s*sem alterações?,/gi,
          'transcorreu normalmente, com alteração na viatura policial, conforme narrado posteriormente,'
        )
      : rawText;

    return adjusted
      .split('\n')
      .map((line) => {
        const trimmed = line.trim();
        let isAlteredLine = false;
        if (trimmed.startsWith('-')) {
          if (/:\s*com alteração\b/i.test(trimmed)) {
            isAlteredLine = true;
          } else if (alteredViaturaPlacas.size > 0) {
            const upper = trimmed.toUpperCase();
            for (const placa of alteredViaturaPlacas) {
              if (upper.startsWith(`- ${placa}`)) {
                isAlteredLine = true;
                break;
              }
            }
          }
        }
        const escaped = escapeHtml(line);
        return isAlteredLine ? `<strong>${escaped}</strong>` : escaped;
      })
      .join('<br/>');
  };

  const escalaEspecialSinopse = formatEscalaEspecialSinopseText(relatorio.escalaEspecial);
  const rawSinopseGeral = String(relatorio.sinopseGeral || '');
  const sinopseGeralWithEspecial =
    escalaEspecialSinopse && !rawSinopseGeral.includes(escalaEspecialSinopse)
      ? rawSinopseGeral.trim()
        ? `${rawSinopseGeral.trim()}\n\n${escalaEspecialSinopse}`
        : escalaEspecialSinopse
      : rawSinopseGeral;

  let sinopseHtml = '';
  if (relatorio.sinopseModo === 'POR_TOPICO' && (relatorio.topicos || []).length > 0) {
    sinopseHtml = relatorio.topicos
      .map((t) => {
        const text = (relatorio.sinopsesPorTopico && relatorio.sinopsesPorTopico[t]) || '';
        return `
          <div class="sinopse-topic-block">
            <div class="sinopse-topic-title">${escapeHtml(t)}</div>
            <div class="sinopse-body">${
              text ? formatSinopseTextHtml(text) : '<span class="muted">Sem relato específico informado para este tópico.</span>'
            }</div>
          </div>
        `;
      })
      .join('');
    if (sinopseGeralWithEspecial) {
      sinopseHtml += `
        <div class="sinopse-topic-block">
          <div class="sinopse-topic-title">Observações Gerais do Plantão</div>
          <div class="sinopse-body">${formatSinopseTextHtml(sinopseGeralWithEspecial)}</div>
        </div>
      `;
    }
  } else {
    sinopseHtml = `<div class="sinopse-body">${
      sinopseGeralWithEspecial
        ? formatSinopseTextHtml(sinopseGeralWithEspecial)
        : '<span class="muted">Sem relato registrado.</span>'
    }</div>`;
  }

  const safeImgRe = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
  const safeImages = (relatorio.imagensSinopse || []).filter(
    (img) => img && typeof img.dataUrl === 'string' && safeImgRe.test(img.dataUrl.trim())
  );
  const imagensSinopseHtml =
    safeImages.length > 0
      ? `<div class="sinopse-images-grid">${safeImages
          .map(
            (img, idx) => `
              <figure class="sinopse-image-card">
                <img src="${img.dataUrl.trim()}" alt="${escapeHtml(img.legenda || img.nome || `Imagem ${idx + 1}`)}" />
                <figcaption>${escapeHtml(img.legenda || img.nome || `Imagem ${idx + 1}`)}</figcaption>
              </figure>
            `
          )
          .join('')}</div>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(relatorio.comunicacaoNumero)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .doc-header {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .doc-org {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #475569;
    }
    .doc-title {
      font-size: 15px;
      font-weight: 900;
      margin: 3px 0 4px 0;
      color: #0f172a;
    }
    .doc-meta-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6px 14px;
      margin-top: 8px;
      padding: 8px 10px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      font-size: 10px;
    }
    .section-title {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin: 14px 0 6px 0;
      padding-bottom: 3px;
      border-bottom: 1.5px solid #334155;
      page-break-after: avoid;
    }
    .chief-box {
      background: #ecfdf5;
      border: 1px solid #10b981;
      border-radius: 6px;
      padding: 6px 10px;
      margin-bottom: 8px;
      font-size: 10.5px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
      margin-bottom: 8px;
    }
    th {
      background: #1e293b;
      color: #ffffff;
      text-align: left;
      padding: 5px 7px;
      border: 1px solid #1e293b;
      font-size: 9px;
      text-transform: uppercase;
    }
    td {
      border: 1px solid #cbd5e1;
      padding: 5px 7px;
      vertical-align: top;
    }
    tr { page-break-inside: avoid; }
    tr.viatura-alterada td { font-weight: 700; background: #fffbeb; }
    .sub-line { font-size: 9px; color: #334155; margin-top: 2px; }
    .muted { color: #64748b; font-style: italic; }
    .badge {
      display: inline-block;
      padding: 1.5px 6px;
      border-radius: 4px;
      font-weight: 700;
      font-size: 9px;
      text-transform: uppercase;
    }
    .badge-ok { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
    .badge-warn { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
    .badge-danger { background: #ffe4e6; color: #9f1239; border: 1px solid #fda4af; }
    .badge-info { background: #e0f2fe; color: #075985; border: 1px solid #7dd3fc; }
    .topics-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-bottom: 8px;
    }
    .topic-chip {
      display: inline-block;
      padding: 3px 8px;
      background: #eff6ff;
      border: 1px solid #93c5fd;
      color: #1e3a8a;
      border-radius: 4px;
      font-size: 9.5px;
      font-weight: 700;
    }
    .sinopse-topic-block {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      margin-bottom: 8px;
      overflow: hidden;
      page-break-inside: avoid;
    }
    .sinopse-topic-title {
      background: #f1f5f9;
      padding: 5px 9px;
      font-weight: 800;
      font-size: 10px;
      border-bottom: 1px solid #cbd5e1;
    }
    .sinopse-body {
      padding: 8px 10px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      white-space: pre-wrap;
      font-size: 10.5px;
    }
    .sinopse-topic-block .sinopse-body {
      border: none;
      border-radius: 0;
    }
    .sinopse-images-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
      margin-top: 10px;
    }
    .sinopse-image-card {
      margin: 0;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px;
      background: #f8fafc;
      page-break-inside: avoid;
      text-align: center;
    }
    .sinopse-image-card img {
      max-width: 100%;
      max-height: 220px;
      object-fit: contain;
      border-radius: 4px;
      display: block;
      margin: 0 auto 4px auto;
    }
    .sinopse-image-card figcaption {
      font-size: 9px;
      color: #334155;
      word-break: break-word;
    }
    .footer {
      margin-top: 16px;
      padding-top: 6px;
      border-top: 1px solid #cbd5e1;
      font-size: 9px;
      color: #475569;
      display: flex;
      justify-content: space-between;
      gap: 10px;
    }
  </style>
</head>
<body>
  <div class="doc-header">
    <div class="doc-org">Polícia Civil do Estado de Minas Gerais — Relatório de Plantão</div>
    <h1 class="doc-title">${escapeHtml(relatorio.comunicacaoNumero)}</h1>
    <div class="doc-meta-grid">
      <div><strong>DATA:</strong> ${escapeHtml(formatDateBr(relatorio.dataPlantao))} &nbsp;|&nbsp; <strong>HORÁRIO:</strong> ${escapeHtml(relatorio.horaInicio)} às ${escapeHtml(relatorio.horaFim)} (${relatorio.turno === 'DIURNO' ? 'Diurno' : 'Noturno'})</div>
      <div><strong>STATUS:</strong> ${relatorio.status === 'ENCERRADO' ? 'ENCERRADO' : 'EM ANDAMENTO (RASCUNHO)'}</div>
      <div><strong>UNIDADE:</strong> ${escapeHtml(unidadeNome)}${regionalNome ? ` • ${escapeHtml(regionalNome)}` : ''}${departamentoNome ? ` • ${escapeHtml(departamentoNome)}` : ''}</div>
      <div><strong>EQUIPE DE PLANTÃO:</strong> ${escapeHtml(relatorio.equipeNome)}${relatorio.equipeAbreviacao ? ` (${escapeHtml(relatorio.equipeAbreviacao)})` : ''}</div>
    </div>
  </div>

  <div class="section-title">1. Equipe de Plantão e Integrantes ${relatorio.teveAlteracaoEquipe ? '(Com Ausências / Trocas)' : '(Sem Alterações de Escala)'}</div>
  ${
    relatorio.chefeEfetivoNome
      ? `<div class="chief-box">
          <strong>Chefe de Equipe no Plantão:</strong> ${escapeHtml(relatorio.chefeEfetivoNome)}
          ${relatorio.chefeEfetivoMasp ? ` — MASP ${escapeHtml(formatMasp(relatorio.chefeEfetivoMasp))}` : ''}
          <span class="sub-line" style="display:block;">Critério: ${escapeHtml(getChefeMotivoLabel(relatorio.chefeEfetivoMotivo))}</span>
        </div>`
      : ''
  }
  <table>
    <thead>
      <tr>
        <th style="width:32%;">Policial</th>
        <th style="width:14%;text-align:center;">MASP</th>
        <th style="width:18%;">Cargo</th>
        <th style="width:12%;text-align:center;">Situação</th>
        <th style="width:24%;">Substituição / Observação</th>
      </tr>
    </thead>
    <tbody>
      ${integrantesRows || '<tr><td colspan="5" class="muted">Nenhum integrante registrado.</td></tr>'}
    </tbody>
  </table>
  ${equipesApoioHtml}

  <div class="section-title">${isPatrimonial ? '2. Guarda de Viaturas' : '2. Viaturas da Unidade'}</div>
  ${viaturasSectionHtml}

  ${
    !isPatrimonial
      ? `<div class="section-title">3. Tipos de Atendimento Realizados no Plantão</div>
  ${topicosHtml}`
      : ''
  }

  <div class="section-title">${
    isPatrimonial
      ? '3. Sinopse do Plantão'
      : `4. Sinopse do Plantão (${relatorio.sinopseModo === 'POR_TOPICO' ? 'Por Tópico' : 'Relato Único'})`
  }</div>
  ${sinopseHtml}
  ${imagensSinopseHtml}

  ${
    relatorio.cienteEm
      ? `<div class="chief-box" style="margin-top:12px;background:#ecfdf5;border-color:#6ee7b7;color:#065f46;">
          <strong>Ciente da Equipe Seguinte:</strong> ${escapeHtml(relatorio.cientePorNome || 'Registrado')}
          ${relatorio.cientePorMasp ? ` (MASP ${escapeHtml(formatMasp(relatorio.cientePorMasp))})` : ''}
          ${relatorio.cienteEquipeNome ? ` • Equipe: ${escapeHtml(relatorio.cienteEquipeNome)}` : ''}
          • em ${escapeHtml(formatDateTimeBr(relatorio.cienteEm))}
        </div>`
      : ''
  }

  <div class="footer">
    <div>
      Registrado por: <strong>${escapeHtml(relatorio.criadoPorNome)}</strong>
      ${relatorio.encerradoEm ? ` • Encerrado em ${escapeHtml(formatDateTimeBr(relatorio.encerradoEm))}` : ''}
    </div>
    <div>
      Impresso em ${escapeHtml(new Date().toLocaleString('pt-BR'))}${geradoPorNome ? ` por ${escapeHtml(geradoPorNome)}` : ''}
    </div>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!frameDoc || !iframe.contentWindow) {
    iframe.remove();
    return;
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        iframe.remove();
      }, 1500);
    }
  }, 250);
}
