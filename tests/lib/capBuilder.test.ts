import { describe, expect, it } from 'vitest';
import { buildCap12Xml } from '@/lib/capBuilder';
import { GovernmentAlert } from '@/types';

const sampleAlert: GovernmentAlert = {
  id: 'ALERT-1',
  capIdentifier: 'CAP-99',
  severity: 'red',
  severityLabelEn: 'Red Alert',
  severityLabelHi: 'लाल चेतावनी',
  source: 'IMD & NDMA <Test>',
  isLiveCap: true,
  disasterType: 'Thunderstorm & Hail',
  titleEn: 'Severe Storm "Alpha"',
  titleHi: 'गंभीर तूफान',
  englishSummary: 'Winds > 60 km/h & heavy rain.',
  hindiSummary: 'तेज हवा और भारी बारिश।',
  affectedTehsils: ['Hatod', 'Sanwer'],
  validFrom: '10:00 IST',
  validTo: '14:00 IST',
  expiresInText: 'Expires in 4h',
  issuedAt: '2026-04-10T04:30:00.000Z',
  expiresAtIso: '2026-04-10T08:30:00.000Z',
  radarTracked: true,
  audioScriptHi: 'सावधान',
  audioScriptEn: 'Caution',
  farmerDirectives: [
    {
      step: 1,
      titleEn: 'Move indoors',
      titleHi: 'अंदर रहें',
      descriptionEn: 'Avoid trees & poles.',
      descriptionHi: 'पेड़ से दूर रहें।',
      icon: 'shelves',
      urgency: 'immediate',
      audioSnippetHi: 'अंदर जाएं',
      audioSnippetEn: 'Go indoors',
    },
  ],
};

describe('capBuilder', () => {
  it('builds valid bilingual CAP 1.2 XML with escaped characters and circle geometry', () => {
    const xml = buildCap12Xml(
      sampleAlert,
      { district: 'Indore', lat: 22.7196, lng: 75.8577 },
      ['Depalpur']
    );

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2"');
    expect(xml).toContain('<cap:identifier>IN-CAP-99</cap:identifier>');
    expect(xml).toContain('<cap:sender>IMD &amp; NDMA &lt;Test&gt;</cap:sender>');
    expect(xml).toContain('<cap:headline>Severe Storm &quot;Alpha&quot;</cap:headline>');
    expect(xml).toContain('<cap:urgency>Immediate</cap:urgency>');
    expect(xml).toContain('<cap:severity>Extreme</cap:severity>');
    expect(xml).toContain('<cap:certainty>Observed</cap:certainty>');
    expect(xml).toContain('<cap:language>en-IN</cap:language>');
    expect(xml).toContain('<cap:language>hi-IN</cap:language>');
    expect(xml).toContain('<cap:areaDesc>Depalpur</cap:areaDesc>');
    expect(xml).toContain('<circle>22.7196,75.8577 25.0</circle>');
  });

  it('maps orange and yellow severities and omits circle when coordinates missing', () => {
    const orangeXml = buildCap12Xml({ ...sampleAlert, severity: 'orange', isLiveCap: false });
    expect(orangeXml).toContain('<cap:urgency>Expected</cap:urgency>');
    expect(orangeXml).toContain('<cap:severity>Severe</cap:severity>');
    expect(orangeXml).toContain('<cap:certainty>Likely</cap:certainty>');
    expect(orangeXml).toContain('<cap:areaDesc>Hatod, Sanwer</cap:areaDesc>');
    expect(orangeXml).not.toContain('<circle>');

    const yellowXml = buildCap12Xml({ ...sampleAlert, severity: 'yellow' });
    expect(yellowXml).toContain('<cap:urgency>Future</cap:urgency>');
    expect(yellowXml).toContain('<cap:severity>Moderate</cap:severity>');
  });
});
