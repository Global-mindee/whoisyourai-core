#!/usr/bin/env node
// whoisyourai-core CLI — 범용. 도서별 패키지는 자체 얇은 bin에서 serve()를 직접 호출한다.
// 명령: serve(팩 서비스) / doctor(진단) / version

import { serve, ENGINE_VERSION } from "../src/index.mjs";
import { resolvePackStatus } from "../src/status.mjs";
import { loadPackFile } from "../src/pack.mjs";

const [cmd, ...rest] = process.argv.slice(2);

function argVal(flag) {
  const i = rest.indexOf(flag);
  return i >= 0 ? rest[i + 1] : undefined;
}

async function main() {
  switch (cmd) {
    case "serve": {
      const packPath = argVal("--pack") || process.env.WHOISYOURAI_PACK;
      if (!packPath) {
        console.error("서브 실행에는 --pack <경로> 또는 WHOISYOURAI_PACK 환경변수가 필요합니다.");
        process.exit(2);
      }
      await serve({ packPath, statusUrl: argVal("--status-url") });
      break;
    }
    case "doctor": {
      const packPath = argVal("--pack") || process.env.WHOISYOURAI_PACK;
      console.log(`whoisyourai-core ${ENGINE_VERSION}`);
      console.log(`Node ${process.version}`);
      if (packPath) {
        try {
          const pack = await loadPackFile(packPath);
          console.log(`팩: ${pack.manifest.pack_id} v${pack.manifest.pack_version} (무결성 OK)`);
          const st = await resolvePackStatus(
            argVal("--status-url") || process.env.WHOISYOURAI_STATUS_URL || "https://raw.githubusercontent.com/Global-mindee/whoisyourai-keys/main/status.json",
            pack.manifest.pack_id
          );
          console.log(`상태: ${st.status} (출처: ${st.source})`);
        } catch (e) {
          console.log(`팩 로드 실패: ${e.message}`);
        }
      } else {
        console.log("팩 미지정 — --pack <경로>로 진단 가능");
      }
      break;
    }
    case "version":
    case "--version":
      console.log(ENGINE_VERSION);
      break;
    default:
      console.log("사용법: whoisyourai-core <serve|doctor|version> [--pack <경로>] [--status-url <url>]");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
