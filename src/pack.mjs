// 팩(카트리지) 로드·검증·복호. 팩 = 단일 JSON 파일.
// 구조: { manifest, book(평문 메타), enc(암호문 블록) }
//   enc = { iv, tag, ciphertext } = AES-256-GCM( JSON.stringify({persona, chunks, ontology}) )
// 복호는 메모리에서만. 평문은 디스크에 쓰지 않는다.

import { readFile } from "node:fs/promises";
import { decrypt, sha256 } from "./crypto.mjs";

/** 팩 파일 로드 + manifest·무결성 확인 (복호 전) */
export async function loadPackFile(path) {
  const pack = JSON.parse(await readFile(path, "utf8"));
  if (!pack.manifest || !pack.enc) throw new Error(`손상된 팩: ${path}`);
  const digest = sha256(pack.enc.ciphertext);
  if (pack.manifest.content_sha256 && pack.manifest.content_sha256 !== digest)
    throw new Error(`팩 무결성 실패(sha256 불일치): ${pack.manifest.pack_id}`);
  return pack;
}

/** 엔진 호환성 확인 (semver 대충: major만) */
export function checkCompat(pack, engineVersion) {
  const range = pack.manifest.engine_compat; // 예: ">=0.1.0 <2"
  if (!range) return true;
  const major = parseInt(engineVersion.split(".")[0], 10);
  const m = range.match(/<(\d+)/);
  if (m && major >= parseInt(m[1], 10)) return false;
  return true;
}

/** 복호 → {book, persona, chunks, ontology, manifest} (메모리 전용) */
export function decryptPack(pack, keyHex) {
  const plaintext = decrypt(pack.enc, keyHex);
  const body = JSON.parse(plaintext);
  return {
    manifest: pack.manifest,
    book: pack.book,
    persona: body.persona,
    chunks: body.chunks || [],
    ontology: body.ontology || { nodes: [], edges: [] },
  };
}
