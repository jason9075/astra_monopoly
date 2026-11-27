import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

const params = new URLSearchParams(location.search);

/**
 * Debug switches for hunting frame-time hogs: `?off=html,shadow,ped` turns those subsystems off.
 * Names: html (tile labels), shadow, decor, ped (pedestrians), sparkles, petals, traffic, fader, pieces.
 */
export const OFF: ReadonlySet<string> = new Set(params.get('off')?.split(',').filter(Boolean) ?? []);
export const on = (name: string) => !OFF.has(name);

/**
 * `?perf`: corner HUD with fps, CPU ms per frame (all useFrame callbacks + the render call's JS/GL
 * submission; GPU time isn't included) and renderer counts. Rendered inside the Canvas.
 */
export function PerfHud() {
  const gl = useThree(s => s.gl);
  const scene = useThree(s => s.scene);
  const t0 = useRef(0);
  const acc = useRef({ n: 0, cpu: 0, render: 0, last: performance.now() });
  const el = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const div = document.createElement('div');
    div.style.cssText = 'position:fixed;left:8px;bottom:56px;z-index:99;background:#000c;color:#0f0;'
      + 'font:12px/1.4 monospace;padding:6px 8px;border-radius:6px;white-space:pre;pointer-events:none';
    document.body.appendChild(div);
    el.current = div;
    // time the render call itself; frame end = when it returns
    const orig = gl.render.bind(gl);
    gl.render = (scene, camera) => {
      const r0 = performance.now();
      orig(scene, camera);
      const r1 = performance.now();
      const a = acc.current;
      a.render += r1 - r0;
      a.cpu += r1 - t0.current;
      a.n++;
      if (r1 - a.last > 1000) {
        const i = gl.info;
        div.textContent = `fps ${(a.n * 1000 / (r1 - a.last)).toFixed(0)}  cpu ${(a.cpu / a.n).toFixed(1)}ms`
          + `  (render ${(a.render / a.n).toFixed(1)}ms)\ncalls ${i.render.calls}  tris ${(i.render.triangles / 1000).toFixed(0)}k`
          + `  geo ${i.memory.geometries}  tex ${i.memory.textures}  dpr ${gl.getPixelRatio().toFixed(2)}`
          + `  labels ${document.querySelectorAll('.tilelabel').length}${OFF.size ? `\noff: ${[...OFF].join(',')}` : ''}`;
        div.textContent += '\n' + breakdown(scene);
        Object.assign(a, { n: 0, cpu: 0, render: 0, last: r1 });
      }
    };
    return () => { gl.render = orig; div.remove(); };
  }, [gl]);

  // runs before every other useFrame callback: marks the frame start
  useFrame(() => { t0.current = performance.now(); }, -1000);
  return null;
}

export const PERF = params.has('perf');

/**
 * Draw calls (one per material group, before frustum culling) and triangles per kind of mesh: GLB
 * parts are named after their asset, everything else after its geometry type. Top 12 by calls.
 */
function breakdown(scene: THREE.Object3D): string {
  const by = new Map<string, { calls: number; tris: number; shadow: number }>();
  scene.traverseVisible(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh && !(o as THREE.Points).isPoints) return;
    const geo = m.geometry as THREE.BufferGeometry;
    // GLB parts carry Blender data names (Cube026); the asset's name sits on an ancestor node
    let a: THREE.Object3D | null = o;
    while (a && !/^[a-z]/.test(a.name)) a = a.parent;
    const key = a?.name || geo.type;
    const groups = Math.max(1, geo.groups.length);
    const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
    const tris = ((geo.index?.count ?? geo.attributes.position?.count ?? 0) / 3) * inst;
    const e = by.get(key) ?? { calls: 0, tris: 0, shadow: 0 };
    e.calls += groups; e.tris += tris; if (m.castShadow) e.shadow += groups;
    by.set(key, e);
  });
  return [...by.entries()].sort((a, b) => b[1].calls - a[1].calls).slice(0, 12)
    .map(([k, e]) => `${k.slice(0, 22).padEnd(22)} calls ${String(e.calls).padStart(4)}  shadow ${String(e.shadow).padStart(4)}  tris ${(e.tris / 1000).toFixed(0).padStart(4)}k`)
    .join('\n');
}
