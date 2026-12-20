import { describe, expect, it } from 'vitest';
import {
  calculateConsensusScore,
  calculateDailyGdd,
} from '@/lib/climateAnalyticsService';

describe('climateAnalyticsService', () => {
  describe('calculateDailyGdd', () => {
    it('computes growing degree days above default 10°C base', () => {
      expect(calculateDailyGdd(32, 20)).toBe(16);
      expect(calculateDailyGdd(30, 18, 8)).toBe(16);
    });

    it('clamps negative GDD to zero', () => {
      expect(calculateDailyGdd(10, 4, 10)).toBe(0);
      expect(calculateDailyGdd(12, 8, 15)).toBe(0);
    });
  });

  describe('calculateConsensusScore', () => {
    it('returns null for missing or non-finite temperatures', () => {
      expect(calculateConsensusScore(null, 30)).toBeNull();
      expect(calculateConsensusScore(28, undefined)).toBeNull();
      expect(calculateConsensusScore(Number.NaN, 28)).toBeNull();
    });

    it('returns highest clamped score when models agree', () => {
      expect(calculateConsensusScore(30, 30, 20, 25)).toBe(99.4);
    });

    it('penalizes temperature divergence and precipitation disagreement', () => {
      const tempGap = calculateConsensusScore(30, 32, 20, 20);
      expect(tempGap).toBe(91.5);

      const withPrecipGap = calculateConsensusScore(30, 32, 10, 60);
      expect(withPrecipGap).toBe(86.5);
    });

    it('floors consensus score at 85 even with extreme divergence', () => {
      expect(calculateConsensusScore(20, 35, 0, 90)).toBe(85);
    });
  });
});
