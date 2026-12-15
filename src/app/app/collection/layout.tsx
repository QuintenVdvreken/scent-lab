import ModuleGate from '@/components/modules/ModuleGate';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ModuleGate module="collection">{children}</ModuleGate>;
}
