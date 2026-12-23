import { cpSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * MediaPipe의 wasm 런타임을 node_modules에서 public/wasm으로 복사한다.
 *
 * 자산을 직접 호스팅해야 실행 중 외부(CDN) 요청이 사라진다 (ADR-003, context.md §5).
 * MediaPipe가 스스로 보내는 사용 통계는 이것으로 사라지지 않는다 — index.html의
 * CSP가 막는다 (docs/external-request-audit-2026-12-24.md).
 *
 * 복사본은 저장소에 커밋하지 않는다 — 패키지 버전과 어긋날 수 있어
 * 매 빌드마다 node_modules에서 새로 가져온다.
 */
function copyMediapipeWasm(): Plugin {
  return {
    name: 'copy-mediapipe-wasm',
    buildStart() {
      // 패키지가 package.json 하위 경로를 export하지 않아 resolve로는 찾을 수 없다.
      // 설치 위치를 직접 가리킨다.
      const source = resolve(
        import.meta.dirname,
        'node_modules/@mediapipe/tasks-vision/wasm',
      )

      if (!existsSync(source)) {
        throw new Error(`MediaPipe wasm 디렉토리를 찾지 못했다: ${source}`)
      }

      cpSync(source, resolve(import.meta.dirname, 'public/wasm'), { recursive: true })
    },
  }
}

/**
 * 개발 서버에서만 index.html의 CSP 메타를 뺀다.
 *
 * 개발 서버는 CSS를 인라인 <style>로, React refresh 진입 코드를 인라인 <script>로 넣는데
 * CSP가 둘 다 막아 화면이 깨진다. 빌드본은 둘 다 파일로 내보내므로 CSP를 그대로 둔다 —
 * 막아야 할 외부 요청은 빌드본에서 난다.
 */
function dropCspInDev(): Plugin {
  return {
    name: 'drop-csp-in-dev',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace(/\s*<meta\s+http-equiv=["']Content-Security-Policy["'][^>]*>/i, '')
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages 프로젝트 사이트 경로 (https://<user>.github.io/personal-color-hairstyle-app/)
  base: '/personal-color-hairstyle-app/',
  plugins: [react(), copyMediapipeWasm(), dropCspInDev()],
  test: {
    /**
     * 컴포넌트 테스트가 서로 쌓이지 않게 한다.
     *
     * `@testing-library/react`는 전역 `afterEach`가 있을 때만 렌더한 것을
     * 자동으로 치운다. 이 설정이 없으면 앞 테스트가 그린 화면이 남아,
     * 뒤 테스트가 같은 문구를 찾을 때 "여러 개가 걸린다"로 깨진다.
     * 원인이 자기 테스트가 아니라 앞 테스트에 있어 찾기 어렵다.
     */
    globals: true,
  },
})
