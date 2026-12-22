import * as T from 'three'

// Rendering tiers and the finishing pass.
//
// Every tier uses the same tone curve: identity below the knee, then a
// hue-preserving roll-off to white (Khronos PBR Neutral without its toe), so
// nothing that used to render below clipping gets darker. Materials apply it
// as they draw, and every tier draws the frame straight to the canvas with the
// browser's MSAA. 'high' then copies the finished frame into a texture and
// redraws it with bloom (highlights recovered by inverting the curve's
// shoulder), a clamped sharpen, a light grade, vignette and dither. An
// offscreen 4x MSAA target measured about 1 ms slower per 1080p frame than the
// canvas, and decoding every pixel to linear light about 3 ms more, so only
// the pixels the bloom reaches leave display space.

export const GRAPHICS = ['low', 'medium', 'high']

// Per-map exposure and finishing. Bloom thresholds are in exposed linear light.
export const LOOKS = {
  satellite: { exposure: 1.04, threshold: 2.2, knee: 0.6, bloom: 0.2, saturation: 1.05, vignette: 0.16, sharpen: 0.32 },
  nerve: { exposure: 1.02, threshold: 2.4, knee: 0.6, bloom: 0.2, saturation: 1.03, vignette: 0.16, sharpen: 0.32 },
  peng: { exposure: 1.02, threshold: 2.2, knee: 0.6, bloom: 0.18, saturation: 1.05, vignette: 0.14, sharpen: 0.32 },
  crypt: { exposure: 1.08, threshold: 1.3, knee: 0.45, bloom: 0.55, saturation: 1.02, vignette: 0.22, sharpen: 0.26 },
}
const fallback = LOOKS.satellite

export const shoulderGLSL = /* glsl */`
vec3 shoulderTone( vec3 color ) {
  const float knee = 0.72;
  const float span = 1.0 - knee;
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak <= knee ) return color;
  float rolled = 1.0 - span * span / ( peak + span - knee );
  color *= rolled / peak;
  float g = 1.0 - 1.0 / ( 0.15 * ( peak - rolled ) + 1.0 );
  return mix( color, vec3( rolled ), g );
}`

// From the target's sRGB bytes back to toned linear light, then the
// shoulder's inverse, for the bloom: highlights back to light above white (up
// to about 5x, where 8 bits run out).
const unshoulderGLSL = /* glsl */`
vec3 decode( vec3 c ) {
  return mix( c / 12.92, pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), step( vec3( 0.04045 ), c ) );
}
vec3 unshoulder( vec3 color ) {
  const float knee = 0.72;
  const float span = 1.0 - knee;
  float rolled = max( color.r, max( color.g, color.b ) );
  if ( rolled <= knee ) return color;
  float peak = span * span / max( 1.0 - rolled, 1.0 / 64.0 ) - span + knee;
  return color * ( peak / rolled );
}`

// The bloom levels are half-float, which keeps NaN and Inf. One bad value
// would smear across the whole glow, so the composite reads them through this.
const finiteGLSL = /* glsl */`
vec3 finite( vec3 c ) {
  float s = c.r + c.g + c.b;
  if ( any( isnan( c ) ) || !( s >= 0.0 && s < 65000.0 ) ) return vec3( 0.0 );
  return max( c, 0.0 );
}`

let installed = false
// Swap three's CustomToneMapping stub for the shared curve, once per page.
export function installToneCurve() {
  if (installed) return
  installed = true
  const chunk = T.ShaderChunk.tonemapping_pars_fragment
  const stub = /vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/
  if (!stub.test(chunk)) {
    console.warn('post.js: CustomToneMapping stub not found; tone curve not installed')
    return
  }
  T.ShaderChunk.tonemapping_pars_fragment = chunk.replace(stub,
    shoulderGLSL + '\nvec3 CustomToneMapping( vec3 color ) { return shoulderTone( color * toneMappingExposure ); }')
}

// profile.graphics wins; touch screens default to 'medium', desktops to 'high'.
export function graphicsTier(profile = {}) {
  if (GRAPHICS.includes(profile.graphics)) return profile.graphics
  return matchMedia('(pointer:coarse)').matches ? 'medium' : 'high'
}

// 'low' and 'medium' keep today's rule: profile.quality is a CSS-pixel scale
// inside a 3.8 MP budget. 'high' follows the device pixel ratio, up to 1.5x,
// times the quality scale, inside a smaller budget (2.6 MP desktop, 2.2 MP
// touch), since every pixel then also pays for the finishing pass.
export function pixelRatio(profile = {}, tier = graphicsTier(profile)) {
  const scale = profile.quality || 1, pixels = Math.max(1, innerWidth * innerHeight)
  if (tier !== 'high') return Math.min(scale, Math.sqrt(3.8e6 / pixels))
  const touch = matchMedia('(pointer:coarse)').matches
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
  return Math.min(dpr * scale, Math.sqrt((touch ? 2.2e6 : 2.6e6) / pixels))
}

// Texture filtering per tier: today's 4x on low and medium, up to 16x on high.
export function anisotropyFor(renderer, tier) {
  const max = renderer.capabilities.getMaxAnisotropy?.() || 1
  return Math.min(max, tier === 'high' ? 16 : 4)
}

const vertexShader = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}`

function pass(fragmentShader, uniforms, blending = T.NoBlending) {
  return new T.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, blending,
    depthTest: false, depthWrite: false, toneMapped: false,
  })
}

export function createPost(renderer, { graphics = 'high', map = 'satellite' } = {}) {
  installToneCurve()
  const look = { ...(LOOKS[map] || fallback) }
  const canFloat = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
  let enabled = false
  const size = new T.Vector2()
  // Bloom levels hold light above white, so they are half-float.
  const target = () => new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType, depthBuffer: false, stencilBuffer: false,
    minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false,
  })
  let frame = null, mips = []
  const LEVELS = 5

  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2))
  const quad = new T.Mesh(geometry)
  quad.frustumCulled = false
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)

  // Bright-pass at half resolution with a Karis average against fireflies.
  const prefilter = pass(/* glsl */`
    uniform sampler2D tMap;
    uniform vec2 texel;
    uniform float threshold, knee;
    varying vec2 vUv;
    ${unshoulderGLSL}
    // A cubic fit of the sRGB decode: close enough for a bright-pass, and no pow.
    vec3 roughDecode( vec3 c ) {
      return c * ( c * ( c * 0.305306011 + 0.682171111 ) + 0.012522878 );
    }
    vec3 tap( vec2 o ) {
      vec3 c = unshoulder( roughDecode( texture2D( tMap, vUv + o * texel ).rgb ) );
      return c / ( 1.0 + max( c.r, max( c.g, c.b ) ) );
    }
    void main() {
      vec3 c = ( tap( vec2( -1.0, -1.0 ) ) + tap( vec2( 1.0, -1.0 ) ) + tap( vec2( -1.0, 1.0 ) ) + tap( vec2( 1.0, 1.0 ) ) ) * 0.25;
      c = c / max( 1.0 - max( c.r, max( c.g, c.b ) ), 1e-3 );
      float bright = max( c.r, max( c.g, c.b ) );
      float soft = clamp( bright - threshold + knee, 0.0, 2.0 * knee );
      soft = soft * soft / ( 4.0 * knee + 1e-4 );
      float weight = max( soft, bright - threshold ) / max( bright, 1e-4 );
      gl_FragColor = vec4( c * weight, 1.0 );
    }`, { tMap: { value: null }, texel: { value: new T.Vector2() }, threshold: { value: 1 }, knee: { value: 0.5 } })
  // Dual-filter (Kawase) down and up samples.
  const down = pass(/* glsl */`
    uniform sampler2D tMap;
    uniform vec2 texel;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D( tMap, vUv ).rgb * 4.0;
      c += texture2D( tMap, vUv - texel ).rgb + texture2D( tMap, vUv + texel ).rgb;
      c += texture2D( tMap, vUv + vec2( texel.x, -texel.y ) ).rgb + texture2D( tMap, vUv - vec2( texel.x, -texel.y ) ).rgb;
      gl_FragColor = vec4( c * 0.125, 1.0 );
    }`, { tMap: { value: null }, texel: { value: new T.Vector2() } })
  const up = pass(/* glsl */`
    uniform sampler2D tMap;
    uniform vec2 texel;
    uniform float weight;
    varying vec2 vUv;
    void main() {
      vec2 h = texel;
      vec3 c = texture2D( tMap, vUv + vec2( -2.0 * h.x, 0.0 ) ).rgb + texture2D( tMap, vUv + vec2( 2.0 * h.x, 0.0 ) ).rgb;
      c += texture2D( tMap, vUv + vec2( 0.0, 2.0 * h.y ) ).rgb + texture2D( tMap, vUv + vec2( 0.0, -2.0 * h.y ) ).rgb;
      c += 2.0 * ( texture2D( tMap, vUv + vec2( -h.x, h.y ) ).rgb + texture2D( tMap, vUv + vec2( h.x, h.y ) ).rgb );
      c += 2.0 * ( texture2D( tMap, vUv + vec2( h.x, -h.y ) ).rgb + texture2D( tMap, vUv + vec2( -h.x, -h.y ) ).rgb );
      gl_FragColor = vec4( c / 12.0 * weight, 1.0 );
    }`, { tMap: { value: null }, texel: { value: new T.Vector2() }, weight: { value: 1 } }, T.AdditiveBlending)
  // Bloom, clamped sharpen, grade, vignette and dither over the copied frame.
  // Only pixels the bloom reaches go back to linear light; the rest is graded
  // as the display values it already holds, which keeps this pass cheap.
  const composite = pass(/* glsl */`
    uniform sampler2D tScene, tBloom;
    uniform vec2 texel;
    uniform float bloom, sharpen, saturation, vignette;
    varying vec2 vUv;
    ${shoulderGLSL}
    ${unshoulderGLSL}
    ${finiteGLSL}
    vec3 encode( vec3 c ) {
      c = max( c, 0.0 );
      return mix( c * 12.92, 1.055 * pow( max( c, vec3( 1e-6 ) ), vec3( 0.41666 ) ) - 0.055, step( vec3( 0.0031308 ), c ) );
    }
    void main() {
      vec3 s = texture2D( tScene, vUv ).rgb;
      vec3 c = s;
      vec3 b = finite( texture2D( tBloom, vUv ).rgb ) * bloom;
      if ( max( b.r, max( b.g, b.b ) ) > 1e-3 ) {
        // Bloom joins the light before the curve, so highlights roll off
        // together; adding only the change keeps the edge of the glow seamless.
        vec3 toned = decode( s ), light = unshoulder( toned );
        c = encode( toned + shoulderTone( light + b ) - shoulderTone( light ) );
      }
      vec3 near = texture2D( tScene, vUv + vec2( texel.x, 0.0 ) ).rgb + texture2D( tScene, vUv - vec2( texel.x, 0.0 ) ).rgb
        + texture2D( tScene, vUv + vec2( 0.0, texel.y ) ).rgb + texture2D( tScene, vUv - vec2( 0.0, texel.y ) ).rgb;
      c += clamp( s - 0.25 * near, -0.11 * c, 0.16 * c ) * sharpen;
      float luma = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      c = mix( vec3( luma ), c, saturation );
      vec2 v = vUv - 0.5;
      c *= pow( 1.0 - vignette * smoothstep( 0.15, 0.8, dot( v, v ) * 1.6 ), 0.4545 );
      float noise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
      gl_FragColor = vec4( clamp( c, 0.0, 1.0 ) + ( noise - 0.5 ) / 255.0, 1.0 );
    }`, {
    tScene: { value: null }, tBloom: { value: null }, texel: { value: new T.Vector2() },
    bloom: { value: 0.3 }, sharpen: { value: 0.3 }, saturation: { value: 1 }, vignette: { value: 0.15 },
  })

  function allocate() {
    if (!mips.length) mips = Array.from({ length: LEVELS }, target)
  }
  function release() {
    frame?.dispose()
    for (const m of mips) m.dispose()
    frame = null
    mips = []
  }
  function resize() {
    if (!enabled) return
    renderer.getDrawingBufferSize(size)
    const w = Math.max(1, size.x), h = Math.max(1, size.y)
    if (!frame || frame.image.width !== w || frame.image.height !== h) {
      frame?.dispose()
      // The canvas has no alpha, so the copy needs a sized RGB texture
      // (three leaves plain RGB unsized, which storage allocation rejects).
      frame = new T.FramebufferTexture(w, h)
      frame.format = T.RGBFormat
      frame.internalFormat = 'RGB8'
      frame.minFilter = frame.magFilter = T.LinearFilter
    }
    mips.forEach((m, i) => {
      const mw = Math.max(1, w >> (i + 1)), mh = Math.max(1, h >> (i + 1))
      if (m.width !== mw || m.height !== mh) m.setSize(mw, mh)
    })
  }
  function setTier(tier) {
    enabled = tier === 'high' && canFloat
    if (enabled) {
      allocate()
      resize()
    } else release()
  }
  function draw(material, output) {
    quad.material = material
    renderer.setRenderTarget(output)
    renderer.render(quad, camera)
  }
  setTier(graphics)
  return {
    look,
    get enabled() { return enabled },
    setTier,
    resize,
    setLook(id) { Object.assign(look, LOOKS[id] || fallback) },
    // Call before drawing a frame. Every tier draws to the canvas, so this
    // only keeps the copy sized; it returns null (no target to draw into).
    begin() {
      resize()
      renderer.setRenderTarget(null)
      return null
    },
    // Call after the frame (scene and view model) is on the canvas.
    end() {
      if (!enabled) return
      resize()
      renderer.setRenderTarget(null)
      renderer.copyFramebufferToTexture(frame)
      const autoClear = renderer.autoClear
      renderer.autoClear = false
      const width = frame.image.width, height = frame.image.height
      const u = prefilter.uniforms
      u.tMap.value = frame
      u.texel.value.set(1 / width, 1 / height)
      u.threshold.value = look.threshold
      u.knee.value = look.knee
      draw(prefilter, mips[0])
      for (let i = 1; i < mips.length; i++) {
        down.uniforms.tMap.value = mips[i - 1].texture
        down.uniforms.texel.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height)
        draw(down, mips[i])
      }
      // Each wider level adds at 0.7 of the one above it, so a lamp gets a
      // tight glow with a soft tail rather than a wide disc.
      for (let i = mips.length - 1; i > 0; i--) {
        up.uniforms.tMap.value = mips[i].texture
        up.uniforms.texel.value.set(1 / mips[i].width, 1 / mips[i].height)
        up.uniforms.weight.value = 0.7
        draw(up, mips[i - 1])
      }
      const c = composite.uniforms
      c.tScene.value = frame
      c.tBloom.value = mips[0].texture
      c.texel.value.set(1 / width, 1 / height)
      c.bloom.value = look.bloom
      c.sharpen.value = look.sharpen
      c.saturation.value = look.saturation
      c.vignette.value = look.vignette
      draw(composite, null)
      renderer.autoClear = autoClear
    },
    dispose() {
      release()
      geometry.dispose()
      for (const m of [prefilter, down, up, composite]) m.dispose()
    },
  }
}
