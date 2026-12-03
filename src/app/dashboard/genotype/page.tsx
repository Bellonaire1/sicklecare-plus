'use client';

import { useState } from 'react';
import Link from 'next/link';
import { calculateGenotypeOutcomes, GENOTYPES, Genotype } from '@/lib/genotype';

export default function GenotypeCalculatorPage() {
  const [partner1, setPartner1] = useState<Genotype>('AA');
  const [partner2, setPartner2] = useState<Genotype>('AA');

  const { results, message } = calculateGenotypeOutcomes(partner1, partner2);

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
        Possible Genotype Outcomes
      </h1>
      <p className="text-body" style={{ color: 'var(--color-roles-on-surface-variant)', marginBottom: 'var(--spacing-collection-large-spacing)' }}>
        Explore possible outcomes from two selected genotypes. AA is typically described as unaffected,
        AS and AC as trait/carrier outcomes, and SS, SC and CC as haemoglobin genotype results that need
        clinical interpretation. Probabilities apply independently to each pregnancy.
        <br/><small><em>Educational information only. Laboratory confirmation and genetic counselling are recommended; this calculator does not diagnose or predict an individual child.</em></small>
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
            backgroundColor: 'var(--color-roles-secondary-container)',
            color: 'var(--color-roles-on-secondary-container)',
            marginBottom: 'var(--spacing-collection-large-spacing)',
            borderLeft: '4px solid var(--color-roles-secondary)'
          }}
          role="status"
          aria-live="polite"
        >
          <strong>Possible genotype outcomes</strong>
          <p style={{ margin: '4px 0 0 0', opacity: 0.9 }}>{message}</p>
        </div>

        <h3 style={{ fontSize: 'var(--typography-label-large-fontsize)', color: 'var(--color-roles-on-surface)', marginBottom: 'var(--spacing-collection-small-spacing)' }}>
          Outcome probabilities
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
