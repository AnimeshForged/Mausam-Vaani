import { GovernmentAlert, LocationInfo } from '@/types';

export function escapeXml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildCap12Xml(
  alertObj: GovernmentAlert,
  location?: Partial<LocationInfo>,
  selectedTehsils?: string[]
): string {
  const tehsils =
    selectedTehsils && selectedTehsils.length > 0
      ? selectedTehsils
      : alertObj.affectedTehsils;

  const urgency =
    alertObj.severity === 'red'
      ? 'Immediate'
      : alertObj.severity === 'orange'
      ? 'Expected'
      : 'Future';

  const severity =
    alertObj.severity === 'red'
      ? 'Extreme'
      : alertObj.severity === 'orange'
      ? 'Severe'
      : alertObj.severity === 'yellow'
      ? 'Moderate'
      : 'Minor';

  const certainty = alertObj.isLiveCap ? 'Observed' : 'Likely';
  const areaDesc = tehsils.join(', ') || location?.district || location?.name || 'India';
  const sentIso = alertObj.issuedAt || new Date().toISOString();
  const expiresIso =
    alertObj.expiresAtIso || new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
  const identifier = alertObj.capIdentifier
    ? `IN-${alertObj.capIdentifier}`
    : `${alertObj.id}-${Date.now()}`;

  const polygonOrCircle =
    typeof location?.lat === 'number' && typeof location?.lng === 'number'
      ? `\n      <circle>${location.lat.toFixed(4)},${location.lng.toFixed(4)} 25.0</circle>`
      : '';

  const instructionEn = alertObj.farmerDirectives
    .map((d) => `${d.step}. ${d.titleEn}: ${d.descriptionEn}`)
    .join(' ');
  const instructionHi = alertObj.farmerDirectives
    .map((d) => `${d.step}. ${d.titleHi}: ${d.descriptionHi}`)
    .join(' ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
  <cap:identifier>${escapeXml(identifier)}</cap:identifier>
  <cap:sender>${escapeXml(alertObj.source)}</cap:sender>
  <cap:sent>${escapeXml(sentIso)}</cap:sent>
  <cap:status>Actual</cap:status>
  <cap:msgType>Alert</cap:msgType>
  <cap:scope>Public</cap:scope>
  <cap:info>
    <cap:language>en-IN</cap:language>
    <cap:category>Met</cap:category>
    <cap:event>${escapeXml(alertObj.disasterType || alertObj.titleEn)}</cap:event>
    <cap:urgency>${urgency}</cap:urgency>
    <cap:severity>${severity}</cap:severity>
    <cap:certainty>${certainty}</cap:certainty>
    <cap:effective>${escapeXml(sentIso)}</cap:effective>
    <cap:expires>${escapeXml(expiresIso)}</cap:expires>
    <cap:headline>${escapeXml(alertObj.titleEn)}</cap:headline>
    <cap:description>${escapeXml(alertObj.englishSummary)}</cap:description>
    <cap:instruction>${escapeXml(instructionEn)}</cap:instruction>
    <cap:area>
      <cap:areaDesc>${escapeXml(areaDesc)}</cap:areaDesc>${polygonOrCircle}
    </cap:area>
  </cap:info>
  <cap:info>
    <cap:language>hi-IN</cap:language>
    <cap:category>Met</cap:category>
    <cap:event>${escapeXml(alertObj.disasterType || alertObj.titleHi)}</cap:event>
    <cap:urgency>${urgency}</cap:urgency>
    <cap:severity>${severity}</cap:severity>
    <cap:certainty>${certainty}</cap:certainty>
    <cap:effective>${escapeXml(sentIso)}</cap:effective>
    <cap:expires>${escapeXml(expiresIso)}</cap:expires>
    <cap:headline>${escapeXml(alertObj.titleHi)}</cap:headline>
    <cap:description>${escapeXml(alertObj.hindiSummary)}</cap:description>
    <cap:instruction>${escapeXml(instructionHi)}</cap:instruction>
    <cap:area>
      <cap:areaDesc>${escapeXml(areaDesc)}</cap:areaDesc>${polygonOrCircle}
    </cap:area>
  </cap:info>
</cap:alert>`;
}
