import { describe, expect, it } from 'vitest';
import { escapeHtml } from '@/lib/escapeHtml';
import { generateAgrometBulletinHtml } from '@/lib/agrometBulletinGenerator';
import { generateAdvisoryCardPrintHtml, ShareableAdvisoryData } from '@/lib/advisoryCardGenerator';
import { getFallbackWeatherData } from '@/lib/weatherService';

describe('escapeHtml', () => {
  it('escapes HTML special characters and handles nullish values', () => {
    expect(escapeHtml(`<script>alert("x")</script> & 'y'`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;'
    );
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(42)).toBe('42');
  });
});

describe('printable HTML XSS protection', () => {
  it('escapes untrusted location and weather strings in agromet bulletin HTML', () => {
    const weather = getFallbackWeatherData();
    const xssPayload = '<img src=x onerror=alert(1)>';
    const html = generateAgrometBulletinHtml(
      {
        name: xssPayload,
        nameHi: xssPayload,
        district: `Indore ${xssPayload}`,
        state: `MP ${xssPayload}`,
        lat: 22.7196,
        lng: 75.8577,
        elevation: 553,
      },
      {
        ...weather,
        airQuality: {
          ...weather.airQuality,
          healthAdvisoryEn: `<script>evil()</script>`,
        },
        daily: [
          {
            ...weather.daily[0],
            conditionEn: `<b>bad</b>`,
          },
        ],
      },
      'en'
    );

    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).not.toContain('<script>evil()</script>');
    expect(html).not.toContain('<b>bad</b>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;script&gt;evil()&lt;/script&gt;');
    expect(html).toContain('&lt;b&gt;bad&lt;/b&gt;');
  });

  it('escapes user-entered FPO/village name and alert text in advisory card HTML', () => {
    const data: ShareableAdvisoryData = {
      fpoOrVillageName: '<svg onload=alert(1)>',
      districtEn: 'Indore & "Malwa"',
      districtHi: 'इंदौर',
      stateEn: 'MP',
      issuedDateStr: '30 Dec 2026',
      cropEn: 'Wheat',
      cropHi: 'गेहूं',
      soilEn: 'Black',
      soilHi: 'काली',
      tempNowC: 28,
      humidityPct: 55,
      windKmh: 10,
      sprayStatus: 'go',
      sprayVerdictEn: 'Safe',
      sprayVerdictHi: 'सुरक्षित',
      sprayWindowEn: '06:00-09:00',
      sprayWindowHi: 'सुबह 6-9',
      sprayReasonEn: 'Calm wind',
      sprayReasonHi: 'शांत हवा',
      peak5DayRainProb: 20,
      total5DayRainMm: 2,
      fiveDayRain: [
        {
          dayLabelEn: 'Today',
          dayLabelHi: 'आज',
          shortDate: '30 Dec',
          rainProb: 20,
          rainMm: 2,
          tempMin: 16,
          tempMax: 28,
          riskLevel: 'low',
        },
      ],
      irrigationAdviceEn: 'Light irrigation',
      irrigationAdviceHi: 'हल्की सिंचाई',
      activeAlertNoteEn: '<script>xss()</script>',
      activeAlertNoteHi: '<script>xss()</script>',
    };

    const html = generateAdvisoryCardPrintHtml(data, 'bilingual');
    expect(html).not.toContain('<svg onload=alert(1)>');
    expect(html).not.toContain('<script>xss()</script>');
    expect(html).toContain('&lt;svg onload=alert(1)&gt;');
    expect(html).toContain('Indore &amp; &quot;Malwa&quot;');
    expect(html).toContain('&lt;script&gt;xss()&lt;/script&gt;');
  });
});
