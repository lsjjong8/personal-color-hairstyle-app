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
8. 요청 본문

## 1. 결과

- 고치기 전: 페이지를 연 지 약 65초에 `https://odml.pa.googleapis.com/v1/log`로 `fetch` 1건이 나갔고 응답은 200이었다. 사진은 넣지 않은 상태였다.
- 고친 뒤: 같은 요청을 브라우저가 CSP `connect-src 'self'`로 막았다. 다른 출처 리소스 항목은 0건이다.
- 배포본(GitHub Pages)에서도 같은 요청이 막혔다(4절 끝).
- 보내는 것은 MediaPipe의 사용 통계다(5절). 얼굴 없는 그림을 넣은 상태에서 가로챈 본문은 38바이트였고, 읽을 수 있는 글자는 라이브러리 버전 하나였으며 그림 데이터는 없었다(8절). 얼굴이 검출되는 경로의 본문은 재지 않았으므로, 그때도 사진이 실리지 않는다는 것은 코드 읽기에 기댄 추정이다.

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
- 배포본 `https://lsjjong8.github.io/personal-color-hairstyle-app/`(커밋 `f8924b9` 배포 뒤)에서 같은 경로를 다시 지났다: `performance.now() = 89094`, 리소스 5건 중 다른 출처 0건, 위반은 `odml.pa.googleapis.com` `connect-src` 1건(t=65864), 추론 결과는 같았다.
- 정책 문자열은 `src/indexHtml.dom.test.ts`가 검사한다. 시험 환경(jsdom)은 CSP를 집행하지 않으므로, 실제 차단은 이 문서처럼 빌드본에서 잰다.

## 5. 왜 나가는가

`@mediapipe/tasks-vision` 1.0.1 번들(`vision_bundle.mjs`)의 로거가 원인이다.

- 태스크를 만들 때 로거를 조건 없이 만든다. 끄는 옵션은 번들에서 찾지 못했다.
- 모델 그래프를 올릴 때 시작 이벤트를 큐에 넣는다. 그래서 모델을 받기만 해도 큐가 찬다.
- `setInterval(…, 6e4)`가 60초마다 큐를 비우며 POST한다. 09-29 문서 4절의 「큐가 비면 보내지 않는다」는 맞지만, 큐는 항상 찬다.
- 코드로 읽은 본문 항목은 OS 종류, 라이브러리 버전, 태스크 종류, 실행 모드, 초기화 시간, 지연 통계다. 실제 본문은 8절에 적었다. HTTP 요청이므로 IP와 User-Agent는 상대 서버에 닿는다.

## 6. 왜 09-29에는 보이지 않았나

가릴 수 없다. 09-29에는 2분 30초를 머물렀으니 60초 타이머를 지나지 못해서는 아니다. 남는 설명은 둘이다.

- 도구가 보여 주지 못했다. 이번에도 브라우저 네트워크 기록 도구에는 같은 출처 요청만 보였고, `performance` 리소스 항목에서 외부 요청이 잡혔다. 09-29는 네트워크 기록과 콘솔로 쟀다.
- 그때는 요청이 나가지 않았다. 그때 번들(`index-BEcXVeB1.js`)과 지금 번들은 다르다.

09-29 기록만으로는 둘 중 어느 쪽인지 정할 수 없다. 그래서 이 문서는 `performance` 항목과 `securitypolicyviolation` 이벤트로 잰다.

09-29 문서 6절은 그때 이미 CSP `connect-src 'self'`를 선제적으로 걸자는 선택지를 열어 두었다(「선택지 하나를 열어 둔다」). 요청이 확인되지 않아 착수 근거가 없다고 보고 PO 판정 사항으로 남겼고, 그 사이 배포본은 통계를 보내고 있었을 수 있다.

## 7. 덮지 못한 것

| # | 덮지 못한 것 | 왜 |
|---|---|---|
| 1 | 얼굴이 실제로 검출된 경로와 결과 카드 저장 | 저장소에 얼굴 표본이 없다. 카드 저장은 `blob:` 주소로 내려받기만 하며, 이 정책이 내려받기를 막는지는 재지 않았다 |
| 2 | 카메라 경로 | 측정에 쓴 브라우저가 카메라를 막는다 |
| 3 | 실기기 · Safari | 데스크톱 브라우저 한 대에서만 쟀다. `'wasm-unsafe-eval'`을 모르는 오래된 Safari(16 미만)에서는 wasm이 막힐 수 있다 |
| 4 | 얼굴이 검출된 경로의 요청 본문 | 8절의 본문은 얼굴 없는 그림으로 잰 것이다 |

배포본(GitHub Pages)은 2026-12-24에 쟀다(4절 끝).

## 8. 요청 본문

CSP가 없는 개발 서버에서 페이지의 `fetch`를 바꿔, 다른 출처로 가는 요청은 실제로 보내지 않고 본문만 기록했다. 「시작하기」 → 얼굴 없는 그림(`public/og-image.png`, 57KB) 업로드 → 추론 1회(「얼굴을 찾지 못했습니다」) → 약 87초까지 대기.

| 항목 | 값 |
|---|---|
| 시각 | 페이지를 연 지 64,646ms |
| 주소 · 방식 | `https://odml.pa.googleapis.com/v1/log` · `POST` |
| 본문 형식 | `Uint8Array` |
| 크기 | 38바이트 |
| 읽을 수 있는 글자(4자 이상) | `1.0.1*` 하나 |
| 그림 표지 | JPEG 머리(`ff d8`) 없음 · `PNG` 없음 · `JFIF` 없음 · `data:image` 없음 |

본문 16진수 전문:

```
10 fa 0d 1a 21 32 1f 0a 11 08 04 12 00 1a 00 22 05 31 2e 30 2e 31 2a 00 30 04 12 0a 08 10 10 00 1a 04 08 0b 18 32
```

38바이트에는 57KB 그림이 들어갈 수 없다. 이 경로에서는 사진이 실리지 않았다. 얼굴이 검출되면 지연 통계가 더 쌓이므로 본문이 커질 수 있고, 그 내용은 재지 않았다(7절 4행).
