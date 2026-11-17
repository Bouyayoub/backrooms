// OUTIL (hors jeu) : retire d'un modèle .glb les extensions de matériaux
// coûteuses à l'affichage.
//
// - KHR_materials_specular / ior : elles font charger le matériau en
//   MeshPhysicalMaterial (shader plus lourd) au lieu de MeshStandardMaterial,
//   pour une différence à peine visible.
// - KHR_materials_transmission (vrai verre réfractant) : dès qu'un tel objet
//   est à l'écran, Three.js dessine TOUTE la scène une seconde fois (pour
//   savoir ce qu'on voit à travers). Remplacée par une simple transparence.
//
// Seul le texte JSON du .glb change (les données binaires ne bougent pas).
// Depuis la racine du projet :
//   node tools/simplify-materials.mjs entree.glb sortie.glb
// Puis `npx @gltf-transform/cli prune sortie.glb sortie.glb` retire les
// textures devenues inutiles (celles du specular).
import fs from 'fs'

const [, , input, output] = process.argv
const glb = fs.readFileSync(input)
const jsonLength = glb.readUInt32LE(12)
const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'))
const rest = glb.subarray(20 + jsonLength)

const REMOVED = ['KHR_materials_specular', 'KHR_materials_ior', 'KHR_materials_transmission']
// Opacité donnée à un verre qui était en transmission
const GLASS_OPACITY = 0.35

for (const material of json.materials ?? []) {
  const extensions = material.extensions ?? {}
  if (extensions.KHR_materials_transmission) {
    material.alphaMode = 'BLEND'
    const pbr = (material.pbrMetallicRoughness ??= {})
    const color = pbr.baseColorFactor ?? [1, 1, 1, 1]
    pbr.baseColorFactor = [color[0], color[1], color[2], GLASS_OPACITY]
    console.log(`${material.name} : transmission → transparence ${GLASS_OPACITY}`)
  }
  for (const name of REMOVED) delete extensions[name]
  if (Object.keys(extensions).length === 0) delete material.extensions
}
json.extensionsUsed = (json.extensionsUsed ?? []).filter((name) => !REMOVED.includes(name))
json.extensionsRequired = (json.extensionsRequired ?? []).filter((name) => !REMOVED.includes(name))
if (json.extensionsUsed.length === 0) delete json.extensionsUsed
if (json.extensionsRequired.length === 0) delete json.extensionsRequired

// Le bloc JSON doit faire un multiple de 4 octets (complété par des espaces)
let text = Buffer.from(JSON.stringify(json), 'utf8')
const padding = (4 - (text.length % 4)) % 4
text = Buffer.concat([text, Buffer.alloc(padding, 0x20)])
const header = Buffer.alloc(20)
header.writeUInt32LE(0x46546c67, 0) // « glTF »
header.writeUInt32LE(2, 4)
header.writeUInt32LE(20 + text.length + rest.length, 8)
header.writeUInt32LE(text.length, 12)
header.writeUInt32LE(0x4e4f534a, 16) // « JSON »
fs.writeFileSync(output, Buffer.concat([header, text, rest]))
console.log(`${output} écrit`)
