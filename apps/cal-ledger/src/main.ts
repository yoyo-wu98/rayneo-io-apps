import { appContext } from 'rapp'
import { CalLedgerScene } from './CalLedgerScene'

export function main(_argv: string[]) {
  return appContext.runScene(CalLedgerScene)
}
