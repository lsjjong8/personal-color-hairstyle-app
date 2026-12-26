import type { LightingEvidence } from '../types'

/**
 * 조명 경고 — 판정은 그대로 보여 주되, 믿기 어려운 사진이면 다시 찍을 이유를 알린다.
 *
 * 2026-12-26 PO 결정(조명 경고 한 줄만): 결과를 막지 않고, 경계선 근처 표시도 하지 않는다.
 * 보정으로 고칠 수 없는 경우만 경고한다 — 눈 반사 · 볼 번들거림은 보정이 걷어낸다.
 */

/**
 * 좌우 볼 L* 차가 이 값 이상이면 옆빛으로 본다.
 *
 * 실사진 분포가 없어 넉넉하게 잡았다. 피부 L* 65에서 한쪽 볼 밝기(Y)가 0.7배면
 * 차가 약 9.1, 0.6배면 약 12.7이다(CIE L* 식으로 계산). 12-24 합성 실측에서
 * 0.6배일 때 판정 타입이 바뀌었다. PO 반복 촬영(조건 5가지 × 3회)으로 다시 긋는다.
 */
const SIDE_LIGHTNESS_GAP_WARNING = 10

export function shouldWarnLighting(lighting: LightingEvidence): boolean {
  // 보정을 건너뛰면 원본 그대로 판정했다 — 너무 어둡거나 밝거나 흰자를 못 찾은 사진이다
  if (!lighting.applied) {
    return true
  }

  // 잘린 픽셀은 원래 색을 잃었다. 한 채널만 잘리면 밝기는 정상인데 색만 틀어진다
  if (lighting.clippedRatio > 0) {
    return true
  }

  return lighting.sideLightnessGap >= SIDE_LIGHTNESS_GAP_WARNING
}
