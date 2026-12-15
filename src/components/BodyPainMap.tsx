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
  { id: 'head', label: 'Head', view: 'front', shape: 'ellipse', x: 101, y: 14, width: 34, height: 49 },
  { id: 'neck', label: 'Neck', view: 'front', shape: 'rect', x: 101, y: 59, width: 34, height: 18 },
  { id: 'chest', label: 'Chest', view: 'front', shape: 'path', x: 75, y: 71, width: 86, height: 77, path: 'M77 74 C89 66 103 61 118 61 C133 61 147 66 159 74 L153 109 C149 125 145 138 140 145 C126 151 110 151 96 145 C91 137 87 125 83 109Z' },
  { id: 'abdomen', label: 'Abdomen', view: 'front', shape: 'path', x: 103, y: 146, width: 30, height: 39, path: 'M103 147 C111 150 125 150 133 147 L132 177 C128 184 123 187 118 188 C113 187 108 184 104 177Z' },
  { id: 'left-arm', label: 'Left arm', view: 'front', shape: 'path', x: 155, y: 74, width: 75, height: 107, path: 'M158 77 C168 76 176 84 181 97 L190 118 L192 123 L188 126 L182 118 L172 104 L160 96Z M199 141 C205 146 212 155 218 163 L226 174 L223 178 L215 171 L202 158 L195 145Z' },
  { id: 'right-arm', label: 'Right arm', view: 'front', shape: 'path', x: 6, y: 74, width: 75, height: 107, path: 'M78 77 C68 76 60 84 55 97 L46 118 L44 123 L48 126 L54 118 L64 104 L76 96Z M37 141 C31 146 24 155 18 163 L10 174 L13 178 L21 171 L34 158 L41 145Z' },
  { id: 'left-elbow', label: 'Left elbow', view: 'front', shape: 'ellipse', x: 191, y: 125, width: 12, height: 15 },
  { id: 'right-elbow', label: 'Right elbow', view: 'front', shape: 'ellipse', x: 33, y: 125, width: 12, height: 15 },
  { id: 'left-hip', label: 'Left hip', view: 'front', shape: 'path', x: 126, y: 150, width: 24, height: 37, path: 'M132 150 C141 151 148 158 150 168 C147 178 140 184 130 187 L126 175 L128 159Z' },
  { id: 'right-hip', label: 'Right hip', view: 'front', shape: 'path', x: 86, y: 150, width: 24, height: 37, path: 'M104 150 C95 151 88 158 86 168 C89 178 96 184 106 187 L110 175 L108 159Z' },
  { id: 'left-knee', label: 'Left knee', view: 'front', shape: 'ellipse', x: 139, y: 263, width: 18, height: 18 },
  { id: 'right-knee', label: 'Right knee', view: 'front', shape: 'ellipse', x: 79, y: 263, width: 18, height: 18 },
  { id: 'left-leg', label: 'Left leg', view: 'front', shape: 'path', x: 126, y: 181, width: 39, height: 176, path: 'M127 181 C137 181 148 185 153 193 L158 245 L156 259 L140 260 L136 244 L128 202Z M141 282 L157 282 L164 340 L156 355 L147 355 L139 347Z' },
  { id: 'right-leg', label: 'Right leg', view: 'front', shape: 'path', x: 71, y: 181, width: 39, height: 176, path: 'M109 181 C99 181 88 185 83 193 L78 245 L80 259 L96 260 L100 244 L108 202Z M95 282 L79 282 L72 340 L80 355 L89 355 L97 347Z' },
  { id: 'head', label: 'Head', view: 'back', shape: 'ellipse', x: 101, y: 14, width: 34, height: 49 },
  { id: 'neck', label: 'Neck', view: 'back', shape: 'rect', x: 101, y: 59, width: 34, height: 18 },
  { id: 'left-arm', label: 'Left arm', view: 'back', shape: 'path', x: 6, y: 74, width: 75, height: 107, path: 'M78 77 C68 76 60 84 55 97 L46 118 L44 123 L48 126 L54 118 L64 104 L76 96Z M37 141 C31 146 24 155 18 163 L10 174 L13 178 L21 171 L34 158 L41 145Z' },
  { id: 'right-arm', label: 'Right arm', view: 'back', shape: 'path', x: 155, y: 74, width: 75, height: 107, path: 'M158 77 C168 76 176 84 181 97 L190 118 L192 123 L188 126 L182 118 L172 104 L160 96Z M199 141 C205 146 212 155 218 163 L226 174 L223 178 L215 171 L202 158 L195 145Z' },
  { id: 'upper-back', label: 'Upper back', view: 'back', shape: 'path', x: 76, y: 71, width: 84, height: 77, path: 'M77 74 C89 66 103 61 118 61 C133 61 147 66 159 74 L153 109 C149 125 145 138 140 145 C126 151 110 151 96 145 C91 137 87 125 83 109Z' },
  { id: 'lower-back', label: 'Lower back', view: 'back', shape: 'path', x: 103, y: 141, width: 30, height: 28, path: 'M103 141 C111 144 125 144 133 141 L132 161 C128 166 123 169 118 169 C113 169 108 166 104 161Z' },
  { id: 'left-hip', label: 'Left hip', view: 'back', shape: 'path', x: 86, y: 150, width: 24, height: 37, path: 'M104 150 C95 151 88 158 86 168 C89 178 96 184 106 187 L110 175 L108 159Z' },
  { id: 'right-hip', label: 'Right hip', view: 'back', shape: 'path', x: 126, y: 150, width: 24, height: 37, path: 'M132 150 C141 151 148 158 150 168 C147 178 140 184 130 187 L126 175 L128 159Z' },
  { id: 'left-knee', label: 'Left knee', view: 'back', shape: 'ellipse', x: 79, y: 263, width: 18, height: 18 },
  { id: 'right-knee', label: 'Right knee', view: 'back', shape: 'ellipse', x: 139, y: 263, width: 18, height: 18 },
  { id: 'left-leg', label: 'Left leg', view: 'back', shape: 'path', x: 71, y: 181, width: 39, height: 176, path: 'M109 181 C99 181 88 185 83 193 L78 245 L80 259 L96 260 L100 244 L108 202Z M95 282 L79 282 L72 340 L80 355 L89 355 L97 347Z' },
  { id: 'right-leg', label: 'Right leg', view: 'back', shape: 'path', x: 126, y: 181, width: 39, height: 176, path: 'M127 181 C137 181 148 185 153 193 L158 245 L156 259 L140 260 L136 244 L128 202Z M141 282 L157 282 L164 340 L156 355 L147 355 L139 347Z' },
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
            {otherLocation.trim() && <span className="body-pain-map__chip">Other: {otherLocation.trim()}<button type="button" aria-label="Remove other location" onClick={() => onOtherLocationChange('')}>×</button></span>}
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
