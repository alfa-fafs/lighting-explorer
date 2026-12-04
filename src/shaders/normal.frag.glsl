varying vec3 vNormal;

void main() {
  vec3 N = normalize(vNormal);
  // Normal components run from -1 to 1, colours from 0 to 1, so remap
  gl_FragColor = vec4(N * 0.5 + 0.5, 1.0);
}