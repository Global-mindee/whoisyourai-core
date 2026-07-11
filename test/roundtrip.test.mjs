// 암호화 라운드트립 + 검색 통합 테스트 (실제 빌드된 팩·키 사용)
import { loadPackFile, decryptPack } from "../src/pack.mjs";
import { WhoisSearch, tokenize } from "../src/search.mjs";
import { encrypt, decrypt, sha256, generateKeyHex } from "../src/crypto.mjs";
import { readFileSync } from "node:fs";
import assert from "node:assert";

const PACK_DIR = process.env.WHOISYOURAI_TEST_PACKS; // 빌드된 팩 위치를 env로 지정 (예: project02 dist/book-packs)
if (!PACK_DIR) { console.log("SKIP: WHOISYOURAI_TEST_PACKS 미지정 (빌드된 팩 경로 필요)"); process.exit(0); }
const keys = JSON.parse(readFileSync(`${PACK_DIR}/keys.json`, "utf8"));

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`); pass++; }
  catch (e) { console.log(`  ✗ ${name} — ${e.message}`); fail++; }
}

console.log("== 1. 순수 crypto 라운드트립 ==");
check("encrypt→decrypt 원문 복원", () => {
  const k = generateKeyHex();
  const pt = "차라투스트라는 이렇게 말했다. 초인은 대지의 뜻이다.";
  assert.equal(decrypt(encrypt(pt, k), k), pt);
});
check("잘못된 키로 복호 실패(GCM 태그)", () => {
  const enc = encrypt("secret", generateKeyHex());
  assert.throws(() => decrypt(enc, generateKeyHex()));
});

console.log("== 2. 토크나이저 ==");
check("한글 바이그램 생성", () => {
  const t = tokenize("초인");
  assert.deepEqual(t, ["초인"]);
});
check("혼합 텍스트 토큰", () => {
  const t = tokenize("힘에의 의지 Will to Power");
  assert.ok(t.includes("의지") && t.includes("will") && t.includes("power"));
});

console.log("== 3. 실제 팩 라운드트립·검색 ==");
for (const id of ["marx-manifesto-1848", "nietzsche-zarathustra-1883"]) {
  const pack = await loadPackFile(`${PACK_DIR}/${id}.bookpack.json`);
  check(`${id}: 무결성 로드`, () => assert.equal(sha256(pack.enc.ciphertext), pack.manifest.content_sha256));
  const dec = decryptPack(pack, keys[id]);
  check(`${id}: 복호 후 청크 존재`, () => assert.ok(dec.chunks.length > 0));
  check(`${id}: 페르소나 system 존재`, () => assert.ok(dec.persona.system.length > 100));
  check(`${id}: content 전문 복원(발췌 아님)`, () => assert.ok(dec.chunks[0].content && dec.chunks[0].content.length > 50));
  const search = new WhoisSearch(dec.chunks, dec.ontology);
  const q = id.includes("marx") ? "부르주아 계급 투쟁" : "초인과 영원회귀";
  const hits = search.search(q, 3);
  check(`${id}: 검색 "${q}" 결과 반환`, () => assert.ok(hits.length > 0 && hits[0].score > 0));
  console.log(`      top: [${hits[0]?.chunk.chunk_id}] ${(hits[0]?.chunk.title || "").slice(0, 30)} (score ${hits[0]?.score})`);
}

console.log(`\n결과: ${pass} PASS / ${fail} FAIL`);
process.exit(fail > 0 ? 1 : 0);
