#define NUM_LIGHTS 3

uniform float uLightType[NUM_LIGHTS];       // 0 = point, 1 = directional, 2 = spot
uniform vec3  uLightPos[NUM_LIGHTS];
uniform vec3  uLightDir[NUM_LIGHTS];        // direction the light travels (directional and spot)
uniform vec3  uLightColor[NUM_LIGHTS];
uniform float uLightIntensity[NUM_LIGHTS];
uniform vec3  uLightAtten[NUM_LIGHTS];      // constant, linear, quadratic
uniform vec2  uSpot[NUM_LIGHTS];            // cos(inner angle), cos(outer angle)

uniform vec3 uAmbientColor;
uniform vec3 uObjectColor;
uniform float uKa;
uniform float uKd;
uniform float uKs;
uniform float uShininess;
uniform float uMetal;                       // 0 = highlight takes the light colour, 1 = takes the object colour
uniform int uModel;                         // 0 = Phong, 1 = Blinn-Phong
uniform int uView;                          // 0 = final, 1 = ambient, 2 = diffuse, 3 = specular, 4 = normals

varying vec3 vNormal;
varying vec3 vWorldPos;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);     // towards the camera

  // Debug view 4: show the normal as a colour
  if (uView == 4) {
    gl_FragColor = vec4(N * 0.5 + 0.5, 1.0);
    return;
  }

  // Colour of the highlight: white-ish for plastic, tinted by the material for metal
  vec3 specTint = mix(vec3(1.0), uObjectColor, uMetal);

  // Ambient:  I = ka * Ia   (added once, not per light)
  vec3 ambient = uKa * uAmbientColor * uObjectColor;
  vec3 diffuse = vec3(0.0);
  vec3 specular = vec3(0.0);

  for (int i = 0; i < NUM_LIGHTS; i++) {
    if (uLightIntensity[i] <= 0.0) continue;

    vec3 L;                 // towards the light
    float atten = 1.0;

    if (uLightType[i] < 0.5 || uLightType[i] > 1.5) {
      // Point light or spotlight: direction and distance from the surface point
      vec3 toLight = uLightPos[i] - vWorldPos;
      float d = length(toLight);
      L = toLight / d;
      // Attenuation: 1 / (c + l*d + q*d^2)
      atten = 1.0 / (uLightAtten[i].x + uLightAtten[i].y * d + uLightAtten[i].z * d * d);

      if (uLightType[i] > 1.5) {
        // Spotlight: fade between the outer cone and the inner cone
        float cosAngle = dot(-L, normalize(uLightDir[i]));
        atten *= smoothstep(uSpot[i].y, uSpot[i].x, cosAngle);
      }
    } else {
      // Directional light: parallel rays, no distance, no attenuation
      L = normalize(-uLightDir[i]);
    }

    vec3 radiance = uLightColor[i] * uLightIntensity[i] * atten;

    // Diffuse:  I = kd * Il * max(0, N.L)
    float nDotL = max(0.0, dot(N, L));
    diffuse += uKd * radiance * nDotL * uObjectColor;

    // Specular (only if the light is in front of the surface)
    if (nDotL > 0.0) {
      float spec;
      if (uModel == 0) {
        // Phong:  (R.V)^n  with R = 2(N.L)N - L
        vec3 R = 2.0 * dot(N, L) * N - L;
        spec = pow(max(0.0, dot(R, V)), uShininess);
      } else {
        // Blinn-Phong:  (N.H)^n  with H = (L + V) / |L + V|
        vec3 H = normalize(L + V);
        spec = pow(max(0.0, dot(N, H)), uShininess);
      }
      specular += uKs * radiance * spec * specTint;
    }
  }

  // Choose what to show
  vec3 colour;
  if (uView == 1)      colour = ambient;
  else if (uView == 2) colour = diffuse;
  else if (uView == 3) colour = specular;
  else                 colour = ambient + diffuse + specular;

  gl_FragColor = vec4(min(colour, 1.0), 1.0);
}