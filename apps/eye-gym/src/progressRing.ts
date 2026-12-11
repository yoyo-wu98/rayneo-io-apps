// Each frame includes both the empty rim and the completed arc. The PNGs carry
// their optical margins so neither half depends on the glasses' arc clipping.
export const RING_STEPS = 60
export const ringImage = (step: number) => '@ring/p' + step + '.png'
