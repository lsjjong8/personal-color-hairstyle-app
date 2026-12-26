import { describe, expect, test } from 'vitest'
import { sampleSkinLab } from './skinSampling'
import { chroma, srgbToLab } from '../color/lab'
import type { ImageLike, Rgb } from '../types'

/** 단색 합성 이미지 */
function solidImage(width: number, height: number, color: Rgb): ImageLike {
  const data = new Uint8ClampedArray(width * height * 4)

  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = color.r
    data[i * 4 + 1] = color.g
    data[i * 4 + 2] = color.b
    data[i * 4 + 3] = 255
  }

  return { width, height, data }
}

/** 특정 픽셀만 다른 색으로 덮어쓴다 */
function paint(image: ImageLike, x: number, y: number, color: Rgb): void {
  const index = (y * image.width + x) * 4
  image.data[index] = color.r
  image.data[index + 1] = color.g
  image.data[index + 2] = color.b
}

const skinColor: Rgb = { r: 225, g: 180, b: 150 }
const centerPoints = [{ x: 20, y: 20 }]

describe('sampleSkinLab', () => {
  test('단색 영역은 그 색의 Lab을 그대로 돌려준다', () => {
    const image = solidImage(40, 40, skinColor)
    const expected = srgbToLab(skinColor)

    const result = sampleSkinLab(image, centerPoints, 4)

    expect(result).not.toBeNull()
    expect(result?.lab.l).toBeCloseTo(expected.l, 5)
    expect(result?.lab.a).toBeCloseTo(expected.a, 5)
    expect(result?.lab.b).toBeCloseTo(expected.b, 5)
  })

  test('하이라이트·그림자가 섞여도 절사 평균이라 피부색 근처를 유지한다', () => {
    const image = solidImage(40, 40, skinColor)
    // 반사광(흰색)과 그림자(검은색)를 영역 안에 심는다
    paint(image, 18, 18, { r: 255, g: 255, b: 255 })
    paint(image, 19, 18, { r: 255, g: 255, b: 255 })
    paint(image, 21, 22, { r: 10, g: 10, b: 10 })
    paint(image, 22, 22, { r: 10, g: 10, b: 10 })
    const expected = srgbToLab(skinColor)

    const result = sampleSkinLab(image, centerPoints, 4)

    expect(result).not.toBeNull()
    expect(result?.lab.l).toBeCloseTo(expected.l, 1)
  })

  test('여러 영역의 픽셀을 함께 모은다', () => {
    const image = solidImage(60, 60, skinColor)
    const expected = srgbToLab(skinColor)

    const result = sampleSkinLab(
      image,
      [
        { x: 15, y: 30 },
        { x: 45, y: 30 },
        { x: 30, y: 12 },
      ],
      3,
    )

    expect(result?.lab.l).toBeCloseTo(expected.l, 5)
  })

  test('이미지 밖 좌표는 건너뛴다', () => {
    const image = solidImage(40, 40, skinColor)

    const result = sampleSkinLab(image, [{ x: 2, y: 2 }], 6)

    expect(result).not.toBeNull()
  })

  test('모은 픽셀이 너무 적으면 null을 돌려준다', () => {
    const image = solidImage(40, 40, skinColor)

    expect(sampleSkinLab(image, [], 4)).toBeNull()
    expect(sampleSkinLab(image, [{ x: -100, y: -100 }], 2)).toBeNull()
  })

  test('잘리지 않은 영역은 잘림 비율이 0이다', () => {
    const image = solidImage(40, 40, skinColor)

    expect(sampleSkinLab(image, centerPoints, 4)?.clippedRatio).toBe(0)
  })

  test('채널이 255에 닿은 픽셀을 잘림으로 센다', () => {
    // 한 채널만 255인 경우도 잘림이다 — 밝기는 정상 범위에 남고 색만 틀어져
    // 눈으로는 구분되지 않는 쪽이 오히려 위험하다
    const image = solidImage(40, 40, { r: 255, g: 180, b: 150 })

    expect(sampleSkinLab(image, centerPoints, 4)?.clippedRatio).toBe(1)
  })

  test('절사로 버린 픽셀은 잘림 계산에 넣지 않는다', () => {
    // 반사광(흰색)은 밝기 상위라 절사로 빠진다. 판정에 쓰이지 않은 픽셀까지
    // 세면 실제보다 나쁘게 나온다.
    const image = solidImage(40, 40, skinColor)
    paint(image, 18, 18, { r: 255, g: 255, b: 255 })
    paint(image, 19, 18, { r: 255, g: 255, b: 255 })

    expect(sampleSkinLab(image, centerPoints, 4)?.clippedRatio).toBe(0)
  })

  test('표본의 30%가 번들거려도(흰 빛이 섞임) 피부색이 L* · C* 1 안에 머문다', () => {
    // 번들거림은 밝기 상위 20% 절사로는 다 빠지지 않는다 — 30%면 C*가 선명/탁함 경계(±2)에 닿을 만큼 움직였다
    const image = solidImage(40, 40, skinColor)
    const shine: Rgb = { r: 247, g: 236, b: 229 } // 피부색에 흰 빛을 60% 섞은 색
    let painted = 0
    for (let y = 16; y <= 24 && painted < 24; y += 1) {
      for (let x = 16; x <= 24 && painted < 24; x += 1) {
        paint(image, x, y, shine)
        painted += 1
      }
    }
    const expected = srgbToLab(skinColor)

    const result = sampleSkinLab(image, centerPoints, 4)

    expect(result).not.toBeNull()
    expect(Math.abs(result!.lab.l - expected.l)).toBeLessThan(1)
    expect(Math.abs(chroma(result!.lab) - chroma(expected))).toBeLessThan(1)
  })

  test('강한 번들거림이 넓게 퍼져 중앙값만으로 못 막을 때도 지점 안에서 걸러 낸다', () => {
    // 강한 반사 44% + 약한 반사 11%: 밝기 절사와 중앙값만 쓰면 대표값이 약한 반사 쪽으로 밀린다.
    // 지점 안에서 「주변보다 밝고 색이 옅은」 픽셀을 먼저 빼야 피부색이 남는다.
    const image = solidImage(40, 40, skinColor)
    const weakShine: Rgb = { r: 230, g: 191, b: 166 } // 흰 빛 15%
    const strongShine: Rgb = { r: 250, g: 240, b: 234 } // 흰 빛 70%
    let index = 0
    for (let y = 16; y <= 24; y += 1) {
      for (let x = 16; x <= 24; x += 1) {
        if (index >= 36 && index < 45) paint(image, x, y, weakShine)
        if (index >= 45) paint(image, x, y, strongShine)
        index += 1
      }
    }
    const expected = srgbToLab(skinColor)

    const result = sampleSkinLab(image, centerPoints, 4)

    expect(result).not.toBeNull()
    expect(Math.abs(result!.lab.l - expected.l)).toBeLessThan(1)
  })

  test('번들거림이 없는 밝은 피부는 버리지 않는다', () => {
    // 빛을 더 받은 피부는 밝아지면서 색도 함께 진해진다 — 반사로 오인하면 밝은 쪽 볼이 통째로 빠진다
    const image = solidImage(40, 40, skinColor)
    const litSkin: Rgb = { r: 245, g: 196, b: 163 } // 같은 피부에 빛만 더
    for (let y = 16; y <= 24; y += 1) {
      for (let x = 20; x <= 24; x += 1) paint(image, x, y, litSkin)
    }
    const lit = srgbToLab(litSkin)
    const base = srgbToLab(skinColor)

    const result = sampleSkinLab(image, centerPoints, 4)

    // 밝은 피부가 절반 넘게(45/81) 남아 있으면 대표 명도가 밝은 쪽에 놓인다
    expect(result!.lab.l).toBeGreaterThan((lit.l + base.l) / 2)
  })

  test('좌우 볼이 같은 밝기면 좌우 밝기 차가 0이다', () => {
    const image = solidImage(60, 40, skinColor)

    const result = sampleSkinLab(image, [{ x: 12, y: 20 }, { x: 48, y: 20 }], 4)

    expect(result?.sideLightnessGap).toBeCloseTo(0, 5)
  })

  test('한쪽 볼에만 그늘이 지면 두 볼 L*의 차를 좌우 밝기 차로 낸다', () => {
    // 옆에서 오는 빛 — 판정은 두 볼을 한 더미로 섞어 쓰므로 이 차이가 대표값에서는 사라진다
    const image = solidImage(60, 40, skinColor)
    const shaded: Rgb = { r: 150, g: 117, b: 96 } // 같은 피부가 그늘에서 어두워진 색
    for (let y = 0; y < 40; y += 1) {
      for (let x = 0; x < 30; x += 1) paint(image, x, y, shaded)
    }
    const gap = srgbToLab(skinColor).l - srgbToLab(shaded).l

    const result = sampleSkinLab(image, [{ x: 12, y: 20 }, { x: 48, y: 20 }], 4)

    expect(result?.sideLightnessGap).toBeCloseTo(gap, 5)
  })

  test('좌우가 바뀌어도 좌우 밝기 차는 같은 크기다', () => {
    const image = solidImage(60, 40, skinColor)
    const shaded: Rgb = { r: 150, g: 117, b: 96 }
    for (let y = 0; y < 40; y += 1) {
      for (let x = 30; x < 60; x += 1) paint(image, x, y, shaded)
    }
    const gap = srgbToLab(skinColor).l - srgbToLab(shaded).l

    const result = sampleSkinLab(image, [{ x: 12, y: 20 }, { x: 48, y: 20 }], 4)

    expect(result?.sideLightnessGap).toBeCloseTo(gap, 5)
  })

  test('지점이 한쪽에만 있으면 좌우 밝기 차를 0으로 둔다', () => {
    const image = solidImage(40, 40, skinColor)

    expect(sampleSkinLab(image, centerPoints, 4)?.sideLightnessGap).toBe(0)
  })

  test('완전 투명 픽셀은 표본에서 제외한다', () => {
    const image = solidImage(40, 40, skinColor)

    for (let i = 0; i < image.width * image.height; i += 1) {
      image.data[i * 4 + 3] = 0
    }

    expect(sampleSkinLab(image, centerPoints, 4)).toBeNull()
  })
})
