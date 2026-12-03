import { describe, expect, it } from 'vitest';
import { calculateGenotypeOutcomes } from '@/lib/genotype';

const genotypes = ['AA', 'AS', 'SS', 'AC', 'SC', 'CC'] as const;

describe('genotype outcome calculator', () => {
  it('calculates every unique genotype pairing deterministically', () => {
    for (let first = 0; first < genotypes.length; first += 1) {
      for (let second = first; second < genotypes.length; second += 1) {
        const result = calculateGenotypeOutcomes(genotypes[first], genotypes[second]);
        const total = result.results.reduce((sum, outcome) => sum + outcome.probability, 0);

        expect(result.results.length).toBeGreaterThan(0);
        expect(total).toBe(100);
        expect(result.results.every((outcome) => outcome.probability >= 0 && outcome.probability <= 100)).toBe(true);
        expect(result.message).toContain('laboratory');
        expect(result.message).not.toContain('Compatible');
      }
    }
  });

  it('is symmetric for each pair', () => {
    for (const first of genotypes) {
      for (const second of genotypes) {
        expect(calculateGenotypeOutcomes(first, second).results).toEqual(
          calculateGenotypeOutcomes(second, first).results,
        );
      }
    }
  });
});
