import * as THREE from 'three';

/**
 * The character the camera director is framing this frame (chest height), shared with scene code
 * that reacts to it (Fader). `on` is false for the overview and other shots with no one in focus.
 */
export const camFocus = { on: false, p: new THREE.Vector3() };
