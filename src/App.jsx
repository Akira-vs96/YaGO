import { repeatCart } from './repeatCart';
import { pathFromTab, tabFromPath } from './routes';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import NotFoundPage from './components/NotFoundPage.jsx';

const CityMap = lazy(() => import('./components/CityMap.jsx'));
const OfficePanel = lazy(() => import('./components/OfficePanel.jsx'));
const money = value => `${Number(value || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ₸`;
const date = value => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const names = { pending: 'Ожидает', preparing: 'Готовится', assigned: 'Назначен', accepted: 'Принят', arriving: 'Едет к вам', picked_up: 'Забран курьером', in_progress: 'В пути', completed: 'Завершён', cancelled: 'Отменён', active: 'Активна' };
const loginNames = { login: 'Вход', login_failed: 'Неверный пароль или адрес', login_rate_limited: 'Лимит попыток', login_2fa: 'Вход с 2FA', login_2fa_failed: 'Неверный код 2FA', login_2fa_expired: 'Истёкший код 2FA' };
const demoAccounts = [
  ['Клиент · Айдана', 'client@demo.yago.test'],
  ['Клиент · Нурлан', 'client2@demo.yago.test'],
  ['Клиент · Алия', 'client3@demo.yago.test'],
  ['Студент · Меруерт', 'student@demo.yago.test'],
  ['Водитель · Данияр', 'driver@demo.yago.test'],
  ['Водитель · Алихан', 'driver2@demo.yago.test'],
  ['Водитель · Динара', 'driver3@demo.yago.test'],
  ['Курьер · Мадина', 'courier@demo.yago.test'],
  ['Курьер · Азамат', 'courier2@demo.yago.test'],
  ['Оператор · Аружан', 'operator@demo.yago.test'],
  ['Оператор · Сауле', 'operator2@demo.yago.test'],
  ['Администратор · Тимур', 'admin@demo.yago.test'],
];
const defaultDemoPassword = 'YaGo-demo-2026!';
const serviceName = type => ({ taxi: 'Такси', food: 'Доставка еды', scooter: 'Электросамокаты' })[type] || 'Архивная услуга';
const nav = [['taxi', 'Такси', '↗'], ['food', 'Еда', '◧'], ['scooter', 'Самокаты', '⌁'], ['history', 'История', '◷'], ['profile', 'Профиль', '○']];
const blank = () => ({ address: '', lat: '', lng: '' });
const csrf = () => decodeURIComponent(document.cookie.split('; ').find(x => x.startsWith('yago_csrf='))?.split('=')[1] || '');

function validationMessage(detail) {
  if (!Array.isArray(detail)) return null;
  const fields = { full_name: 'Имя', email: 'Почта', password: 'Пароль' };
  return detail.map(issue => {
    const field = issue.loc?.at(-1);
    const label = fields[field];
    if (!label) return 'Проверьте введённые данные';
    if (issue.type === 'string_too_short') return `${label}: минимум ${issue.ctx?.min_length} символов`;
    if (issue.type === 'string_too_long') return `${label}: максимум ${issue.ctx?.max_length} символов`;
    if (issue.type === 'missing') return `${label}: заполните поле`;
    if (field === 'email') return 'Укажите корректную почту';
    return `${label}: проверьте значение`;
  }).join('. ') || 'Проверьте введённые данные';
}

async function api(path, options = {}) {
  const response = await fetch(path, { credentials: 'same-origin', ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.method && options.method !== 'GET' ? { 'X-CSRF-Token': csrf() } : {}), ...options.headers } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data.detail;
    const error = new Error(typeof detail === 'string' ? detail : validationMessage(detail) || detail?.message || 'Не удалось выполнить действие');
    error.detail = detail;
    error.status = response.status;
    throw error;
  }
  return data;
}

function Button({ children, variant = 'primary', ...props }) {
  return <button className={`button button-${variant}`} type="button" {...props}>{children}</button>;
}
function Field({ label, value, onChange, type = 'text', placeholder, autoComplete }) {
  return <label className="field"><span>{label}</span><input type={type} value={value} onChange={onChange} placeholder={placeholder} autoComplete={autoComplete} /></label>;
}
function Card({ title, children, className = '' }) {
  return <section className={`card ${className}`}><h2>{title}</h2>{children}</section>;
}

function OrderReview({ order, busy, submit }) {
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  if (order.review) return <div className="order-review"><strong>Ваша оценка · {order.review.rating}/5</strong>
    {order.review.comment && <p>{order.review.comment}</p>}</div>;
  if (!editing) return <Button variant="quiet" onClick={() => setEditing(true)}>Оставить отзыв</Button>;
  return <div className="order-review">
    <label className="field">Оценка<select value={rating} onChange={e => setRating(Number(e.target.value))}>
      {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
    <label className="field">Комментарий (по желанию)<input value={comment} maxLength={1000} onChange={e => setComment(e.target.value)} /></label>
    <Button disabled={busy} onClick={() => submit({ rating, comment })}>Отправить отзыв</Button>
  </div>;
}

function AddressField({ label, point, onChange }) {
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function search() {
    if (point.address.trim().length < 3) { setError('Введите минимум три символа'); return; }
    setBusy(true); setError('');
    try { setResults(await api(`/api/geocode?q=${encodeURIComponent(point.address)}`)); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <div className="address-field"><div className="address-input"><Field label={label} value={point.address} placeholder="Улица и дом в Астане" onChange={e => onChange({ address: e.target.value, lat: '', lng: '' })} /><Button variant="quiet" onClick={search} disabled={busy}>{busy ? 'Ищем…' : 'Найти'}</Button></div>
    {error && <small className="field-error" role="alert">{error}</small>}
    {results.length > 0 && <div className="address-results">{results.map((result, i) => <button key={i} type="button" onClick={() => { onChange(result); setResults([]); }}>{result.address}</button>)}</div>}
    {point.lat !== '' && <small className="hint">Точка выбрана · {Number(point.lat).toFixed(4)}, {Number(point.lng).toFixed(4)}</small>}
  </div>;
}

function Auth({ onSuccess, demoMode }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ email: '', password: '', full_name: '' });
  const [secondCode, setSecondCode] = useState('');
  const [challenge, setChallenge] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (challenge) { onSuccess(await api('/api/auth/verify-2fa', { method: 'POST', body: JSON.stringify({ code: secondCode }) })); }
      else {
        const result = await api(`/api/auth/${mode}`, { method: 'POST', body: JSON.stringify(mode === 'login' ? { email: form.email, password: form.password } : form) });
        if (result.requires2fa) setChallenge(true); else onSuccess(result);
      }
    }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <main className="auth-page"><div className="auth-brand"><span className="brand-mark">Я</span><h1>YaGo</h1><p>Ваш город в одном движении.</p></div>
    <form className="auth-card" onSubmit={submit}><p className="eyebrow">Астана · городской сервис</p><h1>{challenge ? 'Код подтверждения' : mode === 'login' ? 'С возвращением' : 'Поехали вместе'}</h1>
      <p className="muted">Такси, доставка еды и электросамокаты рядом с вами.</p>
      {challenge ? <Field label="Шестизначный код приложения" value={secondCode} onChange={e => setSecondCode(e.target.value)} autoComplete="one-time-code" /> : <>
      {mode === 'register' && <Field label="Ваше имя" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} autoComplete="name" />}
      {demoMode && mode === 'login' && <div className="demo-access"><label className="field"><span>Быстрый вход для демонстрации</span><select value="" onChange={event => {
        const account = demoAccounts.find(([, email]) => email === event.target.value);
        if (account) { setForm({ ...form, email: account[1], password: defaultDemoPassword }); setError(''); }
      }}><option value="">Выберите аккаунт и роль</option>{demoAccounts.map(([label, email]) => <option value={email} key={email}>{label}</option>)}</select></label>
        <small>Пароль по умолчанию: {defaultDemoPassword}. Если меняли DEMO_PASSWORD, введите свой.</small></div>}
      <Field label="Электронная почта" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} autoComplete="email" />
      <Field label="Пароль" type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
      {mode === 'register' && <small className="hint">Минимум 10 символов. Роль клиента назначается автоматически.</small>}</>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button button-primary full" disabled={busy} type="submit">{busy ? 'Подождите…' : challenge ? 'Подтвердить' : mode === 'login' ? 'Войти' : 'Зарегистрироваться'}</button>
      <button className="text-button" type="button" onClick={() => { if (challenge) setChallenge(false); else setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>{challenge ? 'Вернуться к входу' : mode === 'login' ? 'Нет аккаунта? Зарегистрироваться' : 'Уже есть аккаунт? Войти'}</button>
    </form></main>;
}

function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const initialRoute = useMemo(() => tabFromPath(window.location.pathname), []);
  const [notFound, setNotFound] = useState(!initialRoute.found);
  const [tab, setTab] = useState(initialRoute.tab || 'taxi');
  const navigateTo = useCallback((nextTab) => {
    setNotFound(false);
    setTab(nextTab);
    const nextPath = pathFromTab(nextTab);
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
  }, []);
  useEffect(() => {
    const onPopState = () => {
      const route = tabFromPath(window.location.pathname);
      setNotFound(!route.found);
      if (route.found) setTab(route.tab);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [config, setConfig] = useState(null);
  const [restaurants, setRestaurants] = useState([]);
  const [scooters, setScooters] = useState([]);
  const [zones, setZones] = useState([]);
  const [operatorZones, setOperatorZones] = useState([]);
  const [operatorTariffs, setOperatorTariffs] = useState([]);
  const [orders, setOrders] = useState([]);
  const [rentals, setRentals] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [tariffs, setTariffs] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [users, setUsers] = useState([]);
  const [audit, setAudit] = useState([]);
  const [loginEvents, setLoginEvents] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [heatmap, setHeatmap] = useState([]);
  const [period, setPeriod] = useState({ from: '', to: '' });
  const periodQuery = useRef('');
  const [adminSessionUser, setAdminSessionUser] = useState('');
  const [adminSessions, setAdminSessions] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [tracking, setTracking] = useState(false);
  const refreshToken = useRef(0);
  const pendingPositions = useRef(null);
  const [clock, setClock] = useState(Date.now());
  const [start, setStart] = useState(blank);
  const [end, setEnd] = useState(blank);
  const [parkingPoint, setParkingPoint] = useState(blank);
  const [parkingArea, setParkingArea] = useState(null);
  const parkingRequest = useRef(0);
  const [rentalGps, setRentalGps] = useState(false);
  const [rentalPositionMessage, setRentalPositionMessage] = useState('');
  const [mapTarget, setMapTarget] = useState('start');
  const mapPickVersion = useRef({ start: 0, end: 0 });
  const [restaurantId, setRestaurantId] = useState('');
  const [foodSearch, setFoodSearch] = useState('');
  const [foodCategory, setFoodCategory] = useState('');
  const [editingMenuId, setEditingMenuId] = useState('');
  const [cart, setCart] = useState({});
  const [quote, setQuote] = useState(null);
  const [selectedScooter, setSelectedScooter] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [profile, setProfile] = useState({ fullName: '', phone: '' });
  const [twoFactorSecret, setTwoFactorSecret] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [menuForm, setMenuForm] = useState({ name: '', description: '', category: 'Основное', price: '' });
  const [menuEditForm, setMenuEditForm] = useState({ name: '', description: '', category: '', price: '', available: true });
  const [restaurantForm, setRestaurantForm] = useState({ name: '', cuisine: '', address: blank() });
  const [scooterForm, setScooterForm] = useState({ code: '', qrCode: '', lat: '51.129', lng: '71.43', battery: '100' });
  const orderKey = useRef(crypto.randomUUID());
  const staff = user?.roles.some(role => ['operator', 'admin'].includes(role));
  const performer = user?.roles.some(role => ['driver', 'courier', 'performer'].includes(role));
  const admin = user?.roles.includes('admin');
  const restaurant = restaurants.find(item => item.id === restaurantId);
  const visibleRestaurants = restaurants.filter(item => `${item.name} ${item.cuisine}`.toLocaleLowerCase('ru-RU').includes(foodSearch.toLocaleLowerCase('ru-RU')));
  const categories = [...new Set(restaurant?.menu.map(item => item.category) || [])];
  const visibleMenu = restaurant?.menu.filter(item => !foodCategory || item.category === foodCategory) || [];
  const vehicle = scooters.find(item => item.id === selectedScooter);
  const lines = useMemo(() => restaurant?.menu.filter(item => cart[item.id]).map(item => ({ menuItemId: item.id, quantity: cart[item.id] })) || [], [restaurant, cart]);
  const activeReservation = reservations[0];
  const activeRental = rentals.find(item => item.status === 'active');
  const activeOrders = orders.filter(item => !['completed', 'cancelled'].includes(item.status));
  const canTrack = Boolean(performer && !staff);
  const demoTracking = config?.demoMode === true;

  useEffect(() => {
    if (!rentalGps || !activeRental?.id || !navigator.geolocation) return;
    let alive = true, pending = false, lastSent = 0;
    const watch = navigator.geolocation.watchPosition(async position => {
      if (pending || Date.now() - lastSent < 5000) return;
      if (position.coords.accuracy > 30) { setRentalPositionMessage('Ожидаем более точную GPS-позицию'); return; }
      pending = true; lastSent = Date.now();
      const point = { lat: position.coords.latitude, lng: position.coords.longitude };
      try {
        const result = await api(`/api/rentals/${activeRental.id}/position`, { method: 'POST', body: JSON.stringify(point) });
        if (alive) {
          const speed = position.coords.speed == null ? null : Math.max(0, position.coords.speed * 3.6);
          setRentalPositionMessage(`GPS: лимит ${result.maxSpeedKmh} км/ч${speed == null ? '' : ` · скорость ${Math.round(speed)} км/ч`}${speed > result.maxSpeedKmh ? ' · Снизьте скорость' : ''}`);
          setRentals(previous => previous.map(rental => rental.id === activeRental.id ? { ...rental, position: point } : rental));
        }
      } catch (err) { if (alive) setRentalPositionMessage(err.message); }
      finally { pending = false; }
    }, () => { if (alive) setRentalPositionMessage('GPS недоступен. Разрешите геопозицию и повторите'); },
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 });
    return () => { alive = false; navigator.geolocation.clearWatch(watch); };
  }, [rentalGps, activeRental?.id]);

  const refresh = useCallback(async identity => {
    if (!identity) return;
    const token = ++refreshToken.current;
    const positions = new Map();
    pendingPositions.current = positions;
    setLoading(true);
    try {
      const elevated = identity.roles.some(role => ['operator', 'admin'].includes(role));
      const zoneJob = api('/api/zones').then(value => { if (token === refreshToken.current) setZones(value); return value; });
      const jobs = [api('/api/restaurants'), api('/api/scooters'), zoneJob, api('/api/orders'), api('/api/rentals'), api('/api/reservations'), api('/api/tariffs'), api('/api/auth/sessions')];
      if (elevated) jobs.push(api('/api/operator/scooters'), api('/api/operator/zones'), api('/api/operator/tariffs'));
      if (identity.roles.includes('admin')) jobs.push(api('/api/admin/users'), api('/api/admin/audit'), api(`/api/admin/analytics${periodQuery.current}`), api('/api/admin/heatmap'), api('/api/admin/login-events'));
      const data = await Promise.all(jobs);
      if (token !== refreshToken.current) return;
      setRestaurants(data[0]); setScooters(elevated ? data[8] : data[1]); setZones(data[2]);
      setOrders(data[3].map(order => positions.has(order.performerId) && !['completed', 'cancelled'].includes(order.status)
        ? { ...order, performerPosition: positions.get(order.performerId) } : order));
      setRentals(data[4]); setReservations(data[5]); setTariffs(data[6]); setSessions(data[7]);
      if (elevated) { setOperatorZones(data[9]); setOperatorTariffs(data[10]); }
      if (identity.roles.includes('admin')) { setUsers(data[11]); setAudit(data[12]); setAnalytics(data[13]); setHeatmap(data[14]); setLoginEvents(data[15]); }
      setError('');
    } catch (err) { if (token === refreshToken.current) { if (err.status === 401) setUser(null); else setError(err.message); } }
    finally {
      if (token === refreshToken.current) { pendingPositions.current = null; setLoading(false); }
    }
  }, []);
  useEffect(() => {
    let alive = true;
    Promise.all([api('/api/config'), api('/api/auth/session').catch(() => ({ authenticated: false, user: null }))]).then(([settings, session]) => {
      if (!alive) return;
      const identity = session?.authenticated ? session.user : null;
      setConfig(settings); setUser(identity);
      if (identity) { setProfile({ fullName: identity.full_name, phone: identity.phone || '' }); refresh(identity); }
    }).catch(err => { if (alive) setError(err.message); }).finally(() => { if (alive) setBooting(false); });
    return () => { alive = false; };
  }, [refresh]);
  useEffect(() => {
    if (!user) return undefined;
    let socket; let timer; let stopped = false; let delay = 1000;
    function connect() {
      const url = new URL('/ws', location.href); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(url);
      socket.onopen = () => { setConnected(true); delay = 1000; refresh(user); };
      socket.onmessage = event => {
        let message;
        try { message = JSON.parse(event.data); } catch { refresh(user); return; }
        if (message.event === 'driverMoved') {
          const { id, lat, lng } = message.data;
          const position = { lat, lng };
          pendingPositions.current?.set(id, position);
          setOrders(previous => previous.map(order => order.performerId === id && !['completed', 'cancelled'].includes(order.status)
            ? { ...order, performerPosition: position } : order));
        } else refresh(user);
      };
      socket.onclose = event => {
        setConnected(false);
        if (event.code === 4401) { setUser(null); return; }
        if (!stopped) { timer = setTimeout(connect, delay); delay = Math.min(delay * 2, 15000); }
      };
      socket.onerror = () => socket.close();
    }
    connect();
    return () => { stopped = true; clearTimeout(timer); socket?.close(); };
  }, [user, refresh]);
  useEffect(() => {
    if (!tracking || !canTrack) return undefined;
    if (!navigator.geolocation) { setError('Геолокация недоступна в этом браузере'); setTracking(false); return undefined; }
    let lastSent = 0;
    const watch = navigator.geolocation.watchPosition(position => {
      if (Date.now() - lastSent < 5000) return;
      lastSent = Date.now();
      const point = { lat: position.coords.latitude, lng: position.coords.longitude };
      api('/api/performers/me/position', { method: 'POST', body: JSON.stringify(point) }).catch(err => {
        if ([401, 403, 404].includes(err.status)) setTracking(false);
        setError(err.message);
      });
    }, error => {
      if (error.code === 1) { setTracking(false); setError('Разрешите доступ к геопозиции для отслеживания'); }
      else if (demoTracking) {
        setTracking(false);
        setError('Браузер не получил геопозицию. В кабинете можно выбрать учебную позицию');
      } else setError('Не удалось получить геопозицию. Отслеживание продолжится при восстановлении сигнала');
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
    return () => navigator.geolocation.clearWatch(watch);
  }, [tracking, canTrack, demoTracking, user?.id]);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);
  async function act(fn, success) {
    setBusy(true); setError(''); setNotice('');
    try { const result = await fn(); if (success) setNotice(success); await refresh(user); return result; }
    catch (err) { setError(err.message); if (err.detail?.total) { setQuote(err.detail); orderKey.current = crypto.randomUUID(); } return null; }
    finally { setBusy(false); }
  }
  const quoteBody = () => tab === 'taxi' ? { type: 'taxi', start, end } : { type: 'food', end, restaurantId, items: lines };
  async function getQuote() {
    if (end.lat === '' || (tab === 'taxi' && start.lat === '')) { setError('Выберите точки из результатов поиска или на карте'); return; }
    await act(async () => { setQuote(await api('/api/quotes', { method: 'POST', body: JSON.stringify(quoteBody()) })); orderKey.current = crypto.randomUUID(); }, 'Стоимость рассчитана');
  }
  async function createOrder() {
    const result = await act(() => api('/api/orders', { method: 'POST', headers: { 'Idempotency-Key': orderKey.current }, body: JSON.stringify({ ...quoteBody(), quotedTotal: quote.total, tariffId: quote.tariffId }) }), 'Заказ оформлен');
    if (result) { setQuote(null); setCart({}); orderKey.current = crypto.randomUUID(); navigateTo('history'); }
  }
  async function pickMap(latlng) {
    const target = tab === 'taxi' ? mapTarget : 'end';
    const point = { address: `Точка на карте (${latlng.lat.toFixed(5)}, ${latlng.lng.toFixed(5)})`, lat: latlng.lat, lng: latlng.lng };
    if (tab === 'scooter') {
      setParkingPoint(point); setParkingArea(null);
      const requestId = ++parkingRequest.current;
      try {
        const result = await api(`/api/scooter-area?lat=${point.lat}&lng=${point.lng}${activeRental ? `&rental_id=${activeRental.id}` : ''}`);
        if (requestId === parkingRequest.current) setParkingArea(result);
      } catch (err) { if (requestId === parkingRequest.current) setParkingArea({ canPark: false, rideAllowed: false, message: err.message }); }
      return;
    }
    const version = ++mapPickVersion.current[target];
    if (target === 'start') setStart(point); else setEnd(point);
    if (tab === 'taxi' && target === 'start' && end.lat === '') setMapTarget('end');
    setQuote(null);
    try {
      const named = await api(`/api/reverse-geocode?lat=${latlng.lat}&lng=${latlng.lng}`);
      if (mapPickVersion.current[target] === version) {
        if (target === 'start') setStart(named); else setEnd(named);
      }
    } catch { /* Coordinates remain usable. */ }
  }
  function adjustCart(id, delta) { setQuote(null); setCart(previous => ({ ...previous, [id]: Math.min(99, Math.max(0, (previous[id] || 0) + delta)) })); }
  async function reorderFood(order) {
    setError(''); setNotice(''); setBusy(true);
    try {
      const catalog = await api('/api/restaurants');
      const draft = repeatCart(order, catalog);
      if (Object.values(cart).some(Boolean) && !window.confirm('Заменить текущую корзину блюдами из истории?')) return;
      setRestaurants(catalog); setRestaurantId(order.restaurantId); setFoodSearch(''); setFoodCategory('');
      setCart(draft.cart); mapPickVersion.current.end++; setEnd(order.end); setQuote(null); navigateTo('food');
      orderKey.current = crypto.randomUUID();
      setNotice(['Блюда добавлены по текущим ценам. Проверьте адрес доставки.', draft.warning].filter(Boolean).join(' '));
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  function selectRestaurant(id) {
    if (restaurantId === id) return;
    if (restaurantId !== id && Object.values(cart).some(Boolean) && !window.confirm('Заменить корзину блюдами другого заведения?')) return;
    setRestaurantId(id); setFoodCategory(''); setCart({}); setQuote(null);
  }
  async function status(order, next) { await act(() => api(`/api/orders/${order.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) }), 'Статус обновлён'); }
  async function sendPosition(performerId) {
    await act(async () => {
      if (!navigator.geolocation) throw new Error('Геолокация недоступна в этом браузере');
      const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve,
        () => reject(new Error('Разрешите доступ к геопозиции и повторите действие')),
        { enableHighAccuracy: true, timeout: 10000 }));
      return api(`/api/trace/${performerId}`, { method: 'POST', body: JSON.stringify({ lat: position.coords.latitude, lng: position.coords.longitude }) });
    }, 'Положение передано клиенту');
  }

  async function sendDemoPosition(lat, lng) {
    setTracking(false);
    await act(() => api('/api/performers/me/position', {
      method: 'POST', body: JSON.stringify({ lat, lng }),
    }), 'Учебная позиция сохранена');
  }
  if (booting) return <div className="splash">YaGo · загружаем город…</div>;
  if (notFound) return <NotFoundPage onHome={() => navigateTo('taxi')} />;
  if (!user) return <Auth demoMode={config?.demoMode} onSuccess={identity => { setTracking(false); setUser(identity); setProfile({ fullName: identity.full_name, phone: identity.phone || '' }); refresh(identity); }} />;
  return <div className="shell">
    <header className="header"><div className="brand"><span className="brand-mark">Я</span><span>YaGo</span><small>Астана</small></div><nav className="nav" aria-label="Основная навигация">{nav.map(([id, label, glyph]) => <button key={id} type="button" className={tab === id ? 'nav-item active' : 'nav-item'} onClick={() => { navigateTo(id); setError(''); setQuote(null); }}><span aria-hidden="true">{glyph}</span>{label}</button>)}{(staff || performer) && <button type="button" className={tab === 'office' ? 'nav-item active' : 'nav-item'} onClick={() => navigateTo('office')}>◫ Кабинет</button>}</nav><div className="header-user"><span>{user.full_name}</span><i className={connected ? 'connection on' : 'connection'} title={connected ? 'Связь установлена' : 'Переподключение'} /></div></header>
    {error && <div className="notice error global-notice" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Закрыть">×</button></div>}
    {notice && <div className="notice success global-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Закрыть">×</button></div>}
    {!connected && <div className="offline-banner">Связь с обновлениями потеряна. <button type="button" onClick={() => refresh(user)}>Обновить данные</button></div>}
    {['taxi', 'food', 'scooter'].includes(tab) && <main className="workspace"><aside className="service-panel"><p className="eyebrow">Ваш маршрут по городу</p><h1>{tab === 'taxi' ? 'Такси' : tab === 'food' ? 'Доставка еды' : 'Электросамокаты'}</h1><p className="muted intro">{tab === 'taxi' ? 'Укажите точки поездки — покажем маршрут и стоимость.' : tab === 'food' ? 'Выберите заведение, блюда и адрес доставки.' : 'Выберите самокат на карте и забронируйте на 10 минут.'}</p>
      {tab === 'taxi' && <Card title="Маршрут"><div className="map-target"><span>Клик по карте:</span><Button variant={mapTarget === 'start' ? 'secondary' : 'quiet'} onClick={() => setMapTarget('start')}>Откуда</Button><Button variant={mapTarget === 'end' ? 'secondary' : 'quiet'} onClick={() => setMapTarget('end')}>Куда</Button></div><AddressField label="Откуда" point={start} onChange={value => { mapPickVersion.current.start++; setStart(value); setQuote(null); }} /><AddressField label="Куда" point={end} onChange={value => { mapPickVersion.current.end++; setEnd(value); setQuote(null); }} /><Button onClick={getQuote} disabled={busy}>Рассчитать поездку</Button></Card>}
      {tab === 'food' && <>
        {lines.length > 0 && <Card title="Корзина">
          <p>{restaurant.name}</p>
          {lines.map(({ menuItemId, quantity }) => {
            const item = restaurant.menu.find(entry => entry.id === menuItemId);
            return <div className="menu-row" key={item.id}><div><strong>{item.name}</strong>
              <small>{money(item.price)} × {quantity}</small><span>{money(item.price * quantity)}</span></div>
              <div className="quantity">
                <button type="button" aria-label={`Убрать из корзины: ${item.name}`} disabled={busy} onClick={() => adjustCart(item.id, -1)}>−</button>
                <b>{quantity}</b>
                <button type="button" aria-label={`Добавить в корзину: ${item.name}`} disabled={busy || !item.is_available || quantity >= 99} onClick={() => adjustCart(item.id, 1)}>+</button>
              </div></div>;
          })}
          <div className="quote-total"><span>Без доставки</span><strong>{money(restaurant.menu.reduce((sum, item) => sum + item.price * (cart[item.id] || 0), 0))}</strong></div>
          <AddressField label="Адрес доставки" point={end} onChange={value => { mapPickVersion.current.end++; setEnd(value); setQuote(null); }} />
          <Button onClick={getQuote} disabled={busy}>Рассчитать доставку</Button>
        </Card>}
        <Card title="Заведения"><Field label="Поиск заведения или кухни" value={foodSearch} onChange={e => setFoodSearch(e.target.value)} placeholder="Название или кухня" />{visibleRestaurants.length ? visibleRestaurants.map(place => <button className={restaurantId === place.id ? 'restaurant-option selected' : 'restaurant-option'} key={place.id} type="button" onClick={() => selectRestaurant(place.id)}><strong>{place.name}</strong><span>{place.cuisine} · {place.address}</span></button>) : <p className="empty">По вашему запросу заведений нет.</p>}</Card>
        {restaurant && <Card title={`Меню · ${restaurant.name}`}><label className="field"><span>Категория блюд</span><select value={foodCategory} onChange={e => setFoodCategory(e.target.value)}><option value="">Все категории</option>{categories.map(category => <option value={category} key={category}>{category}</option>)}</select></label><div className="menu-list">{visibleMenu.length ? visibleMenu.map(item => <div className="menu-row" key={item.id}><div><strong>{item.name}</strong><small>{item.category}{!item.is_available && ' · сейчас нет в наличии'}</small><span>{money(item.price)}</span></div><div className="quantity"><button type="button" onClick={() => adjustCart(item.id, -1)} aria-label={`Убрать ${item.name}`} disabled={busy || !cart[item.id]}>−</button><b>{cart[item.id] || 0}</b><button type="button" onClick={() => adjustCart(item.id, 1)} aria-label={`Добавить ${item.name}`} disabled={busy || !item.is_available || cart[item.id] >= 99}>+</button></div></div>) : <p className="empty">В этой категории блюд пока нет.</p>}</div></Card>}
      </>}
      {quote && ['taxi', 'food'].includes(tab) && <Card title="Ваш заказ" className="quote-card"><div className="quote-total"><span>К оплате</span><strong>{money(quote.total)}</strong></div>{quote.surgeMultiplier && <p className="muted">Коэффициент спроса ×{Number(quote.surgeMultiplier)}</p>}{Number(quote.discount) > 0 && <p className="muted">Студенческая скидка: −{money(quote.discount)}</p>}{quote.distanceMeters != null && <p className="muted">{(quote.distanceMeters / 1000).toFixed(1)} км · около {Math.ceil(quote.durationSeconds / 60)} мин</p>}{quote.delivery != null && <p className="muted">Блюда {money(quote.subtotal)} · доставка {money(quote.delivery)}</p>}<p className="hint">Оплата учебная; итог проверяет сервер.</p><Button onClick={createOrder} disabled={busy}>{busy ? 'Оформляем…' : 'Подтвердить заказ'}</Button></Card>}
      {tab === 'scooter' && <Card title="Где можно кататься">
        <p>Максимальная скорость самоката — 25 км/ч. В жёлтых зонах снизьте скорость до 10 км/ч. Красные зоны и выезд за границу города запрещены.</p>
        <div className="scooter-legend"><span className="legend-city">До 25 км/ч</span><span className="legend-slow">До 10 км/ч</span><span className="legend-blocked">Ездить нельзя</span><span className="legend-parking">Парковка · 10 м</span></div>
        <p className="hint">{loading && !zones.length ? 'Загружаем парковки…' : `${zones.filter(zone => zone.kind === 'parking').length} парковок в приложении.`} Нажмите синюю точку, чтобы приблизить парковку.</p>
        {parkingPoint.lat !== '' && <div className={`area-check ${parkingArea?.rideAllowed ? parkingArea.maxSpeedKmh === 10 ? 'slow' : 'allowed' : 'restricted'}`} role="status">
          {parkingArea && <strong className={`speed-limit ${parkingArea.zoneColor}`}>{parkingArea.rideAllowed ? `Максимум ${parkingArea.maxSpeedKmh} км/ч` : 'Проезд запрещён'}</strong>}
          {parkingArea?.segmentMaxSpeedKmh === 10 && parkingArea.maxSpeedKmh === 25 && <p>На участке от самоката есть зона до 10 км/ч.</p>}
          {parkingArea ? parkingArea.message : 'Проверяем выбранную точку…'}
          {parkingArea?.nearestParking && <><p>Ближайшая: {parkingArea.nearestParking.name} · {Math.round(parkingArea.nearestParking.distanceMeters)} м</p>
          <Button variant="quiet" onClick={() => pickMap({ lat: parkingArea.nearestParking.lat, lng: parkingArea.nearestParking.lng })}>Выбрать ближайшую парковку</Button></>}
        </div>}
      </Card>}
      {tab === 'scooter' && <>{!activeRental && !activeReservation && <Card title="Доступные рядом"><p className="muted">Выберите метку на карте или самокат из списка.</p>{scooters.filter(x => x.status === 'available').map(x => <button type="button" className={selectedScooter === x.id ? 'vehicle selected' : 'vehicle'} key={x.id} onClick={() => setSelectedScooter(x.id)}><strong>{x.code}</strong><span>Заряд {x.battery}%</span></button>)}{!scooters.some(x => x.status === 'available') && <p className="empty">Свободных самокатов нет.</p>}{vehicle?.status === 'available' && <Button disabled={busy} onClick={async () => { const result = await act(() => api('/api/scooters/reserve', { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ scooterId: vehicle.id }) }), 'Самокат забронирован'); if (result) setSelectedScooter(''); }}>Забронировать {vehicle.code}</Button>}</Card>}
        {activeReservation && <Card title={`Бронь · ${activeReservation.code}`}><p>До {date(activeReservation.expiresAt)}</p>{activeReservation.tariff && <p>Тариф брони: {money(activeReservation.tariff.baseFare)} + {money(activeReservation.tariff.pricePerMinute)} / мин</p>}<p className="hint">Учебный код привязан к этой брони.</p>{config?.demoMode && <Button variant="quiet" onClick={() => act(async () => { const result = await api(`/api/reservations/${activeReservation.id}/demo-qr`); setQrCode(result.qrCode); }, 'Демо-код получен')}>Показать демо-код</Button>}<Field label="Код с самоката" value={qrCode} onChange={e => setQrCode(e.target.value)} /><Button disabled={busy || !qrCode} onClick={() => act(() => api(`/api/reservations/${activeReservation.id}/start`, { method: 'POST', body: JSON.stringify({ qrCode }) }), 'Аренда началась')}>Начать аренду</Button></Card>}
        {activeRental && <Card title={`Аренда · ${activeRental.scooterCode}`}><p>Началась {date(activeRental.startedAt)}</p><p>Прошло {Math.max(1, Math.ceil((clock - new Date(activeRental.startedAt).getTime()) / 60000))} мин</p><p className="muted">Оценка: {money(Number(activeRental.tariff?.baseFare || 0) + Math.max(1, Math.ceil((clock - new Date(activeRental.startedAt).getTime()) / 60000)) * Number(activeRental.tariff?.pricePerMinute || 0))}</p><p className="hint">Завершение — в пределах 10 м от синей метки парковки. В парках, на мостах, на воде и за границей города кататься нельзя.</p>
          <Button variant="quiet" onClick={() => { setRentalGps(!rentalGps); setRentalPositionMessage(rentalGps ? 'GPS выключен' : 'Ожидаем GPS-позицию'); }}>{rentalGps ? 'Выключить GPS' : 'Передавать GPS-позицию'}</Button>
          {rentalPositionMessage && <p className="hint" role="status">{rentalPositionMessage}</p>}
          {config?.demoMode && parkingPoint.lat !== '' && <Button variant="quiet" disabled={busy || !parkingArea?.rideAllowed} onClick={async () => {
            const result = await act(() => api(`/api/rentals/${activeRental.id}/position`, { method: 'POST', body: JSON.stringify({ lat: parkingPoint.lat, lng: parkingPoint.lng }) }), 'Учебная позиция самоката обновлена');
            if (result) { setParkingArea(result); setRentalPositionMessage(`Учебное перемещение принято · лимит ${result.maxSpeedKmh} км/ч`); }
          }}>Переместить сюда в деморежиме</Button>}{parkingPoint.lat !== '' && <p className="hint">Парковка: {parkingPoint.address}</p>}<Button disabled={busy || !parkingArea?.canPark} onClick={async () => { const result = await act(() => api(`/api/rentals/${activeRental.id}/finish`, { method: 'POST', body: JSON.stringify({ lat: parkingPoint.lat, lng: parkingPoint.lng }) }), 'Аренда завершена, учебная оплата проведена'); if (result) { setRentalGps(false); setParkingArea(null); } }}>Завершить аренду</Button></Card>}
        <Card title="Тариф"><p>{tariffs.find(x => x.service === 'scooter')?.name || 'Нет действующего тарифа'}</p><p className="muted">От {money(tariffs.find(x => x.service === 'scooter')?.baseFare)} + {money(tariffs.find(x => x.service === 'scooter')?.pricePerMinute)} / мин</p></Card></>}
      {activeOrders.length > 0 && <Card title="Активный заказ">{activeOrders.map(order => <div className="compact-order" key={order.id}><strong>{serviceName(order.type)}</strong><span>{names[order.status]}</span><small>{order.end.address}</small><b>{money(order.total)}</b></div>)}</Card>}
    </aside><section className="map-stage" aria-label="Карта Астаны"><div className="map-heading"><div><p className="eyebrow">Астана</p><h2>Город на ладони</h2></div><p className="map-hint" aria-live="polite">{tab === 'taxi' ? `Нажмите на карту, чтобы выбрать ${mapTarget === 'start' ? 'точку отправления' : 'точку назначения'}` : tab === 'food' ? 'Нажмите на карту, чтобы выбрать адрес доставки' : 'Нажмите на карту, чтобы выбрать место парковки'}</p></div><Suspense fallback={<div className="panel-loading map">Загружаем карту…</div>}><CityMap tab={tab} activeOrders={activeOrders} quote={quote} zones={zones} activeRental={activeRental} activeReservation={activeReservation} scooters={scooters} start={start} end={end} parkingPoint={parkingPoint} restaurants={restaurants} onPick={pickMap} onSelectScooter={setSelectedScooter} onSelectRestaurant={selectRestaurant} /></Suspense><div className="map-footer">Адреса: Nominatim · автомобильный маршрут: OSRM · карта: OpenStreetMap</div></section></main>}
    {tab === 'history' && <main className="page"><div className="page-title"><div><p className="eyebrow">Ваши операции</p><h1>История</h1></div><Button variant="quiet" onClick={() => refresh(user)}>{loading ? 'Обновляем…' : 'Обновить'}</Button></div><div className="history-grid"><Card title="Заказы">{orders.length ? orders.map(order => <div className="history-item" key={order.id}><div><strong>{serviceName(order.type)}</strong><small>{date(order.createdAt)}</small><p>{order.start.address} → {order.end.address}</p>{order.items.map((item, i) => <small key={i}>{item.name} × {item.quantity} · {money(item.unitPrice)}</small>)}</div><div><span className="badge">{names[order.status]}</span><b>{money(order.total)}</b>{Number(order.surgeMultiplier) > 1 && <small>Коэффициент спроса ×{Number(order.surgeMultiplier)}</small>}{Number(order.discount) > 0 && <small>Скидка {money(order.discount)}</small>}{order.status === 'pending' && ['taxi', 'food'].includes(order.type) && <Button variant="quiet" onClick={() => status(order, 'cancelled')}>Отменить</Button>}{order.customerId === user.id && order.type === 'food' && <Button variant="secondary" disabled={busy} onClick={() => reorderFood(order)}>Повторить заказ</Button>}{order.customerId === user.id && order.status === 'completed' && ['taxi', 'food'].includes(order.type) && <OrderReview order={order} busy={busy} submit={body => act(() => api(`/api/orders/${order.id}/review`, { method: 'POST', body: JSON.stringify(body) }), 'Спасибо за отзыв')} />}</div></div>) : <p className="empty">Заказов пока нет. Выберите услугу, чтобы начать.</p>}</Card><Card title="Аренды самокатов">{rentals.length ? rentals.map(rental => <div className="history-item" key={rental.id}><div><strong>{rental.scooterCode}</strong><small>{date(rental.startedAt)}</small></div><div><span className="badge">{names[rental.status]}</span><b>{rental.total ? money(rental.total) : 'В пути'}</b></div></div>) : <p className="empty">Аренд пока нет.</p>}</Card></div></main>}
    {tab === 'profile' && <main className="page narrow"><p className="eyebrow">Личный кабинет</p><h1>Профиль</h1><Card title="Ваши данные"><Field label="Имя" value={profile.fullName} onChange={e => setProfile({ ...profile, fullName: e.target.value })} /><Field label="Телефон" value={profile.phone} onChange={e => setProfile({ ...profile, phone: e.target.value })} /><p className="muted">{user.email}</p><Button disabled={busy} onClick={async () => { const result = await act(() => api('/api/profile', { method: 'PATCH', body: JSON.stringify(profile) }), 'Профиль сохранён'); if (result) setUser({ ...user, full_name: profile.fullName, phone: profile.phone }); }}>Сохранить</Button></Card>
      <Card title="Двухфакторная защита"><p className="muted">{user.two_factor_enabled ? 'Включена. При входе нужен код приложения.' : 'Можно подключить приложение с одноразовыми кодами.'}</p>{!user.two_factor_enabled && !twoFactorSecret && <Button variant="quiet" onClick={() => act(async () => { const result = await api('/api/auth/2fa/setup', { method: 'POST' }); setTwoFactorSecret(result.secret); })}>Настроить</Button>}{twoFactorSecret && <p className="hint">Добавьте в приложение-аутентификатор секрет: <strong>{twoFactorSecret}</strong></p>}{(twoFactorSecret || user.two_factor_enabled) && <><Field label="Код приложения" value={twoFactorCode} onChange={e => setTwoFactorCode(e.target.value)} /><Button onClick={async () => { const result = await act(() => api(user.two_factor_enabled ? '/api/auth/2fa/disable' : '/api/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ code: twoFactorCode }) }), 'Настройка защиты сохранена'); if (result) { setUser({ ...user, two_factor_enabled: !user.two_factor_enabled }); setTwoFactorSecret(''); setTwoFactorCode(''); } }}>{user.two_factor_enabled ? 'Отключить' : 'Включить'}</Button></>}</Card>
      <Card title="Студенческий статус"><p className="muted">{user.student_verified ? 'Подтверждён · скидка 10% на такси и доставку' : 'Статус не подтверждён'}</p>{config?.demoMode && !user.student_verified && <><p className="hint">Учебная проверка без внешнего провайдера. Демо-код: YAGO-STUDENT</p><Field label="Учебный код" value={studentCode} onChange={e => setStudentCode(e.target.value)} /><Button onClick={async () => { const result = await act(() => api('/api/auth/student/verify', { method: 'POST', body: JSON.stringify({ code: studentCode }) }), 'Статус подтверждён'); if (result) setUser({ ...user, student_verified: true }); }}>Подтвердить</Button></>}</Card>
      <Card title="Активные сессии">{sessions.map(session => <div className="session-row" key={session.id}><span>{date(session.created_at)} {session.current && '· текущая'}</span><Button variant="quiet" onClick={async () => { if (session.current) { try { setBusy(true); await api(`/api/auth/sessions/${session.id}`, { method: 'DELETE' }); setUser(null); setNotice('Сессия завершена'); } catch (err) { setError(err.message); } finally { setBusy(false); } } else { await act(() => api(`/api/auth/sessions/${session.id}`, { method: 'DELETE' }), 'Сессия завершена'); } }}>Завершить</Button></div>)}</Card><Button variant="secondary" disabled={busy} onClick={async () => { setBusy(true); setError(''); setNotice(''); try { await api('/api/auth/logout', { method: 'POST' }); setUser(null); setNotice('Вы вышли из аккаунта'); } catch (err) { setError(err.message); } finally { setBusy(false); } }}>Выйти</Button></main>}
    {tab === 'office' && (staff || performer) && <Suspense fallback={<main className="page"><div className="panel-loading">Загружаем кабинет…</div></main>}><OfficePanel admin={admin} staff={staff} performer={performer} canTrack={canTrack} tracking={tracking} setTracking={setTracking} demoTracking={demoTracking} busy={busy} user={user} orders={orders} restaurants={restaurants} restaurant={restaurant} restaurantId={restaurantId} setRestaurantId={setRestaurantId} scooters={scooters} operatorZones={operatorZones} operatorTariffs={operatorTariffs} restaurantForm={restaurantForm} setRestaurantForm={setRestaurantForm} scooterForm={scooterForm} setScooterForm={setScooterForm} menuForm={menuForm} setMenuForm={setMenuForm} editingMenuId={editingMenuId} setEditingMenuId={setEditingMenuId} menuEditForm={menuEditForm} setMenuEditForm={setMenuEditForm} period={period} setPeriod={setPeriod} periodQuery={periodQuery} analytics={analytics} setAnalytics={setAnalytics} heatmap={heatmap} users={users} adminSessionUser={adminSessionUser} setAdminSessionUser={setAdminSessionUser} adminSessions={adminSessions} setAdminSessions={setAdminSessions} loginEvents={loginEvents} audit={audit} setError={setError} act={act} api={api} status={status} sendPosition={sendPosition} sendDemoPosition={sendDemoPosition} money={money} date={date} names={names} loginNames={loginNames} serviceName={serviceName} Button={Button} Card={Card} Field={Field} AddressField={AddressField} /></Suspense>}
  </div>;
}
export default App;
