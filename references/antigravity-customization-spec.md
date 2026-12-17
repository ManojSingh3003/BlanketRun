# Antigravity Customization System Spec (Verified)

> Summarized directly from installed `agy-customizations` documentation (`~/.gemini/antigravity/builtin/skills/agy-customizations/`).

## 1. Discovery Locations & Priority (Highest to Lowest)
1. **Workspace Project**: `.agents/` (or `.agent/`), `AGENTS.md`, `GEMINI.md` walking up from CWD to repository root (`.git`).
2. **Declared Configs**: `.agents/skills.json` and `.agents/plugins.json`.
3. **Global Discovery**: `~/.gemini/config/`.
4. **Built-in Customizations**: Bundled Antigravity skills/plugins.
5. **Global Declared Configs**: Explicitly listed in global JSON configs.

## 2. Rules Budget & Caps (`AGENTS.md` / `GEMINI.md`)
- **Per-File Cap**: **24,000 bytes** (24 KB). Content beyond this cap is truncated on line boundaries.
- **Aggregate Rules Budget**: **20,000 tokens** shared across always-on and global rules. Over-budget rules are demoted to file path pointers.
- **Best Practice**: Keep `AGENTS.md` concise (~6–12 KB) and move deep specs into `./references/` and `./.agents/roles/`.

## 3. Skills (`SKILL.md` & `skills.json`)
- Structure: `.agents/skills/<skill_name>/SKILL.md` with YAML frontmatter `name` (lowercase hyphenated) and `description` (clear trigger conditions).
- Progressive disclosure: Only `name` and `description` load by default; full `SKILL.md` loads when relevant.
- `skills.json` scans each `entries[].path` **one level deep**.

## 4. Plugins & Scoped MCP (`plugins/<name>/`)
- Required marker: `plugin.json` (`name`, optional `author`, `homepage`, `repository`, `disabled`).
- Optional files:
  - `mcp_config.json` — `mcpServers` supporting **Stdio** (`command`, `args`, `env`) and **Streamable HTTP** (`url`, e.g., `/mcp`; legacy SSE is unsupported).
  - `hooks.json` — must sit directly at `<plugin_dir>/hooks.json` for native plugins.
  - `rules/AGENTS.md` — plugin-scoped rules.
  - `skills/<skill>/SKILL.md` — plugin-scoped skills.

## 5. Lifecycle Hooks (`hooks.json`)
- Supported events: `SessionStart`, `PreToolUse`, `PostToolUse`, `PreInvocation`, `PostInvocation`, `Stop`.
- Strict **camelCase** JSON contract on stdin/stdout (protojson).
- Windows executes hook `command` strings via `cmd /c` with CWD set to the directory containing `hooks.json` (while payload `cwd` holds the agent's workspace directory).
