import { Room } from './Room'
import { CeilingGrid } from './CeilingGrid'
import { FULLY_LIT_SINGLE_FLICKER } from './ceilingPresets'
import { DividerWall } from '../gameplay/DividerWall'
import { Door } from '../gameplay/Door'
import { PressurePlate } from '../gameplay/PressurePlate'
import { ObjectiveBoard } from '../gameplay/ObjectiveBoard'
import { TeddyBear } from '../gameplay/TeddyBear'
import { TelephoneBooth } from '../gameplay/TelephoneBooth'
import { RemotePlayer } from '../network/RemotePlayer'

export function Scene() {
  return (
    <>
      <color attach="background" args={['#050400']} />
      <fog attach="fog" args={['#050400', 5, 22]} />
      <ambientLight intensity={0.15} color="#4a3f1a" />

      <Room />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} />
      <DividerWall />
      <Door />
      <PressurePlate />
      <ObjectiveBoard />
      <TeddyBear />
      <TelephoneBooth />
      <RemotePlayer />
    </>
  )
}
