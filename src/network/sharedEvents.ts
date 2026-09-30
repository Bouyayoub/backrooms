// Canal d'événements générique entre les deux joueurs — porte, plaque,
// tableau d'objectifs, et tout futur objet interactif s'y branchent de la
// même façon, sans que ce fichier ait besoin de savoir ce qu'ils signifient.
// connection.ts appelle dispatchSharedEvent() à la réception ; broadcastEvent
// (dans connection.ts, qui seul a accès au socket) envoie vers l'autre joueur.
export type EventPayload = Record<string, unknown>
type EventHandler = (payload: EventPayload) => void

const handlers = new Map<string, Set<EventHandler>>()

export function onSharedEvent(name: string, handler: EventHandler) {
  if (!handlers.has(name)) handlers.set(name, new Set())
  handlers.get(name)!.add(handler)
  return () => handlers.get(name)?.delete(handler)
}

export function dispatchSharedEvent(name: string, payload: EventPayload) {
  handlers.get(name)?.forEach((handler) => handler(payload))
}
