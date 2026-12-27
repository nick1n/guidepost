# UI conventions

Preserve Guidepost's voice, domain language, visuals, and playful interactions unless a redesign is requested. Keep thematic copy and cut filler. Use sentence case for labels, navigation, and headings. Avoid decorative eyebrow labels and all-caps styling.

## Landing page

Keep the [tool directory](../src/routes/+page.svelte) lightweight, dark, and mobile-first. On mobile the right-aligned header sits above navigation. On wide screens it stays fixed at bottom left with navigation on the right. Let the window scroll as links grow.

Preserve the full-bleed glow, pointer and device-orientation movement, flicker, pulse, and reduced-motion behavior. The page can override the global stable scrollbar gutter.

## Svelte

- Use Svelte 5 runes and callback props. Prefer reactive `SvelteSet` and `SvelteMap` in Svelte files and native collections in plain TypeScript. Keep existing compliant choices unless correctness or performance warrants a change.
- Inline one-line `$props()` shapes. When the declaration wraps, use a local `Props` interface or a type alias for unions. Existing named and utility types can be used directly.
- Keep short `if`, `each`, and `key` blocks inline. For multiline blocks, put each marker on its own line and indent the body.
- Use event shorthand for matching local handlers, including on window and document. Name single-binding handlers for their event. Keep meaningful shared or domain names and explicit attributes for arguments, transformations, and propagation. Move multiline handlers into the script.
- Use `$effect` only for external synchronization that must rerun with reactive changes. Explain why in a preceding comment. Prefer markup, derived values, and event handlers.
- Use class arrays such as `class={["item", active && "is-active"]}`. Avoid template strings, `class:` directives, and class-merging libraries.

## Browser support

Verify required behavior in stable Chrome, Edge, Firefox, and Safari. Give optional visual features a working fallback, as with [corner-shape](development.md#known-warnings).

## Accessibility

Use semantic HTML and visible labels. Add ARIA only for information HTML cannot express. Use `aria-label` when there is no suitable visible label and `aria-describedby` for supporting text. Referenced IDs must exist and be unique. A `title` alone is insufficient.

Give informative icons a text equivalent. Use `aria-hidden="true"` only on non-focusable decoration. Never hide focusable elements or their ancestors.

## Styling

Use scoped CSS for layout, typography, spacing, and interaction. Migrate existing layout utilities when touching a component. Reserve UnoCSS for icons. Keep [app.css](../src/app.css) defaults for native fields and use `.full-width` to fill the container's inline size.

### Shared controls

Choose from [UI components](../src/lib/components/ui/) before adding a control.

| Component          | Use                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Field`            | Visible label, help, or readout. Pass the snippet's `id` to the control and `describedBy` to `aria-describedby` for help. Use `inline` for checkboxes. |
| `Button`           | Standard, `primary`, or `destructive` action. Pass `href` for navigation.                                                                              |
| `Select`           | Labeled dropdown with native options. Use `variant="dark"` to match text inputs.                                                                       |
| `SegmentedControl` | Short single-choice group with native radio navigation.                                                                                                |
| `Slider`           | Labeled numeric range with a visible value.                                                                                                            |
| `FilePicker`       | Single file via button or `choose()`. Set `dropHint` for drag and drop. The caller provides filename and busy state.                                   |
| `Accordion`        | Expandable section with a native summary, `title`, and optional `detail`.                                                                              |

Use `settings-group` on settings fieldsets for shared legend styling.

### Control states

- Reserve space or use overlays for feedback. Labels must not resize controls. Check idle, pending, and completed states at narrow and wide widths.
- Use `--control-*` tokens and `--control-border` for resting neutral buttons and fields. Keep selection visible after hover and focus leave.
- Limit hover styling to enabled controls inside `@media (hover: hover)`. Lighten neutral button fills and borders, field borders, and primary or destructive fills within their color family. Selected toggles and segments keep accent borders and lighten the tint. Accordion headers go from transparent to blue tint.
- Use the shared `:focus-visible` outline and `--transition-colors`. Check text, placeholder, and disabled contrast on actual fills.

### Selectors and markup

Prefer unqualified tag selectors for unique or uniformly styled elements. Svelte supplies scope. Use short purpose-based classes for differences or shared roles. Aim for a role plus one state, variant, or icon per element.

Keep selectors shallow, usually at most two classes. Avoid positional selectors, wrappers just for scoping, and nesting that mirrors the markup. Nest states, variants, and pseudo-elements on the same subject, usually one level deep. Use `:is()`, `:where()`, and logical properties where useful.

### Declarations and responsive layout

- Use multiples of `0.125rem` for rem values, including tokens, inline styles, and CSS math. Exempt gradient stops and shadows. Preserve dependent sizing and visible gradient bands.
- Prefer normal flow, shared mobile and tablet defaults, and fluid values. Group a small component's `min-width` overrides by breakpoint. Use `max-width` or viewport-height queries only for usability. Keep capability queries separate.
- Each declaration needs a supported layout or state. Avoid redundant defaults, defensive stacking and overflow rules, and unmeasured optimizations. Remove obsolete styles and tokens after checking interactions, reduced motion, and narrow and wide layouts.

### Matching reference typography

Try shipped fonts first. Verify glyphs render without fallback and compare the same text at similar sizes and weights. One distinctive glyph supports a closest match. Confirm a typeface only with additional glyphs or the design file.

### Tokens and theme

[app.css](../src/app.css) owns shared colors, typography, borders, radii, and motion. [uno.config.ts](../uno.config.ts) exposes the theme. Declare each property once. Scope local layout values and effects to the component root.

- Name tokens by purpose, broad to specific, such as `--size-icon`. Share values with the same role and keep independent states separate. One-use tokens should clarify a concept, support overrides, or simplify a complex value. Structural values can stay literal.
- Use role tokens such as `--accent`, `--primary`, and `--destructive`, then existing palette shades. Add missing tokens to the theme. Match equivalent controls.
- Palettes run from `0` (lightest) to `10` (darkest) with a 20% OKLCH lightness floor. Check each family's actual values. When renumbering, preserve colors and update all consumers and the [palette lab](../src/routes/test/palette/+page.svelte).
- Define `--identity-*` on the element owning `--identity`. Keep `--identity-5` as the original color. Generate shades in OKLCH with achromatic endpoints whose hue is `none`.
- Use `#RRGGBBAA` for fixed translucency and `color-mix()` for token-derived colors. Specify an interpolation space when blending distinct colors benefits. Omit it for one-color transparency mixes and gradients.
- Compare rendered colors over the actual background, including parent tints. For flat surfaces choose the closest usable shade by OKLCH distance and check contrast across states. Keep transparency for gradients, shadows, glows, overlays, and adaptive borders. Verify tokens resolve on every owner and combined state.

Shared durations already honor reduced motion. Add component rules only for remaining transforms, animations, or gesture feedback.

### Icons

Use Material Symbols through UnoCSS, for example `class="i-material-symbols:search"`. The preset supplies inline-block display and a square size of `var(--size-icon, 1em)`. Reuse `control-icon` and `external-icon` or set `--size-icon` on the icon itself. `KdIcon` uses font sizing. Give icons sufficient contrast.

- Key swapping icons by state and apply `icon-change`. For loading and refresh use `spin`, optionally with `--spin-iterations`. Both respect reduced motion.
- Masks clip filters. Put shadows and glows on an unmasked, unclipped wrapper and verify the effect against its actual background.
- Safelist classes when extraction is unreliable and check production CSS.
- Compare scale icons at `/test/model-scale/`. Use a single stepped ruler from Mini to XL for confirmed [edition scales](kdm-catalog.md#physical-edition-details).
