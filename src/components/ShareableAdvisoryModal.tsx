'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  ADVISORY_CROP_PRESETS,
  AdvisoryCardLangMode,
  buildShareableAdvisoryData,
  buildWhatsAppAdvisoryText,
  printAdvisoryCardPdf,
  renderAdvisoryCardPng,
} from '@/lib/advisoryCardGenerator';

interface ShareableAdvisoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ShareableAdvisoryModal({ isOpen, onClose }: ShareableAdvisoryModalProps) {
  const { location, weather, soilConfig, cropRecommendations, alerts, language } = useApp();

  const [selectedCropId, setSelectedCropId] = useState<string>(
    cropRecommendations[0]?.id?.split('-')[0] || 'wheat'
  );
  const [fpoName, setFpoName] = useState<string>('');
  const [cardLang, setCardLang] = useState<AdvisoryCardLangMode>('bilingual');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const advisoryData = useMemo(
    () =>
      buildShareableAdvisoryData({
        location,
        weather,
        soilConfig,
        cropRecommendations,
        alerts,
        selectedCropId,
        customGroupName: fpoName,
      }),
    [location, weather, soilConfig, cropRecommendations, alerts, selectedCropId, fpoName]
  );

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsRendering(true);

    renderAdvisoryCardPng(advisoryData, cardLang)
      .then(({ blob, dataUrl }) => {
        if (cancelled) return;
        setPngBlob(blob);
        setPreviewUrl(dataUrl);
        setIsRendering(false);
      })
      .catch(() => {
        if (cancelled) return;
        setIsRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, advisoryData, cardLang]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const showToast = (msg: string) => {
    setActionNotice(msg);
    setTimeout(() => setActionNotice(null), 3500);
  };

  const fileSlug = (location.district || location.name)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_');

  const downloadPng = (blobToSave?: Blob) => {
    const targetBlob = blobToSave || pngBlob;
    if (!targetBlob) return;
    const url = URL.createObjectURL(targetBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileSlug}_advisory_card.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(
      language === 'hi' ? 'सलाह कार्ड PNG डाउनलोड हो गया!' : 'Advisory Card PNG downloaded!'
    );
  };

  const handleWhatsAppShare = async () => {
    const text = buildWhatsAppAdvisoryText(advisoryData, cardLang);

    // Prefer native image + text share on mobile browsers (forwards straight into WhatsApp)
    if (pngBlob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const file = new File([pngBlob], `${fileSlug}_advisory_card.png`, { type: 'image/png' });
        const canShareFiles =
          typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
        if (canShareFiles) {
          await navigator.share({
            files: [file],
            title: `Mausam-Vaani Advisory • ${advisoryData.districtEn}`,
            text,
          });
          showToast(language === 'hi' ? 'WhatsApp पर साझा किया गया!' : 'Shared via device share sheet!');
          return;
        }
      } catch {
        // User cancelled or file share unsupported; fall back to WhatsApp Web + PNG download
      }
    }

    if (pngBlob) {
      downloadPng(pngBlob);
    }
    if (typeof window !== 'undefined') {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
    }
    showToast(
      language === 'hi'
        ? 'WhatsApp खुल गया व कार्ड PNG डाउनलोड हो गया!'
        : 'Opened WhatsApp & downloaded PNG card to attach!'
    );
  };

  const handleCopyText = async () => {
    const text = buildWhatsAppAdvisoryText(advisoryData, cardLang);
    try {
      await navigator.clipboard.writeText(text);
      showToast(language === 'hi' ? 'संदेश कॉपी हो गया!' : 'WhatsApp text copied to clipboard!');
    } catch {
      showToast(language === 'hi' ? 'कॉपी नहीं हो सका' : 'Clipboard unavailable');
    }
  };

  const handlePrintPdf = () => {
    printAdvisoryCardPdf(advisoryData, cardLang);
    showToast(language === 'hi' ? 'PDF प्रिंट डायलॉग खुल रहा है...' : 'Opening PDF print dialog...');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-inverse-surface/65 backdrop-blur-sm animate-fadeIn">
      <div
        className="bg-surface-container-lowest w-full max-w-4xl max-h-[92vh] rounded-3xl shadow-2xl border border-surface-container-high flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 bg-surface-container-low border-b border-surface-container-high flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[1.4rem]" aria-hidden="true">share</span>
            </div>
            <div className="min-w-0">
              <h2 className="font-headline-sm text-sm sm:text-base font-extrabold text-on-surface truncate">
                {language === 'hi'
                  ? '1-टैप WhatsApp सलाह कार्ड (Image / PDF)'
                  : '1-Tap Shareable Advisory Card (WhatsApp Image & PDF)'}
              </h2>
              <p className="text-[11px] text-on-surface-variant truncate">
                {advisoryData.districtEn}, {advisoryData.stateEn} • {advisoryData.issuedDateStr}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high cursor-pointer shrink-0"
            aria-label="Close"
          >
            <span className="material-symbols-outlined text-[1.2rem]" aria-hidden="true">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-space-md">
          {/* Controls Column */}
          <div className="lg:col-span-5 flex flex-col gap-space-sm">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-outline">
                {language === 'hi' ? 'फसल चुनें (कार्ड के लिए)' : 'Crop on Card'}
              </label>
              <select
                value={selectedCropId}
                onChange={e => setSelectedCropId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-bold border border-outline-variant/40 cursor-pointer"
              >
                {ADVISORY_CROP_PRESETS.map(c => (
                  <option key={c.id} value={c.id}>
                    {language === 'hi' ? c.nameHi : `${c.nameEn} (${c.nameHi})`}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-outline">
                {language === 'hi' ? 'गाँव / FPO समूह नाम (वैकल्पिक)' : 'Village / FPO Group Name (Optional)'}
              </label>
              <input
                type="text"
                value={fpoName}
                onChange={e => setFpoName(e.target.value)}
                placeholder={language === 'hi' ? 'जैसे: मालवा किसान FPO' : 'e.g. Malwa Kisan FPO Group'}
                className="px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-xs font-medium border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-outline">
                {language === 'hi' ? 'कार्ड भाषा' : 'Card Language'}
              </span>
              <div className="grid grid-cols-3 gap-1 bg-surface-container p-1 rounded-xl text-xs font-bold">
                {(
                  [
                    { id: 'bilingual', label: 'HI + EN' },
                    { id: 'hi', label: 'हिंदी' },
                    { id: 'en', label: 'English' },
                  ] as const
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCardLang(opt.id)}
                    className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                      cardLang === opt.id
                        ? 'bg-primary text-on-primary shadow-xs'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={handleWhatsAppShare}
                disabled={isRendering}
                className="w-full py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">send</span>
                <span>
                  {language === 'hi'
                    ? 'WhatsApp ग्रुप में भेजें (Image + Text)'
                    : 'Forward to WhatsApp Group (Image + Text)'}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => downloadPng()}
                  disabled={!pngBlob || isRendering}
                  className="py-2.5 px-3 rounded-xl bg-primary text-on-primary font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-primary-container transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[1.1rem]" aria-hidden="true">image</span>
                  <span>{language === 'hi' ? 'PNG डाउनलोड' : 'Download PNG'}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="py-2.5 px-3 rounded-xl bg-surface-container-high hover:bg-surface-container text-on-surface font-bold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[1.1rem] text-secondary" aria-hidden="true">picture_as_pdf</span>
                  <span>{language === 'hi' ? 'PDF सहेजें' : 'Save / Print PDF'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopyText}
                className="w-full py-2 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-on-surface-variant font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">content_copy</span>
                <span>{language === 'hi' ? 'WhatsApp टेक्स्ट कॉपी करें' : 'Copy Formatted WhatsApp Text'}</span>
              </button>
            </div>

            {actionNotice && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 px-3 py-2 text-xs font-bold flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-emerald-700" aria-hidden="true">check_circle</span>
                <span>{actionNotice}</span>
              </div>
            )}
          </div>

          {/* Live PNG Card Preview Column */}
          <div className="lg:col-span-7 bg-surface-container-low rounded-2xl p-3 sm:p-4 border border-surface-container-high flex flex-col items-center justify-center">
            {isRendering || !previewUrl ? (
              <div className="h-80 w-full flex flex-col items-center justify-center gap-2 text-xs text-outline">
                <span className="material-symbols-outlined animate-spin text-primary text-2xl" aria-hidden="true">progress_activity</span>
                <span>{language === 'hi' ? 'सलाह कार्ड तैयार हो रहा है...' : 'Rendering advisory card...'}</span>
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt="Shareable Advisory Card Preview"
                className="w-full max-w-[380px] rounded-2xl shadow-lg border border-outline-variant/30"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
