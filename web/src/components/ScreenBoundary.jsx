import { Component } from 'react';
import { t } from '../i18n.js';

// Catches a crash anywhere in one screen (a tab, Kid Mode, the map) so the header,
// tabs and alerts stay usable instead of the whole app going blank. Give it a
// `resetKey` (the tab) so moving to another screen tries again. A failed
// lazy-loaded chunk (common right after an update) gets a reload button.
export default class ScreenBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, key: props.resetKey };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  static getDerivedStateFromProps(props, state) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error, info) {
    console.error('Weather Scout screen crashed', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const stale = /dynamically imported module|Importing a module script failed|Loading chunk|Failed to fetch/i.test(String(this.state.error?.message || ''));
    return (
      <section className="card" role="alert">
        <h2>🦝 {t('Oops, Rocky tripped over something.')}</h2>
        <p className="hint">{stale ? t('Weather Scout was just updated. Reload to get the new version.') : t('This part of the app hit a snag. The rest still works.')}</p>
        <p>
          <button type="button" onClick={() => window.location.reload()}>{t('Reload')}</button>{' '}
          {!stale && <button type="button" onClick={() => this.setState({ error: null })}>{t('Try again')}</button>}
        </p>
      </section>
    );
  }
}
