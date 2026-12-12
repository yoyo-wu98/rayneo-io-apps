import { appContext } from 'rapp'
import { ForestScene } from './ForestScene'

export function main(_argv: string[]) {
  return appContext.runScene(ForestScene)
}
