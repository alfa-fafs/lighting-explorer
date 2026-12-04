varying vec3 vNormal;

void main() {
  // Normal in world space (fine while objects are only moved/rotated, not stretched)
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}