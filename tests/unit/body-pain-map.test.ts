import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import BodyPainMap from '@/components/BodyPainMap';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('BodyPainMap', () => {
  let container: HTMLDivElement;
  let selected: string[];
  let other = '';

  beforeEach(() => {
    selected = [];
    other = '';
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
    vi.restoreAllMocks();
  });

  const renderMap = async () => {
    const root = createRoot(container);
    const render = () => root.render(
      React.createElement(BodyPainMap, {
        selectedRegions: selected,
        onSelectedRegionsChange: (next: string[]) => { selected = next; render(); },
        otherLocation: other,
        onOtherLocationChange: (next: string) => { other = next; render(); },
      }),
    );
    await act(async () => render());
    return root;
  };

  it('selects multiple front regions and exposes matching accessible labels', async () => {
    const root = await renderMap();
    const chest = container.querySelector('[aria-label="Chest, not selected"]') as SVGGElement;
    await act(async () => {
      chest.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      const arm = container.querySelector('[aria-label="Left arm, not selected"]') as SVGGElement;
      arm.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(selected).toEqual(['chest', 'left-arm']);
    expect(container.textContent).toContain('Chest');
    expect(container.textContent).toContain('Left arm');
    expect(container.querySelector('[aria-label="Chest, selected"]')).not.toBeNull();
    root.unmount();
  });

  it('places patient left/right regions correctly in front and back views', async () => {
    const root = await renderMap();
    const frontLeftArm = container.querySelector('[aria-label="Left arm, not selected"] path') as SVGPathElement;
    const frontRightArm = container.querySelector('[aria-label="Right arm, not selected"] path') as SVGPathElement;
    expect(frontLeftArm.getAttribute('d')).toContain('M158 77');
    expect(frontRightArm.getAttribute('d')).toContain('M78 77');
    expect((container.querySelector('[aria-label="Left hip, not selected"] path') as SVGPathElement).getAttribute('d')).toContain('M132 150');
    expect((container.querySelector('[aria-label="Right hip, not selected"] path') as SVGPathElement).getAttribute('d')).toContain('M104 150');

    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Back view') as HTMLButtonElement).click();
    });
    const backLeftArm = container.querySelector('[aria-label="Left arm, not selected"] path') as SVGPathElement;
    const backRightArm = container.querySelector('[aria-label="Right arm, not selected"] path') as SVGPathElement;
    expect(backLeftArm.getAttribute('d')).toContain('M78 77');
    expect(backRightArm.getAttribute('d')).toContain('M158 77');
    expect((container.querySelector('[aria-label="Left hip, not selected"] path') as SVGPathElement).getAttribute('d')).toContain('M104 150');
    expect((container.querySelector('[aria-label="Right hip, not selected"] path') as SVGPathElement).getAttribute('d')).toContain('M132 150');
    expect(container.textContent).toContain("Back view: your left is on the left side of this picture.");
    root.unmount();
  });

  it('keeps elbow and knee targets separate from the larger limb regions', async () => {
    const root = await renderMap();
    const leftArm = container.querySelector('[data-region-id="left-arm"] path') as SVGPathElement;
    const leftElbow = container.querySelector('[data-region-id="left-elbow"] ellipse') as SVGEllipseElement;
    const leftLeg = container.querySelector('[data-region-id="left-leg"] path') as SVGPathElement;
    const leftKnee = container.querySelector('[data-region-id="left-knee"] ellipse') as SVGEllipseElement;

    expect(leftArm.getAttribute('d')).toContain('M199 141');
    expect(leftElbow.getAttribute('cx')).toBe('197');
    expect(leftElbow.getAttribute('cy')).toBe('132.5');
    expect(leftLeg.getAttribute('d')).toContain('M141 282');
    expect(leftKnee.getAttribute('cx')).toBe('148');
    expect(leftKnee.getAttribute('cy')).toBe('272');
    expect(leftArm.getAttribute('d')).not.toContain('L193 169');
    expect(leftLeg.getAttribute('d')).not.toContain('L145 346');
    expect(container.querySelectorAll('[data-region-id]').length).toBe(14);

    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Back view') as HTMLButtonElement).click();
    });
    const lowerBack = container.querySelector('[data-region-id="lower-back"] path') as SVGPathElement;
    expect(lowerBack.getAttribute('d')).toContain('M103 141');
    expect(lowerBack.getAttribute('d')).not.toContain('C128 184');
    root.unmount();
  });

  it('keeps every accessible list area synchronized with the selected summary in both views', async () => {
    const root = await renderMap();
    const frontLabels = ['Head', 'Neck', 'Chest', 'Abdomen', 'Left arm', 'Right arm', 'Left elbow', 'Right elbow', 'Left hip', 'Right hip', 'Left knee', 'Right knee', 'Left leg', 'Right leg'];
    for (const label of frontLabels) {
      await act(async () => {
        (Array.from(container.querySelectorAll('.body-pain-map__region-control')).find((button) => button.textContent === label) as HTMLButtonElement).click();
      });
      expect(container.textContent).toContain(label);
    }
    expect(selected).toHaveLength(frontLabels.length);

    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Back view') as HTMLButtonElement).click();
    });
    const backLabels = ['Head', 'Neck', 'Left arm', 'Right arm', 'Upper back', 'Lower back', 'Left hip', 'Right hip', 'Left knee', 'Right knee', 'Left leg', 'Right leg'];
    for (const label of backLabels) {
      await act(async () => {
        const button = Array.from(container.querySelectorAll('.body-pain-map__region-control')).find((candidate) => candidate.textContent === label) as HTMLButtonElement;
        if (button.getAttribute('aria-pressed') !== 'true') button.click();
      });
      expect(container.textContent).toContain(label);
    }
    expect(selected).toHaveLength(16);
    root.unmount();
  });

  it('keeps SVG and keyboard region controls synchronized', async () => {
    const root = await renderMap();
    const listControl = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Chest') as HTMLButtonElement;
    await act(async () => listControl.click());
    expect(selected).toEqual(['chest']);
    expect(container.querySelector('[aria-label="Chest, selected"]')).not.toBeNull();
    expect(listControl.getAttribute('aria-pressed')).toBe('true');

    await act(async () => {
      (container.querySelector('[aria-label="Chest, selected"]') as SVGGElement).dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    });
    expect(selected).toEqual([]);
    expect((container.querySelector('.body-pain-map__region-control[aria-pressed="false"]') as HTMLButtonElement).textContent).toBe('Head');
    root.unmount();
  });

  it('switches front/back, removes one region, clears all, and accepts Other', async () => {
    const root = await renderMap();
    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Back view') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[aria-label="Lower back, not selected"]')).not.toBeNull();
    await act(async () => {
      (container.querySelector('[aria-label="Lower back, not selected"]') as SVGGElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      const input = container.querySelector('#otherPainLocation') as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 'left ankle');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(selected).toEqual(['lower-back']);
    expect(other).toBe('left ankle');
    await act(async () => {
      (container.querySelector('[aria-label="Remove other location"]') as HTMLButtonElement).click();
    });
    expect(other).toBe('');
    expect(selected).toEqual(['lower-back']);
    await act(async () => {
      (container.querySelector('[aria-label="Remove Lower back"]') as HTMLButtonElement).click();
    });
    expect(selected).toEqual([]);
    await act(async () => {
      (container.querySelector('button') as HTMLButtonElement);
      const clear = Array.from(container.querySelectorAll('button')).find((button) => button.textContent?.includes('Clear all locations')) as HTMLButtonElement;
      clear?.click();
    });
    expect(other).toBe('');
    root.unmount();
  });
});
