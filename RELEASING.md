# RELEASING — 배포 절차

이 저장소들은 서로 의존합니다. 도서 패키지는 `whoisyourai-core`를 부르고, 엔진은 `whoisyourai-keys`의 `status.json`에서 이용 키를 받습니다. 그래서 **배포 순서가 중요합니다.** 순서를 어기면 설치가 깨집니다.

핵심 규칙 하나만 기억하면 됩니다. **git 의존을 남긴 채로 npm publish 하지 마세요.**

---

## 왜 지금은 git 의존인가

개발·테스트 단계에서 도서 패키지의 의존은 이렇게 걸려 있습니다.

```json
"dependencies": { "whoisyourai-core": "github:Global-mindee/whoisyourai-core#v0.1.0" }
```

레지스트리 semver(`^0.1.0`)는 `whoisyourai-core`가 npm에 아직 없을 때 설치가 실패하는 지점이었습니다. 그래서 publish 전까지는 GitHub 태그를 직접 가리킵니다.

문제는, 이 git 의존을 그대로 둔 채 도서를 npm에 올리면 **설치하는 사람 전원이 GitHub에서 core를 클론하도록 강제**됩니다. 레포 상태가 바뀌면(태그 이동, 접근 권한 변경) 설치가 흔들립니다. 그래서 npm publish 직전에 레지스트리 의존으로 되돌립니다.

---

## npm publish 절차

### 1단계 — core 먼저 publish

```
cd whoisyourai-core
npm test                       # roundtrip + server (WHOISYOURAI_TEST_PACKS 필요)
npm publish --access public
```

core가 레지스트리에 올라와야 도서의 `^0.1.0`이 해석됩니다. 순서를 뒤집으면 도서 설치가 core를 찾지 못합니다.

### 2단계 — 도서 의존을 레지스트리 semver로 복귀한 뒤 publish

각 도서 `package.json`에서 의존을 되돌립니다.

```diff
- "whoisyourai-core": "github:Global-mindee/whoisyourai-core#v0.1.0"
+ "whoisyourai-core": "^0.1.0"
```

그런 다음 publish 합니다.

```
cd whoisyourai-manifesto-marx
npm test                       # e2e (WHOISYOURAI_TEST_PACKS 필요)
npm publish --access public

cd ../whoisyourai-zarathustra-nietzsche
npm test
npm publish --access public
```

**git 의존이 남아 있으면 publish 하지 마세요.** 위 1의 이유 그대로, 소비자가 전부 git 클론에 묶입니다.

> 참고: 로컬 테스트 리그는 도서 `node_modules/`에 `whoisyourai-core`를 심링크로 둡니다(git 의존은 push 전 해석되지 않으므로). `node_modules/`는 `.gitignore`에 있어 커밋되지 않습니다. `package.json`을 `file:`로 바꾸지 마세요 — publish 시 그대로 새어 나갑니다.

---

## 퍼블릭 전환 체크리스트

npm publish는 이 흐름의 한 단계일 뿐입니다. 전체 순서입니다.

- [ ] **keys 레포를 public으로.** 엔진이 `status.json`을 GitHub raw로 조회하므로 공개여야 합니다. **키가 공개된다는 뜻이며, 그것이 설계 의도입니다**(정적 유출 차단 + 원격 중단권 두 가지만 제공하는 억제 계층). 완전 통제가 필요한 상용 신간은 이 트랙이 아닙니다.
- [ ] **core·도서 레포를 public으로.** 셋 다 공개해야 GitHub 설치 경로가 삽니다.
- [ ] **`npx github:...`가 전 세계에서 동작하는지 확인.** `npx github:Global-mindee/whoisyourai-manifesto-marx init` — 이 보조 경로가 npm publish 없이도 돌아야 합니다. (git 의존 `#v0.1.0` 태그가 실제로 존재해야 합니다.)
- [ ] **npm publish** (위 1~2단계). 정식 경로 `npx whoisyourai-manifesto-marx init`이 성립합니다.
- [ ] **EPUB 부록 커맨드 성립.** 두 책의 부록에 인쇄된 `npx whoisyourai-manifesto-marx init` / `npx whoisyourai-zarathustra-nietzsche init`이 실제로 동작해야 합니다. **책 납본·배포(8/20) 전에** 이 시점을 맞추세요. 인쇄된 커맨드는 나중에 못 고칩니다.
- [ ] **GitHub Pages 활성화 (선택).** core 레포 `docs/`를 소스로 지정하면 가이드가 https://global-mindee.github.io/whoisyourai-core/ 에서 열립니다.
- [ ] **전환 직후 스모크 1회.** 실제 새 환경에서 `init` → Claude 프롬프트 발동 → `search_book` 응답까지 한 번 끝까지 돌려봅니다. 킬스위치(`status.json`의 `active` 토글)도 한 번 확인합니다.

---

## 롤백 — 서비스 중단

배포 후 문제가 생기면 코드를 되돌릴 필요 없이 `whoisyourai-keys/status.json`으로 끕니다.

- 특정 책: 해당 팩 `"active": false`
- 전체: `"service": { "active": false, "message": "점검 중" }`

이미 설치된 곳은 최대 7일 캐시 후 차단됩니다. 자세한 건 `whoisyourai-keys/README.md`.
