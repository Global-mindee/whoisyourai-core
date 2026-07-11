// MCP 서버 e2e — 클라이언트 연결·도구 호출·킬스위치 검증 (로컬 status HTTP 서버 사용)
import { buildServer } from "../src/server.mjs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const PACK_DIR = process.env.WHOISYOURAI_TEST_PACKS; // 빌드된 팩 위치를 env로 지정 (예: project02 dist/book-packs)
if (!PACK_DIR) { console.log("SKIP: WHOISYOURAI_TEST_PACKS 미지정 (빌드된 팩 경로 필요)"); process.exit(0); }
const PACK = `${PACK_DIR}/marx-manifesto-1848.bookpack.json`;
const baseStatus = JSON.parse(readFileSync(`${PACK_DIR}/status.json`, "utf8"));

let pass = 0, fail = 0;
const check = (n, c) => { if (c) { console.log(`  ✓ ${n}`); pass++; } else { console.log(`  ✗ ${n}`); fail++; } };

// 로컬 status 서버 (동적으로 응답 교체)
let statusPayload = baseStatus;
const http = createServer((req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(statusPayload)); });
await new Promise((r) => http.listen(0, r));
const statusUrl = `http://127.0.0.1:${http.address().port}/status.json`;

async function connect(server) {
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(st), client.connect(ct)]);
  return client;
}

console.log("== 1. 활성 상태: 도구·검색 ==");
{
  statusPayload = baseStatus;
  const server = await buildServer({ packPath: PACK, statusUrl });
  const client = await connect(server);
  const tools = (await client.listTools()).tools.map((t) => t.name);
  check(`6개 도구 등록 (${tools.length}): ${tools.join(",")}`, tools.length === 6);
  check("search_book 존재", tools.includes("search_book"));

  const r = await client.callTool({ name: "search_book", arguments: { query: "부르주아 계급 투쟁", top_k: 2 } });
  const txt = r.content[0].text;
  check("search_book 결과에 chunk_id 포함", /chunk_id/.test(txt));
  check("결과 말미에 페르소나 리마인더(hook)", /마르크스의 목소리 유지/.test(txt));

  const prompts = (await client.listPrompts()).prompts.map((p) => p.name);
  check(`페르소나 prompt 등록: ${prompts.join(",")}`, prompts.length >= 1);

  const rp = await client.callTool({ name: "read_passage", arguments: { chunk_id: "manifesto-ch1-s1" } });
  check("read_passage 텍스트 반환", /text/.test(rp.content[0].text));
  await client.close();
}

console.log("== 2. 킬스위치: 팩 active:false ==");
{
  statusPayload = { ...baseStatus, packs: { ...baseStatus.packs, "marx-manifesto-1848": { active: false } } };
  const server = await buildServer({ packPath: PACK, statusUrl });
  const client = await connect(server);
  const tools = (await client.listTools()).tools.map((t) => t.name);
  check("차단 시 list_status만 노출", tools.length === 1 && tools[0] === "list_status");
  const r = await client.callTool({ name: "list_status", arguments: {} });
  check("차단 메시지 노출", /비활성화|blocked/.test(r.content[0].text));
  await client.close();
}

console.log("== 3. 킬스위치: 서비스 전체 중단 ==");
{
  statusPayload = { ...baseStatus, service: { active: false, message: "점검 중" } };
  const server = await buildServer({ packPath: PACK, statusUrl });
  const client = await connect(server);
  const tools = (await client.listTools()).tools.map((t) => t.name);
  check("서비스 중단 시 도구 비활성", tools.length === 1);
  await client.close();
}

http.close();
console.log(`\n결과: ${pass} PASS / ${fail} FAIL`);
process.exit(fail > 0 ? 1 : 0);
