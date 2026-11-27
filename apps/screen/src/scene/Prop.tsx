import { Component, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import type { GroupProps } from '@react-three/fiber';
import * as THREE from 'three';

/** Props built by tools/blender/build_props.py, served from config/models/props. */
export const PROP_NAMES = [
  'tree_round', 'tree_fruit', 'tree_pine', 'bush', 'flower_pink', 'flower_yellow', 'flower_white', 'flower_blue',
  'rock', 'rock_flat', 'rock_moss', 'mushroom', 'fence', 'lamp', 'cloud', 'villager', 'house_lv1', 'house_lv2', 'house_lv3',
  'start_arch', 'event_block', 'game_star',
  'jail', 'hospital', 'astra_logo', 'astra_stage', 'goface_gate',
  // Taipei city (modelled from design/reference/*)
  'taipei101', 'apt_beige', 'apt_pink', 'apt_mint', 'shophouse_a', 'shophouse_b', 'conv_store', 'tea_shop',
  'office_tower', 'temple', 'red_house', 'mrt_pillar', 'mrt_span', 'mrt_station', 'mrt_train', 'scooter_red', 'scooter_blue', 'mountain',
  'tree_cherry', 'bench', 'gazebo', 'sailboat', 'islet_terraced', 'islet_sand', 'wind_turbine', 'turbine_rotor', 'crane', 'bus',
  'gf_coin', 'gf_bill', // GF 幣 / 鈔票 for effects
  'car_taxi', 'car_white', 'car_blue',
  'bank', 'hospital_bed', 'jail_cell', 'lily_pad', 'duck', 'fountain', 'pier',
  'police_car', 'ambulance', // jail / hospital arrest scene
] as const;

/** Players with a personal pawn: tools/blender/people/<id>.py → villager_<id>.glb. */
export const PEOPLE: readonly string[] = [
  'gary', 'jonas', 'marco', 'milo', 'kelly', 'ray', 'mei', 'jason', 'vera', 'stella', 'joe', 'max', 'li', 'liv', 'tim', 'ching',
];
export type PropName = (typeof PROP_NAMES)[number] | `villager_${string}`;
const url = (n: string) => `/models/props/${n}.glb`;
// useDraco=false: our GLBs aren't Draco-compressed, so never reach out to a decoder CDN at the venue.
export const preloadProps = () =>
  [...PROP_NAMES, ...PEOPLE.map(id => `villager_${id}`)].forEach(n => useGLTF.preload(url(n), false));

// ---- toon look: three flat bands of light, like a storybook / AC-style render
const gradient = (() => {
  const t = new THREE.DataTexture(new Uint8Array([150, 215, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
const toonCache = new Map<string, THREE.Material>();
export function toonOf(src: THREE.Material, tint?: string): THREE.Material {
  const key = `${src.uuid}|${tint ?? ''}`;
  let m = toonCache.get(key);
  if (!m) {
    const s = src as THREE.MeshStandardMaterial;
    const glass = s.name.startsWith('Glass');
    m = new THREE.MeshToonMaterial({
      name: s.name,
      color: tint ? new THREE.Color(tint) : s.color.clone(),
      map: s.map ?? null,
      gradientMap: gradient,
      emissive: s.emissive?.clone() ?? new THREE.Color(0),
      emissiveIntensity: s.emissiveIntensity ?? 1,
      transparent: glass,
      opacity: glass ? 0.55 : 1,
    });
    toonCache.set(key, m);
  }
  return m;
}

/** One prop instance. `tint` maps a material name (Body / Hair / Roof) to a colour. */
type PropProps = { name: PropName; tint?: Record<string, string>; shadow?: boolean } & GroupProps;
/** Each prop gets its own error boundary: one missing model never blanks the rest of the scene. */
export function Prop(p: PropProps) { return <PropBoundary><PropInner {...p} /></PropBoundary>; }
function PropInner({ name, tint, shadow = true, ...props }: PropProps) {
  const { scene } = useGLTF(url(name), false);
  const tintKey = tint ? JSON.stringify(tint) : '';
  const obj = useMemo(() => {
    const c = scene.clone(true);
    c.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.Material;
      mesh.material = toonOf(src, tint?.[src.name.replace(/\.\d+$/, '')]);
      mesh.castShadow = shadow; mesh.receiveShadow = true;
    });
    return c;
    // tintKey captures tint's value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, tintKey, shadow]);
  return <group {...props}><primitive object={obj} /></group>;
}

export interface Placement { p: [number, number, number]; r?: number; s?: number }

/** Many copies of one prop in a handful of draw calls (one InstancedMesh per sub-mesh). */
type InstProps = { name: PropName; items: Placement[]; shadow?: boolean };
export function InstancedProp(p: InstProps) { return <PropBoundary><InstancedPropInner {...p} /></PropBoundary>; }
function InstancedPropInner({ name, items, shadow = true }: InstProps) {
  const { scene } = useGLTF(url(name), false);
  const parts = useMemo(() => {
    scene.updateMatrixWorld(true);
    const out: { geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4 }[] = [];
    scene.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) out.push({ geo: mesh.geometry, mat: toonOf(mesh.material as THREE.Material), local: mesh.matrixWorld.clone() });
    });
    return out;
  }, [scene]);
  if (!items.length) return null;
  return <>{parts.map((pt, i) => <InstancedPart key={`${i}-${items.length}`} part={pt} items={items} shadow={shadow} />)}</>;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
function InstancedPart({ part, items, shadow }: { part: { geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4 }; items: Placement[]; shadow: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  useLayoutEffect(() => {
    items.forEach((it, k) => {
      const sc = it.s ?? 1;
      _m.compose(_v.set(...it.p), _q.setFromAxisAngle(_Y, it.r ?? 0), _s.set(sc, sc, sc)).multiply(part.local);
      ref.current.setMatrixAt(k, _m);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [items, part]);
  return <instancedMesh ref={ref} args={[part.geo, part.mat, items.length]} castShadow={shadow} receiveShadow />;
}

/** A prop's sub-meshes with their node transform baked in, for code that drives its own InstancedMeshes (particles). */
export function usePropParts(name: PropName) {
  const { scene } = useGLTF(url(name), false);
  return useMemo(() => {
    scene.updateMatrixWorld(true);
    const out: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
    scene.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) out.push({ geo: mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), mat: toonOf(mesh.material as THREE.Material) });
    });
    return out;
  }, [scene]);
}

/** If a GLB is missing (e.g. models not built yet) skip that prop instead of blanking the board. */
export class PropBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.warn('[props] model failed to load', e); }
  render() { return this.state.failed ? null : this.props.children; }
}
