// 킬스위치 + 복호 키 배급 — GitHub raw의 status.json에서 시작 시 1회 수신.
// fail-open: 네트워크 실패 시 7일 이내 캐시 사용. 캐시도 없으면(최초 오프라인) 해당 팩 불가.
// active:false 는 명시 차단(킬스위치 작동) — 캐시가 있어도 중단한다.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const HOME_DIR = join(homedir(), ".whoisyourai");
const CACHE_PATH = join(HOME_DIR, "status-cache.json");
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7일
const FETCH_TIMEOUT_MS = 3000;

async function fetchRemote(statusUrl) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(statusUrl, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function readCache() {
  try {
    const raw = JSON.parse(await readFile(CACHE_PATH, "utf8"));
    return raw; // {fetchedAt, data}
  } catch {
    return null;
  }
}

async function writeCache(data) {
  try {
    await mkdir(HOME_DIR, { recursive: true });
    await writeFile(CACHE_PATH, JSON.stringify({ fetchedAt: Date.now(), data }, null, 2));
  } catch {
    /* 캐시 쓰기 실패는 치명적 아님 */
  }
}

/**
 * 팩 상태·키 해석.
 * @returns {status, source, service, pack} — status: 'active'|'blocked'|'service-down'|'no-key'|'stale-expired'
 */
export async function resolvePackStatus(statusUrl, packId, { now = Date.now() } = {}) {
  let data = null;
  let source = "remote";
  try {
    data = await fetchRemote(statusUrl);
    await writeCache(data);
  } catch {
    const cache = await readCache();
    if (!cache) return { status: "no-key", source: "none", service: null, pack: null };
    if (now - cache.fetchedAt > CACHE_TTL_MS)
      return { status: "stale-expired", source: "cache", service: cache.data?.service ?? null, pack: null };
    data = cache.data;
    source = "cache";
  }

  const service = data?.service ?? { active: true };
  if (service.active === false) return { status: "blocked", source, service, pack: null };

  const pack = data?.packs?.[packId] ?? null;
  if (!pack) return { status: "no-key", source, service, pack: null };
  if (pack.active === false) return { status: "blocked", source, service, pack };
  if (!pack.key) return { status: "no-key", source, service, pack };

  return { status: "active", source, service, pack };
}
