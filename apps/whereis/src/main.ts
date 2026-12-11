import { appContext } from 'rapp'
import { WhereIsScene } from './WhereIsScene'

export function main(_argv: string[]) {
  return appContext.runScene(WhereIsScene)
}
