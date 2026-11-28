import * as THREE from 'three';
import type { DescriptionQuartier } from './description';

/**
 * Matériau du sol : la carte des revêtements (un canal par classe : asphalte, pavés, dalles, bordure ;
 * texture de base du sol dans le .glb) choisit, pixel par pixel, une texture de détail répétée en
 * coordonnées du monde. Le filtrage linéaire de la carte adoucit les limites entre revêtements.
 */
export function materiauSol(
  carte: THREE.Texture,
  details: THREE.Texture[],
  description: Pick<DescriptionQuartier, 'sol'>,
): THREE.MeshStandardMaterial {
  carte.colorSpace = THREE.NoColorSpace;
  carte.needsUpdate = true;
  for (const t of details) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
  }
  const { revetements, tailleDetailM } = description.sol;
  const tailles = revetements.map((r) => tailleDetailM[r] ?? 2);
  const m = new THREE.MeshStandardMaterial({ map: carte, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.details0 = { value: details[0] };
    shader.uniforms.details1 = { value: details[1] };
    shader.uniforms.details2 = { value: details[2] };
    shader.uniforms.details3 = { value: details[3] };
    shader.uniforms.tailles = { value: new THREE.Vector4(...(tailles as [number, number, number, number])) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSolXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSolXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vSolXZ;\nuniform sampler2D details0, details1, details2, details3;\nuniform vec4 tailles;',
      )
      .replace(
        '#include <map_fragment>',
        `vec4 poidsSol = texture2D(map, vMapUv);
        poidsSol /= max(poidsSol.r + poidsSol.g + poidsSol.b + poidsSol.a, 1e-3);
        vec3 couleurSol = poidsSol.r * texture2D(details0, vSolXZ / tailles.x).rgb
          + poidsSol.g * texture2D(details1, vSolXZ / tailles.y).rgb
          + poidsSol.b * texture2D(details2, vSolXZ / tailles.z).rgb
          + poidsSol.a * texture2D(details3, vSolXZ / tailles.w).rgb;
        diffuseColor.rgb *= couleurSol;`,
      );
  };
  m.customProgramCacheKey = () => 'sol-quartier';
  return m;
}
