import { appContext } from 'rapp'
import { EyeGymScene } from './EyeGymScene'

export function main(_argv: string[]) {
  return appContext.runScene(EyeGymScene)
}
