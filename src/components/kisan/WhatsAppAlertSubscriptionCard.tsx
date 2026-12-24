'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  AlertSubscription,
  AlertSubscriptionChannel,
  AlertTopic,
  GovernmentAlert,
} from '@/types';
import {
  DEFAULT_ALERT_TOPICS,
  buildWhatsAppAlertMessage,
  buildWhatsAppShareUrl,
  clearLocalAlertSubscription,
  deleteRemoteAlertSubscription,
  fetchRemoteAlertSubscription,
  loadLocalAlertSubscription,
  normalizeIndianPhone,
  saveLocalAlertSubscription,
  syncRemoteAlertSubscription,
} from '@/lib/alertSubscriptionService';

interface WhatsAppAlertSubscriptionCardProps {
  primaryAlert: GovernmentAlert;
}

const TOPIC_OPTIONS: Array<{
  id: AlertTopic;
  labelHi: string;
  labelEn: string;
  icon: string;
}> = [
  { id: 'rain-storm', labelHi: 'बारिश व आंधी', labelEn: 'Rain & Storm', icon: 'thunderstorm' },
  { id: 'spray-window', labelHi: 'छिड़काव समय', labelEn: 'Spray Window', icon: 'sprinkler' },
  { id: 'heat-frost', labelHi: 'लू व पाला', labelEn: 'Heat & Frost', icon: 'thermostat' },
  { id: 'cap-emergency', labelHi: 'NDMA आपातकाल', labelEn: 'Gov CAP Alert', icon: 'crisis_alert' },
];

export default function WhatsAppAlertSubscriptionCard({
  primaryAlert,
}: WhatsAppAlertSubscriptionCardProps) {
  const { language, location, user } = useApp();

  const [phoneInput, setPhoneInput] = useState('');
  const [channel, setChannel] = useState<AlertSubscriptionChannel>('whatsapp');
  const [topics, setTopics] = useState<AlertTopic[]>(DEFAULT_ALERT_TOPICS);
  const [dailyDigestTime, setDailyDigestTime] =
    useState<AlertSubscription['dailyDigestTime']>('morning');
  const [savedSub, setSavedSub] = useState<AlertSubscription | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [testDeepLink, setTestDeepLink] = useState<string | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  // Hydrate saved subscription from localStorage and Supabase (when signed in)
  useEffect(() => {
    let cancelled = false;
    const local = loadLocalAlertSubscription(user?.id);
    if (local) {
      setSavedSub(local);
      setPhoneInput(local.phoneNumber.replace(/^\+91/, ''));
      setChannel(local.channel);
      setTopics(local.topics.length > 0 ? local.topics : DEFAULT_ALERT_TOPICS);
      setDailyDigestTime(local.dailyDigestTime);
    }

    if (user?.id) {
      fetchRemoteAlertSubscription(user.id).then((remote) => {
        if (cancelled || !remote) return;
        setSavedSub(remote);
        setPhoneInput(remote.phoneNumber.replace(/^\+91/, ''));
        setChannel(remote.channel);
        setTopics(remote.topics.length > 0 ? remote.topics : DEFAULT_ALERT_TOPICS);
        setDailyDigestTime(remote.dailyDigestTime);
        saveLocalAlertSubscription(remote, user.id);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const toggleTopic = (topic: AlertTopic) => {
    setTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const formattedAlertPreview = useMemo(
    () => buildWhatsAppAlertMessage(primaryAlert, language, location),
    [primaryAlert, language, location]
  );

  const handleSaveSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    setTestDeepLink(null);
    setSyncNote(null);

    const normalized = normalizeIndianPhone(phoneInput);
    if (!normalized) {
      setStatusMessage({
        type: 'error',
        text:
          language === 'hi'
            ? 'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें (जैसे 9876543210)।'
            : 'Please enter a valid 10-digit Indian mobile number (e.g. 9876543210).',
      });
      return;
    }

    if (topics.length === 0) {
      setStatusMessage({
        type: 'error',
        text:
          language === 'hi'
            ? 'कम से कम एक अलर्ट विषय चुनें।'
            : 'Please select at least one alert topic.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/alerts/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: normalized,
          channel,
          language,
          topics,
          dailyDigestTime,
          active: true,
          location,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatusMessage({
          type: 'error',
          text: data.error || 'Could not save subscription.',
        });
        return;
      }

      const nextSub: AlertSubscription = data.subscription;
      setSavedSub(nextSub);
      saveLocalAlertSubscription(nextSub, user?.id);

      if (user?.id) {
        const synced = await syncRemoteAlertSubscription(user.id, nextSub);
        setSyncNote(
          synced.ok
            ? language === 'hi'
              ? 'क्लाउड (Supabase) में सुरक्षित'
              : 'Synced to cloud account'
            : language === 'hi'
            ? 'इस डिवाइस पर सुरक्षित (ऑफ़लाइन/स्थानीय)'
            : 'Saved on this device'
        );
      } else {
        setSyncNote(
          language === 'hi'
            ? 'इस डिवाइस पर सुरक्षित • क्लाउड सिंक के लिए साइन इन करें'
            : 'Saved on this device • Sign in to sync across devices'
        );
      }

      setStatusMessage({
        type: 'success',
        text: data.message,
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text:
          language === 'hi'
            ? 'नेटवर्क त्रुटि। कृपया पुनः प्रयास करें।'
            : 'Network error while saving alert subscription.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePause = async () => {
    if (!savedSub) return;
    const updated: AlertSubscription = {
      ...savedSub,
      active: !savedSub.active,
      updatedAt: new Date().toISOString(),
    };
    setSavedSub(updated);
    saveLocalAlertSubscription(updated, user?.id);
    if (user?.id) {
      await syncRemoteAlertSubscription(user.id, updated);
    }
    setStatusMessage({
      type: 'info',
      text: updated.active
        ? language === 'hi'
          ? 'अलर्ट पुनः सक्रिय कर दिए गए हैं।'
          : 'Alert subscription resumed.'
        : language === 'hi'
        ? 'अलर्ट अस्थायी रूप से रोके गए हैं।'
        : 'Alert subscription paused.',
    });
  };

  const handleUnsubscribe = async () => {
    if (!savedSub) return;
    if (user?.id) {
      await deleteRemoteAlertSubscription(user.id, savedSub.phoneNumber);
    }
    clearLocalAlertSubscription(user?.id);
    setSavedSub(null);
    setTestDeepLink(null);
    setSyncNote(null);
    setStatusMessage({
      type: 'info',
      text:
        language === 'hi'
          ? 'मोबाइल अलर्ट सदस्यता हटा दी गई है।'
          : 'Alert subscription removed.',
    });
  };

  const handleSendTestAlert = async () => {
    setStatusMessage(null);
    setTestDeepLink(null);

    const normalized = normalizeIndianPhone(phoneInput || savedSub?.phoneNumber || '');
    if (!normalized) {
      setStatusMessage({
        type: 'error',
        text:
          language === 'hi'
            ? 'टेस्ट अलर्ट भेजने के लिए पहले 10 अंकों का मोबाइल नंबर लिखें।'
            : 'Enter a valid 10-digit mobile number first to test delivery.',
      });
      return;
    }

    setIsTesting(true);
    try {
      const res = await fetch('/api/ews/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alert: primaryAlert,
          channel,
          lang: language,
          recipients: [normalized],
          tehsils: primaryAlert.affectedTehsils,
          location,
        }),
      });
      const data = await res.json();

      if (data.dispatched) {
        setStatusMessage({
          type: 'success',
          text:
            language === 'hi'
              ? `${data.provider} के माध्यम से ${normalized} पर टेस्ट अलर्ट भेजा गया!`
              : `Live test alert sent to ${normalized} via ${data.provider}!`,
        });
      } else if (data.mode === 'unconfigured') {
        const fallbackUrl =
          data.whatsappDeepLink ||
          buildWhatsAppShareUrl(formattedAlertPreview, normalized);
        setTestDeepLink(fallbackUrl);
        setStatusMessage({
          type: 'info',
          text:
            language === 'hi'
              ? 'ऑटो-गेटवे सर्वर कुंजी सेट नहीं है — नीचे दिए बटन से सीधे WhatsApp में संदेश भेजें।'
              : 'Server auto-gateway is not configured — tap below to open & send directly in WhatsApp.',
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: data.error || 'Failed to dispatch test alert.',
        });
      }
    } catch {
      const fallbackUrl = buildWhatsAppShareUrl(formattedAlertPreview, normalized);
      setTestDeepLink(fallbackUrl);
      setStatusMessage({
        type: 'info',
        text:
          language === 'hi'
            ? 'ऑफ़लाइन/सीमित नेटवर्क — WhatsApp ऐप से सीधा संदेश खोलें।'
            : 'Network unavailable — open formatted alert directly in WhatsApp.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <section className="bg-surface-container-lowest rounded-3xl p-space-md sm:p-space-lg border border-surface-container-high shadow-sm flex flex-col gap-space-md">
      <div className="flex flex-wrap items-center justify-between gap-space-sm">
        <div className="flex items-center gap-space-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#25D366]/15 text-[#128C7E] dark:text-[#25D366] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[1.75rem]" aria-hidden="true">notifications_active</span>
          </div>
          <div className="flex flex-col">
            <h2 className="font-headline-md text-base sm:text-lg font-extrabold text-on-surface">
              {language === 'hi'
                ? 'WhatsApp व SMS मौसम अलर्ट सेवा'
                : 'WhatsApp & SMS Alert Subscription'}
            </h2>
            <p className="text-xs text-on-surface-variant">
              {language === 'hi'
                ? `${location.district || location.name} के लिए सीधे फ़ोन पर बारिश, छिड़काव व आपदा चेतावनी पाएं`
                : `Receive hyperlocal rain, spray-window, and emergency warnings for ${location.district || location.name}`}
            </p>
          </div>
        </div>

        {savedSub && (
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 ${
              savedSub.active
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                savedSub.active ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
              }`}
            />
            {savedSub.active
              ? language === 'hi'
                ? `सक्रिय (${savedSub.channel.toUpperCase()})`
                : `Active (${savedSub.channel.toUpperCase()})`
              : language === 'hi'
              ? 'रोका गया'
              : 'Paused'}
          </span>
        )}
      </div>

      <form onSubmit={handleSaveSubscription} className="flex flex-col gap-space-md">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-space-sm">
          {/* Mobile Number Input */}
          <div className="md:col-span-5 flex flex-col gap-1">
            <label className="text-xs font-bold text-on-surface-variant">
              {language === 'hi' ? 'मोबाइल नंबर (WhatsApp / SMS)' : 'Mobile Number (WhatsApp / SMS)'}
            </label>
            <div className="flex items-center bg-surface-container-low border border-surface-container-high rounded-2xl px-3 h-11 focus-within:ring-2 focus-within:ring-primary">
              <span className="text-xs font-bold text-on-surface-variant pr-2 border-r border-surface-container-high">
                +91
              </span>
              <input
                type="tel"
                inputMode="numeric"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="9876543210"
                maxLength={14}
                className="w-full bg-transparent px-2.5 text-sm font-semibold text-on-surface focus:outline-none"
              />
            </div>
          </div>

          {/* Channel Selector */}
          <div className="md:col-span-4 flex flex-col gap-1">
            <label className="text-xs font-bold text-on-surface-variant">
              {language === 'hi' ? 'संदेश का माध्यम' : 'Alert Channel'}
            </label>
            <div className="grid grid-cols-3 gap-1.5 h-11">
              {(
                [
                  { id: 'whatsapp', label: 'WhatsApp', icon: 'chat' },
                  { id: 'sms', label: 'SMS', icon: 'sms' },
                  { id: 'ivr', label: language === 'hi' ? 'कॉल' : 'Call', icon: 'call' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChannel(opt.id)}
                  className={`rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                    channel === opt.id
                      ? opt.id === 'whatsapp'
                        ? 'bg-[#25D366]/15 border-[#25D366] text-[#128C7E] dark:text-[#25D366]'
                        : 'bg-primary/15 border-primary text-primary'
                      : 'bg-surface-container-low border-surface-container-high text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">{opt.icon}</span>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Schedule Selector */}
          <div className="md:col-span-3 flex flex-col gap-1">
            <label className="text-xs font-bold text-on-surface-variant">
              {language === 'hi' ? 'दैनिक समय' : 'Daily Bulletin'}
            </label>
            <select
              value={dailyDigestTime}
              onChange={(e) =>
                setDailyDigestTime(e.target.value as AlertSubscription['dailyDigestTime'])
              }
              className="h-11 bg-surface-container-low border border-surface-container-high rounded-2xl px-3 text-xs font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="morning">
                {language === 'hi' ? 'सुबह 7:00 बजे + आपातकाल' : '7:00 AM + Severe'}
              </option>
              <option value="evening">
                {language === 'hi' ? 'शाम 6:00 बजे + आपातकाल' : '6:00 PM + Severe'}
              </option>
              <option value="instant-only">
                {language === 'hi' ? 'केवल तत्काल आपातकाल' : 'Instant Severe Only'}
              </option>
            </select>
          </div>
        </div>

        {/* Alert Topics */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-on-surface-variant">
            {language === 'hi' ? 'किन स्थितियों पर अलर्ट चाहिए:' : 'Alert triggers:'}
          </span>
          <div className="flex flex-wrap gap-2">
            {TOPIC_OPTIONS.map((topic) => {
              const selected = topics.includes(topic.id);
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => toggleTopic(topic.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
                    selected
                      ? 'bg-primary text-on-primary border-primary shadow-xs'
                      : 'bg-surface-container-low text-on-surface-variant border-surface-container-high hover:bg-surface-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-[0.95rem]" aria-hidden="true">
                    {selected ? 'check_circle' : topic.icon}
                  </span>
                  <span>{language === 'hi' ? topic.labelHi : topic.labelEn}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={isSaving}
            className="h-11 px-5 rounded-2xl bg-primary text-on-primary font-bold text-xs flex items-center gap-1.5 hover:bg-primary-container transition-all active:scale-95 disabled:opacity-60 cursor-pointer shadow-sm"
          >
            <span className="material-symbols-outlined text-[1.1rem]" aria-hidden="true">
              {isSaving ? 'sync' : savedSub ? 'save' : 'add_alert'}
            </span>
            <span>
              {isSaving
                ? language === 'hi'
                  ? 'सहेज रहे हैं...'
                  : 'Saving...'
                : savedSub
                ? language === 'hi'
                  ? 'अलर्ट सेटिंग अपडेट करें'
                  : 'Update Alert Preferences'
                : language === 'hi'
                ? 'मुफ़्त अलर्ट चालू करें'
                : 'Enable Free Alerts'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleSendTestAlert}
            disabled={isTesting}
            className="h-11 px-4 rounded-2xl bg-[#25D366] text-white font-bold text-xs flex items-center gap-1.5 hover:bg-[#1EBE5D] transition-all active:scale-95 disabled:opacity-60 cursor-pointer shadow-sm"
          >
            <span className="material-symbols-outlined text-[1.1rem]" aria-hidden="true">
              {isTesting ? 'sync' : 'send'}
            </span>
            <span>
              {isTesting
                ? language === 'hi'
                  ? 'भेज रहे हैं...'
                  : 'Sending...'
                : language === 'hi'
                ? 'अभी टेस्ट अलर्ट भेजें'
                : 'Send Test Alert'}
            </span>
          </button>

          {savedSub && (
            <>
              <button
                type="button"
                onClick={handleTogglePause}
                className="h-11 px-3.5 rounded-2xl bg-surface-container-low border border-surface-container-high text-on-surface font-bold text-xs flex items-center gap-1 hover:bg-surface-container transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">
                  {savedSub.active ? 'pause_circle' : 'play_circle'}
                </span>
                <span>
                  {savedSub.active
                    ? language === 'hi'
                      ? 'रोकें'
                      : 'Pause'
                    : language === 'hi'
                    ? 'चालू करें'
                    : 'Resume'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleUnsubscribe}
                className="h-11 px-3.5 rounded-2xl text-red-600 dark:text-red-400 hover:bg-red-500/10 font-bold text-xs flex items-center gap-1 transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">unsubscribe</span>
                <span>{language === 'hi' ? 'हटाएं' : 'Remove'}</span>
              </button>
            </>
          )}
        </div>
      </form>

      {statusMessage && (
        <div
          className={`p-3 rounded-2xl border text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : statusMessage.type === 'error'
              ? 'bg-red-500/10 border-red-500/30 text-red-800 dark:text-red-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
          }`}
        >
          <span>{statusMessage.text}</span>
          {testDeepLink && (
            <a
              href={testDeepLink}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-[#25D366] text-white font-bold text-xs inline-flex items-center gap-1 hover:bg-[#1EBE5D] transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">open_in_new</span>
              <span>
                {language === 'hi' ? 'WhatsApp में खोलें' : 'Open in WhatsApp'}
              </span>
            </a>
          )}
        </div>
      )}

      {syncNote && (
        <div className="text-[11px] text-on-surface-variant flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[0.95rem] text-primary" aria-hidden="true">
            cloud_done
          </span>
          <span>{syncNote}</span>
        </div>
      )}
    </section>
  );
}
