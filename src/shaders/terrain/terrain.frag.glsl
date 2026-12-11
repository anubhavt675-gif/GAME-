// @TERRAIN_FRAG_PARS
uniform sampler2D uGrassAlbedo;
uniform sampler2D uSoilAlbedo;
uniform sampler2D uGravelAlbedo;
uniform sampler2D uRockAlbedo;
uniform sampler2D uSnowAlbedo;
uniform sampler2D uRoughnessPack;
uniform sampler2D uGroundNormal;
uniform sampler2D uRockNormal;
uniform float uEnableTriplanar;
uniform float uEnableNormals;
uniform float uDetailScale;
uniform float uWeatherWetness;
uniform float uWeatherSnow;
uniform vec3 uHorizonFogColor;

varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNormal;

float terrainHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float terrainValueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = terrainHash(i);
  float b = terrainHash(i + vec2(1.0, 0.0));
  float c = terrainHash(i + vec2(0.0, 1.0));
  float d = terrainHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec3 terrainTriplanarBlend(vec3 wn) {
  vec3 w = abs(wn);
  w = pow(max(w - 0.18, 0.0001), vec3(4.0));
  return w / (w.x + w.y + w.z);
}

vec4 terrainSampleMultiScale(sampler2D tex, vec2 uvNear, vec2 uvFar, float nearBlend, float macroVar) {
  vec2 uvRot1 = vec2(uvFar.x * 0.7986 - uvFar.y * 0.6018, uvFar.x * 0.6018 + uvFar.y * 0.7986) + vec2(0.37, 0.71);
  vec2 uvRot2 = vec2(uvFar.x * 0.2923 + uvFar.y * 0.9563, -uvFar.x * 0.9563 + uvFar.y * 0.2923) + vec2(0.83, 0.19);
  vec4 sFarA = texture2D(tex, uvFar + vec2(macroVar * 0.12, -macroVar * 0.09));
  vec4 sFarB = texture2D(tex, uvRot1 * 0.59);
  vec4 sMacro = texture2D(tex, uvRot2 * 0.23);
  vec4 farCombined = mix(mix(sFarA, sFarB, 0.42), sMacro, 0.22 + 0.22 * macroVar);
  vec4 nearSample = mix(
    texture2D(tex, uvNear),
    texture2D(tex, vec2(uvNear.x * 0.80 - uvNear.y * 0.60, uvNear.x * 0.60 + uvNear.y * 0.80) * 0.63 + vec2(0.41, 0.17)),
    0.36
  );
  return mix(farCombined, nearSample, nearBlend * 0.58);
}

vec3 terrainSampleTriplanarColor(sampler2D tex, vec3 wp, vec3 b, float scale, float macroVar) {
  vec2 uvX = wp.zy * scale;
  vec2 uvY = wp.xz * scale;
  vec2 uvZ = wp.xy * scale;
  vec3 cx = mix(texture2D(tex, uvX).rgb, texture2D(tex, uvX * 0.43 + vec2(0.29, 0.63)).rgb, 0.38 * macroVar + 0.14);
  vec3 cy = mix(texture2D(tex, uvY).rgb, texture2D(tex, uvY * 0.43 + vec2(0.29, 0.63)).rgb, 0.38 * macroVar + 0.14);
  vec3 cz = mix(texture2D(tex, uvZ).rgb, texture2D(tex, uvZ * 0.43 + vec2(0.29, 0.63)).rgb, 0.38 * macroVar + 0.14);
  return cx * b.x + cy * b.y + cz * b.z;
}

float terrainSampleTriplanarAlpha(sampler2D tex, vec3 wp, vec3 b, float scale) {
  float rx = texture2D(tex, wp.zy * scale).a;
  float ry = texture2D(tex, wp.xz * scale).a;
  float rz = texture2D(tex, wp.xy * scale).a;
  return rx * b.x + ry * b.y + rz * b.z;
}

vec3 terrainSampleTriplanarNormal(sampler2D tex, vec3 wp, vec3 b, vec3 wn, float scale, float strength) {
  vec3 tx = texture2D(tex, wp.zy * scale).xyz * 2.0 - 1.0;
  vec3 ty = texture2D(tex, wp.xz * scale).xyz * 2.0 - 1.0;
  vec3 tz = texture2D(tex, wp.xy * scale).xyz * 2.0 - 1.0;
  tx.xy *= strength;
  ty.xy *= strength;
  tz.xy *= strength;

  vec3 nx = vec3(0.0, tx.y, tx.x);
  vec3 ny = vec3(ty.x, 0.0, ty.y);
  vec3 nz = vec3(tz.x, tz.y, 0.0);

  return normalize(wn + nx * b.x + ny * b.y + nz * b.z);
}

// @TERRAIN_FRAG_ALBEDO
vec3 tWorldNorm = normalize(vTerrainWorldNormal);
float tElev = vTerrainWorldPos.y;
float tSlope = 1.0 - clamp(tWorldNorm.y, 0.0, 1.0);
float camDist = length(cameraPosition - vTerrainWorldPos);
float nearDetailBlend = 1.0 - smoothstep(45.0, 190.0, camDist);

float tMacroA = terrainValueNoise(vTerrainWorldPos.xz * 0.0026);
float tMacroB = terrainValueNoise(vTerrainWorldPos.xz * 0.011 + vec2(19.3, 7.1));
float tMicro = terrainValueNoise(vTerrainWorldPos.xz * 0.045);

vec2 nearUv = vTerrainWorldPos.xz * (0.095 * uDetailScale);
vec2 farUv = vTerrainWorldPos.xz * (0.026 * uDetailScale);
float rockScale = 0.020 * uDetailScale;

vec3 grassCol = terrainSampleMultiScale(uGrassAlbedo, nearUv, farUv, nearDetailBlend, tMacroA).rgb;
vec3 soilCol = terrainSampleMultiScale(uSoilAlbedo, nearUv * 1.1, farUv * 1.1, nearDetailBlend, tMacroB).rgb;
vec3 gravelCol = terrainSampleMultiScale(uGravelAlbedo, nearUv * 1.25, farUv * 1.2, nearDetailBlend, tMacroA).rgb;
vec3 snowCol = terrainSampleMultiScale(uSnowAlbedo, nearUv * 0.75, farUv * 0.75, nearDetailBlend, tMacroA).rgb;

vec3 triW = terrainTriplanarBlend(tWorldNorm);
vec3 rockCol = (uEnableTriplanar > 0.5)
  ? terrainSampleTriplanarColor(uRockAlbedo, vTerrainWorldPos, triW, rockScale, tMacroA)
  : terrainSampleMultiScale(uRockAlbedo, nearUv * 0.7, farUv * 0.7, nearDetailBlend, tMacroA).rgb;

float rockDetail = terrainSampleTriplanarColor(uRockAlbedo, vTerrainWorldPos, triW, rockScale * 2.4, tMacroB).r;
float rockStrata = 0.90 + 0.16 * sin(vTerrainWorldPos.y * 0.42 + tMacroA * 5.2 + tMacroB * 2.4);
vec3 rockDetailed = mix(rockCol, rockCol * (0.76 + 0.48 * rockDetail), nearDetailBlend * 0.65) * rockStrata;

float elevJitter = (tMacroA - 0.5) * 65.0 + (tMacroB - 0.5) * 28.0;
float effElev = tElev + elevJitter;

vec3 dryGrassCol = grassCol * vec3(1.06, 0.95, 0.66);
float dryPatch = smoothstep(0.32, 0.74, tMacroA * 0.60 + tMacroB * 0.40);
dryPatch = clamp(dryPatch + smoothstep(130.0, 270.0, effElev) * 0.48, 0.0, 1.0);
vec3 meadowCol = mix(grassCol * vec3(0.84, 0.90, 0.78), dryGrassCol, dryPatch);

float soilFactor = smoothstep(0.05, 0.16, tSlope) * 0.68 + smoothstep(160.0, 320.0, effElev) * 0.46;
soilFactor = clamp(soilFactor + (tMacroB - 0.5) * 0.24, 0.0, 1.0);
vec3 vegAndSoil = mix(meadowCol, soilCol, soilFactor);

float gravelPatch = smoothstep(0.54, 0.84, tMacroB) * (1.0 - smoothstep(0.08, 0.22, tSlope));
float screeTransition = smoothstep(0.11, 0.22, tSlope) * (1.0 - smoothstep(0.24, 0.38, tSlope));
float gravelFactor = clamp(max(gravelPatch * 0.65, screeTransition * 0.76), 0.0, 0.88);
vegAndSoil = mix(vegAndSoil, gravelCol, gravelFactor);

float rockFactor = smoothstep(0.14, 0.32, tSlope + (tMicro - 0.5) * 0.06);
rockFactor = max(rockFactor, smoothstep(340.0, 480.0, effElev) * 0.68);
vec3 terrainAlbedo = mix(vegAndSoil, rockDetailed, clamp(rockFactor, 0.0, 1.0));

float snowElevWeight = smoothstep(425.0, 540.0, effElev);
float snowSlopeMask = 1.0 - smoothstep(0.24, 0.44, tSlope);
float weatherSnowCover = uWeatherSnow * (1.0 - smoothstep(0.32, 0.56, tSlope)) * (0.68 + 0.42 * tMacroB);
float snowWeight = clamp(max(snowElevWeight * snowSlopeMask, weatherSnowCover), 0.0, 0.94);
terrainAlbedo = mix(terrainAlbedo, snowCol, snowWeight);
float wetDark = 1.0 - uWeatherWetness * (0.24 - 0.10 * rockFactor) * (1.0 - snowWeight);

float creviceAO = mix(0.84, 1.12, tMacroA * 0.52 + tMacroB * 0.33 + tMicro * 0.15);
diffuseColor.rgb = terrainAlbedo * creviceAO * wetDark;

// @TERRAIN_FRAG_ROUGHNESS
vec4 packedRough = texture2D(uRoughnessPack, farUv * 1.1);
float rGrass = packedRough.r;
float rSoil = packedRough.g;
float rGravel = packedRough.b;
float rRock = (uEnableTriplanar > 0.5)
  ? terrainSampleTriplanarAlpha(uRoughnessPack, vTerrainWorldPos, triW, rockScale)
  : packedRough.a;
float rSnow = 0.46 + 0.14 * tMicro;

float rVeg = mix(rGrass, rSoil, soilFactor);
rVeg = mix(rVeg, rGravel, gravelFactor);
float rCombined = mix(rVeg, rRock, clamp(rockFactor, 0.0, 1.0));
float wetRough = mix(rCombined, 0.28 + 0.18 * tMicro, clamp(uWeatherWetness, 0.0, 1.0));
roughnessFactor = clamp(mix(wetRough, rSnow, snowWeight), 0.24, 0.96);

// @TERRAIN_FRAG_NORMAL
if (uEnableNormals > 0.5) {
  vec3 groundNearN = texture2D(uGroundNormal, nearUv * 1.15).xyz * 2.0 - 1.0;
  vec3 groundFarN = texture2D(uGroundNormal, farUv * 1.38).xyz * 2.0 - 1.0;
  vec3 groundNormT = normalize(mix(groundFarN, groundNearN, nearDetailBlend * 0.68));
  vec3 vegWorldN = normalize(tWorldNorm + vec3(groundNormT.x, 0.0, groundNormT.y) * 0.62);

  vec3 rockTriN = (uEnableTriplanar > 0.5)
    ? terrainSampleTriplanarNormal(uRockNormal, vTerrainWorldPos, triW, tWorldNorm, rockScale, mix(0.62, 0.94, nearDetailBlend))
    : normalize(tWorldNorm + vec3((texture2D(uRockNormal, farUv * 0.7).xy * 2.0 - 1.0).x, 0.0, (texture2D(uRockNormal, farUv * 0.7).xy * 2.0 - 1.0).y) * 0.68);

  vec3 blendedWorldN = normalize(mix(vegWorldN, rockTriN, clamp(rockFactor, 0.0, 1.0)));
  blendedWorldN = normalize(mix(blendedWorldN, tWorldNorm, snowWeight * 0.68));
  normal = normalize((viewMatrix * vec4(blendedWorldN, 0.0)).xyz);
}

// @TERRAIN_FRAG_HAZE
float aerialDist = smoothstep(520.0, 3100.0, camDist) * 0.46;
vec3 alpineHazeCol = uHorizonFogColor;
gl_FragColor.rgb = mix(gl_FragColor.rgb, alpineHazeCol, aerialDist);
