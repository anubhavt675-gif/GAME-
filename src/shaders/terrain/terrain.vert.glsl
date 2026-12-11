// @TERRAIN_VERT_PARS
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNormal;

// @TERRAIN_VERT_BODY
vec4 terrainWp = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  terrainWp = instanceMatrix * terrainWp;
#endif
terrainWp = modelMatrix * terrainWp;
vTerrainWorldPos = terrainWp.xyz;
vTerrainWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );
