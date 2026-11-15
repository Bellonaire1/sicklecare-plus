---
trigger: glob
---

# Design System Rules — Sickle Care+

This file governs how the design token system (`design-tokens.tokens.json`, compiled to CSS variables) is used in code. It does not redefine token values — those are locked in the token file itself and are sourced from Figma, not from this document.

## Token Tiers — Do Not Cross Them
The token system has two tiers. They are not interchangeable.

- **Primitive tokens** (`--primitive-collection-*`) are the raw palette and foundation values (e.g., `--primitive-collection-primary-color-palette-primary40`). These exist to build semantic roles from. **Never apply a primitive token directly to a UI element.** The token file itself states this explicitly — treat it as a hard rule, not a comment to skim past.
- **Color role tokens** (`--color-roles-*`) are the only tokens safe to apply directly to UI (e.g., `--color-roles-primary`, `--color-roles-on-primary`, `--color-roles-primary-container`). All component styling references these, never the primitives underneath them.

## No Hardcoded Values
- Never write a hex, RGB, or named color directly in a component or stylesheet. Every color used in the UI must resolve through a `--color-roles-*` variable.
- Never write a raw pixel value for spacing, font size, or line height where an equivalent token exists (see Typography and Spacing below). If no token covers a needed value, flag it — do not invent a one-off number.

## Brand Roles (Confirmed Against This Token File)
- **Primary** → `--color-roles-primary` (built from `--primitive-collection-key-color-group-primary-key-color`, Deep Teal Blue family)
- **Secondary** → `--color-roles-secondary` (Muted Grey-Teal family, per PRD Section 38 — matches the grey-teal palette in this token file)
- **Tertiary** → `--color-roles-tertiary` (Soft Lavender Purple family — matches PRD Section 38)
- **Error** → `--color-roles-error`, used only for genuine error/destructive states, never repurposed for warning or informational content.
- Each role has a matching `on-*` token (e.g., `--color-roles-on-primary`) for content sitting on top of that role's background, and a `*-container` / `on-*-container` pair for lower-emphasis surfaces. Always pair a background role with its matching `on-*` token — never mix a role token with a different role's `on-*` token.

## Surface Hierarchy
- Surface tokens now carry distinct values and represent an elevation/emphasis scale, from lowest to highest: `--color-roles-surface-container-low` → `--color-roles-surface-container` → `--color-roles-surface-container-high` → `--color-roles-surface-container-highest`. Use this ordering to express visual hierarchy (e.g., a card should sit on a container tier above the page background it's on).
- `--color-roles-surface` is the base page/screen background; `--color-roles-on-surface` and `--color-roles-on-surface-variant` are for primary and secondary content sitting directly on it.
- Do not use two different surface-container tiers interchangeably for the same UI role across the app (e.g., don't render a severity card on `container-high` in one screen and `container` in another) — pick one tier per component role and keep it consistent.

## Typography
- Use the typography scale exactly as defined: `display-large/medium/small`, `headline-large/medium/small`, `title-large/medium/small`, `body-large/medium/small`, `label-large/medium/small`. Each scale step carries its own font size, weight, line height, and letter spacing as a set — do not mix, e.g., a `headline-large` font size with a `body-medium` line height.
- Font family is `DM Sans` for every scale step in this file. Do not substitute a different font.
- Letter spacing values are negative for most display/headline/title/body steps and must be applied as-is (do not round to zero or drop them for convenience).

## Spacing
- Use the spacing scale tokens (`--spacing-collection-*`: no-spacing, extra-small (4), extra-extra-small-2 (2), small (8), medium (12), base-2 (16), large (20), extra-large (24), very-large (32)) for all padding, margin, and gap values.
- Do not introduce a spacing value outside this scale without flagging it first.

## Effects
- Shadows use the three defined effect tokens only: `--effect-soft-shadow`, `--effect-medium-shadow`, `--effect-hard-shadow`. Do not hand-write a `box-shadow` value.

## Accessibility (unchanged from PRD Section 37 — restated here for token-level enforcement)
- Contrast must be checked against the actual resolved token value being rendered, not the design mockup. With real surface values now in place, verify text/icon contrast against each surface-container tier separately — a combination that passes on `surface-container-low` will not automatically pass on `surface-container-highest`.
- Status and severity indicators never rely on color/token alone — pair with an icon and/or text label.
- The Emergency/SOS control remains a fixed, high-contrast, persistently reachable element (PRD Section 20) regardless of which surface tier sits behind it.