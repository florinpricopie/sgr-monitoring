import { useEffect } from 'react';
import { NavLink, Outlet, useMatch } from 'react-router';
import { changeLanguage, useLocale } from '../shared/i18n';
import styles from './App.module.css';

export function AppShell() {
  const isAdmin = Boolean(useMatch('/admin/*'));
  const { t, language } = useLocale();
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = t(isAdmin ? 'app.adminTitle' : 'app.mapTitle');
  }, [isAdmin, language, t]);

  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerContent}>
          <div className={styles.brand}>
            {language === 'en' ? <><span>SGR</span> {t('app.brand')}</> : <>{t('app.brand')} <span>SGR</span></>}
          </div>
          <nav className={styles.navigation} aria-label={t('app.nav')}>
            <NavLink to="/">{t('app.map')}</NavLink>
            <NavLink to="/admin">{t('app.admin')}</NavLink>
          </nav>
          <span className={styles.demo}>{t('app.demo')}</span>
          <div className={styles.language} role="group" aria-label={t('app.language')}>
            {(['ro', 'en'] as const).map(code => (
              <button
                key={code}
                type="button"
                lang={code}
                title={code === 'ro' ? 'Română' : 'English'}
                aria-pressed={language === code}
                onClick={() => changeLanguage(code)}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </header>
      <main className={styles.main}>
        <p className={styles.city}>Cluj-Napoca</p>
        <h1 className={styles.title}>{t(isAdmin ? 'app.manage' : 'app.points')}</h1>
        <Outlet />
      </main>
    </>
  );
}
