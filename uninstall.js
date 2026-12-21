// Removes what this server leaves on the computer. It does not edit other apps' config files.
import { existsSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DIR } from "./session.js";

export const FOLDERS = join(tmpdir(), "canvas-mcp-folders.json"); // Panopto folder list cache

export function uninstall({ confirm = false, dir = dirname(fileURLToPath(import.meta.url)) } = {}) {
  const usual = join(homedir(), ".canvas-mcp");
  const root = dirname(dirname(dir)); // npx layout: <_npx>/<hash>/node_modules/<package>
  const npx = basename(dirname(dir)) === "node_modules" && basename(dirname(root)) === "_npx";
  const targets = [
    // a custom CANVAS_MCP_DIR could point anywhere, so only its cookies go; the default folder goes whole
    DIR === usual ? DIR : join(DIR, "cookies.json"),
    FOLDERS,
    npx && root,
  ].filter((p) => p && existsSync(p));

  const failed = [];
  if (confirm)
    for (const p of targets) {
      try { rmSync(p, { recursive: true, force: true, maxRetries: 3 }); }
      catch (e) { failed.push(`${p} (${e.code || e.message})`); }
    }

  return [
    confirm ? "Removed:" : "Nothing deleted yet. Call again with confirm=true to remove:",
    ...targets.filter((p) => !failed.some((f) => f.startsWith(p))).map((p) => `- ${p}`),
    failed.length && `Could not remove (close the app and any sign-in window, then delete by hand):\n- ${failed.join("\n- ")}`,
    DIR !== usual && `Your own CANVAS_MCP_DIR folder is left alone apart from its cookies: ${DIR}`,
    !npx && `The program folder is left alone, delete it yourself if you want: ${dir}`,
    `Downloaded coursework in ${join(homedir(), "Downloads", "Canvas")} is kept.`,
    `${confirm ? "Last step" : "Afterwards"}: remove the "canvas" server from your app, or it will install again on the next start. Claude Code: claude mcp remove canvas. Claude Desktop: Settings > Developer > Edit Config. Codex: delete [mcp_servers.canvas] from ~/.codex/config.toml.`,
  ].filter(Boolean).join("\n");
}
