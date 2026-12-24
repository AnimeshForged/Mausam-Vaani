'use client';

import React, { useEffect, useState } from 'react';
import { useApp } from '@/context/AppContext';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function AuthModal({ isOpen, onClose }: AuthModalProps) {
  const {
    language,
    user,
    syncStatus,
    lastSyncedAt,
    syncError,
    isSupabaseEnabled,
    signInWithEmail,
    signUpWithEmail,
    signOut,
    syncProfileToCloud,
    location,
    soilConfig,
  } = useApp();

  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isHi = language === 'hi';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!email.trim() || !password.trim()) {
      setFeedback({
        type: 'error',
        message: isHi ? 'कृपया ईमेल और पासवर्ड दोनों दर्ज करें।' : 'Please enter both email and password.',
      });
      return;
    }

    setSubmitting(true);
    try {
      if (authTab === 'signin') {
        const res = await signInWithEmail(email, password);
        if (!res.ok) {
          setFeedback({
            type: 'error',
            message: res.error || (isHi ? 'साइन इन विफल रहा।' : 'Sign in failed.'),
          });
        } else {
          setFeedback({
            type: 'success',
            message: isHi ? 'सफलतापूर्वक साइन इन हो गया! डेटा सिंक हो रहा है।' : 'Signed in successfully! Syncing profile...',
          });
        }
      } else {
        const res = await signUpWithEmail(email, password, fullName);
        if (!res.ok) {
          setFeedback({
            type: 'error',
            message: res.error || (isHi ? 'पंजीकरण विफल रहा।' : 'Registration failed.'),
          });
        } else if (res.needsConfirmation) {
          setFeedback({
            type: 'success',
            message: isHi
              ? 'खाता बन गया! कृपया अपना ईमेल सत्यापित करें।'
              : 'Account created! Please check your email to confirm your address.',
          });
        } else {
          setFeedback({
            type: 'success',
            message: isHi
              ? 'खाता बन गया और आपका खेत प्रोफ़ाइल सिंक हो रहा है।'
              : 'Account created and farm profile synced!',
          });
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualSync = async () => {
    setFeedback(null);
    const ok = await syncProfileToCloud();
    setFeedback({
      type: ok ? 'success' : 'error',
      message: ok
        ? isHi
          ? 'खेत व मौसम प्रोफ़ाइल क्लाउड में सहेजी गई।'
          : 'Farm & preference profile synced to Supabase.'
        : isHi
        ? 'क्लाउड सिंक नहीं हो सका; डेटा स्थानीय रूप से सुरक्षित है।'
        : 'Cloud sync failed; your data remains safely saved locally.',
    });
  };

  const handleSignOut = async () => {
    await signOut();
    setFeedback(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-inverse-surface/60 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="bg-surface-container-lowest rounded-2xl shadow-2xl p-space-lg w-full max-w-md border border-outline-variant"
      >
        <div className="flex items-center justify-between mb-space-md">
          <div className="flex items-center gap-space-xs">
            <span className="material-symbols-outlined text-primary text-[1.5rem]" aria-hidden="true">cloud_sync</span>
            <h3 id="auth-modal-title" className="font-headline-sm text-headline-sm font-bold text-on-surface">
              {isHi ? 'किसान खाता और क्लाउड सिंक' : 'Account & Cloud Sync'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-outline hover:text-on-surface p-1 rounded-full cursor-pointer"
            type="button"
            aria-label="Close account modal"
          >
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="mb-space-md rounded-xl bg-surface-container-low p-3 border border-outline-variant/40 flex items-center justify-between gap-2 text-xs">
          <div className="flex flex-col">
            <span className="font-bold text-on-surface">
              {user
                ? user.email || (isHi ? 'साइन इन खाता' : 'Signed In')
                : isHi
                ? 'अतिथि मोड (स्थानीय संग्रहण)'
                : 'Guest Mode (Local Storage)'}
            </span>
            <span className="text-[0.7rem] text-on-surface-variant">
              {syncStatus === 'synced' && lastSyncedAt
                ? `${isHi ? 'सिंक समय:' : 'Synced:'} ${new Date(lastSyncedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
                : syncStatus === 'syncing'
                ? isHi
                  ? 'सिंक हो रहा है...'
                  : 'Syncing with Supabase...'
                : isHi
                ? 'डेटा आपके ब्राउज़र में सुरक्षित है'
                : 'Data persisted locally on this device'}
            </span>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[0.68rem] font-bold ${
              syncStatus === 'synced'
                ? 'bg-primary/15 text-primary'
                : syncStatus === 'error'
                ? 'bg-secondary/15 text-secondary'
                : 'bg-surface-container-high text-on-surface-variant'
            }`}
          >
            {syncStatus === 'synced'
              ? isHi
                ? 'क्लाउड सिंक्ड'
                : 'Synced'
              : syncStatus === 'syncing'
              ? isHi
                ? 'सिंकिंग'
                : 'Syncing'
              : isHi
              ? 'लोकल'
              : 'Local'}
          </span>
        </div>

        {syncError && (
          <div className="mb-space-sm rounded-xl bg-secondary-container/20 border border-secondary/30 p-2.5 text-xs text-secondary font-medium">
            {syncError}
          </div>
        )}

        {!isSupabaseEnabled ? (
          <div className="rounded-xl bg-surface-container-low p-3 text-xs text-on-surface-variant">
            {isHi
              ? 'Supabase पर्यावरण कुंजियाँ उपलब्ध नहीं हैं। आपका प्रोफ़ाइल और चैट इतिहास ब्राउज़र में सुरक्षित रहता है।'
              : 'Supabase environment keys are not configured. Your profile and chat history remain saved in localStorage.'}
          </div>
        ) : user ? (
          <div className="flex flex-col gap-space-sm">
            <div className="rounded-xl bg-surface-container-low p-3 border border-outline-variant/30 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-on-surface-variant">{isHi ? 'स्थान:' : 'Location:'}</span>
                <span className="font-bold text-on-surface">{location.district || location.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-variant">{isHi ? 'मिट्टी व रकबा:' : 'Farm Soil:'}</span>
                <span className="font-bold text-on-surface">
                  {isHi ? soilConfig.soilNameHi : soilConfig.soilNameEn} ({soilConfig.landArea} {soilConfig.landUnit})
                </span>
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-xl p-2.5 text-xs font-semibold ${
                  feedback.type === 'success'
                    ? 'bg-primary/10 text-primary'
                    : 'bg-secondary/10 text-secondary'
                }`}
              >
                {feedback.message}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleManualSync}
                disabled={syncStatus === 'syncing'}
                className="flex-1 py-2.5 px-3 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-container transition-colors cursor-pointer disabled:opacity-60"
              >
                {syncStatus === 'syncing'
                  ? isHi
                    ? 'सिंक हो रहा है...'
                    : 'Syncing...'
                  : isHi
                  ? 'अभी सिंक करें'
                  : 'Sync Now'}
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="py-2.5 px-4 rounded-xl bg-surface-container-high text-on-surface text-xs font-bold hover:bg-surface-container transition-colors cursor-pointer"
              >
                {isHi ? 'साइन आउट' : 'Sign Out'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-space-sm">
            <div className="flex bg-surface-container p-1 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('signin');
                  setFeedback(null);
                }}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                  authTab === 'signin' ? 'bg-surface-container-lowest text-primary shadow-xs' : 'text-on-surface-variant'
                }`}
              >
                {isHi ? 'साइन इन' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('signup');
                  setFeedback(null);
                }}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                  authTab === 'signup' ? 'bg-surface-container-lowest text-primary shadow-xs' : 'text-on-surface-variant'
                }`}
              >
                {isHi ? 'नया खाता' : 'Create Account'}
              </button>
            </div>

            {authTab === 'signup' && (
              <input
                type="text"
                placeholder={isHi ? 'पूरा नाम (वैकल्पिक)' : 'Full Name (optional)'}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
            )}

            <input
              type="email"
              placeholder={isHi ? 'ईमेल पता' : 'Email address'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            />

            <input
              type="password"
              placeholder={isHi ? 'पासवर्ड (कम से कम 6 अक्षर)' : 'Password (min 6 characters)'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            />

            {feedback && (
              <div
                className={`rounded-xl p-2.5 text-xs font-semibold ${
                  feedback.type === 'success'
                    ? 'bg-primary/10 text-primary'
                    : 'bg-secondary/10 text-secondary'
                }`}
              >
                {feedback.message}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-primary text-on-primary text-sm font-bold hover:bg-primary-container transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting
                ? isHi
                  ? 'प्रतीक्षा करें...'
                  : 'Please wait...'
                : authTab === 'signin'
                ? isHi
                  ? 'साइन इन करें और सिंक करें'
                  : 'Sign In & Sync'
                : isHi
                ? 'खाता बनाएं'
                : 'Create Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
