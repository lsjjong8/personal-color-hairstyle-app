import { chroma, median, medianLab, srgbToLab } from '../color/lab'
import type { ImageLike, Lab, Point } from '../types'

/**
 * 피부색 표본 추출.
 *
 * 볼·이마 같은 영역에서 픽셀을 모으되, 반사광(하이라이트)과 그림자가
 * 대표값을 끌어당기지 않도록 세 겹으로 거른다: 지점마다 번들거림(주변보다 밝고
 * 색이 옅은 픽셀)을 빼고, 밝기 기준 상·하위를 잘라낸 뒤, 채널별 중앙값을 낸다.
 * 조명 편차 자체를 없애지는 못한다 — 그건 도메인의 근본 한계다(context.md §2).
 */

/** 밝기 기준 상·하위에서 각각 잘라낼 비율 */
const TRIM_RATIO = 0.2
/**
 * 번들거림(피부 표면 반사)으로 보는 기준 — 그 지점의 중앙값보다 L*이 이만큼 높고
 * C*가 이 비율 아래인 픽셀. 반사는 밝아지면서 색이 옅어진다(흰 빛이 섞인다).
 * 밝기만 보면 원래 밝은 피부를 버리게 되고, 30% 번들거림은 밝기 절사로 다 빠지지 않았다.
 * 한계: 한 지점의 절반 넘게 번들거리면 중앙값 자체가 반사가 되어 걸러지지 않는다.
 */
const SPECULAR_LIGHTNESS_MARGIN = 8
const SPECULAR_CHROMA_RATIO = 0.6
/** 이 개수에 못 미치면 판정 근거로 삼지 않는다 */
const MIN_SAMPLE_PIXELS = 12
/** 알파값이 이 값 미만이면 표본에서 제외 */
const MIN_ALPHA = 250

/**
 * 한 채널이라도 이 값이면 잘린 것으로 본다.
 *
 * 보정 배율이 1을 넘으면 밝은 피부 채널이 255를 넘어가는데, 저장 배열이
 * 8비트라 255에서 멈춘다. 넘어간 양은 복구할 수 없다 — 그 픽셀의 색은
 * 원래 색이 아니라 **잘린 뒤의 색**이라 다른 사진과 같은 잣대로 잴 수 없다.
 */
const CLIPPED_CHANNEL = 255

/** 표본 픽셀 하나 — 색과, 그 색이 잘린 것인지 */
type Sample = { lab: Lab; clipped: boolean }

/** 한 점 주변 정사각 영역의 픽셀을 모은다 */
function collectAround(image: ImageLike, point: Point, radius: number): Sample[] {
  const collected: Sample[] = []
  const centerX = Math.round(point.x)
  const centerY = Math.round(point.y)

  for (let y = centerY - radius; y <= centerY + radius; y += 1) {
    if (y < 0 || y >= image.height) {
      continue
    }

    for (let x = centerX - radius; x <= centerX + radius; x += 1) {
      if (x < 0 || x >= image.width) {
        continue
      }

      const index = (y * image.width + x) * 4

      if (image.data[index + 3] < MIN_ALPHA) {
        continue
      }

      const rgb = {
        r: image.data[index],
        g: image.data[index + 1],
        b: image.data[index + 2],
      }

      collected.push({
        lab: srgbToLab(rgb),
        clipped: Math.max(rgb.r, rgb.g, rgb.b) >= CLIPPED_CHANNEL,
      })
    }
  }

  return collected
}

/** 한 지점의 표본에서 번들거림 픽셀을 뺀다 — 지점마다 조명이 달라 그 지점 안에서 비교한다 */
function dropSpecular(samples: readonly Sample[]): Sample[] {
  if (samples.length === 0) {
    return []
  }

  const medianLightness = median(samples.map((sample) => sample.lab.l))
  const medianChroma = median(samples.map((sample) => chroma(sample.lab)))

  return samples.filter(
    (sample) =>
      !(
        sample.lab.l > medianLightness + SPECULAR_LIGHTNESS_MARGIN &&
        chroma(sample.lab) < medianChroma * SPECULAR_CHROMA_RATIO
      ),
  )
}

/** 밝기 기준으로 정렬해 상·하위를 잘라낸다 */
function trimByLightness(samples: readonly Sample[]): Sample[] {
  const sorted = [...samples].sort((left, right) => left.lab.l - right.lab.l)
  const cut = Math.floor(sorted.length * TRIM_RATIO)

  if (cut === 0) {
    return sorted
  }

  return sorted.slice(cut, sorted.length - cut)
}

/** 피부 표본 결과 — 대표 색과, 그 색을 얼마나 믿을 수 있는지 */
export interface SkinSample {
  lab: Lab
  /**
   * 판정에 실제로 쓴 표본 중 채널이 잘린 픽셀의 비율(0~1).
   *
   * 0보다 크면 그 판정값은 다른 사진과 같은 척도가 아니다. 특히 한 채널만
   * 잘리는 경우가 위험한데, 밝기는 정상 범위에 남으면서 색만 틀어져
   * 눈으로는 구분되지 않는다.
   */
  clippedRatio: number
  /**
   * 왼쪽 지점들과 오른쪽 지점들의 L* 중앙값 차(절댓값, 0~100).
   *
   * 대표값은 두 볼을 한 더미로 섞어 내므로 옆에서 오는 빛이 만든 좌우 차이가
   * 대표값에서는 보이지 않는다. 그 차이를 따로 남겨 조명 경고가 쓴다.
   * 지점이 한쪽에만 있으면 비교할 짝이 없어 0이다.
   */
  sideLightnessGap: number
}

/**
 * 지점을 x좌표 평균 기준으로 왼쪽·오른쪽으로 나눠 두 쪽 L* 중앙값의 차를 낸다.
 * 표본 지점의 순서에 기대지 않으려고 좌표로 가른다.
 */
function lightnessGapBetweenSides(perPoint: readonly { x: number; samples: Sample[] }[]): number {
  const centerX = perPoint.reduce((sum, entry) => sum + entry.x, 0) / perPoint.length
  const left = perPoint.filter((entry) => entry.x < centerX).flatMap((entry) => entry.samples)
  const right = perPoint.filter((entry) => entry.x >= centerX).flatMap((entry) => entry.samples)

  if (left.length === 0 || right.length === 0) {
    return 0
  }

  const lightness = (samples: readonly Sample[]): number => median(samples.map((sample) => sample.lab.l))

  return Math.abs(lightness(left) - lightness(right))
}

/**
 * 지정한 점들 주변에서 피부색 표본을 모아 대표 Lab 하나를 만든다.
 * 표본이 부족하면 null — 호출부가 'too-few-skin-pixels' 실패로 옮긴다.
 */
export function sampleSkinLab(
  image: ImageLike,
  points: readonly Point[],
  radius: number,
): SkinSample | null {
  const perPoint = points.map((point) => ({
    x: point.x,
    samples: dropSpecular(collectAround(image, point, radius)),
  }))
  const samples = perPoint.flatMap((entry) => entry.samples)

  if (samples.length < MIN_SAMPLE_PIXELS) {
    return null
  }

  const used = trimByLightness(samples)

  return {
    lab: medianLab(used.map((sample) => sample.lab)),
    // 잘림은 **판정에 쓴 픽셀** 기준으로 센다. 절사로 버린 픽셀은 판정에
    // 들어가지 않으므로 그것까지 세면 실제보다 나쁘게 나온다.
    clippedRatio: used.filter((sample) => sample.clipped).length / used.length,
    sideLightnessGap: lightnessGapBetweenSides(perPoint),
  }
}
