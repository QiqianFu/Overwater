/* eslint-disable @typescript-eslint/no-explicit-any */
import { viewportDepthTexture, viewportSharedTexture } from 'three/tsl';

// The sea and the pools look through their surface at the frame as it is so far. three.js copies the frame once for every
// node that reads it, and the sea alone had five; here all of them go through one node for the colour and one for the
// depth, so that a frame is copied once each, by whichever water is drawn first.
type N = any;
const once = {}; // what the node frame takes for "the same thing to update": see NodeFrame.updateBeforeNode
let depth: N = null;

/** Colour of the finished part of the frame at a screen position. */
export function frameColor(uv: N): N {
  const node: N = viewportSharedTexture(uv);
  node.updateReference = () => once;
  return node;
}

/** Depth buffer value of the finished part of the frame at a screen position. */
export function frameDepth(uv: N): N {
  if (!depth) depth = viewportDepthTexture();
  return depth.sample(uv);
}
