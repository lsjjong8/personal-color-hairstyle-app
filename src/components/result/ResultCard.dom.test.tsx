// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { UI_TEXT } from '../../i18n/uiText'
import { ResultCard } from './ResultCard'
import { saveCardPng } from './cardImage'

// 저장 경로는 canvas 렌더와 파일 저장을 부른다 — jsdom에 canvas가 없으므로 둘 다 바꿔 둔다.
// 이 파일이 확인하는 것은 버튼·문구의 상태 전이뿐이다
vi.mock('./cardImage', () => ({
  drawResultCard: vi.fn(),
  saveCardPng: vi.fn(),
}))

const t = UI_TEXT.ko
import type { AnalysisSuccess } from '../../core/types'

/**
 * 판정 근거 표시 검증 — 조명 보정 두 줄이 실제로 화면에 나오는지.
 *
 * 이 테스트가 지키는 것은 **동료가 읽어 보낼 값이 화면에 있다**는 사실이다.
 * 재보정에 필요한 값(기준 밝기)과 표본을 걸러낼 표시(보정 적용 여부)는
 * 코어가 계산해도 화면에 없으면 수집되지 않는다 — 그 사이가 끊어지면
 * 코어 테스트는 전부 통과하면서 목적만 조용히 사라진다.
 *
 * 카드 PNG 렌더(canvas)는 저장 버튼을 눌렀을 때만 도는 경로라 여기서 타지 않는다.
 *
 * **jsdom은 접힘 상태를 모델링하지 않는다.** 닫힌 `<details>` 안의 글자도
 * 그대로 잡히므로, 이 테스트는 "펼치는 경로가 살아 있고 값이 올바르게 붙어
 * 있다"까지만 증명한다. 실제 폰에서 가려지지 않는지는 실기기 확인의 몫이다.
 */

function result(lighting: AnalysisSuccess['lighting']): AnalysisSuccess {
  return {
    ok: true,
    personalColor: {
      tone12: '봄 웜',
      season: '봄',
      undertone: 'warm',
      evidence: {
        skinLab: { l: 66.2, a: 12.1, b: 18.4 },
        hue: 56.7,
        chroma: 22.0,
        ita: 41.3,
      },
    },
    faceShape: {
      shape: '계란형',
      evidence: { lengthRatio: 1.42, jawToForehead: 0.85, jawToCheekbone: 0.8 },
    },
    lighting,
  }
}

/**
 * 라벨 옆에 붙은 값을 읽는다.
 *
 * "각각 화면 어딘가에 있다"가 아니라 **"이 라벨의 값이 이것이다"**를 확인한다.
 * 두 값이 서로 뒤바뀌어도 존재 여부만 보는 단언은 통과하는데, 스크린 리더는
 * 라벨과 값을 붙여 읽으므로 뒤바뀌면 그대로 잘못 읽힌다.
 */
function 근거값(라벨: string): string {
  const dt = screen.getByText(라벨)

  return dt.nextElementSibling?.textContent ?? ''
}

/** 판정 근거는 접혀 있다 — 동료가 실제로 하는 동작대로 펼쳐서 본다 */
function 근거펼치기(): void {
  screen.getByText('판정 근거 보기').click()
}

describe('ResultCard 판정 근거', () => {
  test('보정이 걸린 사진은 적용 표시와 기준 밝기를 보여준다', () => {
    render(<ResultCard locale="ko" t={t} result={result({ applied: true, referenceLuma: 225.3, clippedRatio: 0, sideLightnessGap: 0 })} />)
    근거펼치기()

    expect(근거값('조명 보정')).toBe('적용됨')
    expect(근거값('기준 밝기 (0~255)')).toBe('225.3')
    expect(근거값('잘린 픽셀')).toBe('0%')
  })

  test('보정을 건너뛴 사진은 그 사실을 보여준다 — 밝기 자리는 낱말로 채운다', () => {
    render(
      <ResultCard locale="ko" t={t} result={result({ applied: false, referenceLuma: null, clippedRatio: 0, sideLightnessGap: 0 })} />,
    )
    근거펼치기()

    expect(근거값('조명 보정')).toBe('건너뜀')
    // 기호(—) 대신 낱말을 쓴다. 기호는 스크린 리더 설정에 따라 읽히지 않고,
    // 옮겨 적을 때도 사람마다 다른 글자로 바뀐다
    expect(근거값('기준 밝기 (0~255)')).toBe('없음')
  })

  test('잘린 사진은 보정이 적용됐어도 그 비율을 보여준다', () => {
    render(
      <ResultCard locale="ko" t={t} result={result({ applied: true, referenceLuma: 137.3, clippedRatio: 0.42, sideLightnessGap: 0 })} />,
    )
    근거펼치기()

    // "적용됨"이 곧 "믿을 수 있다"가 아니라는 것이 이 줄의 존재 이유다
    expect(근거값('조명 보정')).toBe('적용됨')
    expect(근거값('잘린 픽셀')).toBe('42%')
  })
})

describe('ResultCard 조명 경고', () => {
  const steady = { applied: true, referenceLuma: 225, clippedRatio: 0, sideLightnessGap: 2 } as const

  function 경고(): HTMLElement | null {
    return screen.queryByText(t.result.lightingWarning)
  }

  test('조명이 고른 사진에는 경고가 없다', () => {
    render(<ResultCard locale="ko" t={t} result={result(steady)} />)

    expect(경고()).toBeNull()
  })

  test('한쪽 볼이 크게 어두우면 결과 위에 경고 한 줄을 띄운다', () => {
    render(<ResultCard locale="ko" t={t} result={result({ ...steady, sideLightnessGap: 14 })} />)

    const 경고문 = 경고()
    expect(경고문).toBeTruthy()
    // 결과(타입 이름)보다 먼저 읽히는 자리에 있어야 다시 찍을지 판단한 뒤 결과를 본다
    const 타입 = screen.getByText('봄 웜')
    expect(경고문!.compareDocumentPosition(타입) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  test('보정을 건너뛴 사진에도 경고를 띄우고 결과는 그대로 보여 준다', () => {
    render(
      <ResultCard locale="ko" t={t} result={result({ ...steady, applied: false, referenceLuma: null })} />,
    )

    expect(경고()).toBeTruthy()
    expect(screen.getByText('봄 웜')).toBeTruthy()
  })

  test('영어 화면에서는 영어 경고를 띄운다', () => {
    const en = UI_TEXT.en
    render(<ResultCard locale="en" t={en} result={result({ ...steady, clippedRatio: 0.3 })} />)

    expect(screen.getByText(en.result.lightingWarning)).toBeTruthy()
    expect(screen.queryByText(t.result.lightingWarning)).toBeNull()
  })

  test('판정 근거에 좌우 볼 밝기 차를 보여 준다', () => {
    render(<ResultCard locale="ko" t={t} result={result({ ...steady, sideLightnessGap: 7.26 })} />)
    근거펼치기()

    expect(근거값(t.result.evidenceSideGap)).toBe('7.3')
  })
})

/** 저장 호출을 시험이 직접 풀거나 거절할 수 있게 하는 문 */
function 문만들기(): { promise: Promise<void>; resolve: () => void; reject: (e: Error) => void } {
  let resolve!: () => void
  let reject!: (e: Error) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

function 저장버튼(): HTMLButtonElement {
  return screen.getByRole('button', { name: t.result.save }) as HTMLButtonElement
}

describe('ResultCard 저장 버튼', () => {
  beforeEach(() => {
    vi.mocked(saveCardPng).mockReset()
  })

  const 결과 = result({ applied: true, referenceLuma: 200, clippedRatio: 0, sideLightnessGap: 0 })

  test('저장 중에는 버튼이 비활성이고, 성공하면 다시 활성화되며 경고가 없다', async () => {
    // 비활성이 없으면 연타로 같은 파일이 여러 번 내려받아진다
    const 문 = 문만들기()
    vi.mocked(saveCardPng).mockReturnValue(문.promise)
    render(<ResultCard locale="ko" t={t} result={결과} />)

    fireEvent.click(저장버튼())
    await waitFor(() => expect(저장버튼().disabled).toBe(true))

    문.resolve()
    await waitFor(() => expect(저장버튼().disabled).toBe(false))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  test('저장이 실패하면 안내 문구를 띄우고 버튼을 되살린다', async () => {
    // 실패를 삼키면 사용자는 눌렀는데 아무 일도 없는 화면을 본다
    const 문 = 문만들기()
    vi.mocked(saveCardPng).mockReturnValue(문.promise)
    render(<ResultCard locale="ko" t={t} result={결과} />)

    fireEvent.click(저장버튼())
    문.reject(new Error('PNG 생성 실패'))

    const 경고 = await screen.findByRole('alert')
    expect(경고.textContent).toBe(t.result.saveFailed)
    expect(저장버튼().disabled).toBe(false)
  })

  test('실패 뒤 다시 눌러 성공하면 경고가 사라진다', async () => {
    // 지우지 않으면 저장에 성공한 뒤에도 실패 문구가 남아 사용자가 헷갈린다
    const 첫째 = 문만들기()
    const 둘째 = 문만들기()
    vi.mocked(saveCardPng).mockReturnValueOnce(첫째.promise).mockReturnValueOnce(둘째.promise)
    render(<ResultCard locale="ko" t={t} result={결과} />)

    fireEvent.click(저장버튼())
    첫째.reject(new Error('실패'))
    await screen.findByRole('alert')

    fireEvent.click(저장버튼())
    둘째.resolve()
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(저장버튼().disabled).toBe(false)
  })
})

describe('ResultCard 중립 언더톤 안내', () => {
  function 언더톤(undertone: 'warm' | 'cool' | 'neutral'): AnalysisSuccess {
    const base = result({ applied: true, referenceLuma: 200, clippedRatio: 0, sideLightnessGap: 0 })

    return { ...base, personalColor: { ...base.personalColor, undertone } }
  }

  test('중립이면 안내가 보이고, 웜·쿨이면 보이지 않는다', () => {
    // 경계에 걸린 결과임을 알리는 문구다 — 빠지면 애매한 판정이 확정처럼 읽힌다
    const { unmount } = render(<ResultCard locale="ko" t={t} result={언더톤('neutral')} />)
    expect(screen.queryByText(t.result.neutralNotice)).not.toBeNull()
    unmount()

    for (const u of ['warm', 'cool'] as const) {
      const view = render(<ResultCard locale="ko" t={t} result={언더톤(u)} />)
      expect(screen.queryByText(t.result.neutralNotice)).toBeNull()
      view.unmount()
    }
  })
})
