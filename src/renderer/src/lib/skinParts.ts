export type SkinPartId = 'head' | 'rightArm' | 'torso' | 'leftArm' | 'rightLeg' | 'leftLeg'

export type SkinRect = [sx: number, sy: number, sw: number, sh: number]

export interface SkinPartDef {
  id: SkinPartId
  base: SkinRect
  overlay: SkinRect
  frontBase: SkinRect
  frontOverlay: SkinRect
}

/** Base and outer-layer regions of a 64x64 skin for each body part, plus their front-face crop. */
export const SKIN_PARTS: SkinPartDef[] = [
  {
    id: 'head',
    base: [0, 0, 32, 16],
    overlay: [32, 0, 32, 16],
    frontBase: [8, 8, 8, 8],
    frontOverlay: [40, 8, 8, 8]
  },
  {
    id: 'rightArm',
    base: [40, 16, 16, 16],
    overlay: [40, 32, 16, 16],
    frontBase: [44, 20, 4, 12],
    frontOverlay: [44, 36, 4, 12]
  },
  {
    id: 'torso',
    base: [16, 16, 24, 16],
    overlay: [16, 32, 24, 16],
    frontBase: [20, 20, 8, 12],
    frontOverlay: [20, 36, 8, 12]
  },
  {
    id: 'leftArm',
    base: [32, 48, 16, 16],
    overlay: [48, 48, 16, 16],
    frontBase: [36, 52, 4, 12],
    frontOverlay: [52, 52, 4, 12]
  },
  {
    id: 'rightLeg',
    base: [0, 16, 16, 16],
    overlay: [0, 32, 16, 16],
    frontBase: [4, 20, 4, 12],
    frontOverlay: [4, 36, 4, 12]
  },
  {
    id: 'leftLeg',
    base: [16, 48, 16, 16],
    overlay: [0, 48, 16, 16],
    frontBase: [20, 52, 4, 12],
    frontOverlay: [4, 52, 4, 12]
  }
]
