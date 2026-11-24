import { isBoardOpen, subscribeBoard } from '../board/boardState'
import { getDepositResult, subscribeDeposit } from '../board/deposit'
import { isEndingShown, subscribeEnding } from '../ending/endingState'
import { isKeypadOpen, subscribeElevator } from '../gameplay/elevatorState'
import { getLoadingSnapshot, subscribeLoading } from '../loading/loadingState'
import { isPauseOpen, subscribePause } from '../menu/pauseState'
import { isPhoneMenuOpen, subscribePhoneMenu } from '../network/phoneState'
import { isGalleryOpen, subscribePhoto } from '../photo/photoState'

// ÉCRANS PAR-DESSUS LE JEU (menu, pause, tableau, téléphone, galerie...) :
// tant qu'il y en a un, le joueur ne bouge pas, n'interagit pas, et la souris
// n'est pas capturée. Le viseur de l'appareil n'en est pas un : on y regarde
// encore autour de soi.

export function isOverlayOpen() {
  return (
    getLoadingSnapshot().phase !== 'entered' ||
    isPauseOpen() ||
    isEndingShown() ||
    getDepositResult() !== null ||
    isBoardOpen() ||
    isPhoneMenuOpen() ||
    isKeypadOpen() ||
    isGalleryOpen()
  )
}

export function subscribeOverlays(listener: () => void) {
  const stops: (() => unknown)[] = [
    subscribeLoading(listener),
    subscribePause(listener),
    subscribeEnding(listener),
    subscribeDeposit(listener),
    subscribeBoard(listener),
    subscribePhoneMenu(listener),
    subscribeElevator(listener),
    subscribePhoto(listener),
  ]
  return () => stops.forEach((stop) => stop())
}
