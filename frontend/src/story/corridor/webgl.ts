/** True when this browser can create a WebGL2 context (three.js needs WebGL2). Never throws. */
export function canUseWebGL(): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.WebGL2RenderingContext === 'undefined') return false
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}
