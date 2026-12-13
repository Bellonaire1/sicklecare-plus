import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import AuthPage from '@/app/auth/page';

const mockPush = vi.fn();
const mockReplace = vi.fn();
let currentMode = 'login';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
  useSearchParams: () => ({
    get: (key: string) => (key === 'mode' ? currentMode : null),
  }),
}));

// Enable React act environment for jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = input instanceof HTMLSelectElement
    ? window.HTMLSelectElement.prototype
    : window.HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Authentication Validation & Medical Claims (Unit Tests)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    currentMode = 'login';
    container = document.createElement('div');
    document.body.appendChild(container);

    // Mock global fetch for CSRF and auth
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/auth/csrf')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ csrfToken: 'mock-csrf-token' }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true }),
      });
    });
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  describe('Medical Claims & Copy Restraint', () => {
    it('does not contain unsupported clinical, crisis prevention, or offline claims', async () => {
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const text = container.textContent || '';

      // Unsupported claims must be absent
      expect(text).not.toContain('AI-assisted crisis prevention');
      expect(text).not.toContain('emergency response');
      expect(text).not.toContain('Offline Emergency Medical ID card');
      expect(text).not.toContain('crisis prediction');
      expect(text).not.toContain('dispatch');

      // Accurate, restrained claims must be present
      expect(text).toContain('Symptom tracking, care information, health education, and identity-verified Emergency Medical ID access');
      expect(text).toContain('Symptom, pain & hydration tracking');
      expect(text).toContain('Identity-verified Emergency Medical ID');
      expect(text).toContain('Care coordination for warriors & care teams');
    });
  });

  describe('Initial Pristine State', () => {
    it('renders Sign in form on initial load with zero field errors or error styling', async () => {
      currentMode = 'login';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const emailInput = container.querySelector('#login-email') as HTMLInputElement;
      const passwordInput = container.querySelector('#login-password') as HTMLInputElement;
      const submitBtn = container.querySelector('button[type="submit"]') as HTMLButtonElement;

      expect(emailInput).not.toBeNull();
      expect(passwordInput).not.toBeNull();

      // No error styling on initial load
      expect(emailInput.classList.contains('is-error')).toBe(false);
      expect(passwordInput.classList.contains('is-error')).toBe(false);
      expect(emailInput.getAttribute('aria-invalid')).toBe('false');
      expect(passwordInput.getAttribute('aria-invalid')).toBe('false');

      // No error messages rendered
      expect(container.querySelector('#login-email-error')).toBeNull();
      expect(container.querySelector('#login-password-error')).toBeNull();

      // Submit button is active and enabled
      expect(submitBtn).not.toBeNull();
      expect(submitBtn.disabled).toBe(false);
    });

    it('renders Register form on initial load with zero field errors', async () => {
      currentMode = 'register';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const nameInput = container.querySelector('#reg-name') as HTMLInputElement;
      const emailInput = container.querySelector('#reg-email') as HTMLInputElement;
      const passwordInput = container.querySelector('#reg-password') as HTMLInputElement;

      expect(nameInput).not.toBeNull();
      expect(nameInput.classList.contains('is-error')).toBe(false);
      expect(emailInput.classList.contains('is-error')).toBe(false);
      expect(passwordInput.classList.contains('is-error')).toBe(false);
      expect(container.querySelector('#reg-name-error')).toBeNull();
      expect(container.querySelector('#reg-email-error')).toBeNull();
    });
  });

  describe('Blur Validation Behavior', () => {
    it('shows error when email is blurred empty', async () => {
      currentMode = 'login';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const emailInput = container.querySelector('#login-email') as HTMLInputElement;

      await act(async () => {
        emailInput.focus();
        emailInput.blur();
      });

      expect(emailInput.classList.contains('is-error')).toBe(true);
      expect(emailInput.getAttribute('aria-invalid')).toBe('true');
      const errorMsg = container.querySelector('#login-email-error');
      expect(errorMsg).not.toBeNull();
      expect(errorMsg?.textContent).toContain('Email cannot be empty');
    });

    it('shows error when email is blurred with invalid format', async () => {
      currentMode = 'login';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const emailInput = container.querySelector('#login-email') as HTMLInputElement;

      await act(async () => {
        emailInput.focus();
        setInputValue(emailInput, 'invalid-email');
        emailInput.blur();
      });

      expect(emailInput.classList.contains('is-error')).toBe(true);
      const errorMsg = container.querySelector('#login-email-error');
      expect(errorMsg?.textContent).toContain('Enter a valid email address');
    });

    it('clears error when email is corrected with valid format', async () => {
      currentMode = 'login';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const emailInput = container.querySelector('#login-email') as HTMLInputElement;

      // Blur to trigger error
      await act(async () => {
        emailInput.focus();
        emailInput.blur();
      });
      expect(container.querySelector('#login-email-error')).not.toBeNull();

      // Enter valid email
      await act(async () => {
        setInputValue(emailInput, 'warrior@example.com');
      });

      expect(emailInput.classList.contains('is-error')).toBe(false);
      expect(container.querySelector('#login-email-error')).toBeNull();
    });
  });

  describe('Invalid Submit Handling', () => {
    it('validates all fields on invalid submit and focuses first invalid field', async () => {
      currentMode = 'login';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const emailInput = container.querySelector('#login-email') as HTMLInputElement;
      const form = container.querySelector('#panel-login') as HTMLFormElement;

      // Focus spy on email input
      const focusSpy = vi.spyOn(emailInput, 'focus');

      // Submit without filling fields
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      // Errors must appear on both empty fields
      expect(emailInput.classList.contains('is-error')).toBe(true);
      expect(container.querySelector('#login-email-error')?.textContent).toContain('Email cannot be empty');
      expect(container.querySelector('#login-password-error')?.textContent).toContain('Password cannot be empty');

      // First invalid field must receive focus
      expect(focusSpy).toHaveBeenCalled();
    });

    it('validates registration form on invalid submit and prevents network request', async () => {
      currentMode = 'register';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const form = container.querySelector('#panel-register') as HTMLFormElement;
      const nameInput = container.querySelector('#reg-name') as HTMLInputElement;
      const focusSpy = vi.spyOn(nameInput, 'focus');

      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      expect(nameInput.classList.contains('is-error')).toBe(true);
      expect(container.querySelector('#reg-name-error')?.textContent).toContain('Full Name cannot be empty');
      expect(container.querySelector('#reg-email-error')?.textContent).toContain('Email cannot be empty');
      expect(container.querySelector('#reg-password-error')?.textContent).toContain('Password cannot be empty');
      expect(container.querySelector('#reg-dob-error')?.textContent).toContain('Date of Birth cannot be empty');

      expect(focusSpy).toHaveBeenCalled();

      // Fetch must NOT have been called with register payload
      expect(global.fetch).not.toHaveBeenCalledWith('/api/auth/register', expect.anything());
    });

    it('keeps public registration Warrior-only without exposing a redundant role selector', async () => {
      currentMode = 'register';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      expect(container.querySelector('#reg-role')).toBeNull();

      await act(async () => {
        setInputValue(container.querySelector('#reg-name') as HTMLInputElement, 'Amara Osei');
        setInputValue(container.querySelector('#reg-email') as HTMLInputElement, 'amara@example.com');
        setInputValue(container.querySelector('#reg-password') as HTMLInputElement, 'ValidPassword123#');
        setInputValue(container.querySelector('#reg-dob') as HTMLInputElement, '2000-01-01');
      });

      await act(async () => {
        (container.querySelector('#panel-register') as HTMLFormElement).dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        );
      });

      expect(global.fetch).toHaveBeenCalledWith('/api/auth/register', expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"role":"WARRIOR"'),
      }));
    });

    it('clears registration name error once a two-word name is provided', async () => {
      currentMode = 'register';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const nameInput = container.querySelector('#reg-name') as HTMLInputElement;

      // Blur while empty to trigger error
      await act(async () => {
        nameInput.focus();
        nameInput.blur();
      });
      expect(container.querySelector('#reg-name-error')?.textContent).toContain('Full Name cannot be empty');

      // Type single name: error should update or persist
      await act(async () => {
        nameInput.focus();
        setInputValue(nameInput, 'Amara');
        nameInput.blur();
      });
      expect(container.querySelector('#reg-name-error')?.textContent).toContain('Please enter at least first and last name');

      // Type full name (two words)
      await act(async () => {
        setInputValue(nameInput, 'Amara Osei');
      });
      expect(container.querySelector('#reg-name-error')).toBeNull();
      expect(nameInput.classList.contains('is-error')).toBe(false);
    });

    it('toggles password visibility in both directions without submitting or clearing the password', async () => {
      currentMode = 'login';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const passwordInput = container.querySelector('#login-password') as HTMLInputElement;
      const form = container.querySelector('#panel-login') as HTMLFormElement;
      const submitSpy = vi.fn((event: Event) => event.preventDefault());
      form.addEventListener('submit', submitSpy);
      const toggleBtn = container.querySelector('.sc-password-toggle-btn') as HTMLButtonElement;

      // The control is available before typing, and the password starts masked.
      expect(toggleBtn).not.toBeNull();
      expect(passwordInput.type).toBe('password');
      expect(toggleBtn.getAttribute('aria-label')).toBe('Show password');

      await act(async () => {
        setInputValue(passwordInput, 'Secret123#');
      });

      expect(passwordInput.value).toBe('Secret123#');
      expect(passwordInput.type).toBe('password');

      await act(async () => {
        toggleBtn.click();
      });

      expect(passwordInput.type).toBe('text');
      expect(passwordInput.value).toBe('Secret123#');
      expect(toggleBtn.getAttribute('aria-label')).toBe('Hide password');
      expect(submitSpy).not.toHaveBeenCalled();

      await act(async () => {
        toggleBtn.click();
      });

      expect(passwordInput.type).toBe('password');
      expect(passwordInput.value).toBe('Secret123#');
      expect(toggleBtn.getAttribute('aria-label')).toBe('Show password');
      expect(submitSpy).not.toHaveBeenCalled();
    });

    it('uses a POST action for the native fallback so credentials cannot enter the URL', async () => {
      currentMode = 'login';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const loginForm = container.querySelector('#panel-login') as HTMLFormElement;
      const passwordInput = container.querySelector('#login-password') as HTMLInputElement;

      expect(loginForm.method).toBe('post');
      expect(loginForm.action).toBe(`${window.location.origin}/api/auth/login`);
      expect(passwordInput.name).toBe('password');
      expect(passwordInput.type).toBe('password');
    });

    it('ensures forms use noValidate to prevent native browser tooltip collisions', async () => {
      // Check login form
      currentMode = 'login';
      let root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const loginForm = container.querySelector('#panel-login') as HTMLFormElement;
      expect(loginForm).not.toBeNull();
      expect(loginForm.noValidate).toBe(true);

      // Verify required and type attributes are preserved on inputs for accessibility and autofill
      const loginEmail = container.querySelector('#login-email') as HTMLInputElement;
      const loginPassword = container.querySelector('#login-password') as HTMLInputElement;
      expect(loginEmail.required).toBe(true);
      expect(loginEmail.type).toBe('email');
      expect(loginPassword.required).toBe(true);

      // Check register form
      await act(async () => {
        root.unmount();
      });
      container.innerHTML = '';
      currentMode = 'register';
      root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const regForm = container.querySelector('#panel-register') as HTMLFormElement;
      expect(regForm).not.toBeNull();
      expect(regForm.noValidate).toBe(true);
      expect(regForm.method).toBe('post');
      expect(regForm.action).toBe(`${window.location.origin}/api/auth/register`);

      // Check forgot password form
      await act(async () => {
        root.unmount();
      });
      container.innerHTML = '';
      currentMode = 'forgot';
      root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const forgotForm = container.querySelector('form.auth-form') as HTMLFormElement;
      expect(forgotForm).not.toBeNull();
      expect(forgotForm.noValidate).toBe(true);
      expect(forgotForm.method).toBe('post');
      expect(forgotForm.action).toBe(`${window.location.origin}/api/auth/forgot-password`);

      const forgotEmail = container.querySelector('#forgot-email') as HTMLInputElement;
      await act(async () => {
        setInputValue(forgotEmail, 'warrior@example.com');
        forgotForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      expect(forgotForm.method).toBe('post');
      expect(forgotForm.action).toBe(`${window.location.origin}/api/auth/reset-password`);
    });

    it('submitting both fields empty on Sign In displays errors for both email and password and clears them on correction', async () => {
      currentMode = 'login';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const emailInput = container.querySelector('#login-email') as HTMLInputElement;
      const passwordInput = container.querySelector('#login-password') as HTMLInputElement;
      const form = container.querySelector('#panel-login') as HTMLFormElement;

      const emailFocusSpy = vi.spyOn(emailInput, 'focus');

      // Submit both empty
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      // Both fields must show errors simultaneously
      expect(container.querySelector('#login-email-error')?.textContent).toContain('Email cannot be empty');
      expect(container.querySelector('#login-password-error')?.textContent).toContain('Password cannot be empty');
      expect(emailInput.classList.contains('is-error')).toBe(true);
      expect(passwordInput.classList.contains('is-error')).toBe(true);
      expect(emailInput.getAttribute('aria-invalid')).toBe('true');
      expect(passwordInput.getAttribute('aria-invalid')).toBe('true');

      // First invalid field is focused
      expect(emailFocusSpy).toHaveBeenCalled();

      // No API call made
      expect(global.fetch).not.toHaveBeenCalledWith('/api/auth/login', expect.anything());

      // Correct password -> password error clears
      await act(async () => {
        setInputValue(passwordInput, 'validPass123!');
      });
      expect(container.querySelector('#login-password-error')).toBeNull();
      expect(passwordInput.classList.contains('is-error')).toBe(false);
      expect(passwordInput.getAttribute('aria-invalid')).toBe('false');

      // Email error persists until corrected
      expect(container.querySelector('#login-email-error')?.textContent).toContain('Email cannot be empty');

      // Correct email -> email error clears
      await act(async () => {
        setInputValue(emailInput, 'warrior@example.com');
      });
      expect(container.querySelector('#login-email-error')).toBeNull();
      expect(emailInput.classList.contains('is-error')).toBe(false);
      expect(emailInput.getAttribute('aria-invalid')).toBe('false');
    });

    it('supports keyboard submission and validates empty fields via form submission', async () => {
      currentMode = 'login';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const emailInput = container.querySelector('#login-email') as HTMLInputElement;
      const passwordInput = container.querySelector('#login-password') as HTMLInputElement;
      const form = container.querySelector('#panel-login') as HTMLFormElement;

      // Type email only, leaving password empty
      await act(async () => {
        setInputValue(emailInput, 'warrior@example.com');
      });

      const passwordFocusSpy = vi.spyOn(passwordInput, 'focus');

      // Submit form (simulating Enter in password field or form submission)
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      // Email is valid -> no error
      expect(container.querySelector('#login-email-error')).toBeNull();
      expect(emailInput.classList.contains('is-error')).toBe(false);

      // Password is empty -> custom error and focus
      expect(container.querySelector('#login-password-error')?.textContent).toContain('Password cannot be empty');
      expect(passwordInput.classList.contains('is-error')).toBe(true);
      expect(passwordFocusSpy).toHaveBeenCalled();
      expect(global.fetch).not.toHaveBeenCalledWith('/api/auth/login', expect.anything());

      // Now fill password and submit
      await act(async () => {
        setInputValue(passwordInput, 'ValidPassword123#');
      });

      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      // API call made with credentials
      expect(global.fetch).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'mock-csrf-token' },
        body: JSON.stringify({ email: 'warrior@example.com', password: 'ValidPassword123#' }),
      }));
    });

    it('handles Sign In / Register tab navigation and aria-selected state switching', async () => {
      currentMode = 'login';
      let root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const loginTab = container.querySelector('#tab-login') as HTMLButtonElement;
      const registerTab = container.querySelector('#tab-register') as HTMLButtonElement;

      expect(loginTab.getAttribute('aria-selected')).toBe('true');
      expect(registerTab.getAttribute('aria-selected')).toBe('false');
      expect(loginTab.classList.contains('auth-tab--active')).toBe(true);

      // Click Register tab
      await act(async () => {
        registerTab.click();
      });
      expect(mockReplace).toHaveBeenCalledWith('/auth?mode=register', { scroll: false });

      // Switch mode to register
      await act(async () => {
        root.unmount();
      });
      container.innerHTML = '';
      currentMode = 'register';
      root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const newLoginTab = container.querySelector('#tab-login') as HTMLButtonElement;
      const newRegisterTab = container.querySelector('#tab-register') as HTMLButtonElement;
      expect(newRegisterTab.getAttribute('aria-selected')).toBe('true');
      expect(newLoginTab.getAttribute('aria-selected')).toBe('false');
      expect(newRegisterTab.classList.contains('auth-tab--active')).toBe(true);
    });

    it('validates register correction flows for name characters, date of birth, and password complexity', async () => {
      currentMode = 'register';
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      const nameInput = container.querySelector('#reg-name') as HTMLInputElement;
      const dobInput = container.querySelector('#reg-dob') as HTMLInputElement;
      const form = container.querySelector('#panel-register') as HTMLFormElement;

      // Submit empty
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      expect(container.querySelector('#reg-name-error')?.textContent).toContain('Full Name cannot be empty');
      expect(container.querySelector('#reg-dob-error')?.textContent).toContain('Date of Birth cannot be empty');

      // Type non-letter characters in name
      await act(async () => {
        setInputValue(nameInput, 'Amara 123');
      });
      expect(container.querySelector('#reg-name-error')?.textContent).toContain('Full Name must use only letters');

      // Type valid name
      await act(async () => {
        setInputValue(nameInput, 'Amara Osei');
      });
      expect(container.querySelector('#reg-name-error')).toBeNull();

      // Enter DOB
      await act(async () => {
        setInputValue(dobInput, '1998-05-15');
      });
      expect(container.querySelector('#reg-dob-error')).toBeNull();
      expect(dobInput.classList.contains('is-error')).toBe(false);
    });

    it('does not display unavailable Google OAuth controls', async () => {
      currentMode = 'login';
      let root = createRoot(container);

      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      expect(container.querySelector('.auth-google-btn')).toBeNull();

      await act(async () => {
        root.unmount();
      });

      container.innerHTML = '';
      currentMode = 'register';
      root = createRoot(container);

      await act(async () => {
        root.render(React.createElement(AuthPage));
      });

      expect(container.querySelector('.auth-google-btn')).toBeNull();
    });
  });
});
