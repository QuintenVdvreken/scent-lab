import ModuleGate from '@/components/modules/ModuleGate';
import NoseTabs from '@/components/modules/NoseTabs';

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <ModuleGate module="nose">
      <NoseTabs>{children}</NoseTabs>
    </ModuleGate>
  );
}
