'use client';

import { useState } from 'react';
import Link from 'next/link';

const GENOTYPES = ['AA', 'AS', 'SS', 'AC', 'SC', 'CC'] as const;
type Genotype = typeof GENOTYPES[number];

interface OffspringResult {
  genotype: string;
  probability: number;
}

function calculateCompatibility(g1: Genotype, g2: Genotype): {
  results: OffspringResult[];
  isHighRisk: boolean;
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

  // Normalize order (e.g., SA -> AS, CA -> AC, CS -> SC)
  const normalized = combos.map(c => {
    if (c === 'SA') return 'AS';
    if (c === 'CA') return 'AC';
    if (c === 'CS') return 'SC';
    return c;
  });

  const counts: Record<string, number> = {};
  normalized.forEach(c => {
    counts[c] = (counts[c] || 0) + 1;
  });

  const results: OffspringResult[] = Object.entries(counts).map(([geno, count]) => ({
    genotype: geno,
    probability: (count / 4) * 100,
  })).sort((a, b) => b.probability - a.probability);

  const hasSickleCellRisk = results.some(r => r.genotype === 'SS' || r.genotype === 'SC');
  
  let message = 'Low Risk: No chance of having a child with Sickle Cell Disease (SS or SC).';
  if (hasSickleCellRisk) {
    message = 'High Risk: There is a chance of having a child with Sickle Cell Disease (SS or SC). Please consult a genetic counselor or healthcare provider for professional guidance.';
  }

  return {
    results,
    isHighRisk: hasSickleCellRisk,
    message,
  };
}

export default function GenotypeCalculatorPage() {
  const [partner1, setPartner1] = useState<Genotype>('AA');
  const [partner2, setPartner2] = useState<Genotype>('AA');

  const { results, isHighRisk, message } = calculateCompatibility(partner1, partner2);

  return (
    <div style={{ maxWidth: '600px', margin: '0 auto', paddingBottom: 'var(--spacing-collection-very-large-spacing)' }}>
      <div style={{ marginBottom: 'var(--spacing-collection-large-spacing)' }}>
        <Link 
          href="/dashboard" 
          style={{ color: 'var(--color-roles-on-surface-variant)', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          aria-label="Back to dashboard"
        >
          &larr; Back to Dashboard
        </Link>
      </div>

      <h1 className="text-headline" style={{ color: 'var(--color-roles-primary)', marginBottom: 'var(--spacing-collection-small-spacing)' }}>
        Genotype Compatibility
      </h1>
      <p className="text-body" style={{ color: 'var(--color-roles-on-surface-variant)', marginBottom: 'var(--spacing-collection-large-spacing)' }}>
        Check the possible genotypes of offspring based on two partners&apos; genotypes. 
        <br/><small><em>Note: This is an educational tool and does not replace professional medical advice.</em></small>
      </p>

      <div className="sc-card" style={{ marginBottom: 'var(--spacing-collection-large-spacing)', padding: 'var(--spacing-collection-large-spacing)' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--spacing-collection-large-spacing)' }}>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-collection-small-spacing)' }}>
            <label htmlFor="partner1-select" style={{ fontWeight: 500, color: 'var(--color-roles-on-surface)' }}>
              Your Genotype
            </label>
            <select
              id="partner1-select"
              value={partner1}
              onChange={(e) => setPartner1(e.target.value as Genotype)}
              className="sc-input"
              aria-label="Select your genotype"
            >
              {GENOTYPES.map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-collection-small-spacing)' }}>
            <label htmlFor="partner2-select" style={{ fontWeight: 500, color: 'var(--color-roles-on-surface)' }}>
              Partner&apos;s Genotype
            </label>
            <select
              id="partner2-select"
              value={partner2}
              onChange={(e) => setPartner2(e.target.value as Genotype)}
              className="sc-input"
              aria-label="Select partner's genotype"
            >
              {GENOTYPES.map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

        </div>
      </div>

      <div className="sc-card" style={{ padding: 'var(--spacing-collection-large-spacing)' }}>
        <h2 className="sc-card-title" style={{ marginBottom: 'var(--spacing-collection-medium-spacing)' }}>Results</h2>
        
        <div 
          style={{ 
            padding: 'var(--spacing-collection-medium-spacing)', 
            borderRadius: 'var(--spacing-collection-small-spacing)',
            backgroundColor: isHighRisk ? 'var(--color-roles-error-container)' : 'var(--color-roles-secondary-container)',
            color: isHighRisk ? 'var(--color-roles-on-error-container)' : 'var(--color-roles-on-secondary-container)',
            marginBottom: 'var(--spacing-collection-large-spacing)',
            borderLeft: `4px solid ${isHighRisk ? 'var(--color-roles-error)' : 'var(--color-roles-secondary)'}`
          }}
          role="status"
          aria-live="polite"
        >
          <strong>{isHighRisk ? '⚠️ High Risk' : '✓ Compatible'}</strong>
          <p style={{ margin: '4px 0 0 0', opacity: 0.9 }}>{message}</p>
        </div>

        <h3 style={{ fontSize: 'var(--typography-label-large-fontsize)', color: 'var(--color-roles-on-surface)', marginBottom: 'var(--spacing-collection-small-spacing)' }}>
          Offspring Probabilities
        </h3>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-collection-small-spacing)' }}>
          {results.map(r => (
            <div 
              key={r.genotype} 
              style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center',
                padding: 'var(--spacing-collection-small-spacing) var(--spacing-collection-medium-spacing)',
                backgroundColor: 'var(--color-roles-surface-container-highest)',
                borderRadius: 'var(--spacing-collection-small-spacing)'
              }}
            >
              <span style={{ fontWeight: 600, color: 'var(--color-roles-on-surface)' }}>{r.genotype}</span>
              <span style={{ color: 'var(--color-roles-on-surface-variant)' }}>{r.probability}%</span>
            </div>
          ))}
        </div>

      </div>

    </div>
  );
}
