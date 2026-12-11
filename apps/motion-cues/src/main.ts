import { appContext } from "rapp";
import { MotionCuesScene } from "./MotionCuesScene";

export function main(_argv: string[]) {
    return appContext.runScene(MotionCuesScene)
}
