/** Elke navigatie binnen de app: de nieuwe pagina schuift zacht binnen (zie .page-enter in globals.css). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
