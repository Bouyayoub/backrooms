import { useMemo } from 'react'
import credits from '../../CREDITS.md?raw'

// CRÉDITS : lus dans CREDITS.md (une seule liste à tenir à jour), tableau par
// tableau. Les licences CC BY imposent de citer l'œuvre, l'auteur, le lien et
// la licence là où le jeu est diffusé.

type Credit = { work: string; author: string; source: string; license: string }
type Section = { title: string; credits: Credit[] }

function parseCredits(markdown: string): Section[] {
  const sections: Section[] = []
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      // « Sons (`public/audio/`) » → « Sons »
      sections.push({ title: line.slice(3).replace(/\s*\(.*\)$/, ''), credits: [] })
      continue
    }
    const section = sections.at(-1)
    if (!section || !line.startsWith('|') || /^\|[-|\s]+\|$/.test(line)) continue
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim())
    // 4 colonnes (animations) : clip, œuvre, source, licence
    const [, work, author, source, license] = cells.length === 4 ? [cells[0], cells[1], 'Adobe Mixamo', cells[2], cells[3]] : cells
    if (!work || work === '—' || work === 'Œuvre' || work === 'Animation Mixamo') continue
    section.credits.push({ work, author, source, license })
  }
  return sections.filter((section) => section.credits.length > 0)
}

export function CreditsPanel({ onBack }: { onBack: () => void }) {
  const sections = useMemo(() => parseCredits(credits), [])
  return (
    <>
      <h3 className="menu-subtitle">Crédits</h3>
      <div className="credits-list">
        <p className="menu-text menu-text--small">
          Merci aux créateurs dont les sons, modèles, textures et animations sont utilisés dans ce jeu.
        </p>
        {sections.map((section) => (
          <section key={section.title}>
            <h4 className="credits-section">{section.title}</h4>
            <ul>
              {section.credits.map((credit, i) => (
                <li key={i}>
                  {credit.source.startsWith('http') ? (
                    <a href={credit.source} target="_blank" rel="noreferrer">
                      {credit.work}
                    </a>
                  ) : (
                    credit.work
                  )}
                  {credit.author !== '—' && ` — ${credit.author}`} <span className="credits-license">{credit.license}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <button type="button" className="menu-button" onClick={onBack}>
        Retour
      </button>
    </>
  )
}
