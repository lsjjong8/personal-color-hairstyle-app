import { beforeEach, describe, expect, test, vi } from 'vitest'

// MediaPipe 자체는 띄우지 않는다 — detect()가 돌려줄 정규화 좌표만 통제한다
const mocks = vi.hoisted(() => ({
  forVisionTasks: vi.fn(),
  createFromOptions: vi.fn(),
  detect: vi.fn(),
}))

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: mocks.forVisionTasks },
  FaceLandmarker: { createFromOptions: mocks.createFromOptions },
}))

interface Landmark {
  x: number
  y: number
  z: number
}

const LANDMARK_COUNT = 478

/** 기본 점(0,0)으로 채우고, 어댑터가 읽는 인덱스만 원하는 값으로 덮어쓴다 */
function buildLandmarks(overrides: Record<number, { x: number; y: number }>): Landmark[] {
  const landmarks: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => ({
    x: 0,
    y: 0,
    z: 0,
  }))

  for (const [index, point] of Object.entries(overrides)) {
    landmarks[Number(index)] = { x: point.x, y: point.y, z: 0 }
  }

  return landmarks
}

// detect()에 넘길 원본은 어댑터가 건드리지 않고 그대로 전달만 하므로 빈 객체로 충분하다
const source = {} as HTMLCanvasElement

async function loadAdapter() {
  vi.resetModules()

  return import('./faceLandmarkerAdapter')
}

beforeEach(() => {
  mocks.forVisionTasks.mockReset()
  mocks.createFromOptions.mockReset()
  mocks.detect.mockReset()
  mocks.forVisionTasks.mockResolvedValue({})
  mocks.createFromOptions.mockResolvedValue({ detect: mocks.detect })
})

describe('detectFace', () => {
  test('얼굴이 없으면 null을 돌려준다', async () => {
    // 없으면: 빈 결과에서 landmarks[index] 접근으로 예외가 나 분석이 멈춘다
    mocks.detect.mockReturnValue({ faceLandmarks: [] })
    const { detectFace } = await loadAdapter()

    await expect(detectFace(source, 200, 100)).resolves.toBeNull()
  })

  test('0~1 정규화 좌표를 이미지 크기에 맞춰 픽셀 좌표로 바꾼다', async () => {
    // 없으면: 너비·높이를 바꿔 곱해도(또는 곱하지 않아도) 표본 위치가 어긋나 엉뚱한 피부색을 뽑는다
    mocks.detect.mockReturnValue({
      faceLandmarks: [buildLandmarks({ 50: { x: 0.5, y: 0.25 } })],
    })
    const { detectFace } = await loadAdapter()

    const result = await detectFace(source, 200, 100)

    // 피부 표본 첫 지점(인덱스 50)
    expect(result?.skinPoints[0]).toEqual({ x: 100, y: 25 })
  })

  test('얼굴형 측정값 네 가지를 픽셀 거리로 계산한다', async () => {
    // 없으면: 인덱스 쌍이 바뀌거나 가로·세로 축이 뒤집혀도 얼굴형 판정이 조용히 틀린다
    mocks.detect.mockReturnValue({
      faceLandmarks: [
        buildLandmarks({
          234: { x: 0.2, y: 0.5 }, // 왼쪽 광대
          454: { x: 0.8, y: 0.5 }, // 오른쪽 광대 → 가로 120
          10: { x: 0.5, y: 0.1 }, // 이마 위
          152: { x: 0.5, y: 0.9 }, // 턱 끝 → 세로 80
          172: { x: 0.3, y: 0.6 }, // 왼쪽 턱선
          397: { x: 0.7, y: 0.9 }, // 오른쪽 턱선 → dx 80, dy 30
          21: { x: 0.35, y: 0.2 }, // 왼쪽 이마
          251: { x: 0.65, y: 0.2 }, // 오른쪽 이마 → 가로 60
        }),
      ],
    })
    const { detectFace } = await loadAdapter()

    const result = await detectFace(source, 200, 100)

    expect(result?.metrics.cheekboneWidth).toBeCloseTo(120)
    expect(result?.metrics.faceLength).toBeCloseTo(80)
    expect(result?.metrics.jawWidth).toBeCloseTo(Math.hypot(80, 30))
    expect(result?.metrics.foreheadWidth).toBeCloseTo(60)
  })

  test('눈 영역은 왼눈·오른눈 네 점씩 따로 묶어 픽셀 좌표로 돌려준다', async () => {
    // 없으면: 두 눈이 한 영역으로 합쳐져 콧대 피부가 흰자 대신 조명 보정 기준이 된다
    mocks.detect.mockReturnValue({
      faceLandmarks: [
        buildLandmarks({
          33: { x: 0.1, y: 0.1 },
          263: { x: 0.9, y: 0.1 },
        }),
      ],
    })
    const { detectFace } = await loadAdapter()

    const result = await detectFace(source, 200, 100)

    expect(result?.neutralRegions).toHaveLength(2)
    expect(result?.neutralRegions[0]).toHaveLength(4)
    expect(result?.neutralRegions[1]).toHaveLength(4)
    // 33 · 263은 각 눈 영역 배열의 첫 지점이다 — 배열 순서를 바꾸면 이 두 줄도 함께 고친다
    expect(result?.neutralRegions[0][0]).toEqual({ x: 20, y: 10 })
    expect(result?.neutralRegions[1][0]).toEqual({ x: 180, y: 10 })
  })

  test('표본 반경은 광대 너비의 4%를 반올림한 값이다', async () => {
    // 없으면: 고정 반경이면 큰 얼굴에서 표본이 너무 적고, 작은 얼굴에서는 이웃 영역까지 훑는다
    mocks.detect.mockReturnValue({
      faceLandmarks: [
        buildLandmarks({ 234: { x: 0.15, y: 0.5 }, 454: { x: 0.8, y: 0.5 } }),
      ],
    })
    const { detectFace } = await loadAdapter()

    const result = await detectFace(source, 200, 100)

    // 광대 130px × 0.04 = 5.2 → 반올림 5 (올림이었다면 6이라 둘이 갈린다)
    expect(result?.sampleRadius).toBe(5)
  })

  test('얼굴이 아주 작아도 표본 반경은 최소 4픽셀이다', async () => {
    // 없으면: 작은 얼굴에서 반경이 1~2픽셀로 줄어 표본 몇 개가 피부색을 좌우한다
    mocks.detect.mockReturnValue({
      faceLandmarks: [
        buildLandmarks({ 234: { x: 0.45, y: 0.5 }, 454: { x: 0.55, y: 0.5 } }),
      ],
    })
    const { detectFace } = await loadAdapter()

    const result = await detectFace(source, 200, 100)

    // 광대 20px × 0.04 = 0.8 → 1, 하한 4가 이긴다
    expect(result?.sampleRadius).toBe(4)
  })

  test('모델 로드가 실패하면 detectFace가 거절되고 다음 호출은 다시 시도한다', async () => {
    // 없으면: 실패한 Promise가 캐시에 남아 일시적 네트워크 오류 뒤에도 앱을 새로 열 때까지 분석이 안 된다
    mocks.createFromOptions.mockRejectedValueOnce(new Error('모델 다운로드 실패'))
    mocks.detect.mockReturnValue({ faceLandmarks: [] })
    const { detectFace } = await loadAdapter()

    await expect(detectFace(source, 200, 100)).rejects.toThrow('모델 다운로드 실패')
    expect(mocks.createFromOptions).toHaveBeenCalledTimes(1)

    // 두 번째 호출은 새로 만든다(이번에는 성공)
    await expect(detectFace(source, 200, 100)).resolves.toBeNull()
    expect(mocks.createFromOptions).toHaveBeenCalledTimes(2)
  })
})
