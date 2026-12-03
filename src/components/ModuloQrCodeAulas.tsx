import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Copy, Check, QrCode, Smartphone, ExternalLink } from 'lucide-react';
import { DEFAULT_SYSTEM_LOGO } from '../types';

interface ModuloQrCodeAulasProps {
  logoUrl?: string;
}

const PRODUCTION_MOBILE_CLASS_URL = 'https://efapp.com.br/?aula_mobile=1';

export const ModuloQrCodeAulas: React.FC<ModuloQrCodeAulasProps> = ({
  logoUrl = DEFAULT_SYSTEM_LOGO
}) => {
  const currentOriginUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?aula_mobile=1` : PRODUCTION_MOBILE_CLASS_URL;
  const isDifferentFromProd =
    typeof window !== 'undefined' &&
    window.location.hostname !== 'efapp.com.br' &&
    window.location.hostname !== 'www.efapp.com.br';

  const [urlMode, setUrlMode] = useState<'producao' | 'atual'>('producao');
  const targetUrl = urlMode === 'producao' ? PRODUCTION_MOBILE_CLASS_URL : currentOriginUrl;

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [downloadingPoster, setDownloadingPoster] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(targetUrl, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#0f172a',
        light: '#ffffff'
      }
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [targetUrl]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = 'qrcode-aula-efapp.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPrintableCard = async () => {
    if (!qrDataUrl || downloadingPoster) return;
    setDownloadingPoster(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1000;
      canvas.height = 1320;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Fundo branco limpo pronto para impressão / fixação em sala ou estande
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Moldura discreta
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 4;
      ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

      // Faixa superior institucional
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(36, 36, canvas.width - 72, 170);

      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('POLÍCIA CIVIL DE MINAS GERAIS • ARMARIA', canvas.width / 2, 102);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('ACESSO RÁPIDO À AULA', canvas.width / 2, 162);

      // Desenha o QR Code centralizado
      const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = qrDataUrl;
      });
      const qrSize = 640;
      const qrX = (canvas.width - qrSize) / 2;
      const qrY = 260;
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

      // Instruções limpas abaixo do QR Code
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('Aponte a câmera do celular para acessar', canvas.width / 2, 975);

      ctx.fillStyle = '#475569';
      ctx.font = '24px sans-serif';
      ctx.fillText('Login com biometria • Recibo eletrônico • Chamada e Notas em tempo real', canvas.width / 2, 1030);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 26px monospace';
      ctx.fillText(targetUrl.replace(/^https?:\/\//, ''), canvas.width / 2, 1110);

      // Rodapé discreto
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(120, 1165);
      ctx.lineTo(canvas.width - 120, 1165);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '22px sans-serif';
      ctx.fillText('Uso exclusivo para professores vinculados à aula', canvas.width / 2, 1215);

      const posterUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = posterUrl;
      link.download = 'cartaz-qrcode-aula-efapp.png';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloadingPoster(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-100 tracking-tight">
            QR Code de Acesso às Aulas
          </h1>
          <p className="text-sm text-slate-400">
            Disponibilize nas salas e estandes para que o professor acesse sua aula atual e a próxima diretamente pelo celular.
          </p>
        </div>

        {isDifferentFromProd && (
          <div className="inline-flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setUrlMode('producao')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                urlMode === 'producao'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Produção (efapp.com.br)
            </button>
            <button
              type="button"
              onClick={() => setUrlMode('atual')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                urlMode === 'atual'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Endereço Atual
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Área do QR Code */}
        <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-center text-center space-y-5">
          <div className="bg-white p-5 rounded-2xl shadow-sm">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR Code para acesso rápido às aulas pelo celular"
                className="w-60 h-60 sm:w-64 sm:h-64 object-contain"
              />
            ) : (
              <div className="w-60 h-60 flex items-center justify-center text-slate-400">
                <QrCode className="w-12 h-12" />
              </div>
            )}
          </div>

          <div className="space-y-1">
            <p className="text-xs font-mono text-slate-300 break-all">{targetUrl}</p>
            <p className="text-xs text-slate-500">
              Alta correção de erros (Nível H) · Leitura rápida em ambientes de estande ou sala
            </p>
          </div>

          <div className="w-full flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDownloadQrPng}
              disabled={!qrDataUrl}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-sm transition whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Baixar QR Code (PNG)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPrintableCard}
              disabled={!qrDataUrl || downloadingPoster}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 border border-slate-700 font-semibold text-sm transition whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>{downloadingPoster ? 'Gerando...' : 'Baixar Cartaz'}</span>
            </button>
          </div>
        </div>

        {/* Orientações e Ações Rápidas */}
        <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-1.5">
                <img
                  src={logoUrl}
                  alt="Brasão institucional"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-100">Como funciona no celular</h2>
                <p className="text-xs text-slate-400">
                  Fluxo simplificado para professores em aula
                </p>
              </div>
            </div>

            <ol className="space-y-3.5 text-sm text-slate-300">
              <li className="flex gap-3">
                <span className="font-mono text-xs font-bold text-amber-400 pt-0.5 tabular-nums">01.</span>
                <span>
                  Ao escanear o QR Code, o celular abre diretamente a página de aulas com login rápido e opção de ativar a <strong className="text-slate-100">biometria do aparelho</strong> para os próximos acessos.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs font-bold text-amber-400 pt-0.5 tabular-nums">02.</span>
                <span>
                  O professor visualiza apenas a <strong className="text-slate-100">aula em andamento</strong> e a <strong className="text-slate-100">próxima aula</strong> vinculada a ele, sem poluição visual.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs font-bold text-amber-400 pt-0.5 tabular-nums">03.</span>
                <span>
                  Com poucos toques, assina o <strong className="text-slate-100">recibo eletrônico</strong> de materiais, abre a aula, lança <strong className="text-slate-100">presença, comentários e pontuação</strong> (com fator tempo já pré-aprovado) e devolve o material ao encerrar.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs font-bold text-amber-400 pt-0.5 tabular-nums">04.</span>
                <span>
                  Todos os professores na mesma aula recebem as atualizações <strong className="text-slate-100">em tempo real</strong>, evitando lançamentos duplicados.
                </span>
              </li>
            </ol>
          </div>

          <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyLink}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition whitespace-nowrap"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Link copiado' : 'Copiar link'}</span>
            </button>
            <a
              href={currentOriginUrl}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-amber-300 text-xs font-semibold transition whitespace-nowrap"
            >
              <Smartphone className="w-4 h-4" />
              <span>Abrir visão mobile</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
