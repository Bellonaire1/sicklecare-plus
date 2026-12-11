'use client';

import { useState } from 'react';

export type PainMapView = 'front' | 'back';

interface PainRegion {
  id: string;
  label: string;
  view: PainMapView;
  shape: 'ellipse' | 'rect' | 'path';
  x: number;
  y: number;
  width: number;
  height: number;
  path?: string;
}

const REGIONS: PainRegion[] = [
  { id: 'head', label: 'Head', view: 'front', shape: 'ellipse', x: 100, y: 16, width: 36, height: 42 },
  { id: 'neck', label: 'Neck', view: 'front', shape: 'rect', x: 108, y: 55, width: 20, height: 18 },
  { id: 'chest', label: 'Chest', view: 'front', shape: 'path', x: 75, y: 70, width: 86, height: 72, path: 'M78 75 Q118 58 158 75 L151 139 Q118 150 85 139Z' },
  { id: 'abdomen', label: 'Abdomen', view: 'front', shape: 'path', x: 84, y: 137, width: 68, height: 70, path: 'M85 138 Q118 148 151 138 L146 206 Q118 214 90 206Z' },
  { id: 'left-arm', label: 'Left arm', view: 'front', shape: 'path', x: 153, y: 78, width: 36, height: 112, path: 'M160 78 Q177 77 184 94 L193 169 Q191 184 178 188 L166 126Z' },
  { id: 'right-arm', label: 'Right arm', view: 'front', shape: 'path', x: 47, y: 78, width: 36, height: 112, path: 'M76 78 Q59 77 52 94 L43 169 Q45 184 58 188 L70 126Z' },
  { id: 'left-elbow', label: 'Left elbow', view: 'front', shape: 'ellipse', x: 169, y: 137, width: 22, height: 22 },
  { id: 'right-elbow', label: 'Right elbow', view: 'front', shape: 'ellipse', x: 47, y: 137, width: 22, height: 22 },
  { id: 'left-hip', label: 'Left hip', view: 'front', shape: 'ellipse', x: 122, y: 197, width: 25, height: 25 },
  { id: 'right-hip', label: 'Right hip', view: 'front', shape: 'ellipse', x: 89, y: 197, width: 25, height: 25 },
  { id: 'left-knee', label: 'Left knee', view: 'front', shape: 'ellipse', x: 121, y: 286, width: 25, height: 25 },
  { id: 'right-knee', label: 'Right knee', view: 'front', shape: 'ellipse', x: 90, y: 286, width: 25, height: 25 },
  { id: 'left-leg', label: 'Left leg', view: 'front', shape: 'path', x: 120, y: 216, width: 29, height: 130, path: 'M120 216 L147 216 L145 346 L121 346Z' },
  { id: 'right-leg', label: 'Right leg', view: 'front', shape: 'path', x: 88, y: 216, width: 29, height: 130, path: 'M89 216 L116 216 L115 346 L91 346Z' },
  { id: 'head', label: 'Head', view: 'back', shape: 'ellipse', x: 100, y: 16, width: 36, height: 42 },
  { id: 'neck', label: 'Neck', view: 'back', shape: 'rect', x: 108, y: 55, width: 20, height: 18 },
  { id: 'left-arm', label: 'Left arm', view: 'back', shape: 'path', x: 47, y: 78, width: 36, height: 112, path: 'M76 78 Q59 77 52 94 L43 169 Q45 184 58 188 L70 126Z' },
  { id: 'right-arm', label: 'Right arm', view: 'back', shape: 'path', x: 153, y: 78, width: 36, height: 112, path: 'M160 78 Q177 77 184 94 L193 169 Q191 184 178 188 L166 126Z' },
  { id: 'upper-back', label: 'Upper back', view: 'back', shape: 'path', x: 78, y: 72, width: 80, height: 70, path: 'M78 75 Q118 58 158 75 L151 139 Q118 150 85 139Z' },
  { id: 'lower-back', label: 'Lower back', view: 'back', shape: 'path', x: 85, y: 138, width: 66, height: 68, path: 'M85 138 Q118 148 151 138 L146 206 Q118 214 90 206Z' },
  { id: 'left-hip', label: 'Left hip', view: 'back', shape: 'ellipse', x: 89, y: 197, width: 25, height: 25 },
  { id: 'right-hip', label: 'Right hip', view: 'back', shape: 'ellipse', x: 122, y: 197, width: 25, height: 25 },
  { id: 'left-knee', label: 'Left knee', view: 'back', shape: 'ellipse', x: 90, y: 286, width: 25, height: 25 },
  { id: 'right-knee', label: 'Right knee', view: 'back', shape: 'ellipse', x: 121, y: 286, width: 25, height: 25 },
  { id: 'left-leg', label: 'Left leg', view: 'back', shape: 'path', x: 88, y: 216, width: 29, height: 130, path: 'M89 216 L116 216 L115 346 L91 346Z' },
  { id: 'right-leg', label: 'Right leg', view: 'back', shape: 'path', x: 120, y: 216, width: 29, height: 130, path: 'M120 216 L147 216 L145 346 L121 346Z' },
];

const regionById = new Map(REGIONS.map((region) => [region.id, region]));

export interface BodyPainMapProps {
  selectedRegions: string[];
  onSelectedRegionsChange: (regions: string[]) => void;
  otherLocation: string;
  onOtherLocationChange: (value: string) => void;
}

export default function BodyPainMap({
  selectedRegions,
  onSelectedRegionsChange,
  otherLocation,
  onOtherLocationChange,
}: BodyPainMapProps): React.JSX.Element {
  const [view, setView] = useState<PainMapView>('front');
  const visibleRegions = REGIONS.filter((region) => region.view === view);

  const toggleRegion = (id: string) => {
    onSelectedRegionsChange(
      selectedRegions.includes(id) ? selectedRegions.filter((region) => region !== id) : [...selectedRegions, id],
    );
  };

  const handleRegionKeyDown = (event: React.KeyboardEvent<SVGGElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleRegion(id);
    }
  };

  const regionLabel = (id: string): string => regionById.get(id)?.label ?? id;

  return (
    <fieldset className="body-pain-map">
      <legend className="sc-label">Where does it hurt?</legend>
       <p className="body-pain-map__hint">Choose all areas that apply. This records where you feel pain; it is not a clinical diagnosis.</p>
       <p className="body-pain-map__orientation" aria-live="polite">
         {view === 'front'
           ? "Front view: your left is on the right side of this picture."
           : "Back view: your left is on the left side of this picture."}
       </p>

      <div className="body-pain-map__views" role="group" aria-label="Pain map view">
        {(['front', 'back'] as const).map((mapView) => (
          <button
            key={mapView}
            type="button"
            className={`body-pain-map__view${view === mapView ? ' body-pain-map__view--active' : ''}`}
            aria-pressed={view === mapView}
            onClick={() => setView(mapView)}
          >
            {mapView === 'front' ? 'Front view' : 'Back view'}
          </button>
        ))}
      </div>

      <div className="body-pain-map__selected" aria-live="polite">
        <span className="body-pain-map__selected-title">Selected areas</span>
        {selectedRegions.length === 0 && !otherLocation.trim() ? (
          <span className="body-pain-map__empty">None selected</span>
        ) : (
          <div className="body-pain-map__chips">
            {selectedRegions.map((id) => (
              <span className="body-pain-map__chip" key={id}>
                {regionLabel(id)}
                <button type="button" aria-label={`Remove ${regionLabel(id)}`} onClick={() => toggleRegion(id)}>×</button>
              </span>
            ))}
            {otherLocation.trim() && <span className="body-pain-map__chip">Other: {otherLocation.trim()}</span>}
          </div>
        )}
        {(selectedRegions.length > 0 || otherLocation.trim()) && (
          <button type="button" className="body-pain-map__clear" onClick={() => { onSelectedRegionsChange([]); onOtherLocationChange(''); }}>
            Clear all locations
          </button>
        )}
      </div>

      <div className="body-pain-map__illustration-wrap">
        <svg className="body-pain-map__illustration" viewBox="0 0 236 370" role="group" aria-label={`${view} body pain map. Patient left/right orientation is shown above. Select a highlighted body region.`}>
          <g className="body-pain-map__artwork" aria-hidden="true">
           <g className="body-pain-map__silhouette">
             <ellipse cx="118" cy="37" rx="22" ry="25" />
             <path d="M102 64 Q118 55 134 64 L151 75 L164 141 L151 207 L147 348 L121 348 L118 214 L115 348 L89 348 L85 207 L72 141 L85 75Z" />
             <path d="M78 79 L45 174 Q42 190 58 194 L76 126Z" />
             <path d="M158 79 L191 174 Q194 190 178 194 L160 126Z" />
           </g>
            <image
              className="body-pain-map__rendered-artwork"
              href={`/bodymap/body-map-${view}.webp`}
              x="0"
              y="0"
              width="236"
              height="370"
              preserveAspectRatio="xMidYMid meet"
              aria-hidden="true"
            />
          </g>
          <g className="body-pain-map__region-layer">
          {visibleRegions.map((region) => {
            const selected = selectedRegions.includes(region.id);
            const common = {
              className: `body-pain-map__region${selected ? ' body-pain-map__region--selected' : ''}`,
              tabIndex: 0,
              role: 'button' as const,
              'aria-label': `${regionLabel(region.id)}${selected ? ', selected' : ', not selected'}`,
              'aria-pressed': selected,
              onClick: () => toggleRegion(region.id),
              onKeyDown: (event: React.KeyboardEvent<SVGGElement>) => handleRegionKeyDown(event, region.id),
            };
            return (
              <g key={region.id} {...common} data-region-id={region.id}>
                {region.shape === 'ellipse' && <ellipse cx={region.x + region.width / 2} cy={region.y + region.height / 2} rx={region.width / 2} ry={region.height / 2} />}
                {region.shape === 'rect' && <rect x={region.x} y={region.y} width={region.width} height={region.height} rx="8" />}
                {region.shape === 'path' && <path d={region.path} />}
                <title>{regionLabel(region.id)}</title>
              </g>
            );
          })}
          </g>
        </svg>
      </div>

      <div className="body-pain-map__controls" role="group" aria-label={`${view} body regions`}>
        <span className="body-pain-map__controls-title">Select by list</span>
        {visibleRegions.map((region) => {
          const selected = selectedRegions.includes(region.id);
          return (
            <button
              key={`control-${region.id}`}
              type="button"
              className={`body-pain-map__region-control${selected ? ' body-pain-map__region-control--selected' : ''}`}
              aria-pressed={selected}
              onClick={() => toggleRegion(region.id)}
            >
              {region.label}
            </button>
          );
        })}
      </div>

      <div className="sc-input-group body-pain-map__other">
        <label className="sc-label" htmlFor="otherPainLocation">Other location (optional)</label>
        <input
          className="sc-input"
          id="otherPainLocation"
          type="text"
          value={otherLocation}
          onChange={(event) => onOtherLocationChange(event.target.value)}
          placeholder="e.g. left ankle, jaw"
        />
      </div>
    </fieldset>
  );
}
