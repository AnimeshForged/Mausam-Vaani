import { describe, expect, it } from 'vitest';
import {
  calculateHeatStressAndLivestockIndices,
  generateLivestockHeatAlert,
  generateSevereThunderstormAlert,
  getAlertsForLocation,
} from '@/lib/alertService';

describe('alertService', () => {
  describe('calculateHeatStressAndLivestockIndices', () => {
    it('reports Comfort and Low Risk in mild weather', () => {
      const result = calculateHeatStressAndLivestockIndices(20, 45);
      expect(result.livestockStatus).toBe('Comfort');
      expect(result.laborStatus).toBe('Low Risk');
      expect(result.thi).toBeLessThan(72);
    });

    it('escalates livestock THI and labor WBGT in hot humid conditions', () => {
      const severe = calculateHeatStressAndLivestockIndices(38, 70);
      expect(severe.livestockStatus).toBe('Severe Stress');
      expect(severe.laborStatus).toBe('Extreme Hazard');
      expect(severe.thi).toBeGreaterThanOrEqual(89);
      expect(severe.wbgt).toBeGreaterThanOrEqual(31.5);
    });

    it('classifies intermediate stress levels accurately', () => {
      const mild = calculateHeatStressAndLivestockIndices(26, 50);
      expect(mild.livestockStatus).toBe('Mild Stress');

      const moderate = calculateHeatStressAndLivestockIndices(29, 58);
      expect(moderate.livestockStatus).toBe('Moderate Stress');
      expect(moderate.laborStatus).toBe('High Risk');
    });
  });

  describe('alert generators', () => {
    it('populates regional tehsils for known districts', () => {
      const indore = generateLivestockHeatAlert('Indore', 'Madhya Pradesh', 35, 65);
      expect(indore.affectedTehsils.some((t) => t.includes('Hatod'))).toBe(true);
      expect(indore.id).toContain('-HEAT-IND');

      const lucknow = generateSevereThunderstormAlert('Lucknow', 'Uttar Pradesh', 55);
      expect(lucknow.severity).toBe('red');
      expect(lucknow.affectedTehsils.some((t) => t.includes('Mohanlalganj'))).toBe(true);
      expect(lucknow.farmerDirectives.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe('getAlertsForLocation', () => {
    it('prepends red thunderstorm alert for convective weather codes', () => {
      const alerts = getAlertsForLocation(
        { district: 'Pune', state: 'Maharashtra' },
        { temperature: 29, relativeHumidity: 75, windSpeed: 40, weatherCode: 95, precipitation: 0 }
      );
      expect(alerts[0].severity).toBe('red');
      expect(alerts[0].id).toContain('-THUN-');
    });

    it('adds high wind squall alert when winds >= 32 km/h without storm code', () => {
      const alerts = getAlertsForLocation(
        { district: 'Jaipur', state: 'Rajasthan' },
        { temperature: 32, relativeHumidity: 40, windSpeed: 38, weatherCode: 2, precipitation: 0 }
      );
      expect(alerts[0].id).toContain('-WIND-');
      expect(alerts[0].severity).toBe('orange');
    });

    it('adds washout advisory when rain is active', () => {
      const alerts = getAlertsForLocation('Bhopal', {
        temperature: 27,
        relativeHumidity: 80,
        windSpeed: 18,
        weatherCode: 63,
        precipitation: 4.5,
      });
      expect(alerts.some((a) => a.id.includes('-WASH-'))).toBe(true);
    });

    it('adds green optimal agromet window when conditions are calm and dry', () => {
      const alerts = getAlertsForLocation('Nagpur', {
        temperature: 28,
        relativeHumidity: 50,
        windSpeed: 10,
        weatherCode: 1,
        precipitation: 0,
      });
      expect(alerts.some((a) => a.severity === 'green' && a.id.includes('-GKMS-'))).toBe(true);
    });
  });
});
