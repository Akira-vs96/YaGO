import React from 'react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('YaGo UI error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="fallback-page" role="alert">
          <div className="fallback-card">
            <span className="brand-mark">Я</span>
            <p className="eyebrow">Ошибка интерфейса</p>
            <h1>Что-то пошло не так</h1>
            <p className="muted">Попробуйте снова или обновите страницу.</p>
            <div className="fallback-actions">
              <button type="button" className="button button-primary" onClick={() => this.setState({ hasError: false })}>
                Попробовать снова
              </button>
              <button type="button" className="button button-quiet" onClick={() => window.location.reload()}>
                Обновить страницу
              </button>
            </div>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
