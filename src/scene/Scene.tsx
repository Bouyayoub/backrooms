import { Room } from './Room'
import { CeilingGrid } from './CeilingGrid'
import { FULLY_LIT_SINGLE_FLICKER } from './ceilingPresets'
import { SecretWall } from '../gameplay/SecretWall'
import { PillarField } from './PillarField'
import { ObjectiveBoard } from '../gameplay/ObjectiveBoard'
import { TelephoneBooth } from '../gameplay/TelephoneBooth'
import { RemotePlayer } from '../network/RemotePlayer'

export function Scene() {
  return (
    <>
      <color attach="background" args={['#050400']} />
      <fog attach="fog" args={['#050400', 5, 22]} />
      <ambientLight intensity={0.19} color="#5e5028" />

      <Room />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} />
      <SecretWall />
      <PillarField />
      <ObjectiveBoard />
      <TelephoneBooth />
      <RemotePlayer />
    </>
  )
}
