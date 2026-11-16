import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import EmergencyContactsManager, { EmergencyContact } from '@/components/EmergencyContactsManager';

// Enable React act environment for jsdom
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('EmergencyContactsManager Component (Unit & Interaction Tests)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('renders empty state and shows Add Contact button', async () => {
    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(EmergencyContactsManager, {
          contacts: [],
          onContactsChange: vi.fn(),
          showNotice: vi.fn(),
        })
      );
    });

    expect(container.textContent).toContain('No emergency contacts saved yet');
    const addBtn = container.querySelector('button[aria-label="Add Emergency Contact"]') as HTMLButtonElement;
    expect(addBtn).not.toBeNull();
  });

  it('renders contacts list with details, Edit and Delete buttons', async () => {
    const mockContacts: EmergencyContact[] = [
      { id: 'c1', name: 'Zainab Bello', phone: '+234 801 111 2222', relation: 'Sister' },
      { id: 'c2', name: 'Dr. Okon', phone: '+234 802 333 4444', relation: 'Physician' },
    ];

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(EmergencyContactsManager, {
          contacts: mockContacts,
          onContactsChange: vi.fn(),
          showNotice: vi.fn(),
        })
      );
    });

    expect(container.textContent).toContain('Zainab Bello');
    expect(container.textContent).toContain('Sister • +234 801 111 2222');
    expect(container.textContent).toContain('Dr. Okon');

    expect(container.querySelector('button[aria-label="Edit Zainab Bello"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="Delete Zainab Bello"]')).not.toBeNull();
  });

  it('validates Add form before submitting to the API', async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(EmergencyContactsManager, {
          contacts: [],
          onContactsChange: vi.fn(),
          showNotice: vi.fn(),
        })
      );
    });

    const addBtn = container.querySelector('button[aria-label="Add Emergency Contact"]') as HTMLButtonElement;
    await act(async () => {
      addBtn.click();
    });

    const form = container.querySelector('form[aria-label="Add Emergency Contact Form"]') as HTMLFormElement;
    expect(form).not.toBeNull();

    // Submit with empty fields
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Contact name is required');

    // Fill name, but invalid phone
    const nameInput = container.querySelector('#new-contact-name') as HTMLInputElement;
    const phoneInput = container.querySelector('#new-contact-phone') as HTMLInputElement;
    await act(async () => {
      setInputValue(nameInput, 'Ibrahim Bello');
      setInputValue(phoneInput, '123'); // invalid phone
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Enter a valid phone number');
  });

  it('successfully creates contact via POST /api/emergency-contacts', async () => {
    const onContactsChange = vi.fn();
    const showNotice = vi.fn();

    const created = {
      id: 'c-new',
      name: 'Ibrahim Bello',
      phone: '+234 801 234 5678',
      relation: 'Father',
    };

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: () => Promise.resolve(created),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(EmergencyContactsManager, {
          contacts: [],
          onContactsChange,
          showNotice,
        })
      );
    });

    const addBtn = container.querySelector('button[aria-label="Add Emergency Contact"]') as HTMLButtonElement;
    await act(async () => {
      addBtn.click();
    });

    const nameInput = container.querySelector('#new-contact-name') as HTMLInputElement;
    const phoneInput = container.querySelector('#new-contact-phone') as HTMLInputElement;
    const relationInput = container.querySelector('#new-contact-relation') as HTMLInputElement;

    await act(async () => {
      setInputValue(nameInput, 'Ibrahim Bello');
      setInputValue(phoneInput, '+234 801 234 5678');
      setInputValue(relationInput, 'Father');
    });

    const form = container.querySelector('form[aria-label="Add Emergency Contact Form"]') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/emergency-contacts',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Ibrahim Bello',
          phone: '+234 801 234 5678',
          relation: 'Father',
        }),
      })
    );

    expect(onContactsChange).toHaveBeenCalledWith([created]);
    expect(showNotice).toHaveBeenCalledWith('success', 'Emergency contact added successfully.');
    // Add form should close
    expect(container.querySelector('form[aria-label="Add Emergency Contact Form"]')).toBeNull();
  });

  it('opens edit form prefilled, submits to PUT /api/emergency-contacts/[id] and updates list', async () => {
    const onContactsChange = vi.fn();
    const showNotice = vi.fn();

    const initialContact: EmergencyContact = {
      id: 'c1',
      name: 'Ibrahim Bello',
      phone: '+234 801 234 5678',
      relation: 'Father',
    };

    const updatedContact = {
      ...initialContact,
      name: 'Alhaji Ibrahim Bello',
      phone: '+234 801 999 8888',
    };

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve(updatedContact),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(EmergencyContactsManager, {
          contacts: [initialContact],
          onContactsChange,
          showNotice,
        })
      );
    });

    const editBtn = container.querySelector('button[aria-label="Edit Ibrahim Bello"]') as HTMLButtonElement;
    await act(async () => {
      editBtn.click();
    });

    const nameInput = container.querySelector('#edit-name-c1') as HTMLInputElement;
    const phoneInput = container.querySelector('#edit-phone-c1') as HTMLInputElement;

    expect(nameInput.value).toBe('Ibrahim Bello');
    expect(phoneInput.value).toBe('+234 801 234 5678');

    await act(async () => {
      setInputValue(nameInput, 'Alhaji Ibrahim Bello');
      setInputValue(phoneInput, '+234 801 999 8888');
    });

    const form = container.querySelector('form[aria-label="Edit Ibrahim Bello"]') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/emergency-contacts/c1',
      expect.objectContaining({
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Alhaji Ibrahim Bello',
          phone: '+234 801 999 8888',
          relation: 'Father',
        }),
      })
    );

    expect(onContactsChange).toHaveBeenCalledWith([updatedContact]);
    expect(showNotice).toHaveBeenCalledWith('success', 'Emergency contact updated successfully.');
  });

  it('prompts confirmation on Delete and removes contact ONLY after confirmed server deletion', async () => {
    const onContactsChange = vi.fn();
    const showNotice = vi.fn();

    const contact: EmergencyContact = {
      id: 'c1',
      name: 'Ibrahim Bello',
      phone: '+234 801 234 5678',
      relation: 'Father',
    };

    let deleteCallCount = 0;
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/emergency-contacts/c1' && init?.method === 'DELETE') {
        deleteCallCount++;
        if (deleteCallCount === 1) {
          // Attempt 1 fails
          return Promise.resolve({
            ok: false,
            status: 500,
            json: () => Promise.resolve({ code: 'SERVER_ERROR' }),
          });
        }
        // Attempt 2 succeeds
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(EmergencyContactsManager, {
          contacts: [contact],
          onContactsChange,
          showNotice,
        })
      );
    });

    // Click delete trigger
    const deleteBtn = container.querySelector('button[aria-label="Delete Ibrahim Bello"]') as HTMLButtonElement;
    await act(async () => {
      deleteBtn.click();
    });

    // Confirmation prompt must appear
    expect(container.textContent).toContain('Delete contact "Ibrahim Bello"? Are you sure?');

    const confirmBtn = container.querySelector('button[aria-label="Confirm delete contact Ibrahim Bello"]') as HTMLButtonElement;

    // Attempt 1: Server fails with 500
    await act(async () => {
      confirmBtn.click();
    });

    // Contact must NOT have been removed from list
    expect(onContactsChange).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Unable to delete contact due to a server error');

    // Attempt 2: Server succeeds with 200
    await act(async () => {
      confirmBtn.click();
    });

    // Contact is now removed from list
    expect(onContactsChange).toHaveBeenCalledWith([]);
    expect(showNotice).toHaveBeenCalledWith('success', 'Emergency contact removed successfully.');
  });

  it('handles 401 session expiry explicitly with sign-in link', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ code: 'UNAUTHENTICATED' }),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(EmergencyContactsManager, {
          contacts: [],
          onContactsChange: vi.fn(),
          showNotice: vi.fn(),
        })
      );
    });

    const addBtn = container.querySelector('button[aria-label="Add Emergency Contact"]') as HTMLButtonElement;
    await act(async () => {
      addBtn.click();
    });

    const nameInput = container.querySelector('#new-contact-name') as HTMLInputElement;
    const phoneInput = container.querySelector('#new-contact-phone') as HTMLInputElement;
    const relationInput = container.querySelector('#new-contact-relation') as HTMLInputElement;

    await act(async () => {
      setInputValue(nameInput, 'Ibrahim Bello');
      setInputValue(phoneInput, '+234 801 234 5678');
      setInputValue(relationInput, 'Father');
    });

    const form = container.querySelector('form[aria-label="Add Emergency Contact Form"]') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(container.textContent).toContain('Your session has expired. Please sign in again');
    expect(container.querySelector('a[href="/auth?mode=login"]')).not.toBeNull();
  });

  it('cancel button on add form clears inputs and closes form without submitting', async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(EmergencyContactsManager, {
          contacts: [],
          onContactsChange: vi.fn(),
          showNotice: vi.fn(),
        })
      );
    });

    const addBtn = container.querySelector('button[aria-label="Add Emergency Contact"]') as HTMLButtonElement;
    await act(async () => {
      addBtn.click();
    });

    expect(container.querySelector('form[aria-label="Add Emergency Contact Form"]')).not.toBeNull();

    const cancelBtn = container.querySelector('button[aria-label="Cancel adding contact"]') as HTMLButtonElement;
    await act(async () => {
      cancelBtn.click();
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.querySelector('form[aria-label="Add Emergency Contact Form"]')).toBeNull();
  });
});
