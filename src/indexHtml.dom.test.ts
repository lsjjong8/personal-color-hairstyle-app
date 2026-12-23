// @vitest-environment jsdom
import { describe, expect, test } from 'vitest'
import indexHtml from '../index.html?raw'
import ogImageDataUrl from '../public/og-image.png?inline'
import sitemapXml from '../public/sitemap.xml?raw'
import { UI_TEXT } from './i18n/uiText'

/**
 * 검색엔진·공유 미리보기가 읽는 `index.html` 검사.
 *
 * 이 파일의 값은 화면 코드가 쓰지 않아 다른 테스트가 보지 않는다.
 * 같은 사실(주소·설명·문구)이 여러 자리에 손으로 적혀 있으므로,
 * 한 곳만 고치면 서로 다른 말을 하게 된다 — 그 어긋남을 여기서 잡는다.
 */

// 앱 코드의 타입 설정에 node 타입이 없으므로 fs 대신 Vite의 ?raw·glob로 읽는다.
const doc = new DOMParser().parseFromString(indexHtml, 'text/html')
const publicFiles = Object.keys(import.meta.glob('../public/*'))
const t = UI_TEXT.ko

function meta(selector: string): string {
  return doc.querySelector(selector)?.getAttribute('content') ?? ''
}

const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? ''

describe('주소가 한 곳을 가리킨다', () => {
  test('대표 주소·공유 주소·사이트 지도 주소가 같다', () => {
    expect(canonical).toMatch(/^https:\/\//)
    expect(meta('meta[property="og:url"]')).toBe(canonical)
    expect(sitemapXml).toContain(`<loc>${canonical}</loc>`)
  })
})

/**
 * 앱은 스스로 「진단이 아닌 재미로 보는 제안」이라고 밝힌다(t.notice.fun).
 * 공유 제목이 「자가진단」처럼 진단을 내세우면 그 고지와 어긋난다 — 2026-12-13에 실제로 그랬다.
 */
describe('공유 제목', () => {
  test('앱 이름으로 시작하고 진단을 내세우지 않는다', () => {
    const title = meta('meta[property="og:title"]')

    expect(title.startsWith(t.documentTitle)).toBe(true)
    expect(title).not.toContain('진단')
  })
})

describe('공유 미리보기 그림', () => {
  test('og:image가 대표 주소 아래의 실제 파일을 가리킨다', () => {
    const image = meta('meta[property="og:image"]')

    expect(image.startsWith(canonical)).toBe(true)
    expect(publicFiles).toContain(`../public/${image.slice(canonical.length)}`)
  })

  test('메타에 적은 크기가 그림 파일의 실제 크기와 같다', () => {
    // PNG 머리의 IHDR: 16~19바이트가 너비, 20~23바이트가 높이(빅엔디언)
    const bytes = Uint8Array.from(atob(ogImageDataUrl.split(',')[1] ?? ''), (c) =>
      c.charCodeAt(0),
    )
    const view = new DataView(bytes.buffer)

    expect(meta('meta[property="og:image:width"]')).toBe(String(view.getUint32(16)))
    expect(meta('meta[property="og:image:height"]')).toBe(String(view.getUint32(20)))
  })

  test('큰 그림 카드로 알리고 그림 설명이 있다', () => {
    expect(meta('meta[name="twitter:card"]')).toBe('summary_large_image')
    expect(meta('meta[property="og:image:alt"]')).not.toBe('')
  })
})

describe('구조화 데이터', () => {
  const blocks = doc.querySelectorAll('script[type="application/ld+json"]')

  test('한 덩어리이고 JSON으로 읽힌다', () => {
    expect(blocks).toHaveLength(1)
    expect(() => JSON.parse(blocks[0]?.textContent ?? '')).not.toThrow()
  })

  test('이름·주소·설명·그림이 메타 태그와 같다', () => {
    const data = JSON.parse(blocks[0]?.textContent ?? '{}')

    expect(data['@type']).toBe('WebApplication')
    expect(data.name).toBe(t.documentTitle)
    expect(data.url).toBe(canonical)
    expect(data.description).toBe(meta('meta[name="description"]'))
    expect(data.image).toBe(meta('meta[property="og:image"]'))
  })
})

/**
 * 사진을 받는 앱이므로 페이지가 다른 출처로 요청을 보내지 못하게 막는다.
 *
 * MediaPipe는 모델을 연 지 60초쯤 뒤 `odml.pa.googleapis.com`으로 사용 통계를 보낸다
 * (2026-12-24 실측, 얼굴 없는 그림으로 잰 본문은 38바이트 통계). 끄는 설정이 없어 브라우저의 CSP로 막는다.
 * 이 시험이 보는 것은 정책 문자열이다 — 실제로 막히는지는 빌드본에서 따로 잰다
 * (docs/external-request-audit-2026-12-24.md).
 */
describe('다른 출처로 요청하지 않는다(CSP)', () => {
  const csp = doc.querySelector('meta[http-equiv="Content-Security-Policy"]')
  const policy = csp?.getAttribute('content') ?? ''
  const directive = (name: string) =>
    policy
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name} `)) ?? ''

  test('head의 첫 요소 바로 다음에 있다', () => {
    // meta CSP는 자기보다 앞에 있는 요소에는 걸리지 않는다
    expect(doc.head.children[1]).toBe(csp)
  })

  test("연결과 기본 출처가 'self'뿐이다", () => {
    expect(directive('connect-src')).toBe("connect-src 'self'")
    expect(directive('default-src')).toBe("default-src 'self'")
  })

  test('connect-src가 덮지 않는 폼 제출·base 태그·플러그인을 닫는다', () => {
    // form-action은 default-src로 대신되지 않는다
    expect(directive('form-action')).toBe("form-action 'none'")
    expect(directive('base-uri')).toBe("base-uri 'none'")
    expect(directive('object-src')).toBe("object-src 'none'")
  })

  test('어느 지시어에도 외부 출처나 와일드카드가 없다', () => {
    expect(policy).toContain("'self'")
    expect(policy).not.toMatch(/https?:|\*|'unsafe-inline'|'unsafe-eval'/)
  })
})

/**
 * 자바스크립트를 실행하지 않는 수집기도 읽을 수 있게 `#root` 안에
 * 진입 화면 문구를 미리 적어 둔다. React가 처음 그릴 때 이 내용을 갈아 끼운다.
 * 문구는 `UI_TEXT.ko`와 같아야 한다 — 다르면 검색 결과와 실제 화면이 다른 말을 한다.
 */
describe('자바스크립트 없이 보이는 진입 문구', () => {
  const main = doc.querySelector('#root > main.screen')

  test('제목과 안내 문장이 진입 화면과 같다', () => {
    expect(main?.querySelector('h1')?.textContent).toBe(
      `${t.landing.titleLine1}${t.landing.titleLine2}`,
    )
    expect(main?.querySelector('p.lead')?.textContent).toBe(
      `${t.landing.lead} ${t.notice.fun}.`,
    )
  })

  test('두 고지가 진입 화면과 같다', () => {
    const notices = main?.querySelectorAll('section.notice') ?? []

    expect(notices).toHaveLength(2)
    expect(notices[0]?.querySelector('h2')?.textContent).toBe(t.notice.privacy)
    expect(notices[0]?.querySelector('p')?.textContent).toBe(t.landing.privacyBody)
    expect(notices[1]?.querySelector('h2')?.textContent).toBe(t.landing.accuracyHeading)
    expect(notices[1]?.querySelector('p')?.textContent).toBe(t.landing.accuracyBody)
  })

  test('누를 수 없는 단추는 두지 않는다', () => {
    expect(main?.querySelector('button')).toBeNull()
  })
})
