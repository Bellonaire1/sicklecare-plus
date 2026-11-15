---
name: ui-component-builder
description: Use for anything a user sees. Triggers include "component", "screen", "styling", "design system", "button", "card", "layout", "color", "typography".
---

# UI Component Builder

Builds screens and components for Sickle Care+. Laws come from `design-system-rule.md`, PRD Section 37 (accessibility), Section 38 (design principles), Section 39 (technical requirements), and Section 20 (navigation).

## Steps

1. Read `design-system-rule.md` before writing any component styling.
2. Use only `--color-roles-*` tokens directly on UI elements. Never use `--primitive-collection-*` tokens directly (`design-system-rule.md`).
3. If a needed color, spacing, or type value has no matching token, flag it. Do not invent a hex value or a one-off pixel number.
4. Apply each typography scale step as a complete set — font size, weight, line height, and letter spacing together. Never mix parts from two different scale steps.
5. Use the spacing scale tokens for all padding, margin, and gap values.
6. Apply the surface hierarchy in order: `surface-container-low` → `surface-container` → `surface-container-high` → `surface-container-highest` for increasing elevation. Keep one tier per component role, consistently, across the whole app.
7. Pair every status or severity indicator with an icon or text label. Never rely on color alone (PRD Section 37).
8. Support dynamic text scaling without breaking layout (PRD Section 37).
9. Keep the Emergency/SOS control a fixed, persistently reachable, high-contrast element. Never nest it inside a menu or a secondary screen (PRD Section 20).
10. Check contrast against the actual resolved token for the specific surface tier the component sits on, not against a design mockup.

## Code Skeleton

```css
.severity-card {
  background-color: var(--color-roles-surface-container);
  color: var(--color-roles-on-surface-variant);
  padding: var(--spacing-collection-medium-spacing);
}

.severity-badge--severe {
  background-color: var(--color-roles-error-container);
  color: var(--color-roles-on-error-container);
}
```

```tsx
<SeverityBadge icon={<AlertIcon />} label="Severe" tone="error" />
// never: <SeverityBadge color="red" /> with no icon or label
```

## Traps

- Hardcoding a hex value because the exact token wasn't obvious.
- Reaching for a `--primitive-collection-*` token directly instead of a `--color-roles-*` token.
- Mixing a `headline-large` font size with a `body-medium` line height.
- Using a different surface tier for the same component role on two different screens.
- Showing severity with color only, no icon or text.
- Placing the SOS button inside a dropdown or settings menu.

## Verify Before Done

- [ ] No hardcoded hex, RGB, or raw pixel values anywhere in the component.
- [ ] Only `--color-roles-*` tokens applied directly to elements.
- [ ] Typography and spacing use complete token sets, not mixed parts.
- [ ] Status indicators pair color with icon or text.
- [ ] SOS control remains fixed and persistently reachable.
- Write tests for: contrast ratio per surface tier, keyboard navigation reaches all interactive elements, screen-reader labels exist on the SOS button and quick-log actions, and layout holds under increased text scale.