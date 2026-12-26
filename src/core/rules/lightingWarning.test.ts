import { describe, expect, test } from 'vitest'
import { shouldWarnLighting } from './lightingWarning'
import type { LightingEvidence } from '../types'

const steady: LightingEvidence = {
  applied: true,
  referenceLuma: 225,
  clippedRatio: 0,
  sideLightnessGap: 2,
}

describe('shouldWarnLighting', () => {
  test('보정이 걸렸고 잘림이 없고 좌우가 고르면 경고하지 않는다', () => {
    expect(shouldWarnLighting(steady)).toBe(false)
  })

  test('보정을 건너뛰면 경고한다 — 원본 그대로라 다른 사진과 같은 잣대가 아니다', () => {
    expect(shouldWarnLighting({ ...steady, applied: false, referenceLuma: null })).toBe(true)
  })

  test('피부 표본이 조금이라도 잘리면 경고한다', () => {
    expect(shouldWarnLighting({ ...steady, clippedRatio: 0.01 })).toBe(true)
  })

  test('좌우 볼 밝기 차가 기준 이상이면 경고한다', () => {
    expect(shouldWarnLighting({ ...steady, sideLightnessGap: 10 })).toBe(true)
  })

  test('좌우 볼 밝기 차가 기준 바로 아래면 경고하지 않는다', () => {
    expect(shouldWarnLighting({ ...steady, sideLightnessGap: 9.9 })).toBe(false)
  })
})
