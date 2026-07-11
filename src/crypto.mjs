// AES-256-GCM 암복호 — 팩 본문(전문·페르소나)의 정적 유출 차단용.
// ★ 정직 한계: 이것은 DRM이 아니다. 키 URL은 코드에서 추출 가능하므로
//   마음먹은 사용자의 복호·재배포는 못 막는다. 제공 기능은 (a) 평문 정적 노출 0
//   (b) 원격 키 차단권(킬스위치) 두 가지뿐. 법적 방어는 라이선스가 담당한다.

import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";

const ALG = "aes-256-gcm";

/** 32바이트 키(hex) 생성 — 팩 빌드 시 1회 */
export function generateKeyHex() {
  return randomBytes(32).toString("hex");
}

/** 평문 문자열 → {iv, tag, ciphertext} (전부 base64) */
export function encrypt(plaintext, keyHex) {
  const key = Buffer.from(keyHex, "hex");
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALG, key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { iv: iv.toString("base64"), tag: tag.toString("base64"), ciphertext: ct.toString("base64") };
}

/** {iv, tag, ciphertext} + keyHex → 평문 문자열 (메모리에서만) */
export function decrypt({ iv, tag, ciphertext }, keyHex) {
  const key = Buffer.from(keyHex, "hex");
  const decipher = createDecipheriv(ALG, key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  const pt = Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64")), decipher.final()]);
  return pt.toString("utf8");
}

/** 무결성 해시 (팩 검증용) */
export function sha256(str) {
  return createHash("sha256").update(str, "utf8").digest("hex");
}
