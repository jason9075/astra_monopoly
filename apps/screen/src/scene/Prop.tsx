import { Component, Suspense, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame, type GroupProps } from '@react-three/fiber';
import * as THREE from 'three';
import { limbOf, walkOffset } from './walk';

/** Props built by tools/blender/build_props.py, served from config/models/props. */
export const PROP_NAMES = [
  'tree_round', 'tree_fruit', 'tree_pine', 'bush', 'flower_pink', 'flower_yellow', 'flower_white', 'flower_blue',
  'rock', 'rock_flat', 'rock_moss', 'mushroom', 'fence', 'lamp', 'cloud', 'cloud_wisp', 'cloud_tower', 'cloud_bank', 'villager', 'house_lv1', 'house_lv2', 'house_lv3',
  'start_arch', 'event_block', 'game_star',
  'jail', 'hospital', 'astra_logo', 'astra_stage', 'goface_gate',
  // Taipei city (modelled from design/reference/*)
  'taipei101', 'tao_zhu_yin_yuan', 'liberty_square', 'grand_hotel', 'north_gate', 'taipei_dome', 'taipei_port', 'miramar', 'miramar_wheel', 'miramar_cabin', 'apt_beige', 'apt_pink', 'apt_mint', 'shophouse_a', 'shophouse_b', 'conv_store', 'tea_shop',
  'office_tower', 'temple', 'red_house', 'mrt_pillar', 'mrt_span', 'mrt_station', 'mrt_train', 'scooter_red', 'scooter_blue', 'mountain',
  'tree_cherry', 'bench', 'gazebo', 'sailboat', 'islet_terraced', 'islet_sand', 'wind_turbine', 'turbine_rotor', 'crane', 'bus',
  'gf_coin', 'gf_bill', // GF 幣 / 鈔票 for effects
  'car_taxi', 'car_white', 'car_blue',
  'bank', 'hospital_bed', 'jail_cell', 'lily_pad', 'duck', 'fountain', 'pier',
  'police_car', 'ambulance', // jail / hospital arrest scene
  'toy_plane', // fly-by easter egg
] as const;

/** Celebrity characters with their own model (config/characters.json); the rest use the plain villager. */
export const CELEBS: readonly string[] = [
  'trump', 'altman', 'jensen', 'elon', '8zz', 'lisasu', 'cook', 'zuck', 'dario', 'buffett',
];

/** Players with a personal pawn: tools/blender/people/<id>.py → villager_<id>.glb. */
export const PEOPLE: readonly string[] = [
  'gary', 'jonas', 'marco', 'milo', 'kelly', 'ray', 'mei', 'jason', 'vera', 'stella', 'joe', 'max', 'li', 'liv', 'tim', 'ching',
  ...CELEBS,
];
export type PropName = (typeof PROP_NAMES)[number] | `villager_${string}`;
const url = (n: string) => `/models/props/${n}.glb`;
// useDraco=false: our GLBs aren't Draco-compressed, so never reach out to a decoder CDN at the venue.
export const preloadProps = (names: readonly PropName[] = PROP_NAMES) =>
  names.forEach(n => useGLTF.preload(url(n), false));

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

/** One prop instance. `tint` maps a material name (Body / Hair / Roof) to a colour; parts with a material in `hide` aren't drawn. */
type PropProps = { name: PropName; tint?: Record<string, string>; hide?: readonly string[]; shadow?: boolean } & GroupProps;
/** A missing or still-loading model should leave the rest of the scene visible. */
export function Prop(p: PropProps) {
  return <PropBoundary><Suspense fallback={null}><PropInner {...p} /></Suspense></PropBoundary>;
}
function PropInner({ name, tint, hide, shadow = true, ...props }: PropProps) {
  const { scene } = useGLTF(url(name), false);
  const tintKey = tint ? JSON.stringify(tint) : '';
  const hideKey = hide?.join() ?? '';
  const obj = useMemo(() => {
    const c = scene.clone(true);
    c.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.Material;
      const base = src.name.replace(/\.\d+$/, '');
      mesh.material = toonOf(src, tint?.[base]);
      mesh.visible = !hide?.includes(base);
      mesh.castShadow = shadow; mesh.receiveShadow = true;
    });
    return c;
    // tintKey / hideKey capture tint's and hide's values
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, tintKey, hideKey, shadow]);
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
  return <>{parts.map((pt, i) => <InstancedPart key={`${i}-${items.length}`} name={name} part={pt} items={items} shadow={shadow} />)}</>;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
function InstancedPart({ name, part, items, shadow }: { name: PropName; part: { geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4 }; items: Placement[]; shadow: boolean }) {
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
  return <instancedMesh name={`inst:${name}`} ref={ref} args={[part.geo, part.mat, items.length]} castShadow={shadow} receiveShadow />;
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

const HAIR = ['#4a3426', '#2b211c', '#7a4a2a', '#c98b4a', '#e8c37a', '#9a5b8f', '#3f5d8f', '#d06a5a'];
const hairOf = (id: string) => HAIR[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % HAIR.length];
/**
 * Personal pawn keeps its modelled hair colour; only the shirt (Body) takes the team colour.
 * `model` is the one picked on the settings page (always a file on the server); without it a player
 * with their own `villager_<id>` uses that, anyone else the generic villager with a hair colour from the id.
 */
export const pawnName = (id: string, model?: string): PropName => {
  const own = model ?? (PEOPLE.includes(id) ? id : undefined);
  return own ? `villager_${own}` : 'villager';
};
export const pawnOf = (id: string, color: string, model?: string): { name: PropName; tint: Record<string, string> } => {
  const name = pawnName(id, model);
  return name === 'villager' ? { name, tint: { Body: color, Hair: hairOf(id) } } : { name, tint: { Body: color } };
};

/** Where one live instance is this frame. `walk` = walk-cycle phase (limbs swing); hidden = not drawn. */
export interface LivePose { x: number; y: number; z: number; rotY: number; scale: number; walk?: number; hidden?: boolean }

type LiveProps = {
  name: PropName; count: number;
  /** fill `out` for instance k at clock time t (s); called for every instance every frame */
  pose: (k: number, out: LivePose, t: number) => void;
  /** per-instance material colours (material name → colour), e.g. { Body, Hair }; keep the array stable */
  tints?: (Record<string, string> | undefined)[];
  shadow?: boolean;
};

/**
 * Moving copies of one prop in a handful of draw calls: one InstancedMesh per sub-mesh, matrices
 * rewritten every frame. Villager limbs (FootL/ArmR … parts) get the walk-cycle offset per instance,
 * so a crowd walks without a node tree (and a draw call set) per person.
 */
export function LiveInstances(p: LiveProps) { return <PropBoundary><LiveInstancesInner {...p} /></PropBoundary>; }
function LiveInstancesInner({ name, count, pose, tints, shadow = true }: LiveProps) {
  const { scene } = useGLTF(url(name), false);
  const parts = useMemo(() => {
    scene.updateMatrixWorld(true);
    const out: { geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4; limb: ReturnType<typeof limbOf>; matName: string; base: THREE.Color; tinted: boolean }[] = [];
    scene.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial;
      const matName = src.name.replace(/\.\d+$/, '');
      const tinted = !!tints?.some(t => t?.[matName]);
      out.push({
        geo: mesh.geometry, local: mesh.matrixWorld.clone(), matName, tinted, base: src.color?.clone() ?? new THREE.Color('#fff'),
        // tinted parts get a white material: the per-instance colour is the whole colour
        mat: toonOf(src, tinted ? '#ffffff' : undefined),
        limb: limbOf(mesh.name) ?? (mesh.parent ? limbOf(mesh.parent.name) : null),
      });
    });
    return out;
  }, [scene, tints]);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  // colours before the first frame: adding instanceColor after a mesh has rendered needs a recompile
  useLayoutEffect(() => {
    parts.forEach((pt, i) => {
      const im = refs.current[i];
      if (!im || !pt.tinted) return;
      for (let k = 0; k < count; k++) {
        const c = tints?.[k]?.[pt.matName];
        im.setColorAt(k, c ? _c.set(c) : pt.base);
      }
      im.instanceColor!.needsUpdate = true;
    });
  }, [parts, count, tints]);
  const lp = useRef<LivePose>({ x: 0, y: 0, z: 0, rotY: 0, scale: 1 }).current;
  useFrame(({ clock }) => {
    for (let k = 0; k < count; k++) {
      lp.walk = undefined; lp.hidden = false;
      pose(k, lp, clock.elapsedTime);
      _base.compose(_v.set(lp.x, lp.y, lp.z), _q.setFromAxisAngle(_Y, lp.rotY), _s.setScalar(lp.hidden ? 0 : lp.scale));
      parts.forEach((pt, i) => {
        const im = refs.current[i];
        if (!im) return;
        _m.copy(_base);
        if (pt.limb && lp.walk !== undefined) _m.multiply(_t.makeTranslation(walkOffset(pt.limb.side, pt.limb.foot, lp.walk, 1, _off)));
        im.setMatrixAt(k, _m.multiply(pt.local));
      });
    }
    refs.current.forEach(im => { if (im) im.instanceMatrix.needsUpdate = true; });
  });
  if (!count) return null;
  return <>{parts.map((pt, i) => (
    <instancedMesh key={`${i}-${count}`} name={`live:${name}`} ref={el => (refs.current[i] = el)} args={[pt.geo, pt.mat, count]}
      castShadow={shadow} receiveShadow frustumCulled={false} />
  ))}</>;
}
const _base = new THREE.Matrix4(), _t = new THREE.Matrix4(), _off = new THREE.Vector3(), _c = new THREE.Color();
