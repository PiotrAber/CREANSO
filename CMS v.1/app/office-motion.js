// Original optical shader from Creanso Cosmos v7.2, calibrated for the office photograph.
const VERT_SRC = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = a_pos * 0.5 + 0.5;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

// Physically-inspired Fluted Amber Optical Glass Caustic & Micro-Refraction Shader
// Every temporal function uses integer harmonics (1*theta, 2*theta, 3*theta) -> 100% seamless loop
const FRAG_SRC = `
    precision highp float;
    varying vec2 v_uv;

    uniform sampler2D u_tex;
    uniform vec2 u_res;
    uniform float u_imgAspect;
    uniform vec2 u_focal;
    uniform float u_theta;
    uniform float u_phase;
    uniform vec4 u_cam;        // (panX, panY, zoom, rot)
    uniform vec2 u_beamOrigin;
    uniform vec2 u_beamDir;
    uniform float u_beamSpread;
    uniform vec4 u_glassBox;
    uniform vec3 u_face1;
    uniform vec3 u_face2;
    uniform float u_intensity;

    float faceShield(vec2 uv, vec3 f) {
      vec2 d = vec2(uv.x - f.x, (uv.y - f.y) * 0.82);
      return smoothstep(f.z * 0.52, f.z * 1.15, length(d));
    }

    float boxMask(vec2 uv, vec4 b) {
      vec2 inMin = smoothstep(b.xy - 0.06, b.xy + 0.08, uv);
      vec2 inMax = 1.0 - smoothstep(b.zw - 0.08, b.zw + 0.06, uv);
      return inMin.x * inMin.y * inMax.x * inMax.y;
    }

    // Multi-layered optical fluted-glass wave interference (exact 2*PI periodic in u_theta)
    float evalCaustic(vec2 uv, float t) {
      vec2 rel = uv - u_beamOrigin;
      float along = dot(rel, u_beamDir);
      vec2 perpVec = vec2(-u_beamDir.y, u_beamDir.x);
      float across = dot(rel, perpVec);

      // Slow organic glass thickness undulation
      float warp = 0.026 * sin(along * 6.0 - t + u_phase)
                 + 0.016 * cos(across * 9.0 + 2.0 * t);

      // Fluted vertical/diagonal glass ridges refracting sunlight
      float w1 = sin((across + warp) * 38.0 - 2.0 * t + u_phase);
      float w2 = sin((across * 1.65 - warp * 1.2 + along * 0.32) * 27.0 - 1.0 * t - u_phase * 0.6);
      float w3 = cos((across * 0.82 + along * 0.24 + warp * 0.8) * 20.0 + 1.0 * t + 1.4);

      float crest = clamp(0.5 + 0.25 * w1 + 0.17 * w2 + 0.10 * w3, 0.0, 1.0);
      float sharpRibbon = pow(crest, 4.0);
      float softGlow = pow(crest, 1.9) * 0.42;

      // Gentle traveling sunlight swell moving smoothly across the table
      float swell = 0.62 + 0.38 * sin(along * 4.4 - 1.0 * t + u_phase * 0.8);
      return (sharpRibbon + softGlow) * swell;
    }

    // Subtle out-of-focus warm optical sunbeam dust glints (exact periodic orbits)
    float evalSunMotes(vec2 uv, float t) {
      float acc = 0.0;
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        float seed = fi * 2.39996 + u_phase;
        vec2 center = u_beamOrigin
                    + u_beamDir * (0.16 + 0.14 * fi)
                    + vec2(-u_beamDir.y, u_beamDir.x) * (sin(seed * 3.1) * 0.10);
        // Closed periodic figure-8 drift
        center.x += 0.032 * cos(t + seed) + 0.012 * sin(2.0 * t + seed);
        center.y += 0.024 * sin(t + seed * 1.3) - 0.010 * cos(2.0 * t + seed);

        float d = length((uv - center) * vec2(1.0, 0.78));
        float pulse = 0.5 + 0.5 * sin(2.0 * t + seed * 2.1);
        float bokeh = smoothstep(0.038, 0.0, d) * (0.35 + 0.65 * pulse);
        acc += bokeh;
      }
      return acc;
    }

    void main() {
      // Top-left oriented viewport coord (0..1) matching CSS layout
      vec2 p = vec2(v_uv.x, 1.0 - v_uv.y);

      // Exact object-fit: cover projection
      float boxAspect = u_res.x / max(u_res.y, 1.0);
      vec2 scaleUV = boxAspect > u_imgAspect
        ? vec2(1.0, u_imgAspect / boxAspect)
        : vec2(boxAspect / u_imgAspect, 1.0);

      vec2 uv = (p - u_focal) * scaleUV;

      // Seamless C-infinity camera rotation, dolly zoom & parallax pan
      float cr = cos(u_cam.w);
      float sr = sin(u_cam.w);
      uv = mat2(cr, -sr, sr, cr) * uv;
      uv = uv / u_cam.z + u_focal + u_cam.xy;
      uv = clamp(uv, 0.002, 0.998);

      // Spatial light-corridor mask: sunbeam across desk/documents + fluted glass source
      vec2 rel = uv - u_beamOrigin;
      float along = dot(rel, u_beamDir);
      float across = dot(rel, vec2(-u_beamDir.y, u_beamDir.x));

      float beamCorridor = exp(-(across * across) / (2.0 * u_beamSpread * u_beamSpread))
                         * smoothstep(-0.12, 0.22, along)
                         * (1.0 - smoothstep(0.68, 1.08, along));
      float glassZone = boxMask(uv, u_glassBox) * 0.72;
      float shield = faceShield(uv, u_face1) * faceShield(uv, u_face2);

      float zoneMask = clamp(max(beamCorridor, glassZone), 0.0, 1.0) * shield;

      // Evaluate optical caustic & spatial gradient for real glass UV micro-refraction
      float c0 = evalCaustic(uv, u_theta);
      float cx = evalCaustic(uv + vec2(0.003, 0.0), u_theta) - c0;
      float cy = evalCaustic(uv + vec2(0.0, 0.003), u_theta) - c0;
      vec2 refractOffset = vec2(cx, cy) * (0.0028 * zoneMask * u_intensity);

      // Subtle optical prismatic dispersion across R, G, B channels
      float r = texture2D(u_tex, clamp(uv + refractOffset * 1.28, 0.002, 0.998)).r;
      float g = texture2D(u_tex, clamp(uv + refractOffset * 0.72, 0.002, 0.998)).g;
      float b = texture2D(u_tex, clamp(uv + refractOffset * 0.18, 0.002, 0.998)).b;
      vec3 baseCol = vec3(r, g, b);

      // Surface-aware photometric interaction:
      // Deep creases & dark shadows stay grounded; illuminated wood, paper & metal catch warm caustics
      float luma = dot(baseCol, vec3(0.299, 0.587, 0.114));
      float shadowGuard = smoothstep(0.04, 0.34, luma);
      float highlightCatch = 0.55 + 0.65 * smoothstep(0.28, 0.86, luma);

      float energy = c0 * zoneMask * shadowGuard * highlightCatch * u_intensity;

      // Creanso signature optical amber-orange spectrum (#ff5100 -> molten gold #ffb259)
      vec3 deepOrange = vec3(1.00, 0.32, 0.01);
      vec3 warmAmber  = vec3(1.00, 0.66, 0.24);
      vec3 hotGold    = vec3(1.00, 0.88, 0.66);

      vec3 causticLight = mix(deepOrange, warmAmber, clamp(c0 * 1.15, 0.0, 1.0)) * (energy * 0.34)
                        + hotGold * (pow(clamp(c0, 0.0, 1.0), 3.0) * zoneMask * shadowGuard * 0.14 * u_intensity);

      // Delicate floating warm bokeh dust motes inside the sunbeam
      float motes = evalSunMotes(uv, u_theta) * beamCorridor * shield * shadowGuard;
      causticLight += mix(warmAmber, hotGold, 0.5) * (motes * 0.085 * u_intensity);

      // Physical soft filmic highlight roll-off (prevents harsh digital clipping on white paper)
      vec3 lit = baseCol + causticLight * (1.0 - baseCol * 0.38);

      // Subtle warm subsurface bounce in illuminated midtones
      lit = mix(lit, lit * vec3(1.04, 0.995, 0.955), zoneMask * 0.28);

      // Fine 35mm analog micro-grain (periodic phase so zero seam, eliminates 8-bit banding)
      float grainPhase = floor(u_theta * 3.8197); // 24 discrete grain steps per cycle, periodic
      float noise = fract(sin(dot(p * u_res * 0.5 + grainPhase, vec2(12.9898, 78.233))) * 43758.5453);
      lit += (noise - 0.5) * 0.010;

      gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
    }
  `;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function initGL(canvas) {
  const gl =
    canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      premultipliedAlpha: false,
    }) ||
    canvas.getContext("experimental-webgl", { alpha: false, antialias: false });
  if (!gl) return null;

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;

  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const posLoc = gl.getAttribLocation(prog, "a_pos");
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  return {
    gl,
    buf,
    prog,
    tex,
    u: {
      tex: gl.getUniformLocation(prog, "u_tex"),
      res: gl.getUniformLocation(prog, "u_res"),
      imgAspect: gl.getUniformLocation(prog, "u_imgAspect"),
      focal: gl.getUniformLocation(prog, "u_focal"),
      theta: gl.getUniformLocation(prog, "u_theta"),
      phase: gl.getUniformLocation(prog, "u_phase"),
      cam: gl.getUniformLocation(prog, "u_cam"),
      beamOrigin: gl.getUniformLocation(prog, "u_beamOrigin"),
      beamDir: gl.getUniformLocation(prog, "u_beamDir"),
      beamSpread: gl.getUniformLocation(prog, "u_beamSpread"),
      glassBox: gl.getUniformLocation(prog, "u_glassBox"),
      face1: gl.getUniformLocation(prog, "u_face1"),
      face2: gl.getUniformLocation(prog, "u_face2"),
      intensity: gl.getUniformLocation(prog, "u_intensity"),
    },
  };
}

export function animateOffice(canvas, img) {
  const b = initGL(canvas);
  if (!b) return;
  const { gl, tex, u } = b;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.uniform1i(u.tex, 0);
  gl.uniform1f(u.imgAspect, 4 / 3);
  gl.uniform2f(u.focal, 0.5, 0.56);
  gl.uniform1f(u.phase, 0);
  gl.uniform2f(u.beamOrigin, 0.04, 0.6);
  gl.uniform2f(u.beamDir, Math.cos(0.34), Math.sin(0.34));
  gl.uniform1f(u.beamSpread, 0.27);
  gl.uniform4f(u.glassBox, 0, 0, 0.39, 0.58);
  gl.uniform3f(u.face1, 0.61, 0.28, 0.21);
  gl.uniform3f(u.face2, -2, -2, 0.01);
  gl.uniform1f(u.intensity, 1.28);
  let raf = 0,
    last = -100,
    px = 0,
    py = 0,
    x = 0,
    y = 0;
  const host = canvas.parentElement;
  function pointer(e) {
    if (e.pointerType !== "mouse") return;
    const box = host.getBoundingClientRect();
    x = ((e.clientX - box.left) / box.width - 0.5) * 0.016;
    y = ((e.clientY - box.top) / box.height - 0.5) * 0.012;
  }
  function reset() {
    x = y = 0;
  }
  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(host.clientWidth * ratio);
    canvas.height = Math.round(host.clientHeight * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u.res, canvas.width, canvas.height);
  }
  function tick(t) {
    if (gl.isContextLost()) {
      canvas.classList.remove("lit");
      return;
    }
    raf = requestAnimationFrame(tick);
    if (t - last < 32) return;
    last = t;
    px += (x - px) * 0.15;
    py += (y - py) * 0.15;
    const a = ((t % 12000) / 12000) * 2 * Math.PI;
    gl.uniform1f(u.theta, a);
    gl.uniform4f(
      u.cam,
      px + 0.0095 * Math.cos(a),
      py + 0.0065 * Math.sin(a) + 0.0022 * Math.sin(2 * a),
      1.06 + 0.015 * Math.sin(a + 1.05),
      0.0028 * Math.cos(a + 0.55),
    );
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    canvas.classList.add("lit");
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  host.addEventListener("pointermove", pointer);
  host.addEventListener("pointerleave", reset);
  resize();
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    host.removeEventListener("pointermove", pointer);
    host.removeEventListener("pointerleave", reset);
    canvas.classList.remove("lit");
    gl.deleteTexture(tex);
    gl.deleteBuffer(b.buf);
    gl.deleteProgram(b.prog);
  };
}
