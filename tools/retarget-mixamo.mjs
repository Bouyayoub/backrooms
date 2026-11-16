// OUTIL (hors jeu) : ajoute des animations Mixamo à character.glb.
//
// Les FBX Mixamo ("Without Skin") n'ont pas les mêmes repères d'os que notre
// personnage (passé par Blender) : chaque image est "reciblée" (rotation de
// chaque os reportée dans l'espace monde, puis ramenée dans le repère de
// l'os cible), puis ajoutée au GLB comme un nouveau clip.
//
// Mode par clip : `inplace` (le bassin bouge autour de sa position de
// départ : boucles, échelle) ou `rootmotion` (bassin figé ; sa trajectoire
// est écrite dans le JSON de sortie, et c'est le jeu qui déplace le joueur,
// voir src/player/climbLedgeMotion.ts).
//
// Depuis la racine du projet :
//   node tools/retarget-mixamo.mjs public/models/character/character.glb out.glb rootmotion.json \
//     "nom=chemin/clip.fbx:inplace" "autre=chemin/clip2.fbx:rootmotion"
// Puis remplacer character.glb par out.glb et incrémenter ASSET_CACHE_VERSION.
import fs from 'fs'
import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'

const [, , inGlb, outGlb, rootMotionOut, ...specs] = process.argv
const FPS = 30

// ---------- GLB : lecture
const glb = fs.readFileSync(inGlb)
const jsonLength = glb.readUInt32LE(12)
const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'))
const binHeader = 20 + jsonLength
const binLength = glb.readUInt32LE(binHeader)
let bin = Buffer.from(glb.subarray(binHeader + 8, binHeader + 8 + binLength))

// Hiérarchie cible (repos)
const nodes = json.nodes.map((n) => {
  const o = new THREE.Object3D()
  o.name = n.name ?? ''
  if (n.translation) o.position.fromArray(n.translation)
  if (n.rotation) o.quaternion.fromArray(n.rotation)
  if (n.scale) o.scale.fromArray(n.scale)
  return o
})
json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => nodes[i].add(nodes[c])))
const sceneRoot = new THREE.Object3D()
json.scenes[0].nodes.forEach((i) => sceneRoot.add(nodes[i]))
sceneRoot.updateMatrixWorld(true)
const joints = json.skins[0].joints // indices de nœuds
const jointSet = new Set(joints)
const targetByKey = new Map(joints.map((i) => [nodes[i].name.replace(/[:]/g, ''), i]))
const hipsIndex = joints.find((i) => nodes[i].name.endsWith('Hips'))
// Ordre parents d'abord
const order = []
const visit = (o) => {
  const idx = nodes.indexOf(o)
  if (jointSet.has(idx)) order.push(idx)
  o.children.forEach(visit)
}
visit(sceneRoot)

const targetRestWorldQ = new Map()
const targetRestLocal = new Map()
order.forEach((i) => {
  targetRestWorldQ.set(i, nodes[i].getWorldQuaternion(new THREE.Quaternion()))
  targetRestLocal.set(i, { p: nodes[i].position.clone(), q: nodes[i].quaternion.clone() })
})
const tWorld = (i) => nodes[i].getWorldPosition(new THREE.Vector3())
const targetHips = tWorld(hipsIndex)

function frame(a, b) {
  // Repère orthonormé à partir de deux directions (haut, gauche)
  const up = a.clone().normalize()
  const left = b.clone().sub(up.clone().multiplyScalar(b.dot(up))).normalize()
  const third = new THREE.Vector3().crossVectors(left, up)
  return new THREE.Matrix4().makeBasis(left, up, third)
}
const keyOf = (name) => name.replace(/[:]/g, '')
const findTarget = (suffix) => joints.find((i) => nodes[i].name.endsWith(suffix))
const tUp = tWorld(findTarget('Spine')).sub(targetHips)
const tLeft = tWorld(findTarget('LeftUpLeg')).sub(targetHips)

const rootMotion = {}
const newAnimations = []

for (const spec of specs) {
  const name = spec.slice(0, spec.indexOf('='))
  const rest = spec.slice(spec.indexOf('=') + 1)
  const cut = rest.lastIndexOf(':')
  const file = rest.slice(0, cut)
  const [mode, ...flags] = rest.slice(cut + 1).split(',')
  const opts = Object.fromEntries(flags.map((f) => [f.split('=')[0], f.includes('=') ? Number(f.split('=')[1]) : true]))
  const buf = fs.readFileSync(file)
  const source = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '')
  const bones = new Map()
  source.traverse((o) => o.isBone && bones.set(keyOf(o.name), o))
  source.updateMatrixWorld(true)
  const sHips = bones.get('mixamorigHips')
  const sRestWorldQ = new Map([...bones].map(([k, b]) => [k, b.getWorldQuaternion(new THREE.Quaternion())]))
  const sHipsRest = sHips.getWorldPosition(new THREE.Vector3())
  const sUp = bones.get('mixamorigSpine').getWorldPosition(new THREE.Vector3()).sub(sHipsRest)
  const sLeft = bones.get('mixamorigLeftUpLeg').getWorldPosition(new THREE.Vector3()).sub(sHipsRest)
  // Rotation du repère source vers le repère cible
  // Rotation pure autour de la verticale (le haut est le même des deux
  // côtés) : angle entre les directions "hanche gauche" vues de dessus
  const yaw = Math.atan2(-tLeft.z, tLeft.x) - Math.atan2(-sLeft.z, sLeft.x)
  const R = new THREE.Matrix4().makeRotationY(yaw)
  const Rq = new THREE.Quaternion().setFromRotationMatrix(R)
  const RqInv = Rq.clone().invert()
  const k = targetHips.y / sHipsRest.y

  // Certains clips Mixamo sont tournés (ex. « Climbing Ladder » regarde
  // vers l'arrière) : on les remet face à l'avant du repos, d'après la
  // direction des hanches (gauche - droite) vue de dessus à la 1re image
  const hipLine = () =>
    bones.get('mixamorigLeftUpLeg').getWorldPosition(new THREE.Vector3()).sub(bones.get('mixamorigRightUpLeg').getWorldPosition(new THREE.Vector3()))
  const yawOf = (v) => Math.atan2(-v.z, v.x)
  const restYaw = yawOf(hipLine())
  const clip = source.animations[0]
  const from = opts.from ?? 0
  const to = Math.min(opts.to ?? clip.duration, clip.duration)
  const mixer = new THREE.AnimationMixer(source)
  mixer.clipAction(clip).play()
  mixer.setTime(opts.face ?? from)
  source.updateMatrixWorld(true)
  const facingFix = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    opts.keepfacing ? 0 : restYaw - yawOf(hipLine()),
  )
  if (!opts.keepfacing) console.log(name, 'redressé de', (((restYaw - yawOf(hipLine())) * 180) / Math.PI).toFixed(1), '°')
  // Position d'un os par rapport au bassin, dans le repère redressé
  const relative = (boneName, hipsPos) =>
    bones.get(boneName).getWorldPosition(new THREE.Vector3()).sub(hipsPos).applyQuaternion(facingFix).multiplyScalar(k)
  const count = Math.round((to - from) * FPS) + 1
  const times = []
  const rot = new Map(order.map((i) => [i, []]))
  const hipsPos = []
  const hipsWorld = []
  const lowestToe = []
  const sample = { hipsY: [], hipsZ: [], handAboveHips0: 0, handForward0: 0, hipsAboveFeetEnd: 0, feetForwardEnd: 0 }
  let sHips0 = null

  for (let f = 0; f < count; f++) {
    const t = Math.min(clip.duration - 1e-4, from + f / FPS)
    times.push(f / FPS)
    mixer.setTime(t)
    source.updateMatrixWorld(true)
    const sp = sHips.getWorldPosition(new THREE.Vector3())
    if (!sHips0) sHips0 = sp.clone()
    const moved = sp.clone().sub(sHips0).applyQuaternion(facingFix)
    sample.hipsY.push(moved.y * k)
    sample.hipsZ.push(moved.z * k)
    if (f === 0) {
      const left = relative('mixamorigLeftHand', sp)
      const right = relative('mixamorigRightHand', sp)
      sample.handAboveHips0 = Math.max(left.y, right.y)
      sample.handForward0 = (left.z + right.z) / 2
    }
    if (f === count - 1) {
      const left = relative('mixamorigLeftToeBase', sp)
      const right = relative('mixamorigRightToeBase', sp)
      sample.hipsAboveFeetEnd = -Math.min(left.y, right.y)
      sample.feetForwardEnd = (left.z + right.z) / 2
    }

    // Monde cible de chaque os, parents d'abord
    const worldQ = new Map()
    for (const i of order) {
      const parentIdx = nodes.indexOf(nodes[i].parent)
      const parentWorld = worldQ.get(parentIdx) ?? nodes[i].parent.getWorldQuaternion(new THREE.Quaternion())
      const s = bones.get(keyOf(nodes[i].name))
      let w
      if (s) {
        const delta = facingFix
          .clone()
          .multiply(s.getWorldQuaternion(new THREE.Quaternion()))
          .multiply(sRestWorldQ.get(keyOf(nodes[i].name)).clone().invert())
        w = Rq.clone().multiply(delta).multiply(RqInv).multiply(targetRestWorldQ.get(i))
      } else {
        w = parentWorld.clone().multiply(targetRestLocal.get(i).q)
      }
      worldQ.set(i, w)
      const local = parentWorld.clone().invert().multiply(w)
      rot.get(i).push(local.x, local.y, local.z, local.w)
    }
    // Bassin : en place (rootmotion : déplacement rendu par le jeu) ou
    // relatif à la première image (boucle sur place)
    let world = targetHips.clone()
    if (mode === 'floor') {
      // Hauteur absolue du bassin du clip (son sol = celui du modèle)
      const d = moved.clone().multiplyScalar(k).applyMatrix4(R)
      world.x += d.x
      world.z += d.z
      world.y = (sp.y + (opts.dy ?? 0)) * k
    } else if (mode !== 'rootmotion') {
      const d = moved.clone().multiplyScalar(k).applyMatrix4(R)
      world = world.add(d)
    }
    hipsWorld.push(world)
    // Pied le plus bas, par rapport au bassin (pour caler la hauteur)
    lowestToe.push(Math.min(relative('mixamorigLeftToeBase', sp).y, relative('mixamorigRightToeBase', sp).y))
  }
  // Sur place : le bassin est remonté ou descendu pour que le pied le plus
  // bas touche en moyenne le sol du modèle (y = 0). Sans ça, un clip aux
  // jambes pliées (échelle) garderait le bassin à sa hauteur debout et le
  // personnage flotterait.
  // Clip qui avance (nage, poussée) rejoué sur place : on retire l'avancée
  // régulière entre la première et la dernière image (la boucle se
  // referme sans saut)
  if (opts.nodrift) {
    const first = hipsWorld[0].clone()
    const last = hipsWorld[hipsWorld.length - 1].clone()
    console.log(name, 'avancée retirée', last.clone().sub(first).setY(0).length().toFixed(3), 'unités modèle')
    hipsWorld.forEach((w, i) => {
      const p = i / (hipsWorld.length - 1)
      w.x -= (last.x - first.x) * p
      w.z -= (last.z - first.z) * p
    })
  }
  if (mode === 'floor') {
    // rien : hauteurs du clip
  } else if (mode !== 'rootmotion') {
    const meanLowest = hipsWorld.reduce((sum, w, i) => sum + w.y + lowestToe[i], 0) / hipsWorld.length
    hipsWorld.forEach((w) => (w.y -= meanLowest))
    console.log(name, 'bassin recalé de', (-meanLowest).toFixed(3))
  } else {
    // Bassin figé à sa hauteur de la DERNIÈRE image au-dessus des pieds : le
    // jeu fait suivre au joueur la trajectoire du bassin (rootmotion.json),
    // et la dernière pose finit les pieds pile au sol du joueur
    hipsWorld.forEach((w) => (w.y = sample.hipsAboveFeetEnd))
  }
  const parent = nodes[hipsIndex].parent
  for (const world of hipsWorld) {
    const local = parent.worldToLocal(world.clone())
    hipsPos.push(local.x, local.y, local.z)
  }
  if (mode === 'rootmotion') rootMotion[name] = { duration: clip.duration, ...sample }
  newAnimations.push({ name, times, rot, hipsPos })
  console.log(name, 'durée', (to - from).toFixed(2), 's', count, 'images', mode, 'k', k.toFixed(5))
}

// ---------- GLB : écriture des nouvelles animations
function addAccessor(floats, type, withMinMax) {
  const data = Buffer.from(new Float32Array(floats).buffer)
  const pad = (4 - (bin.length % 4)) % 4
  bin = Buffer.concat([bin, Buffer.alloc(pad), data])
  const offset = bin.length - data.length
  json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length })
  const comps = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type]
  const accessor = { bufferView: json.bufferViews.length - 1, componentType: 5126, count: floats.length / comps, type }
  if (withMinMax) {
    accessor.min = [Math.min(...floats)]
    accessor.max = [Math.max(...floats)]
  }
  json.accessors.push(accessor)
  return json.accessors.length - 1
}
json.animations = json.animations.filter((a) => !newAnimations.some((n) => n.name === a.name))
for (const anim of newAnimations) {
  const input = addAccessor(anim.times, 'SCALAR', true)
  const samplers = []
  const channels = []
  for (const [i, values] of anim.rot) {
    samplers.push({ input, output: addAccessor(values, 'VEC4'), interpolation: 'LINEAR' })
    channels.push({ sampler: samplers.length - 1, target: { node: i, path: 'rotation' } })
  }
  samplers.push({ input, output: addAccessor(anim.hipsPos, 'VEC3'), interpolation: 'LINEAR' })
  channels.push({ sampler: samplers.length - 1, target: { node: hipsIndex, path: 'translation' } })
  json.animations.push({ name: anim.name, samplers, channels })
}
const binPad = (4 - (bin.length % 4)) % 4
bin = Buffer.concat([bin, Buffer.alloc(binPad)])
json.buffers[0].byteLength = bin.length
let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8')
jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)])
const header = Buffer.alloc(12)
header.writeUInt32LE(0x46546c67, 0)
header.writeUInt32LE(2, 4)
header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + bin.length, 8)
const jh = Buffer.alloc(8)
jh.writeUInt32LE(jsonBuf.length, 0)
jh.writeUInt32LE(0x4e4f534a, 4)
const bh = Buffer.alloc(8)
bh.writeUInt32LE(bin.length, 0)
bh.writeUInt32LE(0x004e4942, 4)
fs.writeFileSync(outGlb, Buffer.concat([header, jh, jsonBuf, bh, bin]))
fs.writeFileSync(rootMotionOut, JSON.stringify(rootMotion))
console.log('animations :', json.animations.map((a) => a.name).join(', '))

