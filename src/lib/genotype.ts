export const GENOTYPES = ['AA', 'AS', 'SS', 'AC', 'SC', 'CC'] as const;
export type Genotype = typeof GENOTYPES[number];

export interface OffspringResult {
  genotype: string;
  probability: number;
}

export function calculateGenotypeOutcomes(g1: Genotype, g2: Genotype): {
  results: OffspringResult[];
  message: string;
} {
  const alleles1 = g1.split('');
  const alleles2 = g2.split('');
  const combos = [
    `${alleles1[0]}${alleles2[0]}`,
    `${alleles1[0]}${alleles2[1]}`,
    `${alleles1[1]}${alleles2[0]}`,
    `${alleles1[1]}${alleles2[1]}`,
  ];

  const normalized = combos.map((combo) => {
    if (combo === 'SA') return 'AS';
    if (combo === 'CA') return 'AC';
    if (combo === 'CS') return 'SC';
    return combo;
  });

  const counts: Record<string, number> = {};
  normalized.forEach((genotype) => {
    counts[genotype] = (counts[genotype] || 0) + 1;
  });

  const results = Object.entries(counts)
    .map(([genotype, count]) => ({ genotype, probability: (count / 4) * 100 }))
    .sort((first, second) => second.probability - first.probability || first.genotype.localeCompare(second.genotype));

  return {
    results,
    message: 'These are possible genotype outcomes, not a compatibility or relationship approval result. Confirm genotype results with a laboratory and discuss family-planning questions with a qualified genetic counsellor or clinician.',
  };
}
