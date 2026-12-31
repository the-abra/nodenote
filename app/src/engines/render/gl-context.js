function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    console.error('WebGL shader compile error:', log);
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function compileProgram(gl, vertexSource, fragmentSource) {
  const fs = /precision\s+(lowp|mediump|highp)\s+float/.test(fragmentSource)
    ? fragmentSource
    : `precision highp float;\n${fragmentSource}`;
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fs);
  if (!vs || !frag) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('WebGL shader link error:', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

export function getUniforms(gl, program, names) {
  const out = {};
  for (const name of names) out[name] = gl.getUniformLocation(program, name);
  return out;
}

export function getAttribs(gl, program, names) {
  const out = {};
  for (const name of names) out[name] = gl.getAttribLocation(program, name);
  return out;
}

export function createBuffer(gl, target, data, usage = gl.STATIC_DRAW) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(target, buffer);
  gl.bufferData(target, data, usage);
  return buffer;
}

export function updateBuffer(gl, buffer, target, data, usage = gl.DYNAMIC_DRAW) {
  gl.bindBuffer(target, buffer);
  gl.bufferData(target, data, usage);
}

export function bindAttrib(gl, location, buffer, size, divisor = 0, type = gl.FLOAT) {
  if (location < 0) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, type, false, 0, 0);
  gl.vertexAttribDivisor(location, divisor);
}

const PLACEHOLDER_PIXEL = new Uint8Array([3, 6, 11, 255]);

function configureTexture(gl, wrapS) {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
}

function uploadSource(gl, tex, source, flipY, wrapS, width, height, onLoad) {
  if (tex.disposed || gl.isContextLost()) return;
  gl.bindTexture(gl.TEXTURE_2D, tex.handle);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  configureTexture(gl, wrapS);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  tex.width = width;
  tex.height = height;
  tex.image = { naturalWidth: width, naturalHeight: height };
  tex.loaded = true;
  onLoad?.();
}

export function loadTexture(gl, url, wrapS, onLoad) {
  const handle = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, handle);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, PLACEHOLDER_PIXEL);
  configureTexture(gl, wrapS);

  const tex = {
    handle,
    image: null,
    width: 0,
    height: 0,
    loaded: false,
    disposed: false,
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      if (!gl.isContextLost()) gl.deleteTexture(this.handle);
    }
  };

  const fallbackImage = () => {
    if (tex.disposed) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      uploadSource(gl, tex, img, true, wrapS, img.naturalWidth, img.naturalHeight, onLoad);
    };
    img.src = url;
  };

  if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
    fetch(url)
      .then(res => (res.ok ? res.blob() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(blob => createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' }))
      .then(bitmap => {
        if (tex.disposed || gl.isContextLost()) {
          bitmap.close?.();
          return;
        }
        uploadSource(gl, tex, bitmap, false, wrapS, bitmap.width, bitmap.height, onLoad);
        bitmap.close?.();
      })
      .catch(fallbackImage);
  } else {
    fallbackImage();
  }

  return tex;
}
