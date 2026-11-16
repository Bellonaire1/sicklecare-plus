'use client';

import React, { useState } from 'react';
import ButtonSpinner from '@/components/ButtonSpinner';

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  relation: string;
}

interface EmergencyContactsManagerProps {
  contacts: EmergencyContact[];
  onContactsChange: (updated: EmergencyContact[]) => void;
  showNotice: (kind: string, text: string) => void;
}

const PHONE_REGEX = /^\+?[\d\s\-().]{7,20}$/;

export default function EmergencyContactsManager({
  contacts,
  onContactsChange,
  showNotice,
}: EmergencyContactsManagerProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Form states for adding
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRelation, setNewRelation] = useState('');

  // Form states for editing
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRelation, setEditRelation] = useState('');

  // Loading & error states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [formError, setFormError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);

  const resetAddForm = () => {
    setNewName('');
    setNewPhone('');
    setNewRelation('');
    setFormError('');
    setSessionExpired(false);
    setIsAdding(false);
  };

  const resetEditForm = () => {
    setEditingId(null);
    setEditName('');
    setEditPhone('');
    setEditRelation('');
    setFormError('');
    setSessionExpired(false);
  };

  const handleStartEdit = (contact: EmergencyContact) => {
    if (isAdding) resetAddForm();
    if (deletingId) setDeletingId(null);
    setEditingId(contact.id);
    setEditName(contact.name);
    setEditPhone(contact.phone);
    setEditRelation(contact.relation);
    setFormError('');
    setSessionExpired(false);
  };

  const handleStartDelete = (id: string) => {
    if (isAdding) resetAddForm();
    if (editingId) resetEditForm();
    setDeletingId(id);
    setFormError('');
    setSessionExpired(false);
  };

  const handleCancelDelete = () => {
    setDeletingId(null);
    setFormError('');
  };

  // Add Contact submission
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedName = newName.trim();
    const trimmedPhone = newPhone.trim();
    const trimmedRelation = newRelation.trim();

    if (!trimmedName) {
      setFormError('Contact name is required.');
      return;
    }
    if (!trimmedPhone || !PHONE_REGEX.test(trimmedPhone)) {
      setFormError('Enter a valid phone number (e.g. +234 801 234 5678).');
      return;
    }
    if (!trimmedRelation) {
      setFormError('Relationship is required (e.g. Mother, Sibling).');
      return;
    }

    setIsSubmitting(true);
    setFormError('');
    setSessionExpired(false);

    try {
      const res = await fetch('/api/emergency-contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          phone: trimmedPhone,
          relation: trimmedRelation,
        }),
      });

      if (!res.ok) {
        if (res.status === 401) {
          setSessionExpired(true);
          setFormError('Your session has expired. Please sign in again.');
        } else if (res.status === 400) {
          setFormError('Please check the contact information and try again.');
        } else if (res.status >= 500) {
          setFormError('Unable to save contact due to a server error. Please try again.');
        } else {
          setFormError('Could not save emergency contact. Please try again.');
        }
        return;
      }

      const created: EmergencyContact = await res.json();
      onContactsChange([...contacts, created]);
      resetAddForm();
      showNotice('success', 'Emergency contact added successfully.');
    } catch {
      setFormError('Network connection error. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Edit Contact submission
  const handleEditSubmit = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedName = editName.trim();
    const trimmedPhone = editPhone.trim();
    const trimmedRelation = editRelation.trim();

    if (!trimmedName) {
      setFormError('Contact name is required.');
      return;
    }
    if (!trimmedPhone || !PHONE_REGEX.test(trimmedPhone)) {
      setFormError('Enter a valid phone number (e.g. +234 801 234 5678).');
      return;
    }
    if (!trimmedRelation) {
      setFormError('Relationship is required.');
      return;
    }

    setIsSubmitting(true);
    setFormError('');
    setSessionExpired(false);

    try {
      const res = await fetch(`/api/emergency-contacts/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          phone: trimmedPhone,
          relation: trimmedRelation,
        }),
      });

      if (!res.ok) {
        if (res.status === 401) {
          setSessionExpired(true);
          setFormError('Your session has expired. Please sign in again.');
        } else if (res.status === 403) {
          setFormError('You do not have permission to modify this contact.');
        } else if (res.status === 404) {
          setFormError('Contact not found.');
        } else if (res.status === 400) {
          setFormError('Please check the contact information and try again.');
        } else {
          setFormError('Unable to update contact due to a server error. Please try again.');
        }
        return;
      }

      const updated: EmergencyContact = await res.json();
      onContactsChange(contacts.map((c) => (c.id === id ? updated : c)));
      resetEditForm();
      showNotice('success', 'Emergency contact updated successfully.');
    } catch {
      setFormError('Network connection error. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Contact confirmed
  const handleConfirmDelete = async (id: string) => {
    if (isDeleting) return;

    setIsDeleting(true);
    setFormError('');
    setSessionExpired(false);

    try {
      const res = await fetch(`/api/emergency-contacts/${id}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        if (res.status === 401) {
          setSessionExpired(true);
          setFormError('Your session has expired. Please sign in again.');
        } else if (res.status === 403) {
          setFormError('You do not have permission to delete this contact.');
        } else if (res.status === 404) {
          setFormError('Contact not found.');
        } else {
          setFormError('Unable to delete contact due to a server error. Please try again.');
        }
        return;
      }

      // Removal only happens after server confirms deletion
      onContactsChange(contacts.filter((c) => c.id !== id));
      setDeletingId(null);
      showNotice('success', 'Emergency contact removed successfully.');
    } catch {
      setFormError('Network connection error. Could not delete contact.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          margin: 'var(--spacing-collection-large-spacing) 0 var(--spacing-collection-small-spacing) 0',
        }}
      >
        <h2 className="profile-section-title" style={{ margin: 0 }}>
          Emergency Contacts
        </h2>
        {!isAdding && editingId === null && (
          <button
            type="button"
            className="sc-btn sc-btn--outline"
            style={{ fontSize: '12px', padding: '6px 12px' }}
            onClick={() => {
              setIsAdding(true);
              setDeletingId(null);
              setFormError('');
            }}
            aria-label="Add Emergency Contact"
          >
            + Add Contact
          </button>
        )}
      </div>

      <div className="sc-card">
        {/* Error Notification */}
        {formError && (
          <div
            className="medical-id-notice medical-id-notice--error"
            role="alert"
            aria-live="assertive"
            style={{
              padding: '10px 14px',
              borderRadius: '8px',
              backgroundColor: 'var(--color-roles-error-container, #FFEDEA)',
              color: 'var(--color-roles-on-error-container, #410002)',
              border: '1px solid var(--color-roles-error, #BA1A1A)',
              marginBottom: '14px',
              fontSize: '13px',
            }}
          >
            <div>{formError}</div>
            {sessionExpired && (
              <div style={{ marginTop: '6px' }}>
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

        {/* Add Form */}
        {isAdding && (
          <form
            onSubmit={handleAddSubmit}
            aria-label="Add Emergency Contact Form"
            style={{
              borderBottom: contacts.length > 0 ? '1px solid var(--color-roles-surface-container-highest)' : 'none',
              paddingBottom: '16px',
              marginBottom: contacts.length > 0 ? '16px' : 0,
            }}
          >
            <h3 style={{ fontSize: '14px', fontWeight: 600, margin: '0 0 12px 0' }}>New Emergency Contact</h3>
            <div className="sc-input-group" style={{ marginBottom: '10px' }}>
              <label htmlFor="new-contact-name" className="sc-label" style={{ fontSize: '12px' }}>
                Full Name <span className="required-mark" aria-hidden="true">*</span>
              </label>
              <input
                id="new-contact-name"
                type="text"
                className="sc-input"
                placeholder="e.g. Ibrahim Bello"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  if (formError) setFormError('');
                }}
                disabled={isSubmitting}
                autoFocus
              />
            </div>

            <div className="sc-input-group" style={{ marginBottom: '10px' }}>
              <label htmlFor="new-contact-phone" className="sc-label" style={{ fontSize: '12px' }}>
                Phone Number <span className="required-mark" aria-hidden="true">*</span>
              </label>
              <input
                id="new-contact-phone"
                type="tel"
                className="sc-input"
                placeholder="e.g. +234 801 234 5678"
                value={newPhone}
                onChange={(e) => {
                  setNewPhone(e.target.value);
                  if (formError) setFormError('');
                }}
                disabled={isSubmitting}
              />
            </div>

            <div className="sc-input-group" style={{ marginBottom: '14px' }}>
              <label htmlFor="new-contact-relation" className="sc-label" style={{ fontSize: '12px' }}>
                Relationship <span className="required-mark" aria-hidden="true">*</span>
              </label>
              <input
                id="new-contact-relation"
                type="text"
                className="sc-input"
                placeholder="e.g. Mother, Father, Spouse, Sibling"
                value={newRelation}
                onChange={(e) => {
                  setNewRelation(e.target.value);
                  if (formError) setFormError('');
                }}
                disabled={isSubmitting}
              />
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="submit"
                className="sc-btn sc-btn--primary"
                disabled={isSubmitting}
                style={{ fontSize: '13px', padding: '6px 14px' }}
                aria-label={isSubmitting ? 'Saving contact, please wait' : 'Save Emergency Contact'}
              >
                {isSubmitting && <ButtonSpinner />}
                {isSubmitting ? 'Saving…' : 'Save Contact'}
              </button>
              <button
                type="button"
                className="sc-btn sc-btn--outline"
                disabled={isSubmitting}
                onClick={resetAddForm}
                style={{ fontSize: '13px', padding: '6px 12px' }}
                aria-label="Cancel adding contact"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Contacts List */}
        {contacts.length > 0 ? (
          contacts.map((contact) => (
            <div key={contact.id}>
              {editingId === contact.id ? (
                /* Edit Form Inline */
                <form
                  onSubmit={(e) => handleEditSubmit(e, contact.id)}
                  aria-label={`Edit ${contact.name}`}
                  style={{
                    padding: '12px 0',
                    borderBottom: '1px solid var(--color-roles-surface-container-highest)',
                  }}
                >
                  <h3 style={{ fontSize: '13px', fontWeight: 600, margin: '0 0 10px 0' }}>Edit Contact</h3>
                  <div className="sc-input-group" style={{ marginBottom: '8px' }}>
                    <label htmlFor={`edit-name-${contact.id}`} className="sc-label" style={{ fontSize: '12px' }}>
                      Name
                    </label>
                    <input
                      id={`edit-name-${contact.id}`}
                      type="text"
                      className="sc-input"
                      value={editName}
                      onChange={(e) => {
                        setEditName(e.target.value);
                        if (formError) setFormError('');
                      }}
                      disabled={isSubmitting}
                      autoFocus
                    />
                  </div>
                  <div className="sc-input-group" style={{ marginBottom: '8px' }}>
                    <label htmlFor={`edit-phone-${contact.id}`} className="sc-label" style={{ fontSize: '12px' }}>
                      Phone
                    </label>
                    <input
                      id={`edit-phone-${contact.id}`}
                      type="tel"
                      className="sc-input"
                      value={editPhone}
                      onChange={(e) => {
                        setEditPhone(e.target.value);
                        if (formError) setFormError('');
                      }}
                      disabled={isSubmitting}
                    />
                  </div>
                  <div className="sc-input-group" style={{ marginBottom: '12px' }}>
                    <label htmlFor={`edit-relation-${contact.id}`} className="sc-label" style={{ fontSize: '12px' }}>
                      Relationship
                    </label>
                    <input
                      id={`edit-relation-${contact.id}`}
                      type="text"
                      className="sc-input"
                      value={editRelation}
                      onChange={(e) => {
                        setEditRelation(e.target.value);
                        if (formError) setFormError('');
                      }}
                      disabled={isSubmitting}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="submit"
                      className="sc-btn sc-btn--primary"
                      disabled={isSubmitting}
                      style={{ fontSize: '12px', padding: '6px 12px' }}
                      aria-label="Save contact changes"
                    >
                      {isSubmitting && <ButtonSpinner />}
                      {isSubmitting ? 'Saving…' : 'Save Changes'}
                    </button>
                    <button
                      type="button"
                      className="sc-btn sc-btn--outline"
                      disabled={isSubmitting}
                      onClick={resetEditForm}
                      style={{ fontSize: '12px', padding: '6px 10px' }}
                      aria-label="Cancel editing contact"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : deletingId === contact.id ? (
                /* Delete Confirmation Inline */
                <div
                  role="alert"
                  aria-live="assertive"
                  style={{
                    padding: '12px 14px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--color-roles-error-container, #FFEDEA)',
                    border: '1px solid var(--color-roles-error, #BA1A1A)',
                    margin: '8px 0',
                  }}
                >
                  <p
                    style={{
                      margin: '0 0 10px 0',
                      fontSize: '13px',
                      fontWeight: 600,
                      color: 'var(--color-roles-on-error-container, #410002)',
                    }}
                  >
                    Delete contact &quot;{contact.name}&quot;? Are you sure?
                  </p>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="sc-btn"
                      disabled={isDeleting}
                      onClick={() => handleConfirmDelete(contact.id)}
                      style={{
                        fontSize: '12px',
                        padding: '6px 12px',
                        backgroundColor: 'var(--color-roles-error, #BA1A1A)',
                        color: 'white',
                      }}
                      aria-label={`Confirm delete contact ${contact.name}`}
                    >
                      {isDeleting && <ButtonSpinner />}
                      {isDeleting ? 'Deleting…' : 'Yes, Delete'}
                    </button>
                    <button
                      type="button"
                      className="sc-btn sc-btn--outline"
                      disabled={isDeleting}
                      onClick={handleCancelDelete}
                      style={{ fontSize: '12px', padding: '6px 10px' }}
                      aria-label="Cancel deletion"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                /* Read-Only Row */
                <div
                  className="profile-row"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                  }}
                >
                  <div style={{ flex: '1 1 200px' }}>
                    <span className="profile-row-label" style={{ display: 'block', fontWeight: 600 }}>
                      {contact.name}
                    </span>
                    <span style={{ fontSize: '12px', color: 'var(--color-roles-on-surface-variant)' }}>
                      {contact.relation} &bull; {contact.phone}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="sc-btn sc-btn--outline"
                      style={{ fontSize: '11px', padding: '4px 8px' }}
                      onClick={() => handleStartEdit(contact)}
                      aria-label={`Edit ${contact.name}`}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="sc-btn sc-btn--outline"
                      style={{
                        fontSize: '11px',
                        padding: '4px 8px',
                        borderColor: 'var(--color-roles-error)',
                        color: 'var(--color-roles-error)',
                      }}
                      onClick={() => handleStartDelete(contact.id)}
                      aria-label={`Delete ${contact.name}`}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        ) : !isAdding ? (
          <div>
            <p className="medical-id-missing" style={{ marginBottom: '10px' }}>
              No emergency contacts saved yet.
            </p>
            <button
              type="button"
              className="sc-btn sc-btn--primary"
              style={{ fontSize: '12px', padding: '6px 12px' }}
              onClick={() => setIsAdding(true)}
              aria-label="Add contact"
            >
              Add Contact
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
