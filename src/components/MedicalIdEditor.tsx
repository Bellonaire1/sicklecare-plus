'use client';

import React, { useState } from 'react';
import ButtonSpinner from '@/components/ButtonSpinner';

export interface MedicalIdData {
  id?: string;
  bloodType?: string | null;
  allergies?: string | null;
  baselineHb?: number | null;
  physicianName?: string | null;
  physicianPhone?: string | null;
}

interface MedicalIdEditorProps {
  initialData?: MedicalIdData | null;
  onSaveSuccess: (updated: MedicalIdData) => void;
  onCancel: () => void;
}

const PHONE_REGEX = /^\+?[\d\s\-().]{7,20}$/;

const BLOOD_GROUPS = [
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
  'Unknown',
];

type AllergyOption = 'NONE_KNOWN' | 'NOT_PROVIDED' | 'SPECIFIC' | '';

export default function MedicalIdEditor({
  initialData,
  onSaveSuccess,
  onCancel,
}: MedicalIdEditorProps) {
  const initAllergies = initialData?.allergies?.trim() || '';
  let initialOption: AllergyOption = '';
  let initialSpecific = '';

  if (initAllergies === 'No known allergies' || initAllergies === 'None known') {
    initialOption = 'NONE_KNOWN';
  } else if (initAllergies === 'Not provided') {
    initialOption = 'NOT_PROVIDED';
  } else if (
    initAllergies &&
    initAllergies.toLowerCase() !== 'unknown' &&
    initAllergies.toLowerCase() !== 'unspecified'
  ) {
    initialOption = 'SPECIFIC';
    initialSpecific = initAllergies;
  }

  const [bloodType, setBloodType] = useState<string>(initialData?.bloodType || '');
  const [allergyOption, setAllergyOption] = useState<AllergyOption>(initialOption);
  const [specificAllergies, setSpecificAllergies] = useState<string>(initialSpecific);
  const [baselineHb, setBaselineHb] = useState<string>(
    initialData?.baselineHb != null ? String(initialData.baselineHb) : ''
  );
  const [physicianName, setPhysicianName] = useState<string>(initialData?.physicianName || '');
  const [physicianPhone, setPhysicianPhone] = useState<string>(initialData?.physicianPhone || '');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage('');
    setSessionExpired(false);

    // Allergies validation
    let finalAllergies = '';
    if (allergyOption === 'NONE_KNOWN') {
      finalAllergies = 'No known allergies';
    } else if (allergyOption === 'NOT_PROVIDED') {
      finalAllergies = 'Not provided';
    } else if (allergyOption === 'SPECIFIC') {
      finalAllergies = specificAllergies.trim();
      if (!finalAllergies) {
        setErrorMessage('Please specify your known allergies, or select "No known allergies" or "Not provided".');
        return;
      }
    } else {
      setErrorMessage('Please select an allergy status: specify known allergies, "No known allergies", or "Not provided".');
      return;
    }

    // Baseline Hb validation (optional)
    let parsedHb: number | null = null;
    const hbTrimmed = baselineHb.trim();
    if (hbTrimmed) {
      const hb = parseFloat(hbTrimmed);
      if (isNaN(hb) || hb < 1.0 || hb > 25.0) {
        setErrorMessage('Baseline hemoglobin must be a number between 1.0 and 25.0 g/dL.');
        return;
      }
      parsedHb = hb;
    }

    // Physician phone validation (optional)
    const phoneTrimmed = physicianPhone.trim();
    if (phoneTrimmed && !PHONE_REGEX.test(phoneTrimmed)) {
      setErrorMessage('Please enter a valid physician phone number (e.g. +234 801 234 5678).');
      return;
    }

    setIsSubmitting(true);

    try {
      const payload = {
        bloodType: bloodType.trim() || null,
        allergies: finalAllergies,
        baselineHb: parsedHb,
        physicianName: physicianName.trim() || null,
        physicianPhone: phoneTrimmed || null,
      };

      const res = await fetch('/api/medical-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        if (res.status === 401) {
          setSessionExpired(true);
          setErrorMessage('Your session has expired. Please sign in again to save changes.');
        } else if (res.status === 400) {
          setErrorMessage('Please check the entered Medical ID details and try again.');
        } else if (res.status >= 500) {
          setErrorMessage('Unable to save Medical ID due to a server error. Please try again.');
        } else {
          setErrorMessage('Could not save Medical ID. Please try again.');
        }
        return;
      }

      const savedData = await res.json();
      onSaveSuccess(savedData);
    } catch {
      setErrorMessage('Network connection error. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="medical-id-editor-form" aria-label="Edit Emergency Medical ID">
      {errorMessage && (
        <div
          className="medical-id-notice medical-id-notice--error"
          role="alert"
          aria-live="assertive"
          style={{
            padding: '12px 14px',
            borderRadius: '8px',
            backgroundColor: 'var(--color-roles-error-container, #FFEDEA)',
            color: 'var(--color-roles-on-error-container, #410002)',
            border: '1px solid var(--color-roles-error, #BA1A1A)',
            marginBottom: '16px',
            fontSize: '14px',
          }}
        >
          <div>{errorMessage}</div>
          {sessionExpired && (
            <div style={{ marginTop: '8px' }}>
              <a
                href="/auth?mode=login"
                style={{
                  color: 'var(--color-roles-error, #BA1A1A)',
                  fontWeight: 600,
                  textDecoration: 'underline',
                }}
              >
                Go to Sign In &rarr;
              </a>
            </div>
          )}
        </div>
      )}

      {/* Blood Group (ABO/Rh) */}
      <div className="sc-input-group" style={{ marginBottom: '16px' }}>
        <label htmlFor="medical-id-blood-type" className="sc-label">
          Blood Group (ABO/Rh)
        </label>
        <select
          id="medical-id-blood-type"
          className="sc-input"
          value={bloodType}
          onChange={(e) => {
            setBloodType(e.target.value);
            if (errorMessage) setErrorMessage('');
          }}
          disabled={isSubmitting}
        >
          <option value="">Select blood group (optional)</option>
          {BLOOD_GROUPS.map((bg) => (
            <option key={bg} value={bg}>
              {bg === 'Unknown' ? 'Unknown / Not tested' : bg}
            </option>
          ))}
        </select>
        <span
          style={{
            fontSize: '12px',
            color: 'var(--color-roles-on-surface-variant)',
            marginTop: '4px',
            lineHeight: 1.4,
          }}
        >
          ABO and Rh blood group only. Sickle cell genotype (such as HbSS or HbSC) is not a blood group.
        </span>
      </div>

      {/* Allergies Section */}
      <fieldset
        style={{
          border: 'none',
          padding: 0,
          margin: '0 0 16px 0',
        }}
      >
        <legend className="sc-label" style={{ padding: 0, marginBottom: '8px' }}>
          Allergies <span className="required-mark" aria-hidden="true">*</span>
        </legend>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '8px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', cursor: 'pointer' }}>
            <input
              type="radio"
              name="allergy-option"
              value="SPECIFIC"
              checked={allergyOption === 'SPECIFIC'}
              onChange={() => {
                setAllergyOption('SPECIFIC');
                if (errorMessage) setErrorMessage('');
              }}
              disabled={isSubmitting}
            />
            <span>I have specific known allergies</span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', cursor: 'pointer' }}>
            <input
              type="radio"
              name="allergy-option"
              value="NONE_KNOWN"
              checked={allergyOption === 'NONE_KNOWN'}
              onChange={() => {
                setAllergyOption('NONE_KNOWN');
                if (errorMessage) setErrorMessage('');
              }}
              disabled={isSubmitting}
            />
            <span>No known allergies (NKDA)</span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', cursor: 'pointer' }}>
            <input
              type="radio"
              name="allergy-option"
              value="NOT_PROVIDED"
              checked={allergyOption === 'NOT_PROVIDED'}
              onChange={() => {
                setAllergyOption('NOT_PROVIDED');
                if (errorMessage) setErrorMessage('');
              }}
              disabled={isSubmitting}
            />
            <span>Not provided</span>
          </label>
        </div>

        {allergyOption === 'SPECIFIC' && (
          <div style={{ marginTop: '8px' }}>
            <label htmlFor="medical-id-specific-allergies" className="sc-label" style={{ fontSize: '13px' }}>
              Specify Allergies:
            </label>
            <input
              id="medical-id-specific-allergies"
              type="text"
              className="sc-input"
              placeholder="e.g. Penicillin, Aspirin, Sulfa drugs"
              value={specificAllergies}
              onChange={(e) => {
                setSpecificAllergies(e.target.value);
                if (errorMessage) setErrorMessage('');
              }}
              disabled={isSubmitting}
              autoFocus
            />
          </div>
        )}
      </fieldset>

      {/* Baseline Hemoglobin */}
      <div className="sc-input-group" style={{ marginBottom: '16px' }}>
        <label htmlFor="medical-id-baseline-hb" className="sc-label">
          Baseline Hemoglobin (g/dL)
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            id="medical-id-baseline-hb"
            type="number"
            step="0.1"
            min="1"
            max="25"
            className="sc-input"
            placeholder="e.g. 7.5 (optional)"
            value={baselineHb}
            onChange={(e) => {
              setBaselineHb(e.target.value);
              if (errorMessage) setErrorMessage('');
            }}
            disabled={isSubmitting}
            style={{ flex: 1 }}
          />
          <span
            style={{
              fontSize: '14px',
              fontWeight: 600,
              color: 'var(--color-roles-on-surface-variant)',
            }}
          >
            g/dL
          </span>
        </div>
        <span
          style={{
            fontSize: '12px',
            color: 'var(--color-roles-on-surface-variant)',
            marginTop: '4px',
          }}
        >
          Typical steady-state hemoglobin level when not experiencing a crisis.
        </span>
      </div>

      {/* Physician Name */}
      <div className="sc-input-group" style={{ marginBottom: '16px' }}>
        <label htmlFor="medical-id-physician-name" className="sc-label">
          Managing Physician (Optional)
        </label>
        <input
          id="medical-id-physician-name"
          type="text"
          className="sc-input"
          placeholder="e.g. Dr. Olumide Bello"
          value={physicianName}
          onChange={(e) => {
            setPhysicianName(e.target.value);
            if (errorMessage) setErrorMessage('');
          }}
          disabled={isSubmitting}
        />
      </div>

      {/* Physician Phone */}
      <div className="sc-input-group" style={{ marginBottom: '20px' }}>
        <label htmlFor="medical-id-physician-phone" className="sc-label">
          Physician Phone Number (Optional)
        </label>
        <input
          id="medical-id-physician-phone"
          type="tel"
          className="sc-input"
          placeholder="e.g. +234 801 234 5678"
          value={physicianPhone}
          onChange={(e) => {
            setPhysicianPhone(e.target.value);
            if (errorMessage) setErrorMessage('');
          }}
          disabled={isSubmitting}
        />
      </div>

      {/* Action Buttons */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <button
          type="submit"
          className="sc-btn sc-btn--primary"
          disabled={isSubmitting}
          style={{ flex: 1, minWidth: '130px' }}
          aria-label={isSubmitting ? 'Saving Medical ID, please wait' : 'Save Emergency Medical ID'}
        >
          {isSubmitting && <ButtonSpinner />}
          {isSubmitting ? 'Saving…' : 'Save Medical ID'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="sc-btn sc-btn--outline"
          disabled={isSubmitting}
          style={{ flex: 1, minWidth: '100px' }}
          aria-label="Cancel editing Medical ID"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
