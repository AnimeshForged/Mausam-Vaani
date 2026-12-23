import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppAlertMessage,
  buildWhatsAppShareUrl,
  normalizeIndianPhone,
} from '@/lib/alertSubscriptionService';
import { GovernmentAlert } from '@/types';

const sampleAlert: GovernmentAlert = {
  id: 'ALT-1',
  capIdentifier: 'CAP-1',
  severity: 'orange',
  severityLabelEn: 'Orange Alert',
  severityLabelHi: 'नारंगी चेतावनी',
  source: 'IMD',
  isLiveCap: true,
  disasterType: 'Heavy Rain',
  titleEn: 'Heavy Rainfall Warning',
  titleHi: 'भारी बारिश की चेतावनी',
  englishSummary: 'Expect 60-80 mm rain over the next 24 hours.',
  hindiSummary: 'अगले 24 घंटों में 60-80 मिमी बारिश की संभावना।',
  affectedTehsils: ['Indore'],
  validFrom: '09:00 IST',
  validTo: '21:00 IST',
  expiresInText: '12h',
  issuedAt: '2026-04-10T03:30:00.000Z',
  expiresAtIso: '2026-04-10T15:30:00.000Z',
  radarTracked: true,
  audioScriptHi: 'सावधान',
  audioScriptEn: 'Caution',
  farmerDirectives: [
    {
      step: 1,
      titleEn: 'Pause spraying',
      titleHi: 'छिड़काव रोकें',
      descriptionEn: 'Hold pesticide application until skies clear.',
      descriptionHi: 'मौसम साफ होने तक कीटनाशक न छिड़कें।',
      icon: 'shelves',
      urgency: 'immediate',
      audioSnippetHi: 'छिड़काव रोकें',
      audioSnippetEn: 'Pause spraying',
    },
  ],
};

describe('alertSubscriptionService', () => {
  describe('normalizeIndianPhone', () => {
    it('normalizes 10-digit Indian mobile numbers with or without formatting', () => {
      expect(normalizeIndianPhone('9876543210')).toBe('+919876543210');
      expect(normalizeIndianPhone(' 98765-43210 ')).toBe('+919876543210');
      expect(normalizeIndianPhone('(98765) 43210')).toBe('+919876543210');
    });

    it('normalizes 91-prefixed Indian numbers and preserves valid E.164 numbers', () => {
      expect(normalizeIndianPhone('919876543210')).toBe('+919876543210');
      expect(normalizeIndianPhone('+91 98765 43210')).toBe('+919876543210');
      expect(normalizeIndianPhone('+14155550199')).toBe('+14155550199');
    });

    it('rejects empty, malformed, and invalid-prefix phone numbers', () => {
      expect(normalizeIndianPhone('')).toBeNull();
      expect(normalizeIndianPhone('   ')).toBeNull();
      expect(normalizeIndianPhone('5876543210')).toBeNull();
      expect(normalizeIndianPhone('98765')).toBeNull();
      expect(normalizeIndianPhone('9198765432101')).toBeNull();
      expect(normalizeIndianPhone('+012345678')).toBeNull();
      expect(normalizeIndianPhone('abcdefghij')).toBeNull();
    });
  });

  describe('buildWhatsAppAlertMessage', () => {
    it('builds a Hindi alert message with the district and first farmer directive', () => {
      const msg = buildWhatsAppAlertMessage(sampleAlert, 'hi', { district: 'Indore' });
      expect(msg).toContain('मौसम वाणी अलर्ट (Indore)');
      expect(msg).toContain('*भारी बारिश की चेतावनी*');
      expect(msg).toContain('वैधता: 21:00 IST');
      expect(msg).toContain(sampleAlert.hindiSummary);
      expect(msg).toContain('*किसान कदम:* छिड़काव रोकें — मौसम साफ होने तक कीटनाशक न छिड़कें।');
    });

    it('builds an English alert message and falls back when location or directives are missing', () => {
      const alertWithoutDirectives = { ...sampleAlert, farmerDirectives: [] };
      const msg = buildWhatsAppAlertMessage(alertWithoutDirectives, 'en', {});
      expect(msg).toContain('Mausam Vaani Alert (Your Region)');
      expect(msg).toContain('*Heavy Rainfall Warning*');
      expect(msg).toContain('Valid: 21:00 IST');
      expect(msg).toContain(sampleAlert.englishSummary);
      expect(msg).not.toContain('Farmer Action:');

      const hiFallback = buildWhatsAppAlertMessage(alertWithoutDirectives, 'hi', {});
      expect(hiFallback).toContain('मौसम वाणी अलर्ट (आपके क्षेत्र)');
      expect(hiFallback).not.toContain('किसान कदम:');
    });
  });

  describe('buildWhatsAppShareUrl', () => {
    it('uses wa.me with stripped digits when a phone number is provided', () => {
      const url = buildWhatsAppShareUrl('Alert: rain today!', '+91 98765-43210');
      expect(url).toBe('https://wa.me/919876543210?text=Alert%3A%20rain%20today!');
    });

    it('falls back to the generic WhatsApp share link without usable digits', () => {
      expect(buildWhatsAppShareUrl('Hello किसान')).toBe(
        `https://api.whatsapp.com/send?text=${encodeURIComponent('Hello किसान')}`
      );
      expect(buildWhatsAppShareUrl('Test', '---')).toBe(
        'https://api.whatsapp.com/send?text=Test'
      );
      expect(buildWhatsAppShareUrl('Test', null)).toBe(
        'https://api.whatsapp.com/send?text=Test'
      );
    });
  });
});
