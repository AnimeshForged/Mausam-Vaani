import { describe, expect, it } from 'vitest';
import {
  compareWhatIfSwitch,
  getCropProfile,
  getMethodProfile,
  simulateTodayIrrigation,
  toAcres,
} from '@/lib/whatIfCalculatorService';

describe('whatIfCalculatorService', () => {
  describe('helpers', () => {
    it('converts bigha to acres and enforces minimum floor', () => {
      expect(toAcres(10, 'acres')).toBe(10);
      expect(toAcres(10, 'bigha')).toBeCloseTo(6.2, 2);
      expect(toAcres(0, 'acres')).toBe(0.25);
    });

    it('falls back to default crop and method profiles for unknown IDs', () => {
      expect(getCropProfile('nonexistent').id).toBe('rice');
      expect(getMethodProfile('flood').applicationEfficiency).toBe(0.48);
    });
  });

  describe('simulateTodayIrrigation', () => {
    it('handles zero irrigation depth cleanly', () => {
      const result = simulateTodayIrrigation({
        cropId: 'wheat',
        methodId: 'drip',
        irrigationDepthMm: 0,
        areaAcres: 2,
        waterSource: 'tubewell',
        soilType: 'black',
      });
      expect(result.grossWaterLiters).toBe(0);
      expect(result.pumpingCostInr).toBe(0);
      expect(result.recommendationEn).toContain('0 mm applied');
    });

    it('warns about fertilizer leaching on excessive dose in sandy soil', () => {
      const result = simulateTodayIrrigation({
        cropId: 'maize',
        methodId: 'flood',
        irrigationDepthMm: 60,
        areaAcres: 1,
        waterSource: 'tubewell',
        soilType: 'sandy',
      });
      expect(result.leachingLossMm).toBeGreaterThanOrEqual(12);
      expect(result.recommendationEn).toContain('Over-irrigation alert');
    });
  });

  describe('compareWhatIfSwitch', () => {
    it('shows water and pumping savings when switching from flood to drip', () => {
      const comparison = compareWhatIfSwitch({
        fromCropId: 'wheat',
        toCropId: 'wheat',
        fromMethodId: 'flood',
        toMethodId: 'drip',
        areaAcres: 2,
        waterSource: 'tubewell',
        effectiveSeasonRainMm: 100,
      });

      expect(comparison.waterSavedMm).toBeGreaterThan(0);
      expect(comparison.waterSavedLakhLiters).toBeGreaterThan(0);
      expect(comparison.waterSavedPct).toBeGreaterThan(40);
      expect(comparison.pumpingCostSavedInr).toBeGreaterThan(0);
      expect(comparison.yieldDeltaQ).toBeGreaterThan(0);
    });

    it('shows large water reduction when switching from paddy to chickpea', () => {
      const comparison = compareWhatIfSwitch({
        fromCropId: 'rice',
        toCropId: 'chickpea',
        fromMethodId: 'flood',
        toMethodId: 'sprinkler',
        areaAcres: 3,
        waterSource: 'tubewell',
      });

      expect(comparison.waterSavedLakhLiters).toBeGreaterThan(100);
      expect(comparison.summaryEn).toContain('saves');
      expect(comparison.summaryHi).toContain('पानी की बचत');
    });
  });
});
