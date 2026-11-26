import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict, AXES_NAMES } from '@/lib/i18n/dict';
import { SiteHeader } from '@/components/SiteHeader';
import DemoLab from '@/components/DemoLab';
import { Tile } from '@/components/Tile';
export default async function Landing() {
  const { t, l } = await getT();
  return (
    <>
      <SiteHeader />
      <main>
        <section className="hero"><div className="wrap">
          <div className="hero-copy">
            <h1>{t('heroTitle')}</h1>
            <div><p className="lead">{t('heroSub')}</p><div className="cta"><Link className="btn primary" href="/signup">{t('ctaStart')}</Link><a className="btn" href="#features">{t('navFeatures')}</a></div></div>
          </div>
          <DemoLab L={dict[l]} axes={AXES_NAMES[l]} />
          <p className="slate" style={{ marginTop: 12 }}>{t('demoSub')}</p>
        </div></section>
        <section className="block" id="features"><div className="wrap">
          <div className="cols">{([['f1t', 'f1d', 'bottle', '#FFB340', '#FF9F0A'], ['f2t', 'f2d', 'flask', '#5AC8FA', '#0A84FF'], ['f3t', 'f3d', 'spark', '#BF5AF2', '#8E44D6']] as const).map(([a, b, ic, c1, c2]) => <div key={a}><Tile icon={ic} from={c1} to={c2} /><h3>{t(a)}</h3><p>{t(b)}</p></div>)}</div>
        </div></section>
        <section className="block"><div className="wrap">
          <h2>{t('makersTitle')}</h2>
          <ul className="plain">{(['m1', 'm2', 'm3', 'm4', 'm5'] as const).map((k) => <li key={k}>{t(k)}</li>)}</ul>
        </div></section>
      </main>
      <footer className="foot"><div className="wrap">{t('disclaimer')}</div></footer>
    </>
  );
}
