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
    expect(frontLeftArm.getAttribute('d')).toContain('M160 78');
    expect(frontRightArm.getAttribute('d')).toContain('M76 78');
    expect((container.querySelector('[aria-label="Left hip, not selected"] ellipse') as SVGEllipseElement).getAttribute('cx')).toBe('134.5');
    expect((container.querySelector('[aria-label="Right hip, not selected"] ellipse') as SVGEllipseElement).getAttribute('cx')).toBe('101.5');

    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Back view') as HTMLButtonElement).click();
    });
    const backLeftArm = container.querySelector('[aria-label="Left arm, not selected"] path') as SVGPathElement;
    const backRightArm = container.querySelector('[aria-label="Right arm, not selected"] path') as SVGPathElement;
    expect(backLeftArm.getAttribute('d')).toContain('M76 78');
    expect(backRightArm.getAttribute('d')).toContain('M160 78');
    expect((container.querySelector('[aria-label="Left hip, not selected"] ellipse') as SVGEllipseElement).getAttribute('cx')).toBe('101.5');
    expect((container.querySelector('[aria-label="Right hip, not selected"] ellipse') as SVGEllipseElement).getAttribute('cx')).toBe('134.5');
    expect(container.textContent).toContain("Back view: your left is on the left side of this picture.");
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
