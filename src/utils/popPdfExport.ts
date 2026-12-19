import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import {
  PopOperacional,
  PopLocalPonto,
  PopHospedagem,
  PopAerodromo,
  PopAlvoEndereco,
  getSystemLogo,
  formatCoeLabelForReports
} from '../types';
import {
  printDocumentInPage,
  escapeHtmlText,
  buildStandardDocumentTitle
} from './printHelper';

export function buildPopNavigationUrl(
  lat?: number | null,
  lng?: number | null,
  address?: string | null
): string {
  if (lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
    return `https://www.google.com/maps/dir/?api=1&destination=${Number(lat)},${Number(lng)}`;
  }
  const cleanAddr = String(address || '').trim();
  if (!cleanAddr) return 'https://www.google.com/maps';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(cleanAddr)}`;
}

export async function generatePopQrDataUrl(url: string): Promise<string> {
  try {
    return await QRCode.toDataURL(url, {
      width: 140,
      margin: 1,
      errorCorrectionLevel: 'M'
    });
  } catch {
    return '';
  }
}

const formatDateBr = (iso?: string | null): string => {
  if (!iso) return '-';
  const clean = String(iso).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const renderQrCardHtml = (
  title: string,
  subtitle: string,
  extraHtml: string,
  qrDataUrl: string,
  navUrl: string
): string => `
  <div class="qr-card">
    <div class="qr-card-info">
      <div class="qr-card-title">${escapeHtmlText(title)}</div>
      <div class="qr-card-sub">${escapeHtmlText(subtitle)}</div>
      ${extraHtml}
    </div>
    ${
      qrDataUrl
        ? `<div class="qr-box">
             <img src="${qrDataUrl}" alt="QR Code Navegação" class="qr-img" />
             <a href="${escapeHtmlText(navUrl)}" target="_blank" rel="noopener noreferrer" class="nav-link">Navegar</a>
           </div>`
        : `<div class="qr-box">
             <a href="${escapeHtmlText(navUrl)}" target="_blank" rel="noopener noreferrer" class="nav-link">Navegar</a>
           </div>`
    }
  </div>
`;

export async function printPopDocument(
  pop: PopOperacional,
  options?: { isAircraftView?: boolean }
): Promise<void> {
  const logo = getSystemLogo();
  const isAircraftView = Boolean(options?.isAircraftView);

  // Pré-gera todos os QR Codes em paralelo
  const briefingNavUrl =
    pop.enderecoBriefing || (pop.briefingLat != null && pop.briefingLng != null) || pop.cidadeBriefing
      ? buildPopNavigationUrl(
          pop.briefingLat,
          pop.briefingLng,
          pop.enderecoBriefing || `${pop.cidadeBriefing || ''} - ${pop.estadoBriefing || 'MG'}`
        )
      : '';
  const briefingQr = briefingNavUrl ? await generatePopQrDataUrl(briefingNavUrl) : '';

  const hospitaisQr = await Promise.all(
    (pop.hospitais || []).map(async (h: PopLocalPonto) => {
      const url = buildPopNavigationUrl(h.lat, h.lng, h.endereco || h.nome);
      return { item: h, url, qr: await generatePopQrDataUrl(url) };
    })
  );

  const vetQr = await Promise.all(
    (pop.clinicasVeterinarias || []).map(async (v: PopLocalPonto) => {
      const url = buildPopNavigationUrl(v.lat, v.lng, v.endereco || v.nome);
      return { item: v, url, qr: await generatePopQrDataUrl(url) };
    })
  );

  const hospedagensQr = await Promise.all(
    (pop.hospedagens || []).map(async (h: PopHospedagem) => {
      const url = buildPopNavigationUrl(h.lat, h.lng, h.endereco || h.nome);
      return { item: h, url, qr: await generatePopQrDataUrl(url) };
    })
  );

  const aeroQr = await Promise.all(
    (pop.aeroportosHeliportos || []).map(async (a: PopAerodromo) => {
      const url = buildPopNavigationUrl(a.lat, a.lng, a.endereco || a.nome);
      return { item: a, url, qr: await generatePopQrDataUrl(url) };
    })
  );

  const alvosQr = await Promise.all(
    (pop.alvos || []).map(async (alvo: PopAlvoEndereco) => {
      const url = buildPopNavigationUrl(alvo.lat, alvo.lng, alvo.endereco);
      return { item: alvo, url, qr: await generatePopQrDataUrl(url) };
    })
  );

  const codeDisplay =
    pop.codigoUnico ||
    (pop.popReferenciaCodigo ? `Ref.: ${pop.popReferenciaCodigo}` : `POP-${pop.id.slice(-8)}`);

  const cidadesOpText = pop.cidadeOperacaoDesconhecida
    ? 'Cidade da operação não informada / sigilosa'
    : (pop.cidadesOperacao || []).map(c => `${c.municipio}/${c.uf}`).join(' • ') || '-';

  const cidadesPernoiteText =
    (pop.cidadesPernoite || []).map(c => `${c.municipio}/${c.uf}`).join(' • ') || '-';

  const docTitle = buildStandardDocumentTitle(
    `POP ${pop.tipoPop === 'GERENCIA' ? 'DE GERÊNCIA' : 'DE APOIO'} ${codeDisplay}`
  );

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlText(docTitle)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; }
    body { margin: 0; color: #0f172a; font-size: 11px; line-height: 1.4; }
    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
    .header-left { display: flex; align-items: center; gap: 12px; }
    .logo { width: 54px; height: 54px; object-fit: contain; }
    .title { font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; }
    .subtitle { font-size: 11px; color: #334155; font-weight: 600; }
    .code-badge { border: 2px solid #0f172a; background: #f8fafc; padding: 6px 12px; border-radius: 6px; text-align: right; }
    .code-label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #475569; }
    .code-val { font-size: 14px; font-weight: 900; font-family: monospace; color: #0f172a; }
    .section { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; page-break-inside: avoid; }
    .section-title { font-size: 11px; font-weight: 800; text-transform: uppercase; color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 8px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; }
    .field-lbl { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #64748b; }
    .field-val { font-size: 11px; font-weight: 600; color: #0f172a; }
    .qr-card { display: flex; justify-content: space-between; align-items: center; gap: 12px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; background: #f8fafc; page-break-inside: avoid; }
    .qr-card-info { flex: 1; }
    .qr-card-title { font-size: 12px; font-weight: 800; color: #0f172a; }
    .qr-card-sub { font-size: 10px; color: #334155; margin-top: 2px; }
    .qr-meta { font-size: 10px; color: #0f172a; margin-top: 4px; }
    .qr-box { display: flex; flex-direction: column; align-items: center; min-width: 82px; }
    .qr-img { width: 76px; height: 76px; border: 1px solid #cbd5e1; background: #fff; padding: 2px; }
    .nav-link { display: inline-block; margin-top: 4px; font-size: 10px; font-weight: 800; color: #1d4ed8; text-decoration: underline; text-transform: uppercase; }
    .alvo-box { border: 1.5px solid #334155; border-radius: 6px; padding: 10px; margin-bottom: 10px; page-break-inside: avoid; }
    .pessoa-card { border: 1px solid #cbd5e1; border-radius: 5px; padding: 7px 9px; margin-top: 6px; background: #fff; }
    .risk-badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 9px; font-weight: 800; text-transform: uppercase; background: #fef3c7; color: #92400e; border: 1px solid #f59e0b; }
    .risk-ALTO, .risk-EXTREMO { background: #fee2e2; color: #991b1b; border-color: #ef4444; }
    .photos-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .photo-thumb { width: 92px; height: 70px; object-fit: cover; border: 1px solid #94a3b8; border-radius: 4px; }
    .tag { display: inline-block; background: #e2e8f0; color: #0f172a; font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 4px; margin: 2px 4px 2px 0; }
    .footer { margin-top: 14px; border-top: 1px solid #cbd5e1; padding-top: 6px; font-size: 9px; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      ${logo ? `<img src="${logo}" class="logo" alt="Brasão" />` : ''}
      <div>
        <div class="title">POP — PLANEJAMENTO OPERACIONAL (${pop.tipoPop === 'GERENCIA' ? 'GERÊNCIA' : 'APOIO'})</div>
        <div class="subtitle">${escapeHtmlText(formatCoeLabelForReports(pop.unidadeCriadoraNome))}${
          pop.departamentoCriadorNome
            ? ` • ${escapeHtmlText(formatCoeLabelForReports(pop.departamentoCriadorNome))}`
            : ''
        }</div>
        ${pop.tituloPop ? `<div class="subtitle">Operação: ${escapeHtmlText(pop.tituloPop)}</div>` : ''}
      </div>
    </div>
    <div class="code-badge">
      <div class="code-label">${pop.codigoUnico ? 'Código Único POP' : 'Referência POP'}</div>
      <div class="code-val">${escapeHtmlText(codeDisplay)}</div>
      <div class="code-label">Status: ${pop.status === 'ENCERRADO' ? 'ENCERRADO' : 'EM ABERTO'}</div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">1. Dados Gerais, Briefing e Localidades</div>
    <div class="grid-3">
      <div><div class="field-lbl">Responsável</div><div class="field-val">${escapeHtmlText(pop.criadorNome)} (${escapeHtmlText(pop.criadorMasp || '-')})</div></div>
      <div><div class="field-lbl">Data / Hora do Briefing</div><div class="field-val">${formatDateBr(pop.dataBriefing)} às ${escapeHtmlText(pop.horaBriefing || '-')}</div></div>
      <div><div class="field-lbl">Cidade do Briefing</div><div class="field-val">${escapeHtmlText(pop.cidadeBriefing ? `${pop.cidadeBriefing}/${pop.estadoBriefing || 'MG'}` : '-')}</div></div>
      ${
        pop.dataSaidaUnidade || pop.horaSaidaUnidade
          ? `<div><div class="field-lbl">Saída da Unidade</div><div class="field-val">${formatDateBr(pop.dataSaidaUnidade)} às ${escapeHtmlText(pop.horaSaidaUnidade || '-')}</div></div>`
          : ''
      }
      <div><div class="field-lbl">Cidades da Operação</div><div class="field-val">${escapeHtmlText(cidadesOpText)}</div></div>
      <div><div class="field-lbl">Cidades Sugeridas p/ Pernoite</div><div class="field-val">${escapeHtmlText(cidadesPernoiteText)}</div></div>
    </div>
    ${
      pop.departamentosOperacao && pop.departamentosOperacao.length > 0
        ? `<div style="margin-top:8px;"><div class="field-lbl">Departamentos da Operação</div><div>${pop.departamentosOperacao
            .map(d => `<span class="tag">${escapeHtmlText(formatCoeLabelForReports(d))}</span>`)
            .join('')}</div></div>`
        : ''
    }
    ${
      briefingNavUrl
        ? `<div style="margin-top:8px;">${renderQrCardHtml(
            'Local do Briefing',
            pop.enderecoBriefing || `${pop.cidadeBriefing || ''}/${pop.estadoBriefing || 'MG'}`,
            pop.briefingLat != null && pop.briefingLng != null
              ? `<div class="qr-meta">Coordenadas: ${Number(pop.briefingLat).toFixed(6)}, ${Number(pop.briefingLng).toFixed(6)}</div>`
              : '',
            briefingQr,
            briefingNavUrl
          )}</div>`
        : ''
    }
  </div>

  ${
    pop.tipoPop === 'APOIO' || pop.origemDemanda || pop.tipoDemanda
      ? `<div class="section">
          <div class="section-title">2. Origem, Tipo de Demanda, Equipes e Meios Empregados</div>
          <div class="grid-2">
            <div><div class="field-lbl">Origem da Demanda</div><div class="field-val">${escapeHtmlText(pop.origemDemanda || '-')}${
              pop.origemDemandaDescricao ? ` — ${escapeHtmlText(pop.origemDemandaDescricao)}` : ''
            }</div></div>
            <div><div class="field-lbl">Tipo de Demanda</div><div class="field-val">${escapeHtmlText(pop.tipoDemanda || '-')}${
              pop.tipoDemanda === 'Escolta de materiais' && pop.escoltaMaterialSubtipo
                ? ` (${escapeHtmlText(pop.escoltaMaterialSubtipo)})`
                : ''
            }</div></div>
          </div>
          ${
            (pop.equipesUnidade || []).length > 0
              ? `<div style="margin-top:8px;"><div class="field-lbl">Equipes da Unidade</div>${pop.equipesUnidade
                  .map(
                    eq =>
                      `<div style="margin-top:4px;"><strong>${escapeHtmlText(eq.nome)}:</strong> ${(eq.membros || [])
                        .map(m => `${escapeHtmlText(m.name)}${m.masp ? ` (${escapeHtmlText(m.masp)})` : ''}`)
                        .join(', ')}</div>`
                  )
                  .join('')}</div>`
              : ''
          }
          ${
            (pop.viaturas || []).length > 0
              ? `<div style="margin-top:8px;"><div class="field-lbl">Viaturas</div><div>${pop.viaturas
                  .map(v => `<span class="tag">${escapeHtmlText(v.placa)} — ${escapeHtmlText(v.descricao)}</span>`)
                  .join('')}</div></div>`
              : ''
          }
          ${
            (pop.aeronaves || []).length > 0
              ? `<div style="margin-top:8px;"><div class="field-lbl">Aeronaves</div><div>${pop.aeronaves
                  .map(a => `<span class="tag">${escapeHtmlText(a.tipo)} • ${escapeHtmlText(a.prefixo)}</span>`)
                  .join('')}</div></div>`
              : ''
          }
        </div>`
      : ''
  }

  ${
    pop.preveApoio && (pop.unidadesApoio || []).length > 0
      ? `<div class="section">
          <div class="section-title">Unidades / Departamentos em Apoio</div>
          <div>${pop.unidadesApoio
            .map(
              u =>
                `<span class="tag">${escapeHtmlText(formatCoeLabelForReports(u.unitName))} (${escapeHtmlText(
                  formatCoeLabelForReports(u.departmentName)
                )})</span>`
            )
            .join('')}</div>
        </div>`
      : ''
  }

  ${
    alvosQr.length > 0
      ? `<div class="section">
          <div class="section-title">Grupo de Alvos (${alvosQr.length} endereço${alvosQr.length > 1 ? 's' : ''})${
            isAircraftView ? ' — Visão Integrada de Apoio Aéreo' : ''
          }</div>
          ${alvosQr
            .map(({ item: alvo, url, qr }, idx) => {
              const coordsText =
                alvo.lat != null && alvo.lng != null
                  ? `Coordenadas: ${Number(alvo.lat).toFixed(6)}, ${Number(alvo.lng).toFixed(6)}`
                  : 'Coordenadas não informadas';
              const flightText =
                alvo.distanciaReferenciaKm != null
                  ? ` • Distância aérea: ${alvo.distanciaReferenciaKm} km (Tempo aprox. voo: ${alvo.tempoVooAproximadoMin || '-'} min)`
                  : '';
              const equipesHtml =
                (alvo.equipes || []).length > 0
                  ? `<div style="margin-top:6px;"><div class="field-lbl">Equipes Designadas</div>${alvo.equipes
                      .map(eq => {
                        const origemLbl =
                          eq.origem === 'UNIDADE'
                            ? `Unidade (${eq.equipeNome || eq.unitName || 'Própria'})`
                            : eq.origem === 'DEPARTAMENTO'
                            ? `Departamento (${formatCoeLabelForReports(eq.unitName || '')})`
                            : `Externo (${formatCoeLabelForReports(eq.departmentName || '')} / ${formatCoeLabelForReports(eq.unitName || '')})`;
                        const membersTxt =
                          eq.membros && eq.membros.length > 0
                            ? ` — ${eq.membros.map(m => m.name).join(', ')}`
                            : '';
                        return `<span class="tag">${escapeHtmlText(origemLbl + membersTxt)}</span>`;
                      })
                      .join('')}</div>`
                  : '';
              const propPhotosHtml =
                (alvo.fotosImovel || []).length > 0
                  ? `<div style="margin-top:6px;"><div class="field-lbl">Fotos do Imóvel</div><div class="photos-row">${alvo.fotosImovel
                      .map(src => `<img src="${src}" class="photo-thumb" alt="Imóvel" />`)
                      .join('')}</div></div>`
                  : '';
              const pessoasHtml = (alvo.pessoas || [])
                .map(
                  (p, pIdx) => `
                  <div class="pessoa-card">
                    <div>
                      <strong>Alvo ${idx + 1}.${pIdx + 1}: ${escapeHtmlText(p.nome || 'Não identificado')}</strong>
                      ${p.cpf ? ` • CPF: ${escapeHtmlText(p.cpf)}` : ''}
                      &nbsp;<span class="risk-badge risk-${escapeHtmlText(p.grauRisco)}">Risco: ${escapeHtmlText(p.grauRisco)}</span>
                    </div>
                    <div class="qr-meta"><strong>Situação:</strong> ${escapeHtmlText(p.situacao)}</div>
                    ${
                      (p.fotosAlvo || []).length > 0
                        ? `<div class="photos-row">${p.fotosAlvo
                            .map(src => `<img src="${src}" class="photo-thumb" alt="Alvo" />`)
                            .join('')}</div>`
                        : ''
                    }
                  </div>
                `
                )
                .join('');

              return `
                <div class="alvo-box">
                  ${renderQrCardHtml(
                    `Endereço Alvo #${idx + 1}`,
                    alvo.endereco || '-',
                    `<div class="qr-meta">${escapeHtmlText(coordsText + flightText)}</div>`,
                    qr,
                    url
                  )}
                  ${propPhotosHtml}
                  ${pessoasHtml}
                  ${equipesHtml}
                </div>
              `;
            })
            .join('')}
        </div>`
      : ''
  }

  ${
    hospedagensQr.length > 0
      ? `<div class="section">
          <div class="section-title">Hospedagens / Pernoite (${hospedagensQr.length})</div>
          ${hospedagensQr
            .map(({ item: h, url, qr }) =>
              renderQrCardHtml(
                h.nome,
                h.endereco,
                `<div class="qr-meta">
                  ${h.rating != null ? `Avaliação: ★ ${h.rating.toFixed(1)}${h.userRatingCount ? ` (${h.userRatingCount})` : ''} • ` : ''}
                  Valor: ${escapeHtmlText(h.precoInformado || h.precoEstimado || 'Consultar')}
                  ${
                    h.distanciaBriefingKm != null
                      ? ` • Até o Briefing: ${h.distanciaBriefingKm} km (${h.tempoBriefingMin || '-'} min)`
                      : ''
                  }
                </div>`,
                qr,
                url
              )
            )
            .join('')}
        </div>`
      : ''
  }

  ${
    hospitaisQr.length > 0
      ? `<div class="section">
          <div class="section-title">Hospitais e Clínicas de Referência (${hospitaisQr.length})</div>
          ${hospitaisQr
            .map(({ item: h, url, qr }) =>
              renderQrCardHtml(
                h.nome,
                h.endereco,
                h.telefone ? `<div class="qr-meta">Tel.: ${escapeHtmlText(h.telefone)}</div>` : '',
                qr,
                url
              )
            )
            .join('')}
        </div>`
      : ''
  }

  ${
    vetQr.length > 0
      ? `<div class="section">
          <div class="section-title">Clínicas / Hospitais Veterinários — Suporte K9 (${vetQr.length})</div>
          ${vetQr
            .map(({ item: v, url, qr }) =>
              renderQrCardHtml(
                v.nome,
                v.endereco,
                v.telefone ? `<div class="qr-meta">Tel.: ${escapeHtmlText(v.telefone)}</div>` : '',
                qr,
                url
              )
            )
            .join('')}
        </div>`
      : ''
  }

  ${
    aeroQr.length > 0
      ? `<div class="section">
          <div class="section-title">Aeroportos, Pistas Homologadas e Heliportos (${aeroQr.length})</div>
          ${aeroQr
            .map(({ item: a, url, qr }) =>
              renderQrCardHtml(
                `${a.tipo} — ${a.nome}`,
                a.endereco,
                a.lat != null && a.lng != null
                  ? `<div class="qr-meta">Coordenadas: ${Number(a.lat).toFixed(6)}, ${Number(a.lng).toFixed(6)}</div>`
                  : '',
                qr,
                url
              )
            )
            .join('')}
        </div>`
      : ''
  }

  ${
    pop.informacoesComplementares || pop.observacoes
      ? `<div class="section">
          <div class="section-title">Informações Complementares e Observações</div>
          ${
            pop.informacoesComplementares
              ? `<div><div class="field-lbl">Informações Complementares</div><div class="field-val" style="white-space:pre-wrap;">${escapeHtmlText(
                  pop.informacoesComplementares
                )}</div></div>`
              : ''
          }
          ${
            pop.observacoes
              ? `<div style="margin-top:6px;"><div class="field-lbl">Observações</div><div class="field-val" style="white-space:pre-wrap;">${escapeHtmlText(
                  pop.observacoes
                )}</div></div>`
              : ''
          }
        </div>`
      : ''
  }

  <div class="footer">
    <span>Documento Operacional Restrito • Gerado em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</span>
    <span>${escapeHtmlText(codeDisplay)}</span>
  </div>
</body>
</html>
  `;

  printDocumentInPage(html, docTitle);
}

export async function downloadPopPdf(
  pop: PopOperacional,
  options?: { isAircraftView?: boolean }
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  const codeDisplay =
    pop.codigoUnico ||
    (pop.popReferenciaCodigo ? `Ref.: ${pop.popReferenciaCodigo}` : `POP-${pop.id.slice(-8)}`);

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 14) {
      doc.addPage();
      y = 14;
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`POP ${codeDisplay} — ${formatCoeLabelForReports(pop.unidadeCriadoraNome)}`, margin, 9);
      doc.setTextColor(15, 23, 42);
    }
  };

  const drawSectionHeader = (title: string) => {
    ensureSpace(12);
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text(title.toUpperCase(), margin + 2.5, y + 4.5);
    doc.setTextColor(15, 23, 42);
    y += 9;
  };

  const drawKeyValue = (label: string, value: string) => {
    const lines = doc.splitTextToSize(`${label}: ${value || '-'}`, contentWidth);
    ensureSpace(lines.length * 4.2 + 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(lines, margin, y);
    y += lines.length * 4.2 + 1.5;
  };

  const drawLocationCardWithQr = async (
    title: string,
    address: string,
    extraLines: string[],
    lat?: number | null,
    lng?: number | null
  ) => {
    const navUrl = buildPopNavigationUrl(lat, lng, address || title);
    const qrDataUrl = await generatePopQrDataUrl(navUrl);
    const textWidth = contentWidth - 30;
    const titleLines = doc.splitTextToSize(title, textWidth);
    const addrLines = doc.splitTextToSize(address || '-', textWidth);
    const extraWrapped: string[] = [];
    for (const ex of extraLines) {
      if (!ex) continue;
      extraWrapped.push(...doc.splitTextToSize(ex, textWidth));
    }
    const textHeight = (titleLines.length + addrLines.length + extraWrapped.length) * 4 + 4;
    const cardHeight = Math.max(29, textHeight + 3);
    ensureSpace(cardHeight + 3);

    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, contentWidth, cardHeight, 2, 2, 'FD');

    let ty = y + 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(titleLines, margin + 3, ty);
    ty += titleLines.length * 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(addrLines, margin + 3, ty);
    ty += addrLines.length * 4;

    if (extraWrapped.length > 0) {
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(extraWrapped, margin + 3, ty);
    }

    // QR Code + link clicável "Navegar" imediatamente abaixo
    const qrSize = 20;
    const qrX = margin + contentWidth - qrSize - 4;
    const qrY = y + 2.5;
    if (qrDataUrl) {
      doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(29, 78, 216);
    doc.textWithLink('Navegar', qrX + 3, qrY + qrSize + 4.2, { url: navUrl });
    doc.setTextColor(15, 23, 42);

    y += cardHeight + 3;
  };

  // Cabeçalho
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(
    `POP — PLANEJAMENTO OPERACIONAL (${pop.tipoPop === 'GERENCIA' ? 'GERÊNCIA' : 'APOIO'})`,
    margin,
    y
  );
  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `${formatCoeLabelForReports(pop.unidadeCriadoraNome)}${
      pop.departamentoCriadorNome ? ` • ${formatCoeLabelForReports(pop.departamentoCriadorNome)}` : ''
    }`,
    margin,
    y
  );
  y += 5;

  // Destaque Código Único POP
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(217, 119, 6);
  doc.roundedRect(margin, y, contentWidth, 9, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(120, 53, 15);
  doc.text(
    `${pop.codigoUnico ? 'CÓDIGO ÚNICO POP' : 'REFERÊNCIA POP'}: ${codeDisplay}   |   STATUS: ${
      pop.status === 'ENCERRADO' ? 'ENCERRADO' : 'EM ABERTO'
    }`,
    margin + 3,
    y + 6
  );
  doc.setTextColor(15, 23, 42);
  y += 12;

  // 1. Dados Gerais e Briefing
  drawSectionHeader('1. Dados Gerais, Briefing e Localidades');
  if (pop.tituloPop) drawKeyValue('Operação', pop.tituloPop);
  drawKeyValue('Responsável', `${pop.criadorNome} (MASP: ${pop.criadorMasp || '-'})`);
  drawKeyValue('Briefing', `${formatDateBr(pop.dataBriefing)} às ${pop.horaBriefing || '-'} — ${pop.cidadeBriefing || '-'}/${pop.estadoBriefing || 'MG'}`);
  if (pop.dataSaidaUnidade || pop.horaSaidaUnidade) {
    drawKeyValue('Saída da Unidade', `${formatDateBr(pop.dataSaidaUnidade)} às ${pop.horaSaidaUnidade || '-'}`);
  }
  const cidadesOpText = pop.cidadeOperacaoDesconhecida
    ? 'Não informada / sigilosa'
    : (pop.cidadesOperacao || []).map(c => `${c.municipio}/${c.uf}`).join(', ') || '-';
  drawKeyValue('Cidades da Operação', cidadesOpText);
  if ((pop.departamentosOperacao || []).length > 0) {
    drawKeyValue('Departamentos da Operação', pop.departamentosOperacao.map(formatCoeLabelForReports).join(', '));
  }
  if ((pop.cidadesPernoite || []).length > 0) {
    drawKeyValue('Cidades p/ Pernoite', pop.cidadesPernoite.map(c => `${c.municipio}/${c.uf}`).join(', '));
  }

  if (pop.enderecoBriefing || (pop.briefingLat != null && pop.briefingLng != null) || pop.cidadeBriefing) {
    await drawLocationCardWithQr(
      'Local do Briefing',
      pop.enderecoBriefing || `${pop.cidadeBriefing || ''}/${pop.estadoBriefing || 'MG'}`,
      pop.briefingLat != null && pop.briefingLng != null
        ? [`Coordenadas: ${Number(pop.briefingLat).toFixed(6)}, ${Number(pop.briefingLng).toFixed(6)}`]
        : [],
      pop.briefingLat,
      pop.briefingLng
    );
  }

  // 2. Demanda, Equipes e Meios (Apoio ou quando preenchido)
  if (pop.origemDemanda || pop.tipoDemanda || (pop.equipesUnidade || []).length > 0 || (pop.viaturas || []).length > 0) {
    drawSectionHeader('2. Demanda, Equipes e Meios');
    if (pop.origemDemanda) {
      drawKeyValue(
        'Origem da Demanda',
        `${pop.origemDemanda}${pop.origemDemandaDescricao ? ` — ${pop.origemDemandaDescricao}` : ''}`
      );
    }
    if (pop.tipoDemanda) {
      drawKeyValue(
        'Tipo de Demanda',
        `${pop.tipoDemanda}${
          pop.tipoDemanda === 'Escolta de materiais' && pop.escoltaMaterialSubtipo
            ? ` (${pop.escoltaMaterialSubtipo})`
            : ''
        }`
      );
    }
    for (const eq of pop.equipesUnidade || []) {
      drawKeyValue(
        `Equipe ${eq.nome}`,
        (eq.membros || []).map(m => `${m.name}${m.masp ? ` (${m.masp})` : ''}`).join(', ') || '-'
      );
    }
    if ((pop.viaturas || []).length > 0) {
      drawKeyValue('Viaturas', pop.viaturas.map(v => `${v.placa} (${v.descricao})`).join(', '));
    }
    if ((pop.aeronaves || []).length > 0) {
      drawKeyValue('Aeronaves', pop.aeronaves.map(a => `${a.tipo} ${a.prefixo}`).join(', '));
    }
  }

  if (pop.preveApoio && (pop.unidadesApoio || []).length > 0) {
    drawSectionHeader('Apoio Previsto (Departamentos e Unidades)');
    drawKeyValue(
      'Unidades Apoiadoras',
      pop.unidadesApoio
        .map(u => `${formatCoeLabelForReports(u.unitName)} (${formatCoeLabelForReports(u.departmentName)})`)
        .join('; ')
    );
  }

  // 3. Grupo de Alvos
  if ((pop.alvos || []).length > 0) {
    drawSectionHeader(
      `Grupo de Alvos (${pop.alvos.length})${options?.isAircraftView ? ' — Apoio Aéreo' : ''}`
    );
    for (let i = 0; i < pop.alvos.length; i++) {
      const alvo = pop.alvos[i];
      const extraLines: string[] = [];
      if (alvo.lat != null && alvo.lng != null) {
        extraLines.push(`Coord.: ${Number(alvo.lat).toFixed(6)}, ${Number(alvo.lng).toFixed(6)}`);
      }
      if (alvo.distanciaReferenciaKm != null) {
        extraLines.push(
          `Distância aérea: ${alvo.distanciaReferenciaKm} km • Tempo aprox. voo: ${alvo.tempoVooAproximadoMin || '-'} min`
        );
      }
      if ((alvo.equipes || []).length > 0) {
        extraLines.push(
          `Equipes: ${alvo.equipes
            .map(eq =>
              eq.origem === 'UNIDADE'
                ? eq.equipeNome || eq.unitName || 'Unidade'
                : `${formatCoeLabelForReports(eq.departmentName || '')} / ${formatCoeLabelForReports(eq.unitName || '')}`
            )
            .join('; ')}`
        );
      }
      await drawLocationCardWithQr(
        `Alvo #${i + 1} — Endereço`,
        alvo.endereco || '-',
        extraLines,
        alvo.lat,
        alvo.lng
      );

      for (let j = 0; j < (alvo.pessoas || []).length; j++) {
        const p = alvo.pessoas[j];
        drawKeyValue(
          `  Indivíduo ${i + 1}.${j + 1}`,
          `${p.nome || 'Não identificado'} | CPF: ${p.cpf || '-'} | Risco: ${p.grauRisco} | Situação: ${p.situacao}`
        );
      }
    }
  }

  // 4. Hospedagens
  if ((pop.hospedagens || []).length > 0) {
    drawSectionHeader(`Hospedagens / Pernoite (${pop.hospedagens.length})`);
    for (const h of pop.hospedagens) {
      const extra: string[] = [];
      if (h.rating != null) extra.push(`Avaliação: ${h.rating.toFixed(1)} (${h.userRatingCount || 0} aval.)`);
      extra.push(`Valor: ${h.precoInformado || h.precoEstimado || 'Consultar'}`);
      if (h.distanciaBriefingKm != null) {
        extra.push(`Até o Briefing: ${h.distanciaBriefingKm} km (${h.tempoBriefingMin || '-'} min)`);
      }
      await drawLocationCardWithQr(h.nome, h.endereco, extra, h.lat, h.lng);
    }
  }

  // 5. Hospitais
  if ((pop.hospitais || []).length > 0) {
    drawSectionHeader(`Hospitais de Referência (${pop.hospitais.length})`);
    for (const h of pop.hospitais) {
      await drawLocationCardWithQr(
        h.nome,
        h.endereco,
        h.telefone ? [`Telefone: ${h.telefone}`] : [],
        h.lat,
        h.lng
      );
    }
  }

  // 6. Clínicas Veterinárias
  if ((pop.clinicasVeterinarias || []).length > 0) {
    drawSectionHeader(`Clínicas Veterinárias K9 (${pop.clinicasVeterinarias.length})`);
    for (const v of pop.clinicasVeterinarias) {
      await drawLocationCardWithQr(
        v.nome,
        v.endereco,
        v.telefone ? [`Telefone: ${v.telefone}`] : [],
        v.lat,
        v.lng
      );
    }
  }

  // 7. Aeroportos e Heliportos
  if ((pop.aeroportosHeliportos || []).length > 0) {
    drawSectionHeader(`Aeroportos / Pistas / Heliportos (${pop.aeroportosHeliportos.length})`);
    for (const a of pop.aeroportosHeliportos) {
      await drawLocationCardWithQr(
        `${a.tipo} — ${a.nome}`,
        a.endereco,
        a.lat != null && a.lng != null
          ? [`Coordenadas: ${Number(a.lat).toFixed(6)}, ${Number(a.lng).toFixed(6)}`]
          : [],
        a.lat,
        a.lng
      );
    }
  }

  if (pop.informacoesComplementares || pop.observacoes) {
    drawSectionHeader('Informações Complementares e Observações');
    if (pop.informacoesComplementares) {
      drawKeyValue('Informações Complementares', pop.informacoesComplementares);
    }
    if (pop.observacoes) {
      drawKeyValue('Observações', pop.observacoes);
    }
  }

  const safeFile = `POP_${(pop.codigoUnico || pop.id).replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
  doc.save(safeFile);
}
