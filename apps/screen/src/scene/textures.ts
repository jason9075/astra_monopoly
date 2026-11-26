import { useEffect, useState } from 'react';
import * as THREE from 'three';

// Textures are optional: a missing file never breaks the scene, the flat colour is used instead.
// One shared Texture per file (created synchronously so 50 tiles don't each trigger a load).
// NB: a material that gains a map after its first render needs a rebuild — callers key the
// material on whether the texture is ready (`key={tex ? 'tex' : 'flat'}`).
const texCache = new Map<string, { tex: THREE.Texture; ok: boolean; subs: Set<() => void> }>();
function getTex(name: string) {
  let e = texCache.get(name);
  if (!e) {
    const subs = new Set<() => void>();
    const entry = { tex: new THREE.Texture(), ok: false, subs };
    new THREE.TextureLoader().load(`/textures/${name}.png`, t => {
      t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
      entry.tex = t; entry.ok = true; subs.forEach(f => f());
    }, undefined, () => {});
    texCache.set(name, entry); e = entry;
  }
  return e;
}
export function useOptTexture(name: string): THREE.Texture | null {
  const [, force] = useState(0);
  const e = getTex(name);
  useEffect(() => { const f = () => force(x => x + 1); e.subs.add(f); return () => void e.subs.delete(f); }, [e]);
  return e.ok ? e.tex : null;
}
