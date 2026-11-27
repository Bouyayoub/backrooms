import { SPAWN_POINT } from '../scene/dimensions'
import { DEV_MODE } from './devFlag'
import { CORK_BOARD } from '../gameplay/minus2Config'
import { MINUS1_RESPAWN, MINUS2_ARRIVAL, ANIM_TEST_BOUNDS, MAZE_CELL, MAZE_ORIGIN, MINUS2_CORRIDOR_X, getZoneBounds, type ZoneId } from '../scene/zoneConfig'

// TEMPORAIRE, dev uniquement : démarrer directement devant une énigme pour
// enchaîner les tests, via un paramètre dans l'adresse :
//
//   http://localhost:5173/?start=neons   → salle B, face au couloir des néons
//   http://localhost:5173/?start=mirror  → salle du choix de l'énigme 7
//   http://localhost:5173/?start=lights  → salle C, Lights Out (énigme 5a)
//   http://localhost:5173/?start=circuit → code-b-room, circuit (énigme 5b)
//   http://localhost:5173/?start=elevator → fond du hub, face à l'ascenseur
//   http://localhost:5173/?start=minus1  → hub du niveau -1, face à l'ascenseur
//   http://localhost:5173/?start=a1      → salle A1 du -1, palier d'entrée (passerelle, échelles)
//   http://localhost:5173/?start=a2      → salle A2 du -1 (vannes), balcon d'entrée
//   http://localhost:5173/?start=a3      → salle A3 du -1 (tuyaux), mezzanine
//   http://localhost:5173/?start=b1      → salle B1 du -1 (inondée), en haut des marches de l'entrée
//   http://localhost:5173/?start=b2      → salle B2 du -1 (vannes, écluses), en haut des marches de l'entrée
//   http://localhost:5173/?start=b3      → salle B3 du -1 (miroirs), sous l'arche d'entrée
//   http://localhost:5173/?start=final   → salle finale F du -1, quai d'entrée
//   http://localhost:5173/?start=minus2  → hub du niveau -2, au pied de l'escalier
//   http://localhost:5173/?start=maze    → entrée du labyrinthe du -2, lampe en main
//   http://localhost:5173/?start=anims   → salle de test des animations (AnimationTestRoom)
//   http://localhost:5173/?start=ending  → devant le tableau du -2, une seule photo manquante
//                                          (déjà dans l'appareil) : tester la fin du jeu
//
// Sans paramètre (ou en production), départ normal au spawn. Les
// réapparitions après une mort se font au même point de départ.
// Pour une future énigme : ajouter une entrée à DEBUG_STARTS.

type StartPoint = {
  x: number
  z: number
  // Regard initial (même convention que le joueur : l'avant est
  // (-sin(yaw), -cos(yaw)), yaw = 0 regarde vers -Z)
  yaw: number
  // Zones à débloquer d'office (le chemin normal pour y arriver est sauté)
  zones: ZoneId[]
}

const ventExitRoom = getZoneBounds('vent-exit-room')
const mirrorRoom = getZoneBounds('mirror-room')
const neonEndRoom = getZoneBounds('neon-end-room')
const codeBRoom = getZoneBounds('code-b-room')
const hub = getZoneBounds('hub')
const minus1B1 = getZoneBounds('minus1-b1')
const minus1B2 = getZoneBounds('minus1-b2')
const minus1B3 = getZoneBounds('minus1-b3')
const minus1A1 = getZoneBounds('minus1-a1')
const minus1A2 = getZoneBounds('minus1-a2')
const minus1A3 = getZoneBounds('minus1-a3')
const minus1Final = getZoneBounds('minus1-final')

const DEBUG_STARTS: Record<string, StartPoint> = {
  neons: {
    x: ventExitRoom.minX + 3,
    z: (ventExitRoom.minZ + ventExitRoom.maxZ) / 2,
    yaw: Math.PI / 2, // vers -X, l'entrée du couloir
    zones: ['vent-exit-room', 'neon-corridor', 'neon-end-room'],
  },
  mirror: {
    x: mirrorRoom.minX + 1.5,
    z: (mirrorRoom.minZ + mirrorRoom.maxZ) / 2,
    yaw: -Math.PI / 2, // vers +X, les socles
    zones: ['mirror-room', 'mirror-memory-a', 'mirror-memory-b'],
  },
  lights: {
    x: neonEndRoom.maxX - 1,
    z: (neonEndRoom.minZ + neonEndRoom.maxZ) / 2,
    yaw: Math.PI / 2, // vers -X, les dalles et l'écran
    zones: ['neon-end-room'],
  },
  circuit: {
    x: codeBRoom.minX + 0.8,
    z: (codeBRoom.minZ + codeBRoom.maxZ) / 2,
    yaw: -Math.PI / 2, // vers +X, les dalles et l'écran
    zones: ['code-b-room'],
  },
  elevator: {
    x: 0,
    z: hub.minZ + 3,
    yaw: 0, // vers -Z, la porte de l'ascenseur
    zones: ['hub'],
  },
  // Ascenseur verrouillé et cabine au niveau 0 : touche de debug B pour le
  // déverrouiller, puis l'appeler depuis le panneau du niveau -1
  minus1: {
    x: MINUS1_RESPAWN.x,
    z: MINUS1_RESPAWN.z + 1,
    yaw: 0, // vers -Z, la porte de l'ascenseur
    zones: ['minus1-hub'],
  },
  // Salle A1 : sur le palier d'entrée, face à la passerelle
  a1: {
    x: minus1A1.minX + 1.2,
    z: minus1A1.maxZ - 2.25,
    yaw: -Math.PI / 2, // vers +X
    zones: ['minus1-hub', 'minus1-a1'],
  },
  // Salle A2 : sur le balcon, juste après l'arche d'entrée, face à la cuve.
  // Touche « ç » : grille ouverte et eau au niveau du quai
  a2: {
    x: minus1A2.minX + 1.5,
    z: minus1A2.minZ + 2.3,
    yaw: -Math.PI / 2, // vers +X
    zones: ['minus1-hub', 'minus1-a1', 'minus1-a2'],
  },
  // Salle A3 : sur la mezzanine, juste après l'arche, face aux tuyaux.
  // Touche « - » : un fantôme glisse dans l'autre tuyau en même temps
  a3: {
    x: minus1A3.minX + 1.2,
    z: minus1A3.minZ + 7.3,
    yaw: -Math.PI / 2, // vers +X
    zones: ['minus1-hub', 'minus1-a1', 'minus1-a2', 'minus1-a3'],
  },
  // Salle B1 : sous l'arche du hub, en haut des marches, face à l'eau.
  // Touche « ' » (Digit4) : l'Entité 66 vient se montrer à la grille regardée
  b1: {
    x: minus1B1.maxX + 0.3,
    z: minus1B1.maxZ - 2.25,
    yaw: Math.PI / 2, // vers -X
    zones: ['minus1-hub', 'minus1-b1'],
  },
  // En haut des marches de l'entrée (depuis B1), face à la salle
  b2: {
    x: minus1B2.maxX - 0.4,
    z: minus1B2.minZ + 2.6,
    yaw: Math.PI / 2, // vers -X
    zones: ['minus1-hub', 'minus1-b1', 'minus1-b2'],
  },
  // Juste après l'arche d'entrée (depuis B2), face à la salle
  b3: {
    x: minus1B3.maxX - 0.6,
    z: minus1B2.minZ + 9.4,
    yaw: Math.PI / 2, // vers -X
    zones: ['minus1-hub', 'minus1-b1', 'minus1-b2', 'minus1-b3'],
  },
  // Salle finale F : sur le quai d'entrée, juste après l'arche, face au
  // bassin et au tunnel. Touches : A = branches A et B réussies, B = salle
  // validée (bassin vidé, hélice coupée)
  final: {
    x: (minus1Final.minX + minus1Final.maxX) / 2,
    z: minus1Final.minZ + 1.5,
    yaw: Math.PI, // vers +Z
    zones: ['minus1-hub', 'minus1-final'],
  },
  // Hub du niveau -2 : au pied de l'escalier d'arrivée, face au couloir.
  // Touches : A = lampe torche en main (batterie pleine), B = batterie à 15 %
  minus2: {
    ...MINUS2_ARRIVAL,
    zones: ['minus2-hub'],
  },
  // Labyrinthe du -2 : dans la case d'entrée, face au labyrinthe, avec une
  // lampe déjà en main (voir flashlightState)
  maze: {
    x: MINUS2_CORRIDOR_X,
    z: MAZE_ORIGIN.z + MAZE_CELL / 2,
    yaw: Math.PI, // vers +Z
    zones: ['minus2-hub', 'minus2-corridor', 'minus2-maze'],
  },
  // Fin du jeu : face au tableau de liège du hub du -2, à portée. Tous les
  // tableaux sont remplis sauf un objet, dont la photo attend dans
  // l'appareil (voir endingTest.ts) : il suffit de la déposer
  ending: {
    x: CORK_BOARD.x - 1.5,
    z: CORK_BOARD.z,
    yaw: -Math.PI / 2, // vers +X, le tableau
    zones: ['minus2-hub'],
  },
  // Salle de test des animations : au milieu, face au mur des stations
  anims: {
    x: ANIM_TEST_BOUNDS.minX + 14,
    z: ANIM_TEST_BOUNDS.minZ + 10,
    yaw: 0, // vers -Z
    zones: ['anim-test'],
  },
}

const requested = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('start') : null
const debugStart = requested ? DEBUG_STARTS[requested] : undefined
// Nom du départ de debug demandé (null sans ?start=)
export const DEBUG_START_NAME = debugStart ? requested : null
if (requested) {
  console.log(
    debugStart
      ? `[debug] départ "${requested}"`
      : `[debug] départ "${requested}" inconnu, choix : ${Object.keys(DEBUG_STARTS).join(', ')}`,
  )
}

// Mode dev (TEMPORAIRE, voir devFlag.ts) : départ devant l'ascenseur du hub
export const START_POINT: StartPoint = debugStart ?? (DEV_MODE ? DEBUG_STARTS.elevator : undefined) ?? {
  x: SPAWN_POINT.x,
  z: SPAWN_POINT.z,
  yaw: 0,
  zones: [],
}
