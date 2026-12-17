# BlanketRun Scoped MCP Notes

- Active Global MCP: `chrome_devtools` (37 browser inspection, DOM/CSS, Lighthouse, network/console tools).
- Project Plugin MCP (`mcp_config.json`): Currently empty (`{ "mcpServers": {} }`) so no unconfigured binary fails on startup.
- To enable stack-specific MCP servers (e.g., Context7, GitHub, Postgres, Ponytail MCP), copy desired entries from `mcp_config.example.json` into `mcp_config.json` after verifying the binary/token is available.
