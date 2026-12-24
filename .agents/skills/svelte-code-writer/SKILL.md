---
name: svelte-code-writer
description: CLI tools for Svelte 5 documentation lookup and code analysis. MUST be used whenever creating, editing or analyzing any Svelte component (.svelte) or Svelte module (.svelte.ts/.svelte.js).
---

Use the repository's delegation guidance when assigning Svelte file editing to an available subagent.

## CLI tools

You have access to `@sveltejs/mcp` CLI for Svelte-specific assistance. Use these commands via `npx`:

### List documentation sections

```bash
npx @sveltejs/mcp list-sections
```

Lists all available Svelte 5 and SvelteKit documentation sections with titles and paths.

### Get documentation

```bash
npx @sveltejs/mcp get-documentation '<section1>,<section2>,...'
```

Retrieves full documentation for specified sections. Use after `list-sections` to fetch relevant docs.

**Example:**

```bash
npx @sveltejs/mcp get-documentation '$state,$derived,$effect'
```

### Svelte autofixer

```bash
npx @sveltejs/mcp@0.1.31 svelte-autofixer '<code_or_path>' [options]
```

Use the pinned CLI version for consistent handling of TypeScript constructor parameter properties in `.svelte.ts` modules. The `--svelte-version` option selects the Svelte compiler version separately.

**Options:**

- `--async` - Enable async Svelte mode (default: false)
- `--svelte-version` - Target Svelte 4 or 5 (default: 5). Prefer the full installed version, such as `5.63.0`, to enable version-specific suggestions. Check the resolved version when `package.json` declares a range.

**Examples:**

```bash
# Analyze inline code with literal shell quoting
npx @sveltejs/mcp@0.1.31 svelte-autofixer '<script>let count = $state(0);</script>'

# Analyze a file
npx @sveltejs/mcp@0.1.31 svelte-autofixer ./src/lib/Component.svelte

# Target the installed version (example)
npx @sveltejs/mcp@0.1.31 svelte-autofixer ./Component.svelte --svelte-version 5.63.0
```

**Shell quoting:** Prefer passing a file path. For inline code, use shell-appropriate literal quoting. PowerShell single-quoted strings preserve `$state`; do not insert a backslash into the Svelte source.

## Workflow

1. **Uncertain about syntax?** Run `list-sections` then `get-documentation` for relevant topics
2. **Reviewing/debugging?** Run `svelte-autofixer` on the code to detect issues
3. **Always validate** - Run `svelte-autofixer` before finalizing any Svelte component
