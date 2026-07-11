# whoisyourai-core — 책을 저자로 깨우는 엔진

책 한 권을 카트리지로 만들어, 당신의 AI에 꽂으면 그 책의 저자가 되어 답하게 하는 엔진입니다. 게임기에 카트리지를 꽂으면 게임이 켜지고 빼면 멈추듯, 책 팩을 꽂으면 저자가 깨어나고 빼면 조용해집니다.

이 저장소는 **엔진**입니다. 실제 독자가 설치하는 것은 책 한 권짜리 패키지(예: `whoisyourai-manifesto-marx`)이고, 그 패키지들이 안에서 이 엔진을 부릅니다.

- 마르크스 『공산주의자 선언』 → [whoisyourai-manifesto-marx](https://github.com/Global-mindee/whoisyourai-manifesto-marx)
- 니체 『차라투스트라는 이렇게 말했다』 → [whoisyourai-zarathustra-nietzsche](https://github.com/Global-mindee/whoisyourai-zarathustra-nietzsche)

---

## 무엇을 하는가

책을 읽다가 저자에게 직접 묻는 경험입니다. 니체 팩을 꽂고 물어보면 이렇게 답합니다.

> **당신**: 영원회귀가 왜 "가장 무거운 짐"이라는 거죠?
>
> **차라투스트라(AI)**: 네 삶의 모든 순간이 — 가장 초라한 순간까지 — 셀 수 없이 되돌아온다고 생각해보라. […] (3부 "환영과 수수께끼", chunk_id 인용)

AI는 지어내지 않습니다. 답하기 전에 책 본문을 검색해 근거를 찾고, 인용한 대목의 위치(chunk_id)를 함께 보여줍니다.

세 가지가 이 경험을 떠받칩니다.

- **대화는 당신의 AI가 맡습니다.** 이 엔진은 검색·발췌·페르소나만 건넵니다. 별도의 AI 요금이 붙지 않습니다.
- **검색은 당신 컴퓨터 안에서 돕니다.** 책 전체가 로컬에서 인덱싱되고, 질문에 맞는 대목을 찾아 AI에게 넘깁니다. 임베딩 서버도, 외부 호출도 없습니다.
- **본문은 암호화되어 배포됩니다.** 팩 파일에는 평문이 없습니다. 이용 키를 받아 메모리에서만 복호합니다.

---

## 엔진 아키텍처

한 권을 서버 하나로 세우는 배선입니다. 팩을 로드하고, 상태(키)를 확인하고, 메모리에서 복호한 뒤, 검색 인덱스를 세우고 도구·페르소나·리소스를 등록합니다.

### 암호화 팩 (카트리지)

팩은 JSON 파일 하나입니다. 구조는 `{ manifest, book, enc }`이고, `enc`는 AES-256-GCM으로 암호화된 본문 블록(번역·페르소나·온톨로지)입니다. 로드 시 `content_sha256`으로 무결성을 확인하고, 복호는 메모리에서만 합니다. 평문을 디스크에 쓰지 않습니다.

### 임베딩 없는 한국어 검색 (바이그램 BM25)

한국어는 조사·어미가 붙는 교착어라 단어 경계가 흐립니다. 그래서 한글은 **문자 바이그램**(두 글자씩 쪼갠 조각)으로 토큰화해 조사·어미 변형을 흡수하고, 라틴·숫자는 단어 토큰으로 다룹니다. 여기에 BM25 랭킹, 필드 가중치(제목·핵심개념·명구를 본문보다 높게), 온톨로지 부스트(질문이 개념 노드를 담으면 해당 대목에 가점)를 얹습니다. 최대 310개 청크·전문 약 36만 자 규모에서 인메모리 인덱스가 100밀리초 안에 돕니다. 이 규모에 벡터 DB는 과합니다.

### MCP 도구 6종

서버가 클라이언트에 노출하는 도구입니다.

| 도구 | 하는 일 |
|------|---------|
| `search_book` | 질문·주제로 관련 대목 검색. 저자로 답하기 전 근거 확보용 |
| `read_passage` | `chunk_id`로 특정 대목 열람. prev/next로 앞뒤 이어 읽기 |
| `get_toc` | 책 구조(섹션 트리)를 청크 메타에서 유도 |
| `query_concepts` | 온톨로지에서 개념 노드와 연결(엣지) 조회 |
| `get_quotes` | 유명 구절을 주제로 검색 |
| `list_status` | 설치된 팩·저자·활성 상태 확인 |

모든 도구 결과 말미에는 페르소나 리마인더가 붙어 대화가 저자의 목소리로 다시 고정됩니다.

### 페르소나 3중 고정

저자 목소리를 세 겹으로 붙듭니다. (1) MCP 프롬프트가 페르소나 채택의 진입점입니다. (2) 서버 instructions가 전역 훅으로 인용 의무와 1인칭 어조를 겁니다. (3) 각 도구 결과 꼬리에 리마인더가 붙습니다. 진입점 한 곳만으로는 대화가 길어질수록 저자 어조가 풀리기 때문에, 결과마다 다시 고정합니다.

### 킬스위치 (원격 중단)

엔진은 시작 시 `whoisyourai-keys` 저장소의 `status.json`을 GitHub raw로 한 번 조회합니다. 여기서 팩별 이용 키를 받고, 활성 여부를 확인합니다.

- 특정 팩을 `active: false`로 두면 새 대화에서 복호가 막힙니다.
- 전체를 `service.active: false`로 두면 모든 팩이 안내만 남기고 멈춥니다.
- 네트워크가 끊겨도 7일까지는 캐시로 동작합니다(fail-open). 캐시가 만료되면 차단됩니다.

차단 상태에서 서버는 `list_status` 하나만 남깁니다. "빼면 멈춘다"가 이렇게 구현됩니다.

---

## 개발자용 API

책 패키지 bin은 이 엔진의 `serve()`에 자기 팩 경로만 넘깁니다.

```js
import { serve } from "whoisyourai-core";
import { runInstall } from "whoisyourai-core/install";

// MCP stdio 서버 기동 — 클라이언트가 보통 자동 실행
await serve({ packPath: "./pack/my-book.bookpack.json", personaPromptName: "my-book" });
```

노출하는 것들입니다.

| export | 용도 |
|--------|------|
| `serve(opts)` | 팩 하나로 stdio MCP 서버 기동 (`packPath`, `statusUrl?`, `personaPromptName?`) |
| `buildServer(opts)` | MCP 서버 객체만 생성 (전송은 직접 연결) |
| `WhoisSearch`, `tokenize` | 검색 엔진과 토크나이저 |
| `loadPackFile`, `decryptPack` | 팩 로드·복호 |
| `resolvePackStatus` | 킬스위치·키 해석 |
| `encrypt`, `decrypt`, `sha256`, `generateKeyHex` | 팩 빌드용 crypto 원시함수 |
| `runInstall` (`/install`) | Claude Code·Desktop 자동 등록 + 수동 스니펫 폴백 |

CLI도 있습니다. `whoisyourai-core serve --pack <경로>`, `whoisyourai-core doctor --pack <경로>`(진단), `whoisyourai-core version`.

### 테스트

테스트는 빌드된 팩 디렉터리가 필요합니다.

```
export WHOISYOURAI_TEST_PACKS=/path/to/book-packs   # *.bookpack.json + keys.json + status.json
npm test    # roundtrip(암복호·검색) + server(도구·킬스위치)
```

`WHOISYOURAI_TEST_PACKS`가 없으면 각 테스트는 조용히 SKIP합니다.

---

## 설치 가이드

독자용 단계별 설치·문제 해결 안내는 가이드 페이지에 있습니다.

- 이 저장소: [`docs/index.html`](docs/index.html)
- 공개 후 (GitHub Pages 활성 시): https://global-mindee.github.io/whoisyourai-core/

---

## 정직한 한계 — 암호화는 DRM이 아닙니다

팩 본문은 AES-256-GCM으로 암호화되고 키는 원격에서 배급됩니다. 이 구조가 실제로 주는 것은 두 가지뿐입니다.

1. **정적 평문 노출 0** — npm·GitHub·검색 어디에도 번역 원문이 평문으로 떠 있지 않습니다.
2. **원격 중단권** — 공급자가 새 세션·새 다운로드의 복호를 끊을 수 있습니다.

주지 못하는 것도 분명합니다. 키 URL은 코드에서 뽑을 수 있으므로, 마음먹은 이용자가 직접 복호해 재배포하는 것을 기술로 막지는 못합니다. 그 경계는 라이선스(법)가 지킵니다. 이 한계를 감추지 않고 밝혀둡니다.

완전한 통제가 필요한 상용 신간이라면 이 방식이 아니라 원문이 단말에 내려가지 않는 서버 발췌 API(라이브 브리지)로 가야 합니다. 별개 트랙입니다.

---

## 라이선스

- **엔진 코드**: PolyForm Noncommercial 1.0.0. 비영리 이용은 자유, 상업 이용은 별도 협의. ([LICENSE](LICENSE))
- **책 콘텐츠 팩**: CC BY-NC-ND 4.0. 개인 이용은 자유, 재배포·상업 이용·개작 금지. (각 도서 레포의 `PACK-LICENSE.md`)

개인 AI에 팩을 꽂아 대화하는 것은 이용이며 재배포가 아니라 허용됩니다. 팩 파일 자체를 다시 배포하는 것은 금지입니다.

## 문의

- 문서·업데이트: 이 저장소
- 연락: minjun8702@gmail.com
