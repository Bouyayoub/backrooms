// OUTIL DE DÉVELOPPEMENT : interrupteurs pour mesurer ce qui coûte en
// performance, sans toucher au code. Dans l'adresse :
//   ?perf=nocaustics,nowater,lambert,lights6,dpr1
// (caustiques / eau masquées, carrelage en Lambert, 6 lumières au lieu de
// 10, résolution 1 pixel par pixel d'écran)
// (sans effet en production)
const flags = new Set(
  import.meta.env.DEV ? (new URLSearchParams(window.location.search).get('perf') ?? '').split(',').filter(Boolean) : [],
)

export function perfFlag(name: string) {
  return flags.has(name)
}
