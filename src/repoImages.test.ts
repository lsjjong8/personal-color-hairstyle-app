import { describe, expect, test } from 'vitest'

/**
 * 공개 저장소에 이미지가 새로 들어오는 것을 막는 검사.
 *
 * 이 앱은 사용자 얼굴 사진을 브라우저에서 분석한다. 얼굴 사진은 개인정보라
 * 공개 저장소에 올라가면 안 되는데, GitHub push protection은 비밀 문자열만 잡고
 * 이미지는 잡지 못하고 .gitignore에도 이미지 규칙이 없다.
 * 이 테스트가 없으면 시험용 사진 한 장이 CI(npm test)를 통과해 그대로 배포된다.
 * 의도한 이미지를 추가할 때는 아래 허용 목록에 경로를 직접 적어 검토를 거치게 한다.
 */

// 앱 코드의 타입 설정에 node 타입이 없으므로 fs 대신 Vite의 glob로 목록(키)만 읽는다.
// `/`로 시작하는 패턴은 저장소 루트 기준이다. 설치물 · 빌드 산출물 · wasm 복사본(모두 무시 목록)은 뺀다.
// glob 패턴은 대소문자를 가리므로 전부 모은 뒤 확장자를 정규식으로 거른다. 내용은 읽지 않는다.
// glob은 기본으로 이름이 `.`으로 시작하는 파일과 폴더를 건너뛰어 `.github/x.jpg` 같은 경로가 빠진다.
// `exhaustive: true`는 그것까지 훑는다(기본 node_modules 제외도 꺼지므로 아래에서 직접 뺀다).
// 무시 목록의 `.claude/` 같은 로컬 폴더도 훑으므로, 거기 이미지가 있으면 로컬에서만 실패한다.
const files = import.meta.glob(
  ['/**/*', '!/.git/**', '!/node_modules/**', '!/dist/**', '!/public/wasm/**'],
  { exhaustive: true },
)
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|heic|heif|avif|bmp)$/i

// hero.png는 쓰이지 않지만 파일 삭제는 저장소 주인이 정할 일이라 일단 허용한다.
const ALLOWED = ['/public/og-image.png', '/src/assets/hero.png']

describe('저장소에 이미지 파일이 새로 들어오지 않는다', () => {
  test('저장소 안 이미지는 허용 목록에 있는 것뿐이다', () => {
    const found = Object.keys(files).filter((p) => IMAGE_EXT.test(p))
    const unexpected = found.filter((p) => !ALLOWED.includes(p))
    expect(unexpected).toEqual([])
    expect(found.length).toBeGreaterThan(0) // 목록이 비면 검사가 헛도는 것이다
  })
})
