import { appContext } from 'rapp'
import { StepScene } from './StepScene'

export function main(_argv: string[]) {
  return appContext.runScene(StepScene)
}
