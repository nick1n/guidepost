# UI conventions

Preserve Guidepost's voice, atmosphere, domain language, visuals, and playful interactions. Thematic copy and interaction metaphors are intentional. Broader changes require an explicit redesign request.

## Landing page

[+page.svelte](../src/routes/+page.svelte) is the tool directory. Keep it lightweight, dark, and mobile-first. On mobile, the header sits above the navigation and aligns right. At the wide breakpoint, it stays fixed in the bottom-left and aligns left, with navigation on the right.

The window owns scrolling as the link list grows; do not add a navigation scrolling container. Preserve the full-bleed warm glow, pointer or device-orientation movement, flicker, slow pulse, and reduced-motion behavior unless a redesign changes them. This page may override the global stable scrollbar gutter for edge-to-edge backgrounds.

## Svelte

Use Svelte 5 runes and callback props.

Prefer `SvelteSet` and `SvelteMap` from `svelte/reactivity` for mutable collections in `.svelte`, `.svelte.ts`, and `.svelte.js` files. Prefer native `Set` and `Map` in plain TypeScript. Keep existing autofixer-compliant choices unless a specific correctness or performance issue warrants a change.

Keep a prop shape inline when the full `$props()` declaration fits on one line. If the declaration wraps, including when the destructuring wraps, move the shape into a local `Props` interface. Use a type alias for shapes an interface cannot express, such as a union. Existing named types and standalone utility types such as `Omit` can be used directly.

Keep `if`, `each`, and `key` blocks inline when they fit on one line. In multiline blocks, put block markers, including `{:else}` and `{:else if ...}`, on their own lines and indent the body.

Use the shared [Select component](../src/lib/components/ui/Select.svelte) for single-choice dropdowns. Supply native options and an associated label. The component provides the settings menu styling and native keyboard and touch behavior.
Use `variant="dark"` when the dropdown should match the text input background.

For UI refactors, use the [UI refactor skill](../.agents/skills/ui-refactor/SKILL.md) to capture and compare working-tree behavior.

Use event shorthand when a local handler matches the attribute, including on `<svelte:window>` and `<svelte:document>`. Name handlers used by only one binding after that event. Keep explicit attributes for argument passing, event transformations, propagation control, or shared/imported handlers with meaningful names. Do not rename domain handlers to force shorthand. Move multiline inline handlers into `<script>`.

Use `$effect` only when external synchronization must rerun as reactive values change and cannot be expressed through declarative markup, derived values, or event handlers. Explain why reactive reruns are necessary in a preceding comment.

Use class arrays for conditional classes, such as `class={["item", active && "is-active"]}`. Avoid template strings and do not add `class:` directives.

## Browser support

Verify native features required for behavior in stable Chrome, Edge, Firefox, and Safari. Use progressive enhancement for optional visuals with a working fallback, such as the `border-radius` fallback for [`corner-shape`](../README.md#known-warnings).

## Accessibility

Use semantic HTML; add ARIA only for names, descriptions, states, or relationships HTML cannot express. Prefer visible labels; use `aria-label` only without a suitable visible label and `aria-describedby` for supplemental information. Referenced IDs must be unique and present. Do not substitute `title` for an accessible name or description.

Hide non-focusable decorative icons and effects with `aria-hidden="true"`. Never hide focusable elements or their ancestors. Informative icons need a text equivalent.

## Styling

Keep interface copy useful and consistent with the site's character. Avoid decorative eyebrow labels and filler;
thematic language that supports the experience is not filler.

Keep surrounding content stable during loading and feedback. Reserve space or use overlays; label changes must not resize controls.
Verify idle, pending, and completed states at narrow and wide widths.

Never use all-uppercase text in interface designs. Use sentence case for headings, labels, buttons, and navigation; do not apply `text-transform: uppercase` or manually capitalize entire words for visual emphasis.

Use scoped styles for layout, spacing, typography, and interaction. Use UnoCSS for icons. Migrate existing layout utilities when touching those components. Use Svelte class arrays without adding Tailwind, `clsx`, `tailwind-merge`, or `cn`.

Use the shared `.full-width` class in [app.css](../src/app.css) when an element should fill its container's inline size. Scoped styles can override it.

Native fields use the defaults in [app.css](../src/app.css). Use scoped CSS for field layout and any local overrides.
Shared app controls live in the [UI components folder](../src/lib/components/ui/).
Use [Field](../src/lib/components/ui/Field.svelte) for a control with a visible label, supporting text, or a value readout.
Pass the snippet's `id` to the control and use `describedBy` for its `aria-describedby` when the field has help text.
Pass `inline` for checkbox fields with the control beside its label.
Use [Button](../src/lib/components/ui/Button.svelte) for standard actions and choose a `primary` or `destructive` variant where appropriate.
Pass `href` to Button for navigation that needs the same appearance.
Use [SegmentedControl](../src/lib/components/ui/SegmentedControl.svelte) for a short single-choice group with visible options and native radio keyboard behavior.
Use [Slider](../src/lib/components/ui/Slider.svelte) for a labeled numeric range with a visible value.
Use [FilePicker](../src/lib/components/ui/FilePicker.svelte) for single-file selection. Provide button content or call `choose()` from an existing menu action.
Set `dropHint` to enable dropping a file on the button. The caller supplies the current filename and busy state when needed.
Use [Accordion](../src/lib/components/ui/Accordion.svelte) for expandable sections with a native summary and shared focus and chevron styling.
Pass a `title` and an optional `detail` for the right-aligned text.
Use `settings-group` on settings fieldsets to share legend styling.

### Control states

Use the shared `--control-*` color tokens in [app.css](../src/app.css) for buttons, fields, and selection controls.
Use `--control-border` for the resting border color of neutral buttons, inputs, selects, and field-like triggers.
On hover, neutral buttons lighten their fill and border, and fields lighten their border. Selected toggles and segments keep
their accent border and lighten their tinted fill. Accordion headers show the blue tint on hover and rest transparent.
Primary and destructive buttons lighten the fill within their own color family.

Limit hover styles to enabled controls inside `@media (hover: hover)`. Use the shared `:focus-visible` outline for keyboard focus,
and use `--transition-colors` for state changes so they respect reduced motion. Check text and placeholder contrast against each
state's actual fill, including disabled text. Keep selection visible when focus or the pointer moves away.

### Selectors and markup

- Use top-level, unqualified tag selectors when an element is unique or all instances share styling. Svelte provides scope; avoid root wrappers or qualified tags solely for scoping.
- Use short purpose-based classes when instances differ, styles span tags, or a stable hook is clearer. Use at most two classes per element where possible: a role plus a state, variant, or icon. Do not replace useful classes with positional selectors.
- Keep selectors shallow and low-specificity, usually with at most two classes; avoid mirroring markup or nesting type selectors.
- Use native nesting for the same subject's pseudo-elements, states, and variants, such as `&:hover` or `&.accent-primary`. Prefer one nesting level; a second is acceptable for a closely related variant state. Do not flatten or nest mechanically.
- Use modern pseudo-classes such as `:is()` and `:where()` and logical properties such as `inline-size`, `block-size`, and `margin-inline`.

### Declarations and responsive layout

Prefer modern CSS and native features. Add workarounds or optimizations only for verified support or profiling needs.

Use multiples of `0.125rem` for all `rem` values, including tokens, inline styles, and CSS math functions. Gradient stops and shadow values are exempt. When adjusting values, preserve dependent sizing and visible gradient bands.

Every declaration must affect a supported layout or state. Avoid repeating inherited fonts/colors, preflight resets, or sizing/alignment supplied by normal block/grid layout. Do not add `position`, `z-index`, `overflow`, `isolation`, `contain`, `will-change`, or `pointer-events` defensively; each needs a specific purpose. Preserve companion declarations required for that behavior.

Remove obsolete declarations and tokens when touching a rule. Verify base and wide layouts, interaction, and reduced motion before removing apparently redundant styles.

Write mobile-first styles with shared mobile/tablet defaults and occasional `min-width` overrides. Prefer normal flow and fluid values (`clamp()`, `min()`, `max()`) to spacing/type breakpoints. Avoid `max-width` and viewport-height queries unless needed for usability. Group a small component's overrides for one breakpoint in a top-level media query; keep capability queries, including reduced motion, separate.

### Matching reference typography

When matching a reference image, start with the fonts the project already ships. Verify that each candidate loads and renders the sample glyphs without falling back to another font. Compare the same text at comparable sizes and weights before testing outside fonts.

If the reference shows only one distinctive glyph, report the closest match for that glyph. Confirm the typeface only when more glyphs or the original design file support the identification.

### Tokens and theme

[src/app.css](../src/app.css) owns shared colors, type sizes, weights, line heights, borders, radii, and motion values; [uno.config.ts](../uno.config.ts) exposes the theme to UnoCSS. Declare each custom property once. Put component-specific layout values and complex effects on that component's root selector.

Use `var(--token)` for theme colors and semantic color utilities in existing utility markup. Prefer role aliases (`--accent`, `--primary`, `--destructive`) when appropriate, otherwise named palette tokens (`--background`, `--panel`, `--card`, `--foreground`, `--muted-foreground`, and `--accent-blue/green/red/purple`). Add missing tokens to the theme before using them. Read palette values from the source files.

Name tokens by purpose, with broad-to-specific grouping such as `--layer-content`, `--size-icon`, or `--duration-pulse`. Use variables for reused/tunable values. A one-use token needs a meaningful concept, local override, or clearer representation of a complex value. Remove unused/duplicate tokens without merging unrelated concepts. Structural values (`0`, `100%`, `auto`, grid ratios, media thresholds) may stay literal.

Use alpha hex (`#RRGGBBAA`) for fixed translucent colors. Reserve `color-mix()` for token-derived colors or blends; specify an interpolation space such as `in oklch` only when blending distinct colors benefits. Omit it for one-color/transparent mixes and gradients. Open Props may guide naming/scales; add the dependency only if a substantial portion is needed.

For UI color choices and simplification:

- Prefer existing palette shades for solid fills, borders, and text over ad hoc mixes with black, white, or neutral surfaces. Match the color roles and interaction colors of equivalent controls.
- Shared palettes run from `0` (lightest) to `10` (darkest), with a 20% OKLCH lightness floor. Read each family's values from [app.css](../src/app.css); matching shade numbers do not guarantee matching lightness. When inserting or renumbering shades, update every consumer and the palette lab while preserving existing colors.
- Keep entity colors identity-based. Use the existing `--identity-*` scale, where `--identity-5` is the original color. Generate shades `in oklch` with achromatic endpoints whose hue is `none`, and define the scale on the element owning `--identity` so inherited shades resolve correctly.
- Compare an alpha mix with the color rendered over its actual background, including any parent tint. Opacity percentages are not lightness percentages or shade numbers. Choose the closest usable shade by oklch distance, checking text contrast and preserving visible hover, focus, selected, and disabled states.
- Retain transparency for gradients, shadows, glows, artwork overlays, and adaptive borders whose appearance depends on their backdrop. A shade replacement may approximate a flat surface; it cannot generally replace alpha over varying backgrounds.
- Share repeated fills, tints, and complex effects through purpose-based local tokens when they serve the same role. Keep unrelated roles and independently active status colors separate. Remove obsolete declarations rather than preserving unused styling.
- Verify that tokens resolve on every owner and variant, check combined status effects, and keep palette previews in sync with scale changes.

The reduced-motion query in [app.css](../src/app.css) disables shared durations; do not repeat these resets in components. Keep component reduced-motion rules for transforms, custom animations, gesture feedback, and other behavior the shared durations do not cover.

### Icons

Use the shared `icon-change` class on icons that swap when a control changes state. Key the icon by its state in Svelte so the animation restarts on each swap. The class respects reduced motion.

Use the shared `spin` class for loading and refresh icons. It rotates once per second and respects reduced motion.
Set `--spin-iterations` to limit the number of turns.

Use Material Symbols through UnoCSS, for example `class="search-icon i-material-symbols:search"`. The icon preset in [uno.config.ts](../uno.config.ts) supplies `display: inline-block` and square dimensions from `--size-icon`, falling back to `1em`. Set `--size-icon` on the icon for a custom size instead of repeating display and dimension declarations. Use the shared `control-icon` and `external-icon` classes when their sizes fit. Keep local display overrides required by layout or visibility, and give icons an explicit text color on contrasting backgrounds. Follow the accessibility rules above.

Keep `--size-icon` overrides on icon elements so the value does not unintentionally reach nested icons. This convention applies to UnoCSS icons; `KdIcon` uses font sizing, and icon containers still need their own layout dimensions.

UnoCSS icons use CSS masks. Filters run before clipping and masking, so shadows and outer glows on the masked icon itself are clipped away. If an icon needs a shadow or outer glow, apply the filter to an unmasked, unclipped wrapper. Before retaining a decorative filter, toggle it on the rendered element against its actual background and verify the intended visible effect.

Safelist icon classes in [uno.config.ts](../uno.config.ts) when extraction is unreliable. Verify production CSS if an icon works only in development.

Model scale icons are available for comparison at `/test/model-scale/`.
Collection edition rows use one stepped ruler for all confirmed scales, from Mini at the bottom to XL at the top.
See the [catalog guide](kdm-catalog.md) for scale assignment.
