import ModuleGate from '@/components/modules/ModuleGate';

/* Mixlab hoort bij Collectie. Staat alleen Mixlab uit, dan toont de pagina zelf "Mixlab aanzetten" (geen doodlopende weg). */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <ModuleGate module="collection">{children}</ModuleGate>;
}
