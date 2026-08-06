// 서버 배선 — 팩 로드 → 킬스위치/키 해석 → 복호 → 검색 구축 → 도구·프롬프트·리소스 등록.
// 차단 상태면 안내만 노출(도구 비활성). "빼면 멈춘다".

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { loadPackFile, decryptPack, checkCompat } from "./pack.mjs";
import { resolvePackStatus } from "./status.mjs";
import { WhoisSearch } from "./search.mjs";
import { registerTools } from "./tools.mjs";
import { registerPersona, personaInstructions, buildReminder } from "./persona.mjs";
import { z } from "zod";

export const ENGINE_VERSION = "0.1.0";

const BLOCK_MESSAGES = {
  blocked: "이 팩은 현재 공급자에 의해 비활성화되었습니다(서비스 중단). 최신 안내는 배포 페이지를 확인하세요.",
  "no-key": "이 팩의 이용 키를 받지 못했습니다. 네트워크 연결 또는 최신 버전 여부를 확인하세요.",
  "stale-expired": "오프라인 캐시가 만료되었습니다(7일). 네트워크에 한 번 연결하면 다시 이용할 수 있습니다.",
  "service-down": "서비스 상태를 확인할 수 없습니다.",
  "decrypt-failed": "이 팩을 열지 못했습니다(이용 키 불일치). 패키지를 최신 버전으로 업데이트한 뒤 다시 시도하고, 그래도 계속되면 배포 페이지의 최신 안내를 확인하세요.",
};

/** 차단 시 최소 서버 — list_status 하나만 노출 */
function buildBlockedServer(packMeta, status) {
  const server = new McpServer({ name: packMeta?.pack_id || "whoisyourai", version: ENGINE_VERSION });
  server.registerTool(
    "list_status",
    { title: "상태", description: "팩 상태를 보여준다.", inputSchema: {} },
    async () => ({
      content: [{ type: "text", text: JSON.stringify({ pack_id: packMeta?.pack_id, status: status.status, message: BLOCK_MESSAGES[status.status] || "이용 불가", service_message: status.service?.message || "" }, null, 2) }],
    })
  );
  return server;
}

/**
 * 팩 하나로 MCP 서버 구성.
 * @param {Object} opts - {packPath, statusUrl, personaPromptName?, reminderEnabled?}
 * @returns {McpServer}
 */
export async function buildServer(opts) {
  const { packPath, statusUrl } = opts;
  const packFile = await loadPackFile(packPath);

  if (!checkCompat(packFile, ENGINE_VERSION)) {
    return buildBlockedServer(packFile.manifest, { status: "no-key", service: { message: `엔진 업그레이드 필요(호환: ${packFile.manifest.engine_compat})` } });
  }

  const status = await resolvePackStatus(statusUrl, packFile.manifest.pack_id);
  if (status.status !== "active") return buildBlockedServer(packFile.manifest, status);

  // 복호 (메모리 전용) — 배급 키와 팩이 어긋나면(키 로테이션 미배포 등) 크래시 대신 안내 서버로 폴백
  let decrypted;
  try {
    decrypted = decryptPack(packFile, status.pack.key);
  } catch {
    return buildBlockedServer(packFile.manifest, { status: "decrypt-failed", service: status.service });
  }
  const search = new WhoisSearch(decrypted.chunks, decrypted.ontology);

  const state = {
    ...decrypted,
    search,
    personaPromptName: opts.personaPromptName || decrypted.manifest?.pack_id || "persona",
    reminderEnabled: opts.reminderEnabled !== false,
  };
  state.reminder = buildReminder(state);

  const server = new McpServer(
    { name: decrypted.manifest.pack_id, version: ENGINE_VERSION },
    { instructions: personaInstructions(state) }
  );

  registerTools(server, state);
  registerPersona(server, state);

  // 리소스 (읽기 전용, 전문 비포함 — 목차·페르소나 메타)
  server.registerResource(
    "toc",
    `bookpack://${decrypted.manifest.pack_id}/toc`,
    { title: "목차", description: "섹션 목록", mimeType: "application/json" },
    async (uri) => ({
      contents: [{ uri: uri.href, text: JSON.stringify([...new Set(decrypted.chunks.map((c) => c.source_section))]) }],
    })
  );

  return server;
}
