import { useEffect, useState } from 'react';
import { DICE_MS, STEP_MS } from '@astra/shared';
import type { TimedFx } from './net';
import { N_TILES } from './layout';
import { ARREST_GONE } from './Board3D';

/**
 * Sound effects for the projector screen. Files live in config/sfx (served at /sfx, sources and
 * licences in design/sfx/README.md). Web Audio rather than <audio>: sounds are scheduled to the
 * millisecond against the dice / walk animations and many overlap.
 */

/** Sounds with several takes (`<name>-1.mp3` … `<name>-n.mp3`); one is picked at random per play. */
const VARIANTS: Partial<Record<SfxName, number>> = { 'dice-shake': 3, 'dice-throw': 3, step: 5 };
const NAMES = [
  'dice-shake', 'dice-throw', 'step', 'salary', 'buy', 'upgrade', 'rent', 'gift',
  'card-prompt', 'card-flip', 'card-good', 'card-bad', 'siren-police', 'siren-ambulance', 'release',
  'news', 'rumor', 'new-day', 'turn', 'team-shuffle', 'team-pop',
  'minigame', 'mini-start', 'mini-result', 'settlement',
] as const;
export type SfxName = (typeof NAMES)[number];

interface PlayOpts {
  /** seconds from now */
  delay?: number;
  /** 0..1 on top of the master volume */
  volume?: number;
  /** stop after this many seconds, fading out over the last `fade` seconds */
  length?: number;
  fade?: number;
}

const MUTE_KEY = 'astra.sfxMuted';
const loadMuted = () => { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; } };

const ctx = new AudioContext();
const master = ctx.createGain();
master.connect(ctx.destination);
let muted = loadMuted();
master.gain.value = muted ? 0 : 0.8;
const buffers = new Map<string, AudioBuffer>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(l => l());

const filesOf = (name: SfxName): string[] => {
  const n = VARIANTS[name];
  return n ? Array.from({ length: n }, (_, i) => `${name}-${i + 1}`) : [name];
};

async function load(file: string): Promise<void> {
  try {
    const r = await fetch(`/sfx/${file}.mp3`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    buffers.set(file, await ctx.decodeAudioData(await r.arrayBuffer()));
  } catch (e) {
    // a missing sound must never break the show: that cue just stays silent
    console.warn('[sfx] could not load', file, e);
  }
}
// decoding works while the context is still suspended, so everything is ready by the first cue
NAMES.flatMap(filesOf).forEach(f => void load(f));

// browsers keep audio suspended until a user gesture; the host clicks the PIN gate or a button anyway
const unlock = () => {
  if (ctx.state === 'running') return;
  ctx.resume().then(notify).catch(e => console.warn('[sfx] resume refused', e));
};
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);
ctx.addEventListener('statechange', notify);

/** Play one sound now or after `delay`. Silently skipped before the audio is unlocked. */
export function play(name: SfxName, { delay = 0, volume = 1, length, fade = 0.6 }: PlayOpts = {}): void {
  // a suspended context would queue cues and fire them all at once on unlock
  if (ctx.state !== 'running' || delay < -0.25) return;
  const files = filesOf(name);
  const buf = buffers.get(files[Math.floor(Math.random() * files.length)]);
  if (!buf) return;
  const at = ctx.currentTime + Math.max(0, delay);
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  src.buffer = buf;
  gain.gain.value = volume;
  src.connect(gain).connect(master);
  src.start(at);
  if (length !== undefined) {
    const end = at + length;
    gain.gain.setValueAtTime(volume, Math.max(at, end - fade));
    gain.gain.linearRampToValueAtTime(0, end);
    src.stop(end);
  }
}

/** Mute switch (remembered in this browser) and whether the browser has let audio start yet. */
export function useSfxControl() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force(x => x + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  const toggle = () => {
    // while locked the button reads「點一下啟用音效」: that click only unlocks, it doesn't mute
    if (ctx.state !== 'running' && !muted) { unlock(); return; }
    muted = !muted;
    master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.05);
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* private mode: not remembered */ }
    unlock();
    notify();
  };
  return { muted, locked: ctx.state !== 'running', toggle };
}

const sec = (ms: number) => ms / 1000;

/** Schedule the sounds for one fx; `late` is how long ago (s) it arrived, so cues stay in sync. */
function cue(f: TimedFx, late: number): void {
  const at = (s: number) => s - late;
  switch (f.type) {
    case 'fx:dice':
      // the dice leave the hand at once and hit the board ~0.5 s later (diceSim: dropped from ~3.6 at g = 32)
      play('dice-shake', { length: 0.5, fade: 0.15, volume: 0.8 });
      play('dice-throw', { delay: at(0.5) });
      break;
    case 'fx:move': {
      const steps: number = f.steps;
      for (let i = 1; i <= steps; i++) play('step', { delay: at(sec(DICE_MS + i * STEP_MS)), volume: 0.45 });
      // walking onto / past tile 0 pays the team's salary (engine: from + sum >= N)
      const toStart = N_TILES - f.from;
      if (toStart <= steps) play('salary', { delay: at(sec(DICE_MS + toStart * STEP_MS)) });
      break;
    }
    case 'fx:buy':
      play('buy');
      play('rent', { delay: at(0.15), volume: 0.7 });
      break;
    case 'fx:upgrade': play('upgrade'); break;
    case 'fx:rent': play('rent'); break;
    case 'fx:gift': play('gift'); break;
    case 'fx:cardPrompt': play('card-prompt'); break;
    case 'fx:card':
      play('card-flip');
      play(f.card?.tone === 'good' ? 'card-good' : 'card-bad', { delay: at(0.35) });
      break;
    case 'fx:cardClose': {
      // the police car / ambulance drives in, picks the player up and leaves (Board3D arrest scene)
      const kinds = new Set((f.effects as { type: string }[]).map(e => e.type));
      const len = sec(ARREST_GONE);
      if (kinds.has('jail')) play('siren-police', { length: len - late, fade: 0.9, volume: 0.6 });
      if (kinds.has('hospital')) play('siren-ambulance', { length: len - late, fade: 0.9, volume: 0.6 });
      break;
    }
    case 'fx:release': play('release'); break;
    case 'fx:macro': play('news'); break;
    case 'fx:rumor': play('rumor'); break;
    case 'fx:newDay': play('new-day', { volume: 0.7 }); break;
    case 'fx:turn': play('turn'); break;
    case 'fx:teamDraw': {
      // mirrors TeamDraw in App.tsx: names pop in evenly over (duration - 800) ms, the first at once
      const order: string[] = f.order;
      play('team-shuffle', { length: 1.5, volume: 0.7 });
      const every = (f.duration - 800) / order.length;
      for (let i = 1; i < order.length; i++) play('team-pop', { delay: at(sec(i * every)), volume: 0.6 });
      break;
    }
    case 'fx:minigame': play('minigame'); break;
    case 'fx:miniStart': play('mini-start'); break;
    case 'fx:miniResult': play('mini-result'); break;
    case 'fx:settlement': play('settlement'); break;
  }
}

// fx objects keep their identity while they stay in the list (net.ts only appends new ones)
const heard = new WeakSet<TimedFx>();

/** Play each incoming fx's sounds once; fx older than a couple of seconds (e.g. on reload) stay silent. */
export function useSfx(fx: TimedFx[]): void {
  useEffect(() => {
    const now = Date.now();
    for (const f of fx) {
      if (heard.has(f)) continue;
      heard.add(f);
      const late = sec(now - f.t0);
      if (late < 2) cue(f, late);
    }
  }, [fx]);
}
