// Browsers without a usable GPU draw WebGL in software (SwiftShader, llvmpipe):
// a few frames a second at best. Asked for a frame on every display refresh,
// as on a GPU, the page then spends each frame waiting for the last one to be
// taken (the browser's `Commit`): hundreds of milliseconds at a time, so the
// page never answers promptly, and tools that wait for a quiet page (Lighthouse,
// PageSpeed's servers, which have no GPU) time out on it.
//
// There, and only there, the scene asks for its next frame once the GPU has
// finished the last one (a fence): the same scene, as fast as that machine can
// draw it, without blocking the page between frames. It rests between frames for
// as long as the last one took, so the page can answer, and draws less: half the
// pixels each way, and a quarter of the sea's points (SeaSurface.coarser). The
// sea's surface alone was 690 of a frame's 740 ms. Devices with a GPU are left
// as they are.

/** Pixels drawn for each CSS pixel without a GPU. */
export const SOFTWARE_DPR = 0.5;
/** Frames in which a new canvas gets on the page, empty, before anything heavy is asked of the renderer. */
export const CANVAS_SETTLES = 6;
/** The longest rest between two frames, in milliseconds. */
const LONGEST_REST = 500;

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/** Whether this context draws in software (no GPU). */
export function isSoftwareRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  try {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
    return SOFTWARE.test(renderer);
  } catch {
    return false;
  }
}

/**
 * Paces the frames to the GPU: `next` says whether the next frame may be asked
 * for now (the last one is done, and none is on its way), `drawn` marks the end
 * of a frame's GPU work.
 */
export class FramePacer {
  private fence: WebGLSync | null = null;
  /** When the frame on its way was asked for (0: none). */
  private asked = 0;
  /** Puts the picture that's being drawn on the canvas, once it's done. */
  private present: (() => void) | null = null;
  /** When the last frame was asked for, and when the next may be. */
  private began = 0;
  private restUntil = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {}

  /** True (and the frame counts as asked for) when the last frame is done and none is on its way. */
  next() {
    // A frame asked for and never drawn (the canvas unmounted mid-way) holds nothing up for long.
    if (this.asked && performance.now() - this.asked < 1000) return false;
    if (this.fence) {
      if (this.gl.getSyncParameter(this.fence, this.gl.SYNC_STATUS) !== this.gl.SIGNALED) return false;
      this.gl.deleteSync(this.fence);
      this.fence = null;
      this.present?.();
      this.present = null;
      const now = performance.now();
      this.restUntil = now + Math.min(now - this.began, LONGEST_REST);
    }
    if (performance.now() < this.restUntil) return false;
    this.asked = this.began = performance.now();
    return true;
  }

  /** The frame's GPU work is all sent: the next waits for it to finish, and so does `present`, its picture's way onto the canvas. */
  drawn(present: (() => void) | null = null) {
    this.asked = 0;
    this.present = present;
    if (this.fence) this.gl.deleteSync(this.fence);
    this.fence = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.gl.flush();
  }

  dispose() {
    if (this.fence) this.gl.deleteSync(this.fence);
    this.fence = null;
  }
}
