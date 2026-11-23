import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict, AXES_NAMES } from '@/lib/i18n/dict';
import { SiteHeader } from '@/components/SiteHeader';
import DemoLab from '@/components/DemoLab';
export default async function Landing() {
  const { t, l } = await getT();
  return (
    <>
      <SiteHeader />
      <main>
        <section className="hero"><div className="wrap">
          <h1>{t('heroTitle')}</h1><p>{t('heroSub')}</p>
          <div className="cta"><Link className="btn primary" href="/signup">{t('ctaStart')}</Link><a className="btn" href="#demo">{t('ctaDemo')}</a></div>
        </div></section>
        <section className="block" id="demo"><div className="wrap">
          <h2>{t('demoTitle')}</h2><p className="muted" style={{ margin: '8px 0 20px' }}>{t('demoSub')}</p>
          <DemoLab L={dict[l]} axes={AXES_NAMES[l]} />
        </div></section>
        <section className="block" id="features"><div className="wrap">
          <div className="grid3">
            {([['f1t', 'f1d'], ['f2t', 'f2d'], ['f3t', 'f3d']] as const).map(([a, b]) => <div key={a} className="card"><h3>{t(a)}</h3><p>{t(b)}</p></div>)}
          </div>
        </div></section>
        <section className="block"><div className="wrap">
          <h2>{t('makersTitle')}</h2>
          <ul className="tick">{(['m1', 'm2', 'm3', 'm4', 'm5'] as const).map((k) => <li key={k}>{t(k)}</li>)}</ul>
        </div></section>
      </main>
      <footer className="foot"><div className="wrap">{t('disclaimer')}</div></footer>
    </>
  );
}
