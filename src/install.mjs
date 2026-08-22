// 클라이언트 등록 — Claude Code(CLI)·Claude Desktop(config)·Codex(CLI) 자동 등록 + 범용 스니펫 출력.
// 실패해도 죽지 않고 수동 안내로 폴백(각 클라이언트 부재는 정상).

import { execFile } from "node:child_process";
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const pexec = promisify(execFile);

function desktopConfigPath() {
  const home = homedir();
  if (platform() === "darwin") return join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json");
  if (platform() === "win32") return join(process.env.APPDATA || home, "Claude", "claude_desktop_config.json");
  return join(home, ".config", "Claude", "claude_desktop_config.json");
}

/** Claude Code CLI에 등록 (claude mcp add). CLI 없으면 조용히 실패. */
export async function registerClaudeCode(serverName, pkg) {
  try {
    await pexec("claude", ["mcp", "add", serverName, "--", "npx", "-y", pkg], { timeout: 15000 });
    return { ok: true, target: "Claude Code" };
  } catch (e) {
    return { ok: false, target: "Claude Code", reason: e.code === "ENOENT" ? "claude CLI 미설치" : e.message };
  }
}

/** Claude Desktop config에 병합 (백업 후). */
export async function registerClaudeDesktop(serverName, pkg) {
  const path = desktopConfigPath();
  try {
    let cfg = {};
    try { cfg = JSON.parse(await readFile(path, "utf8")); await copyFile(path, path + ".bak"); }
    catch { await mkdir(join(path, ".."), { recursive: true }); }
    cfg.mcpServers = cfg.mcpServers || {};
    cfg.mcpServers[serverName] = { command: "npx", args: ["-y", pkg] };
    await writeFile(path, JSON.stringify(cfg, null, 2));
    return { ok: true, target: "Claude Desktop", path };
  } catch (e) {
    return { ok: false, target: "Claude Desktop", reason: e.message };
  }
}

/** Codex CLI에 등록 (codex mcp add). CLI 없으면 조용히 실패.
    ChatGPT 데스크톱·Codex IDE 확장이 같은 ~/.codex/config.toml 을 공유하므로
    이 한 번의 등록이 세 표면에 모두 적용된다(OpenAI 공식 문서). */
export async function registerCodex(serverName, pkg) {
  try {
    await pexec("codex", ["mcp", "add", serverName, "--", "npx", "-y", pkg], { timeout: 15000 });
    return { ok: true, target: "Codex" };
  } catch (e) {
    return { ok: false, target: "Codex", reason: e.code === "ENOENT" ? "codex CLI 미설치" : e.message };
  }
}

export function manualSnippet(serverName, pkg) {
  return JSON.stringify({ mcpServers: { [serverName]: { command: "npx", args: ["-y", pkg] } } }, null, 2);
}

/** Codex 계열 수동 등록용 TOML 스니펫 (~/.codex/config.toml).
    서버명에 하이픈이 있으므로 키를 항상 따옴표로 감싼다(TOML bare key 제약). */
export function manualSnippetToml(serverName, pkg) {
  return `[mcp_servers."${serverName}"]\ncommand = "npx"\nargs = ["-y", "${pkg}"]`;
}

/** 통합 설치 흐름 — 결과를 콘솔에 안내 */
export async function runInstall(serverName, pkg, author, bookTitle) {
  console.log(`\n📚 ${bookTitle}\n   저자 ${author}의 관점으로 대화하는 MCP를 설치합니다.\n`);
  const cc = await registerClaudeCode(serverName, pkg);
  const cd = await registerClaudeDesktop(serverName, pkg);
  const cx = await registerCodex(serverName, pkg);
  console.log(`  ${cc.ok ? "✓" : "·"} Claude Code: ${cc.ok ? "등록 완료" : cc.reason}`);
  console.log(`  ${cd.ok ? "✓" : "·"} Claude Desktop: ${cd.ok ? "등록 완료 (" + cd.path + ")" : cd.reason}`);
  console.log(`  ${cx.ok ? "✓" : "·"} Codex (CLI·ChatGPT 데스크톱·IDE 확장): ${cx.ok ? "등록 완료" : cx.reason}`);
  if (!cc.ok && !cd.ok && !cx.ok) {
    console.log(`\n  수동 등록 — MCP 설정에 아래를 추가하세요.`);
    console.log(`  Claude 계열 (JSON):\n`);
    console.log(manualSnippet(serverName, pkg));
    console.log(`\n  Codex 계열 (~/.codex/config.toml):\n`);
    console.log(manualSnippetToml(serverName, pkg));
  }
  console.log(`\n  설치 후 Claude에서 프롬프트 /${serverName} 를 발동하면 ${author}로 대화가 시작됩니다.`);
  if (cx.ok) {
    console.log(`  Codex는 프롬프트 발동이 없습니다 — "${author}로 대화하자"라고 요청하면 시작됩니다.`);
  }
  console.log(`  (Claude Desktop은 재시작이 필요할 수 있습니다.)\n`);
}
