// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { saveCardPng } from './cardImage'

/**
 * saveCardPng — 파일 저장 경로 검증.
 *
 * jsdom에는 URL.createObjectURL/revokeObjectURL이 없어 직접 바꿔 둔다.
 * 실제 다운로드가 일어나는지는 실기기 확인의 몫이고, 여기서는 호출 순서와
 * 정리(앵커 제거·URL 해제)가 지켜지는지만 본다.
 */

/** 해제를 늦추는 시간 — cardImage.ts의 setTimeout 값과 같아야 한다 */
const REVOKE_DELAY_MS = 10_000

function 가짜캔버스(blob: Blob | null): HTMLCanvasElement {
  return {
    toBlob: (cb: BlobCallback) => cb(blob),
  } as unknown as HTMLCanvasElement
}

let createObjectURL: ReturnType<typeof vi.fn>
let revokeObjectURL: ReturnType<typeof vi.fn>
let originalCreate: unknown
let originalRevoke: unknown

beforeEach(() => {
  originalCreate = (URL as unknown as Record<string, unknown>).createObjectURL
  originalRevoke = (URL as unknown as Record<string, unknown>).revokeObjectURL
  createObjectURL = vi.fn(() => 'blob:fake-url')
  revokeObjectURL = vi.fn()
  ;(URL as unknown as Record<string, unknown>).createObjectURL = createObjectURL
  ;(URL as unknown as Record<string, unknown>).revokeObjectURL = revokeObjectURL
})

afterEach(() => {
  ;(URL as unknown as Record<string, unknown>).createObjectURL = originalCreate
  ;(URL as unknown as Record<string, unknown>).revokeObjectURL = originalRevoke
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('saveCardPng', () => {
  test('PNG 변환이 null이면 거절하고 URL을 만들지 않는다', async () => {
    // 삼키면 호출자가 실패 문구를 못 띄우고, URL을 만들면 해제되지 않는 자원이 남는다
    await expect(saveCardPng(가짜캔버스(null), 'card.png')).rejects.toThrow()
    expect(createObjectURL).not.toHaveBeenCalled()
  })

  test('Blob이 오면 앵커를 한 번 클릭하고 파일명을 달며 뒤에 DOM에서 치운다', async () => {
    // 파일명이 빠지면 브라우저가 임의 이름으로 저장하고, 앵커가 남으면 화면에 쓰레기가 쌓인다
    let 클릭때분리됨: boolean | null = null
    let 클릭때파일명 = ''
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        클릭때분리됨 = this.isConnected
        클릭때파일명 = this.download
      })

    await saveCardPng(가짜캔버스(new Blob(['x'], { type: 'image/png' })), 'my-card.png')

    expect(click).toHaveBeenCalledTimes(1)
    expect(클릭때파일명).toBe('my-card.png')
    // 클릭 시점에는 DOM에 붙어 있어야 한다 (일부 브라우저 요구)
    expect(클릭때분리됨).toBe(true)
    expect(document.querySelector('a[download]')).toBeNull()
  })

  test('URL 해제는 지연 시간이 지난 뒤에만, 한 번 일어난다', async () => {
    // 바로 해제하면 일부 브라우저에서 다운로드가 끊긴다
    vi.useFakeTimers()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    await saveCardPng(가짜캔버스(new Blob(['x'])), 'card.png')

    expect(revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(REVOKE_DELAY_MS - 1)
    expect(revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(revokeObjectURL).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake-url')
  })
})
