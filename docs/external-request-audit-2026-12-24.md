# 외부 요청 다시 재기와 차단 — 2026-12-24

> [2026-09-29 실측](external-request-audit-2026-09-29.md)의 결론 「외부 요청 0건」을 고친다. 같은 조건에서 다시 재니 외부 요청이 1건 나갔고, 이번 변경에서 CSP로 막았다.

## 목차

1. 결과
2. 무엇을 쟀나
3. 고치기 전
4. 고친 뒤
5. 왜 나가는가
6. 왜 09-29에는 보이지 않았나
7. 덮지 못한 것

## 1. 결과

- 고치기 전: 페이지를 연 지 약 65초에 `https://odml.pa.googleapis.com/v1/log`로 `fetch` 1건이 나갔고 응답은 200이었다. 사진은 넣지 않은 상태였다.
- 고친 뒤: 같은 요청을 브라우저가 CSP `connect-src 'self'`로 막았다. 다른 출처 리소스 항목은 0건이다.
- 사진 픽셀을 보내는 코드는 찾지 못했다. 보내는 것은 MediaPipe의 사용 통계다(5절).

## 2. 무엇을 쟀나

| 항목 | 값 |
|---|---|
| 대상 | `npm run build` 산출물을 `vite preview`로 서빙 (`http://localhost:4173/personal-color-hairstyle-app/`) |
| 번들 | 고치기 전 `dist/assets/index-CTY_TuDx.js` |
| 관측 방법 | `performance.getEntriesByType('resource')`에서 페이지 출처로 시작하지 않는 항목, 그리고 `securitypolicyviolation` 이벤트 |
| 거친 경로 | 고치기 전: 랜딩 → 「시작하기」 → 약 75초 대기. 고친 뒤: 랜딩 → 「시작하기」 → 얼굴 없는 그림 업로드 → 추론 1회(「얼굴을 찾지 못했습니다」) → 약 88초까지 대기 |

## 3. 고치기 전

```
performance.now() = 75654
다른 출처 항목: https://odml.pa.googleapis.com/v1/log  initiatorType=fetch  start=65718  status=200
```

## 4. 고친 뒤

`index.html`의 `<meta charset>` 바로 다음에 아래 정책을 넣었다.

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' data:; form-action 'none'; base-uri 'none'; object-src 'none'
```

뒤의 세 지시어는 보안 리뷰 권고로 더했다. `form-action`은 `default-src`로 대신되지 않아 따로 닫는다. 아래 측정값은 앞의 네 지시어로 잰 것이고, 세 지시어를 더한 빌드본에서 같은 경로를 다시 지났다(4절 끝).

```
performance.now() = 88740
리소스 항목 5건, 다른 출처 0건
securitypolicyviolation: https://odml.pa.googleapis.com/v1/log  connect-src  t=64762
```

- 같은 빌드본에서 모델 · wasm 로딩과 추론이 그대로 돌았다. 콘솔의 CSP 위반은 위 1건뿐이었다.
- `'wasm-unsafe-eval'`은 wasm 실행에 필요하다. `img-src data:`는 촬영 미리보기(data URL)에 필요하다.
- 개발 서버(`vite dev`)는 CSS를 인라인 `<style>`로 넣어 이 정책에 막힌다. 그래서 `vite.config.ts`의 `dropCspInDev`가 개발 서버에서만 이 메타를 뺀다. 빌드본에는 정책이 그대로 남는다.
- 세 지시어를 더한 빌드본에서 같은 경로를 다시 지났다: `performance.now() = 85027`, 리소스 5건 중 다른 출처 0건, 위반은 `odml.pa.googleapis.com` `connect-src` 1건(t=64402), 추론 결과는 같았다.
- 정책 문자열은 `src/indexHtml.dom.test.ts`가 검사한다. 시험 환경(jsdom)은 CSP를 집행하지 않으므로, 실제 차단은 이 문서처럼 빌드본에서 잰다.

## 5. 왜 나가는가

`@mediapipe/tasks-vision` 1.0.1 번들(`vision_bundle.mjs`)의 로거가 원인이다.

- 태스크를 만들 때 로거를 조건 없이 만든다. 끄는 옵션은 번들에서 찾지 못했다.
- 모델 그래프를 올릴 때 시작 이벤트를 큐에 넣는다. 그래서 모델을 받기만 해도 큐가 찬다.
- `setInterval(…, 6e4)`가 60초마다 큐를 비우며 POST한다. 09-29 문서 4절의 「큐가 비면 보내지 않는다」는 맞지만, 큐는 항상 찬다.
- 코드로 읽은 본문 항목은 OS 종류, 라이브러리 버전, 태스크 종류, 실행 모드, 초기화 시간, 지연 통계다. 본문을 해독해 확인하지는 않았다. HTTP 요청이므로 IP와 User-Agent는 상대 서버에 닿는다.

## 6. 왜 09-29에는 보이지 않았나

모른다. 이번에도 브라우저 네트워크 기록 도구에는 같은 출처 요청만 보였고, `performance` 리소스 항목에서 외부 요청이 잡혔다. 09-29도 같은 종류의 도구로 쟀으므로 같은 이유로 놓쳤을 가능성이 있다. 그래서 이 문서는 `performance` 항목과 `securitypolicyviolation` 이벤트로 잰다.

## 7. 덮지 못한 것

| # | 덮지 못한 것 | 왜 |
|---|---|---|
| 1 | 얼굴이 실제로 검출된 경로와 결과 카드 저장 | 저장소에 얼굴 표본이 없다. 카드 저장은 `blob:` 주소로 내려받기만 하며, 이 정책이 내려받기를 막는지는 재지 않았다 |
| 2 | 카메라 경로 | 측정에 쓴 브라우저가 카메라를 막는다 |
| 3 | 실기기 · Safari | 데스크톱 브라우저 한 대에서만 쟀다. `'wasm-unsafe-eval'`을 모르는 오래된 Safari(16 미만)에서는 wasm이 막힐 수 있다 |
| 4 | 배포본(GitHub Pages) | 로컬 preview 서버 기준이다. 배포 뒤 같은 방법으로 다시 잰다 |
