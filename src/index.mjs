// whoisyourai-core 공개 API.
// 도서별 패키지는 이 serve()에 자기 팩 경로를 넘겨 stdio MCP 서버를 띄운다.

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildServer, ENGINE_VERSION } from "./server.mjs";

export { buildServer, ENGINE_VERSION };
export { WhoisSearch, tokenize } from "./search.mjs";
export { loadPackFile, decryptPack } from "./pack.mjs";
export { resolvePackStatus } from "./status.mjs";
export { encrypt, decrypt, sha256, generateKeyHex } from "./crypto.mjs";

const DEFAULT_STATUS_URL =
  process.env.WHOISYOURAI_STATUS_URL ||
  "https://raw.githubusercontent.com/Global-mindee/whoisyourai-keys/main/status.json";

/**
 * stdio로 MCP 서버 실행. 도서별 패키지 bin이 호출.
 * @param {Object} opts - {packPath, statusUrl?, personaPromptName?, reminderEnabled?}
 */
export async function serve(opts) {
  const server = await buildServer({
    statusUrl: opts.statusUrl || DEFAULT_STATUS_URL,
    reminderEnabled: process.env.WHOISYOURAI_NO_REMINDER ? false : opts.reminderEnabled,
    ...opts,
  });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stdio 서버는 연결 유지 (프로세스가 살아있는 동안 동작)
}
