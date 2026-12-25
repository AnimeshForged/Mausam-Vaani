'use client';

import React, { useRef, useState } from 'react';
import { Language, LocationInfo, SoilConfig } from '@/types';
import { diagnoseSoilFromPhoto, STANDARD_SOIL_TYPES } from '@/lib/cropAdvisorService';
import { compressImageFile } from '@/lib/imageUtils';

interface SoilPhotoScannerProps {
  language: Language;
  location: LocationInfo;
  setSoilConfig: React.Dispatch<React.SetStateAction<SoilConfig>>;
  playSpeech: (text: string) => void;
}

export default function SoilPhotoScanner({
  language,
  location,
  setSoilConfig,
  playSpeech,
}: SoilPhotoScannerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsScanning(true);
    setScanMessage(
      language === 'hi'
        ? 'मिट्टी की फोटो का AI विश्लेषण किया जा रहा है...'
        : 'Analyzing soil photo with AI...'
    );

    try {
      let base64: string;
      try {
        base64 = await compressImageFile(file);
      } catch {
        if (file.size > 1_500_000) {
          setScanMessage(
            language === 'hi'
              ? 'फोटो का आकार बहुत बड़ा है या प्रारूप समर्थित नहीं है। कृपया छोटी JPEG/PNG फोटो चुनें।'
              : 'Photo is too large or format is unsupported. Please choose a smaller JPEG/PNG image.'
          );
          return;
        }
        base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(new Error('Failed to read image file'));
          reader.readAsDataURL(file);
        });
      }

      const diag = await diagnoseSoilFromPhoto(base64, location);

      setSoilConfig(prev => ({
        ...prev,
        photoUrl: base64,
        aiDiagnosis: {
          identifiedType: diag.identifiedType,
          textureDescription: diag.textureDescription,
          moistureEstimate: diag.moistureEstimate,
          isApproximate: true,
        },
      }));

      const resText = language === 'hi'
        ? `फोटो विश्लेषण पूरा हुआ: ${diag.identifiedTypeHi} पहचानी गई। नमी लगभग ${diag.moistureEstimate} है। (यह केवल अनुमानित जांच है)`
        : `Photo diagnosis complete: ${diag.identifiedType}. Moisture: ${diag.moistureEstimate} (Approximate assessment).`;

      setScanMessage(resText);
      playSpeech(resText);
    } catch (err) {
      console.warn('Soil photo upload failed:', err);
      setScanMessage(
        language === 'hi'
          ? 'मिट्टी की फोटो पढ़ने में समस्या हुई। कृपया दोबारा प्रयास करें।'
          : 'Could not process the soil photo. Please try another image.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleTestSamplePhoto = async () => {
    setIsScanning(true);
    setScanMessage(
      language === 'hi'
        ? 'नमूना काली कपासिया मिट्टी का AI विश्लेषण किया जा रहा है...'
        : 'Running AI diagnosis on sample Vertisol soil...'
    );

    try {
      const sampleDiag = await diagnoseSoilFromPhoto('sample_soil_image_data', location);
      setSoilConfig(prev => ({
        ...prev,
        photoUrl: STANDARD_SOIL_TYPES[0].image,
        aiDiagnosis: {
          identifiedType: sampleDiag.identifiedType,
          textureDescription: sampleDiag.textureDescription,
          moistureEstimate: sampleDiag.moistureEstimate,
          isApproximate: true,
        },
      }));

      const resText = language === 'hi'
        ? `AI परख पूर्ण: ${sampleDiag.identifiedTypeHi} पहचानी गई। नमी लगभग ${sampleDiag.moistureEstimate}।`
        : `AI diagnosis: ${sampleDiag.identifiedType}. Moisture: ${sampleDiag.moistureEstimate}.`;
      setScanMessage(resText);
      playSpeech(resText);
    } finally {
      setIsScanning(false);
    }
  };

  return (
    <div className="bg-surface-container-low rounded-2xl p-space-lg shadow-sm border border-outline-variant/30">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-md">
          <div className="w-14 h-14 rounded-2xl bg-surface-container-lowest text-primary flex items-center justify-center shadow-sm shrink-0">
            <span className="material-symbols-outlined text-[2rem]" aria-hidden="true">photo_camera</span>
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-space-xs">
              <span className="font-headline-sm text-base font-bold text-on-surface">
                {language === 'hi' ? 'मिट्टी का फोटो खींचें (AI Camera Scanner)' : 'Take a Photo of Your Soil'}
              </span>
              <span className="bg-primary text-on-primary font-label-sm text-[0.65rem] px-2 py-0.5 rounded-full font-bold">
                AI परख
              </span>
            </div>
            <p className="font-body-md text-xs text-on-surface-variant mt-0.5">
              {language === 'hi'
                ? 'यदि मिट्टी का प्रकार नहीं पता, तो खेत की ज़मीन का फोटो लें। मौसम वाणी AI अपने आप नमी और प्रकार पहचान लेगा।'
                : 'Capture a photo of your field soil. AI diagnoses soil texture and moisture level.'}
            </p>
          </div>
        </div>

        <input
          type="file"
          accept="image/*"
          capture="environment"
          ref={fileInputRef}
          onChange={handlePhotoUpload}
          className="hidden"
        />

        <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            className="h-target-touch-kisan px-space-md bg-primary hover:bg-primary-container text-on-primary rounded-xl font-label-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-space-xs w-full sm:w-auto shadow-sm transition-all cursor-pointer active:scale-95 disabled:opacity-50"
            onClick={() => fileInputRef.current?.click()}
            disabled={isScanning}
            type="button"
          >
            <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">camera</span>
            <span>{isScanning ? (language === 'hi' ? 'जांच जारी है...' : 'Scanning...') : (language === 'hi' ? 'कैमरा खोलें' : 'Open Camera')}</span>
          </button>

          <button
            className="h-target-touch-kisan px-space-md bg-surface-container hover:bg-surface-container-high text-primary rounded-xl font-label-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-space-xs w-full sm:w-auto shadow-sm transition-all cursor-pointer active:scale-95 disabled:opacity-50 border border-primary/20"
            onClick={handleTestSamplePhoto}
            disabled={isScanning}
            type="button"
          >
            <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">science</span>
            <span>{language === 'hi' ? 'नमूना मिट्टी परखें' : 'Test Sample'}</span>
          </button>
        </div>
      </div>

      {scanMessage && (
        <div className="mt-space-md bg-surface-container-lowest p-space-md rounded-xl border border-primary/20 flex flex-col gap-1 animate-fadeIn">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-primary text-[1.25rem]" aria-hidden="true">document_scanner</span>
              <span className="font-label-sm text-xs font-bold text-primary uppercase">
                {language === 'hi' ? 'AI मृदा जांच परिणाम' : 'AI Soil Diagnosis Result'}
              </span>
            </div>
            <span className="text-[0.65rem] text-outline font-semibold bg-surface-container px-2 py-0.5 rounded">
              {language === 'hi' ? 'अनुमानित परख (Approximate)' : 'Non-Laboratory Estimate'}
            </span>
          </div>
          <p className="font-body-sm text-xs text-on-surface font-semibold mt-1">
            {scanMessage}
          </p>
        </div>
      )}
    </div>
  );
}
