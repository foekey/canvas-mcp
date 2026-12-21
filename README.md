# Canvas MCP

**Canvas LMS MCP server for Claude, Codex, Cursor and any MCP client.** Ask your AI what's due, read full assignment briefs and rubrics, pull course files, check grades, and search Panopto lecture transcripts and AI summaries, at any university on Canvas.

- **No API token.** You sign in with your school's normal login (Microsoft, Google, Shibboleth, SSO), so it works even where student tokens are blocked.
- **Any Canvas school.** Pick it by name ("University of Leeds") or address (`canvas.example.edu`).
- **Lecture recordings.** Finds your school's Panopto through your courses: transcripts, search and AI summaries.
- **Cheap on tokens.** Compact replies; long text comes in slices.

> Unofficial. Not affiliated with Instructure or Panopto. It acts as you and sees only what you can see.

## Install

Needs [Node.js 18+](https://nodejs.org) and Brave, Chrome or Edge.

**Claude Code**

```sh
claude mcp add canvas --scope user -- npx -y https://codeload.github.com/foekey/canvas-mcp/tar.gz/refs/heads/main
```

On Windows, put `cmd /c` before `npx`.

**Claude Desktop**: Settings > Developer > Edit Config, then restart Claude fully:

```json
{ "mcpServers": { "canvas": { "command": "npx", "args": ["-y", "https://codeload.github.com/foekey/canvas-mcp/tar.gz/refs/heads/main"] } } }
```

**Codex** (`~/.codex/config.toml`):

```toml
[mcp_servers.canvas]
command = "npx"
args = ["-y", "https://codeload.github.com/foekey/canvas-mcp/tar.gz/refs/heads/main"]
startup_timeout_sec = 120
tool_timeout_sec = 600
```

On Windows, use `"cmd"` as the command and start the args with `"/c", "npx"`. **Cursor, VS Code, Windsurf, Zed, Gemini CLI, Cline, OpenCode, JetBrains, Antigravity:** see [docs/OTHER-CLIENTS.md](docs/OTHER-CLIENTS.md).

## Sign in

Ask: **"Log in to Canvas at the University of Birmingham."** A browser window opens on your school's login page; sign in and it closes itself. The session is kept for about two weeks and refreshed quietly.

## Ask things like

- "What do I need to do this week?"
- "Read my Algorithms coursework brief and rubric, and plan it."
- "Download the starter files for that assignment into this folder."
- "Which lecture covered Big O? Show me that part."
- "Catch me up on the last three Programming lectures."

## Works with

Any school on Canvas by Instructure. For example, all found in Canvas's school directory: Harvard, Stanford, UC Berkeley (bCourses), UCLA (Bruin Learn), Yale, Princeton, Columbia (CourseWorks), Johns Hopkins, Duke, Penn State, Arizona State, University of Florida, UT Austin, Indiana, University of Washington, Minnesota, Virginia Tech, BYU, Utah, CU Boulder, Toronto (Quercus), Imperial College London, Manchester, Birmingham, Liverpool, Edinburgh, Newcastle, Sussex, Heriot-Watt, Ulster, Hull, Melbourne, Sydney, ANU, Auckland, Trinity College Dublin, UCD, Stockholm, Uppsala, Lund, NTNU and Helsinki.

Recordings: **Panopto** is fully supported. Kaltura, Echo360, YuJa, Mediasite, Canvas Studio and Zoom are recognised and linked, but not read. Support for new schools is young, so please [open an issue](https://github.com/foekey/canvas-mcp/issues) if your school misbehaves.

## Tools

| Area | Tools |
|---|---|
| Assignments | `whats_due` (start here), `get_assignments`, `get_assignment` (brief, files, rubric, feedback), `download_assignment_files`, `get_grades` |
| Course content | `list_courses`, `course_materials`, `search_materials`, `read_file` (PDF, Word, code), `read_page`, `download_file` |
| Lectures | `list_recordings`, `search_lectures`, `get_transcript`, `get_summary`, `get_course_summaries` |
| Messages | `get_announcements`, `get_discussion`, `get_messages` (never marks read) |
| Setup | `login`, `uninstall` |

It can't submit work, post or send messages.

## Updating and uninstalling

Updates install themselves in the background and apply on the next start (`CANVAS_MCP_NO_UPDATE=1` turns that off). To remove it, ask **"uninstall canvas"**, then delete `canvas` from your app's MCP settings.

## Settings

All optional: `CANVAS_URL` (skip the school lookup), `PANOPTO_URL` (if it isn't found automatically), `BROWSER_PATH`, `CANVAS_MCP_DIR` (default `~/.canvas-mcp`).

## Privacy

Your sign-in cookies are stored unencrypted in `~/.canvas-mcp`; treat that folder like a password. Whatever the tools read is sent to the AI model you use. Follow your university's rules on AI use.

## Development

```sh
git clone https://github.com/foekey/canvas-mcp && cd canvas-mcp && npm install
npm run smoke   # calls every tool against your own account
```

MIT licensed.
