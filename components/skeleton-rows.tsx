// Lignes de squelette génériques pour <tbody> pendant le chargement — évite l'écran vide qui
// donne l'impression que la page est cassée le temps que l'API réponde (même logique que
// `skeleton-card`, déjà utilisé sur Stock, mais pour les tableaux `data-table`).
export function SkeletonRows({ rows = 5, columns }: { rows?: number; columns: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <tr key={rowIndex}>
          {Array.from({ length: columns }).map((_, colIndex) => (
            <td key={colIndex}>
              <span className="skeleton-block" style={{ height: 12, width: colIndex === 0 ? '70%' : '55%' }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}
