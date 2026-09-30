// Convertit une image locale (URL "blob:", ou déjà "data:") en une chaîne
// "data:" autonome (les octets de l'image encodés dedans), transmissible
// telle quelle à l'autre joueur et directement utilisable comme `src`
// d'une balise <img> à la réception — contrairement à une URL "blob:", qui
// ne pointe vers rien en dehors du navigateur qui l'a créée.
export async function toTransferableImage(url: string): Promise<string> {
  const response = await fetch(url)
  const blob = await response.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
