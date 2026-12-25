export function NotFoundPage({ onHome }) {
  return (
    <main className="fallback-page">
      <div className="fallback-card">
        <span className="brand-mark">Я</span>
        <p className="eyebrow">404 · Страница не найдена</p>
        <h1>Такого адреса в YaGo нет</h1>
        <p className="muted">Проверьте ссылку или вернитесь на главную страницу.</p>
        <div className="fallback-actions">
          <button type="button" className="button button-primary" onClick={onHome}>
            На главную
          </button>
        </div>
      </div>
    </main>
  );
}

export default NotFoundPage;
