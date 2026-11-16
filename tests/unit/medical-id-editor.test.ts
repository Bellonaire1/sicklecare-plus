import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import MedicalIdEditor from '@/components/MedicalIdEditor';
import ProfilePage from '@/app/dashboard/profile/page';

const mockPush = vi.fn();
const mockRouter = { push: mockPush };
vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

// Enable React act environment for jsdom
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = input instanceof HTMLSelectElement
    ? window.HTMLSelectElement.prototype
    : window.HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('MedicalIdEditor Component (Unit & Interaction Tests)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('renders empty form with all fields and sickle-cell genotype safety disclaimer', async () => {
    const onSaveSuccess = vi.fn();
    const onCancel = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData: null,
          onSaveSuccess,
          onCancel,
        })
      );
    });

    // Blood type select
    const select = container.querySelector('#medical-id-blood-type') as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(select.value).toBe('');

    // ABO/Rh safety notice must be present
    expect(container.textContent).toContain('Sickle cell genotype (such as HbSS or HbSC) is not a blood group');

    // Allergies options
    const radioNone = container.querySelector('input[value="NONE_KNOWN"]') as HTMLInputElement;
    const radioNotProvided = container.querySelector('input[value="NOT_PROVIDED"]') as HTMLInputElement;
    const radioSpecific = container.querySelector('input[value="SPECIFIC"]') as HTMLInputElement;
    expect(radioNone.checked).toBe(false);
    expect(radioNotProvided.checked).toBe(false);
    expect(radioSpecific.checked).toBe(false);

    // Baseline Hb with g/dL label
    const hbInput = container.querySelector('#medical-id-baseline-hb') as HTMLInputElement;
    expect(hbInput).not.toBeNull();
    expect(container.textContent).toContain('g/dL');

    // Physician fields
    expect(container.querySelector('#medical-id-physician-name')).not.toBeNull();
    expect(container.querySelector('#medical-id-physician-phone')).not.toBeNull();
  });

  it('prepopulates existing data when editing', async () => {
    const initialData = {
      bloodType: 'O+',
      allergies: 'No known allergies',
      baselineHb: 7.8,
      physicianName: 'Dr. Olumide Bello',
      physicianPhone: '+234 801 234 5678',
    };

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData,
          onSaveSuccess: vi.fn(),
          onCancel: vi.fn(),
        })
      );
    });

    const select = container.querySelector('#medical-id-blood-type') as HTMLSelectElement;
    expect(select.value).toBe('O+');

    const radioNone = container.querySelector('input[value="NONE_KNOWN"]') as HTMLInputElement;
    expect(radioNone.checked).toBe(true);

    const hbInput = container.querySelector('#medical-id-baseline-hb') as HTMLInputElement;
    expect(hbInput.value).toBe('7.8');

    const physName = container.querySelector('#medical-id-physician-name') as HTMLInputElement;
    expect(physName.value).toBe('Dr. Olumide Bello');

    const physPhone = container.querySelector('#medical-id-physician-phone') as HTMLInputElement;
    expect(physPhone.value).toBe('+234 801 234 5678');
  });

  it('prepopulates specific custom allergies and displays text input', async () => {
    const initialData = {
      bloodType: 'B-',
      allergies: 'Penicillin, NSAIDs',
      baselineHb: null,
      physicianName: null,
      physicianPhone: null,
    };

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData,
          onSaveSuccess: vi.fn(),
          onCancel: vi.fn(),
        })
      );
    });

    const radioSpecific = container.querySelector('input[value="SPECIFIC"]') as HTMLInputElement;
    expect(radioSpecific.checked).toBe(true);

    const specificInput = container.querySelector('#medical-id-specific-allergies') as HTMLInputElement;
    expect(specificInput).not.toBeNull();
    expect(specificInput.value).toBe('Penicillin, NSAIDs');
  });

  it('prepopulates "Not provided" option when allergies is "Not provided"', async () => {
    const initialData = {
      allergies: 'Not provided',
    };

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData,
          onSaveSuccess: vi.fn(),
          onCancel: vi.fn(),
        })
      );
    });

    const radioNotProvided = container.querySelector('input[value="NOT_PROVIDED"]') as HTMLInputElement;
    expect(radioNotProvided.checked).toBe(true);

    const radioNone = container.querySelector('input[value="NONE_KNOWN"]') as HTMLInputElement;
    expect(radioNone.checked).toBe(false);
  });

  it('never silently converts unknown or unfamiliar legacy allergy value to "No known allergies"', async () => {
    const initialData = {
      allergies: 'Unknown',
    };

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData,
          onSaveSuccess: vi.fn(),
          onCancel: vi.fn(),
        })
      );
    });

    // "No known allergies" must NOT be checked
    const radioNone = container.querySelector('input[value="NONE_KNOWN"]') as HTMLInputElement;
    expect(radioNone.checked).toBe(false);

    // "Not provided" must NOT be checked
    const radioNotProvided = container.querySelector('input[value="NOT_PROVIDED"]') as HTMLInputElement;
    expect(radioNotProvided.checked).toBe(false);

    // "Specific allergies" must NOT be checked
    const radioSpecific = container.querySelector('input[value="SPECIFIC"]') as HTMLInputElement;
    expect(radioSpecific.checked).toBe(false);
  });

  it('never silently converts null or empty legacy allergy value to "No known allergies"', async () => {
    const initialData = {
      allergies: null,
    };

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData,
          onSaveSuccess: vi.fn(),
          onCancel: vi.fn(),
        })
      );
    });

    const radioNone = container.querySelector('input[value="NONE_KNOWN"]') as HTMLInputElement;
    expect(radioNone.checked).toBe(false);

    const radioNotProvided = container.querySelector('input[value="NOT_PROVIDED"]') as HTMLInputElement;
    expect(radioNotProvided.checked).toBe(false);

    const radioSpecific = container.querySelector('input[value="SPECIFIC"]') as HTMLInputElement;
    expect(radioSpecific.checked).toBe(false);
  });

  it('validates that an allergy status must be explicitly chosen (not silently left blank)', async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData: null,
          onSaveSuccess: vi.fn(),
          onCancel: vi.fn(),
        })
      );
    });

    const form = container.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Please select an allergy status');
  });

  it('validates that specific allergies text cannot be empty if specific allergies is chosen', async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData: null,
          onSaveSuccess: vi.fn(),
          onCancel: vi.fn(),
        })
      );
    });

    const radioSpecific = container.querySelector('input[value="SPECIFIC"]') as HTMLInputElement;
    await act(async () => {
      radioSpecific.click();
    });

    const form = container.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Please specify your known allergies');
  });

  it('validates baseline hemoglobin bounds (1.0 to 25.0 g/dL)', async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData: null,
          onSaveSuccess: vi.fn(),
          onCancel: vi.fn(),
        })
      );
    });

    // Select valid allergy option
    const radioNone = container.querySelector('input[value="NONE_KNOWN"]') as HTMLInputElement;
    await act(async () => {
      radioNone.click();
    });

    // Enter out of range Hb (30 g/dL)
    const hbInput = container.querySelector('#medical-id-baseline-hb') as HTMLInputElement;
    await act(async () => {
      setInputValue(hbInput, '30.0');
    });

    const form = container.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Baseline hemoglobin must be a number between 1.0 and 25.0 g/dL');
  });

  it('validates physician phone format when provided', async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData: null,
          onSaveSuccess: vi.fn(),
          onCancel: vi.fn(),
        })
      );
    });

    const radioNone = container.querySelector('input[value="NONE_KNOWN"]') as HTMLInputElement;
    await act(async () => {
      radioNone.click();
    });

    const phoneInput = container.querySelector('#medical-id-physician-phone') as HTMLInputElement;
    await act(async () => {
      setInputValue(phoneInput, '123'); // invalid phone
    });

    const form = container.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Please enter a valid physician phone number');
  });

  it('submits valid data to POST /api/medical-id and calls onSaveSuccess after confirmation', async () => {
    const onSaveSuccess = vi.fn();
    const mockSaved = {
      id: 'med-123',
      bloodType: 'A+',
      allergies: 'No known allergies',
      baselineHb: 8.2,
      physicianName: 'Dr. Ade',
      physicianPhone: '+234 801 234 5678',
    };

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve(mockSaved),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData: null,
          onSaveSuccess,
          onCancel: vi.fn(),
        })
      );
    });

    const bloodSelect = container.querySelector('#medical-id-blood-type') as HTMLSelectElement;
    const radioNone = container.querySelector('input[value="NONE_KNOWN"]') as HTMLInputElement;
    const hbInput = container.querySelector('#medical-id-baseline-hb') as HTMLInputElement;
    const nameInput = container.querySelector('#medical-id-physician-name') as HTMLInputElement;
    const phoneInput = container.querySelector('#medical-id-physician-phone') as HTMLInputElement;

    await act(async () => {
      setInputValue(bloodSelect, 'A+');
      radioNone.click();
      setInputValue(hbInput, '8.2');
      setInputValue(nameInput, 'Dr. Ade');
      setInputValue(phoneInput, '+234 801 234 5678');
    });

    const form = container.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/medical-id',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bloodType: 'A+',
          allergies: 'No known allergies',
          baselineHb: 8.2,
          physicianName: 'Dr. Ade',
          physicianPhone: '+234 801 234 5678',
        }),
      })
    );

    expect(onSaveSuccess).toHaveBeenCalledWith(mockSaved);
  });

  it('handles HTTP 401 session expiry explicitly with sign-in link and does not save', async () => {
    const onSaveSuccess = vi.fn();
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ code: 'UNAUTHENTICATED' }),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData: null,
          onSaveSuccess,
          onCancel: vi.fn(),
        })
      );
    });

    const radioNone = container.querySelector('input[value="NONE_KNOWN"]') as HTMLInputElement;
    await act(async () => {
      radioNone.click();
    });

    const form = container.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(container.textContent).toContain('Your session has expired. Please sign in again');
    const signInLink = container.querySelector('a[href="/auth?mode=login"]');
    expect(signInLink).not.toBeNull();
    expect(onSaveSuccess).not.toHaveBeenCalled();
  });

  it('handles server 500 error gracefully and allows retry without losing values', async () => {
    const onSaveSuccess = vi.fn();
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: () => Promise.resolve({ code: 'INTERNAL_ERROR', message: 'DB pool failed' }),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData: null,
          onSaveSuccess,
          onCancel: vi.fn(),
        })
      );
    });

    const radioNone = container.querySelector('input[value="NONE_KNOWN"]') as HTMLInputElement;
    const nameInput = container.querySelector('#medical-id-physician-name') as HTMLInputElement;
    await act(async () => {
      radioNone.click();
      setInputValue(nameInput, 'Dr. Bello');
    });

    const form = container.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(container.textContent).toContain('Unable to save Medical ID due to a server error');
    // Internal database message must NOT be shown
    expect(container.textContent).not.toContain('DB pool failed');
    // Input preserved for retry
    expect(nameInput.value).toBe('Dr. Bello');
    expect(onSaveSuccess).not.toHaveBeenCalled();
  });

  it('handles network failure cleanly', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'));
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData: null,
          onSaveSuccess: vi.fn(),
          onCancel: vi.fn(),
        })
      );
    });

    const radioNone = container.querySelector('input[value="NONE_KNOWN"]') as HTMLInputElement;
    await act(async () => {
      radioNone.click();
    });

    const form = container.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(container.textContent).toContain('Network connection error. Please check your connection');
  });

  it('calls onCancel when Cancel button is clicked', async () => {
    const onCancel = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(MedicalIdEditor, {
          initialData: null,
          onSaveSuccess: vi.fn(),
          onCancel,
        })
      );
    });

    const cancelBtn = container.querySelector('button[aria-label="Cancel editing Medical ID"]') as HTMLButtonElement;
    await act(async () => {
      cancelBtn.click();
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('ProfilePage with Medical ID Editor Integration', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('renders Edit button for existing Medical ID and toggles to editor on click', async () => {
    const mockProfile = {
      id: 'warrior-1',
      name: 'Amara Kalu',
      email: 'amara@example.com',
      role: 'WARRIOR',
      emailVerified: true,
      medicalId: {
        id: 'med-1',
        bloodType: 'O+',
        allergies: 'None known',
        baselineHb: 8.0,
        physicianName: 'Dr. Eze',
        physicianPhone: '+234 801 111 2222',
      },
      emergencyContacts: [],
    };

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/users/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockProfile),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(ProfilePage));
    });

    // View state
    expect(container.textContent).toContain('Blood type');
    expect(container.textContent).toContain('O+');

    const editBtn = container.querySelector('button[aria-label="Edit Medical ID"]') as HTMLButtonElement;
    expect(editBtn).not.toBeNull();

    // Toggle editor
    await act(async () => {
      editBtn.click();
    });

    // Editor should now be visible
    expect(container.querySelector('form[aria-label="Edit Emergency Medical ID"]')).not.toBeNull();

    // Cancel editing
    const cancelBtn = container.querySelector('button[aria-label="Cancel editing Medical ID"]') as HTMLButtonElement;
    await act(async () => {
      cancelBtn.click();
    });

    // View restored
    expect(container.querySelector('form[aria-label="Edit Emergency Medical ID"]')).toBeNull();
    expect(container.textContent).toContain('O+');
  });

  it('updates profile state and displays success notice ONLY after successful persisted response', async () => {
    const mockProfile = {
      id: 'warrior-1',
      name: 'Amara Kalu',
      email: 'amara@example.com',
      role: 'WARRIOR',
      emailVerified: true,
      medicalId: {
        id: 'med-1',
        bloodType: 'O+',
        allergies: 'None known',
        baselineHb: 8.0,
        physicianName: 'Dr. Eze',
        physicianPhone: '+234 801 111 2222',
      },
      emergencyContacts: [],
    };

    let postCallCount = 0;
    global.fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/users/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockProfile),
        });
      }
      if (url === '/api/medical-id' && init?.method === 'POST') {
        postCallCount++;
        if (postCallCount === 1) {
          // First attempt fails with 500
          return Promise.resolve({
            ok: false,
            status: 500,
            json: () => Promise.resolve({ code: 'SERVER_ERROR' }),
          });
        }
        // Second attempt succeeds
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              id: 'med-1',
              bloodType: 'B+',
              allergies: 'No known allergies',
              baselineHb: 8.5,
              physicianName: 'Dr. Eze',
              physicianPhone: '+234 801 111 2222',
            }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(ProfilePage));
    });

    // Click Edit
    const editBtn = container.querySelector('button[aria-label="Edit Medical ID"]') as HTMLButtonElement;
    await act(async () => {
      editBtn.click();
    });

    // Change blood type to B+
    const bloodSelect = container.querySelector('#medical-id-blood-type') as HTMLSelectElement;
    await act(async () => {
      setInputValue(bloodSelect, 'B+');
    });

    // Attempt 1: submit fails (HTTP 500)
    const form = container.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // Success notice must NOT be present
    expect(container.textContent).not.toContain('Emergency Medical ID saved successfully');
    // Error notice must be displayed
    expect(container.textContent).toContain('Unable to save Medical ID due to a server error');
    // Form must remain open
    expect(container.querySelector('form[aria-label="Edit Emergency Medical ID"]')).not.toBeNull();
    // Entered value (B+) must remain intact
    expect(bloodSelect.value).toBe('B+');

    // Attempt 2: submit succeeds
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // Form must close
    expect(container.querySelector('form[aria-label="Edit Emergency Medical ID"]')).toBeNull();
    // Success notice must now be displayed
    expect(container.textContent).toContain('Emergency Medical ID saved successfully');
    // View state must now reflect the new persisted value (B+)
    expect(container.textContent).toContain('B+');
  });
});
