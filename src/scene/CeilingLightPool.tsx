import { perfFlag } from '../debug/perfFlags'
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getLightSources, type LightSource } from './lightPanelRegistry'

// POURQUOI UN "POOL" DE LUMIÈRES
//
// Dans Three.js, chaque pointLight de la scène est calculée pour CHAQUE pixel
// de CHAQUE surface éclairée, même si elle est à l'autre bout de la carte et
// n'éclaire rien de visible. Avec une vraie lumière par dalle du plafond, le
// coût grandissait avec la taille de la carte (3 salles = 27 lumières, 10
// salles = 90...) : c'est ce qui ralentissait le jeu.
//
// Ici, il n'existe qu'un nombre FIXE de vraies lumières (MAX_ACTIVE_LIGHTS),
// réattribuées à chaque image aux dalles les plus proches de ce que regarde
// le joueur. Les dalles lointaines restent visibles (elles brillent toujours,
// voir CeilingGrid) mais n'éclairent plus rien — le brouillard cache de
// toute façon cette différence. Le coût reste le même quelle que soit la
// taille de la carte.
//
// Ces lumières ne sont JAMAIS ajoutées, retirées ou masquées (.visible) :
// changer le nombre de lumières actives force Three.js à recompiler le
// shader de tous les matériaux, ce qui provoquait des freezes d'une demi-
// seconde ou plus (confirmé par le journal de PerfMonitor : renderer.info.
// programs montait en continu). Une lumière inutilisée garde simplement une
// intensité nulle, et seule sa position change d'une image à l'autre.

// Nombre de vraies lumières. Principal réglage qualité/performance : plus
// haut = éclairage plus étendu autour du joueur, mais plus coûteux.
const MAX_ACTIVE_LIGHTS = perfFlag('lights6') ? 6 : 10

// Les lumières sont choisies autour d'un point placé devant la caméra, pas
// sur elle : ce qui est derrière la caméra n'est pas vu, inutile d'y
// dépenser des lumières. 0 = choix centré sur la caméra.
const VIEW_BIAS = 3

// Fondu des lumières les plus éloignées de la sélection (voir useFrame) :
// distance sur laquelle une lumière s'éteint progressivement avant d'être
// réattribuée ailleurs, pour ne jamais voir une zone s'allumer d'un coup.
const FADE_DISTANCE = 1.5

// Réglée un peu en dessous de l'ancienne valeur (4.5) pour la texture de
// plafond (gris très clair, très réfléchissante), qui sature vite.
const BASE_INTENSITY = 3.2

// Portée de chaque lumière : doit rester assez grande pour atteindre le sol
// (le plafond est à ~3 unités au-dessus). Un léger fondu entre cadres
// voisins au plafond est normal et attendu.
const LIGHT_DISTANCE = 6
const LIGHT_DECAY = 2
const LIGHT_COLOR = '#d9b875'
const DEFAULT_COLOR = new THREE.Color(LIGHT_COLOR)

// Tableaux réutilisés à chaque image (pas d'allocation dans la boucle de
// rendu, sinon le ramasse-miettes finirait par provoquer des à-coups). On
// garde MAX_ACTIVE_LIGHTS + 1 candidats : le dernier, le premier exclu,
// sert de référence au fondu.
const CANDIDATE_COUNT = MAX_ACTIVE_LIGHTS + 1
const candidates: (LightSource | null)[] = new Array(CANDIDATE_COUNT).fill(null)
const candidateDistances = new Float64Array(CANDIDATE_COUNT)
// Sources qui brillaient à l'image précédente : on les remet à zéro avant
// de choisir les nouvelles, sans avoir à parcourir toutes les dalles.
const glowingSources: LightSource[] = []
const cameraPosition = new THREE.Vector3()
const viewDirection = new THREE.Vector3()

// Garde les CANDIDATE_COUNT sources les plus proches du point (x, z), triées
// de la plus proche à la plus lointaine (tri par insertion : la liste est
// toute petite, et on évite ainsi de trier toutes les dalles de la carte).
// Distance horizontale seulement : toutes les dalles sont à la même hauteur.
function selectNearestSources(x: number, z: number): number {
  let count = 0
  for (const source of getLightSources()) {
    if (source.power <= 0) continue
    const dx = source.position.x - x
    const dz = source.position.z - z
    const distance = Math.sqrt(dx * dx + dz * dz)

    if (count === CANDIDATE_COUNT && distance >= candidateDistances[CANDIDATE_COUNT - 1]) continue

    let i = count < CANDIDATE_COUNT ? count++ : CANDIDATE_COUNT - 1
    while (i > 0 && candidateDistances[i - 1] > distance) {
      candidateDistances[i] = candidateDistances[i - 1]
      candidates[i] = candidates[i - 1]
      i--
    }
    candidateDistances[i] = distance
    candidates[i] = source
  }
  return count
}

// Même effet de néon défaillant qu'avant : un léger bourdonnement, plus de
// rares chutes brutales d'intensité.
function flickerFactor(elapsedTime: number) {
  const hum = 0.95 + Math.sin(elapsedTime * 40) * 0.02
  const dropout = Math.random() > 0.97 ? Math.random() * 0.3 : 1
  return hum * dropout
}

export function CeilingLightPool() {
  const lightRefs = useRef<(THREE.PointLight | null)[]>([])

  useFrame(({ camera, clock }) => {
    camera.getWorldPosition(cameraPosition)
    camera.getWorldDirection(viewDirection)
    viewDirection.y = 0
    viewDirection.normalize()
    const refX = cameraPosition.x + viewDirection.x * VIEW_BIAS
    const refZ = cameraPosition.z + viewDirection.z * VIEW_BIAS

    const count = selectNearestSources(refX, refZ)

    // Distance du premier candidat qui n'a PAS de lumière. Chaque lumière
    // s'atténue à mesure qu'elle s'en approche : au moment précis où deux
    // dalles échangent leur place (l'une gagne la lumière, l'autre la
    // perd), elles sont toutes les deux à intensité nulle — aucun saut
    // visible. S'il y a moins de dalles que de lumières, rien n'est exclu.
    const excludedDistance = count === CANDIDATE_COUNT ? candidateDistances[CANDIDATE_COUNT - 1] : Infinity

    glowingSources.forEach((source) => {
      source.glow = 0
    })
    glowingSources.length = 0

    for (let i = 0; i < MAX_ACTIVE_LIGHTS; i++) {
      const light = lightRefs.current[i]
      if (!light) continue

      const source = i < count ? candidates[i] : null
      if (!source) {
        light.intensity = 0
        continue
      }

      const fade = Math.min(1, (excludedDistance - candidateDistances[i]) / FADE_DISTANCE)
      const flicker = source.flicker ? flickerFactor(clock.elapsedTime) : 1
      // Portée et intensité suivent la hauteur du plafond de la source (voir
      // LightSource.reach) : simples valeurs envoyées au shader, changer
      // `distance` ne provoque aucune recompilation.
      const reach = source.reach ?? 1
      light.position.copy(source.position)
      light.color.copy(source.color ?? DEFAULT_COLOR)
      light.distance = LIGHT_DISTANCE * reach
      light.intensity = BASE_INTENSITY * reach * reach * fade * flicker * source.power
      source.glow = fade * flicker * source.power
      glowingSources.push(source)
    }
  })

  return (
    <>
      {Array.from({ length: MAX_ACTIVE_LIGHTS }, (_, i) => (
        <pointLight
          key={i}
          ref={(light) => {
            lightRefs.current[i] = light
          }}
          color={LIGHT_COLOR}
          intensity={0}
          distance={LIGHT_DISTANCE}
          decay={LIGHT_DECAY}
        />
      ))}
    </>
  )
}
