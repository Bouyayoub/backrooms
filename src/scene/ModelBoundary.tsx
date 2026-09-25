import { Component, type ReactNode } from 'react'

type Props = { name: string; children: ReactNode }
type State = { failed: boolean }

// Sans ce garde-fou, un fichier de modèle manquant ou corrompu ferait planter
// toute l'application (écran vide). Ici seul cet objet disparaît, et l'erreur
// s'affiche dans la console. Les gardes-fous d'erreur React ne peuvent être
// écrits que sous forme de classe.
export class ModelBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error(`[modèle] chargement impossible : ${this.props.name}`, error)
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}
