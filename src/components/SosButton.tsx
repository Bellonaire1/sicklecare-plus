'use client';

export default function SosButton() {
  return (
    <button
      className="sos-button"
      aria-label="Trigger SOS Emergency Alert"
      onClick={() => {
        alert('SOS triggered. This feature is under development.');
      }}
    >
      <span className="sos-icon" aria-hidden="true">⚠️</span>
      <span aria-hidden="true">SOS</span>
    </button>
  );
}
