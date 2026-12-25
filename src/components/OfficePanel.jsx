import { lazy, Suspense, useState } from 'react';

const AdminHeatmap = lazy(() => import('./AdminHeatmap.jsx'));

const zoneKinds = {
  service: 'Зона обслуживания · до 25 км/ч',
  slow: 'Медленная зона · до 10 км/ч',
  parking: 'Парковка',
  no_parking: 'Парковка запрещена',
  no_ride: 'Катание запрещено',
};
const emptyZone = () => ({ name: '', kind: 'no_parking', south: '51.12', west: '71.42', north: '51.14', east: '71.45', active: true });
const emptyTariff = () => ({ service: 'taxi', name: '', baseFare: '', pricePerKm: '0', pricePerMinute: '0' });

function ZoneManager({ zones, act, busy, api, Button, Card, Field }) {
  const [selected, setSelected] = useState('');
  const [form, setForm] = useState(emptyZone);

  function choose(zone) {
    const ring = zone.geometry.type === 'MultiPolygon' ? zone.geometry.coordinates[0][0] : zone.geometry.coordinates[0];
    const lng = ring.map(point => point[0]);
    const lat = ring.map(point => point[1]);
    setSelected(zone.id);
    setForm({
      name: zone.name,
      kind: zone.kind,
      south: String(Math.min(...lat)),
      west: String(Math.min(...lng)),
      north: String(Math.max(...lat)),
      east: String(Math.max(...lng)),
      active: zone.active,
    });
  }

  async function save() {
    const body = {
      ...form,
      south: Number(form.south),
      west: Number(form.west),
      north: Number(form.north),
      east: Number(form.east),
    };
    const result = await act(
      () => api(selected ? `/api/operator/zones/${selected}` : '/api/operator/zones', {
        method: selected ? 'PATCH' : 'POST',
        body: JSON.stringify(body),
      }),
      'Зона сохранена'
    );
    if (result) {
      setSelected('');
      setForm(emptyZone());
    }
  }

  return (
    <Card title="Геозоны аренды">
      {zones.map(zone => (
        <div className="session-row" key={zone.id}>
          <span>{zone.name} · {zoneKinds[zone.kind]} · {zone.active ? 'активна' : 'архив'}</span>
          {zone.managed ? <small>Городская карта · обновляется импортом</small> : (
            <div className="office-actions">
              <Button variant="quiet" onClick={() => choose(zone)}>Изменить</Button>
              <Button variant="quiet" onClick={() => act(() => api(`/api/operator/zones/${zone.id}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ active: !zone.active }),
              }), 'Зона обновлена')}>{zone.active ? 'Архивировать' : 'Включить'}</Button>
              {!zone.active && (
                <Button variant="quiet" onClick={() => {
                  if (window.confirm(`Удалить зону «${zone.name}»?`)) {
                    act(() => api(`/api/operator/zones/${zone.id}`, { method: 'DELETE' }), 'Зона удалена');
                  }
                }}>Удалить</Button>
              )}
            </div>
          )}
        </div>
      ))}
      <h3>{selected ? 'Изменить зону' : 'Новая зона'}</h3>
      <label className="field"><span>Тип зоны</span>
        <select value={form.kind} onChange={event => setForm({ ...form, kind: event.target.value })}>
          {Object.entries(zoneKinds).map(([kind, label]) => (
            <option key={kind} value={kind} disabled={kind === 'parking' && zones.some(zone => zone.managed && zone.kind === 'parking')}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {['name', 'south', 'west', 'north', 'east'].map(field => (
        <Field
          key={field}
          label={{ name: 'Название', south: 'Южная граница', west: 'Западная граница', north: 'Северная граница', east: 'Восточная граница' }[field]}
          value={form[field]}
          onChange={event => setForm({ ...form, [field]: event.target.value })}
        />
      ))}
      {selected && (
        <label className="field"><span>Состояние</span>
          <select value={String(form.active)} onChange={event => setForm({ ...form, active: event.target.value === 'true' })}>
            <option value="true">Активна</option>
            <option value="false">Архив</option>
          </select>
        </label>
      )}
      <p className="hint">Завершение разрешено на парковке внутри зоны обслуживания. Запретная зона имеет приоритет.</p>
      <Button disabled={busy} onClick={save}>{selected ? 'Сохранить зону' : 'Создать зону'}</Button>
      {selected && <Button variant="quiet" onClick={() => { setSelected(''); setForm(emptyZone()); }}>Отмена</Button>}
    </Card>
  );
}

function TariffManager({ tariffs, act, busy, api, serviceName, date, Button, Card, Field }) {
  const [selected, setSelected] = useState('');
  const [form, setForm] = useState(emptyTariff);

  async function save() {
    const result = await act(
      () => api(selected ? `/api/operator/tariffs/${selected}` : '/api/operator/tariffs', {
        method: selected ? 'PATCH' : 'POST',
        body: JSON.stringify(form),
      }),
      'Версия тарифа сохранена'
    );
    if (result) {
      setSelected('');
      setForm(emptyTariff());
    }
  }

  return (
    <Card title="Версии тарифов">
      {tariffs.map(tariff => (
        <div className="session-row" key={tariff.id}>
          <span>{tariff.name}
            <small>{serviceName(tariff.service)} · {date(tariff.validFrom)} · {tariff.used ? 'использована' : 'не использована'}</small>
          </span>
          {!tariff.used && (
            <div className="office-actions">
              <Button variant="quiet" onClick={() => {
                setSelected(tariff.id);
                setForm({
                  service: tariff.service,
                  name: tariff.name,
                  baseFare: tariff.baseFare,
                  pricePerKm: tariff.pricePerKm,
                  pricePerMinute: tariff.pricePerMinute,
                });
              }}>Изменить</Button>
              <Button variant="quiet" onClick={() => {
                if (window.confirm(`Удалить версию «${tariff.name}»?`)) {
                  act(() => api(`/api/operator/tariffs/${tariff.id}`, { method: 'DELETE' }), 'Версия тарифа удалена');
                }
              }}>Удалить</Button>
            </div>
          )}
        </div>
      ))}
      <h3>{selected ? 'Изменить неиспользованную версию' : 'Новая версия тарифа'}</h3>
      <label className="field"><span>Услуга</span>
        <select value={form.service} onChange={event => setForm({ ...form, service: event.target.value })}>
          <option value="taxi">Такси</option>
          <option value="food">Еда</option>
          <option value="scooter">Самокаты</option>
        </select>
      </label>
      {['name', 'baseFare', 'pricePerKm', 'pricePerMinute'].map(field => (
        <Field
          key={field}
          label={{ name: 'Название', baseFare: 'Посадка / разблокировка', pricePerKm: 'За километр', pricePerMinute: 'За минуту' }[field]}
          value={form[field]}
          onChange={event => setForm({ ...form, [field]: event.target.value })}
        />
      ))}
      <Button disabled={busy} onClick={save}>{selected ? 'Сохранить версию' : 'Создать версию'}</Button>
      {selected && <Button variant="quiet" onClick={() => { setSelected(''); setForm(emptyTariff()); }}>Отмена</Button>}
    </Card>
  );
}

export default function OfficePanel({
  admin,
  staff,
  performer,
  canTrack,
  tracking,
  setTracking,
  demoTracking,
  busy,
  user,
  orders,
  restaurants,
  restaurant,
  restaurantId,
  setRestaurantId,
  scooters,
  operatorZones,
  operatorTariffs,
  restaurantForm,
  setRestaurantForm,
  scooterForm,
  setScooterForm,
  menuForm,
  setMenuForm,
  editingMenuId,
  setEditingMenuId,
  menuEditForm,
  setMenuEditForm,
  period,
  setPeriod,
  periodQuery,
  analytics,
  setAnalytics,
  heatmap,
  users,
  adminSessionUser,
  setAdminSessionUser,
  adminSessions,
  setAdminSessions,
  loginEvents,
  audit,
  setError,
  act,
  api,
  status,
  sendPosition,
  sendDemoPosition,
  money,
  date,
  names,
  loginNames,
  serviceName,
  Button,
  Card,
  Field,
  AddressField,
}) {
  return (
    <main className="page">
      <p className="eyebrow">Рабочее пространство</p>
      <h1>{admin ? 'Администрирование' : staff ? 'Кабинет оператора' : 'Мои назначения'}</h1>
      <div className="office-grid">
        {canTrack && (
          <Card title="Моя позиция">
            <Button variant={tracking ? 'secondary' : 'primary'} onClick={() => { setError(''); setTracking(!tracking); }}>
              {tracking ? 'Остановить геотрекинг' : 'Включить геотрекинг'}
            </Button>
            {demoTracking && (
              <>
                <p className="hint">Для демонстрации можно передать заранее заданную позицию.</p>
                <div className="office-actions">
                  <Button variant="quiet" disabled={busy || tracking} onClick={() => sendDemoPosition(51.129, 71.430)}>
                    Передать позицию в центре
                  </Button>
                  <Button variant="quiet" disabled={busy || tracking} onClick={() => sendDemoPosition(51.300, 71.600)}>
                    Передать дальнюю позицию
                  </Button>
                </div>
              </>
            )}
          </Card>
        )}
        <Card title={performer && !staff ? 'Назначенные заказы' : 'Заказы и назначения'}>
          {orders.length ? orders.map(order => {
            const next = !['taxi', 'food'].includes(order.type) ? undefined : staff
              ? (order.type === 'taxi' ? { pending: 'assigned' } : { pending: 'preparing', preparing: 'assigned' })[order.status]
              : (order.type === 'taxi'
                ? { assigned: 'accepted', accepted: 'arriving', arriving: 'in_progress', in_progress: 'completed' }
                : { assigned: 'accepted', accepted: 'picked_up', picked_up: 'completed' })[order.status];
            return (
              <div className="office-order" key={order.id}>
                <div>
                  <strong>{serviceName(order.type)}</strong>
                  <small>{order.customer} · {names[order.status]}</small>
                  <p>{order.start.address} → {order.end.address}</p>
                </div>
                <div className="office-actions">
                  {next && <Button disabled={busy} onClick={() => status(order, next)}>Следующий статус</Button>}
                  {performer && !staff && order.performerId && !['completed', 'cancelled'].includes(order.status) && (
                    <Button variant="quiet" onClick={() => sendPosition(order.performerId)}>Передать мою позицию</Button>
                  )}
                </div>
              </div>
            );
          }) : <p className="empty">Назначений пока нет.</p>}
        </Card>
        {staff && (
          <>
            <Card title="Новое заведение">
              <Field label="Название" value={restaurantForm.name} onChange={e => setRestaurantForm({ ...restaurantForm, name: e.target.value })} />
              <Field label="Кухня" value={restaurantForm.cuisine} onChange={e => setRestaurantForm({ ...restaurantForm, cuisine: e.target.value })} />
              <AddressField label="Адрес заведения" point={restaurantForm.address} onChange={value => setRestaurantForm({ ...restaurantForm, address: value })} />
              <Button disabled={busy || restaurantForm.address.lat === ''} onClick={() => act(() => api('/api/operator/restaurants', { method: 'POST', body: JSON.stringify(restaurantForm) }), 'Заведение добавлено')}>
                Добавить заведение
              </Button>
              {restaurants.map(x => (
                <div className="session-row" key={x.id}>
                  <span>{x.name}<small>{x.ownerName === user.full_name ? 'Ваше демо-заведение' : x.ownerName ? `Ответственный: ${x.ownerName}` : 'Ответственный не указан'}</small></span>
                  <Button variant="quiet" onClick={() => act(() => api(`/api/operator/restaurants/${x.id}/status`, { method: 'PATCH', body: JSON.stringify({ active: false }) }), 'Заведение архивировано')}>
                    В архив
                  </Button>
                </div>
              ))}
            </Card>
            <Card title="Парк самокатов">
              {scooters.map(x => (
                <div className="session-row" key={x.id}>
                  <span>{x.code} · {x.battery}% · {x.status}</span>
                  {!['reserved', 'in_use'].includes(x.status) && (
                    <select
                      aria-label={`Состояние ${x.code}`}
                      value={x.status}
                      onChange={e => act(() => api(`/api/operator/scooters/${x.id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value, battery: x.battery }) }), 'Состояние обновлено')}
                    >
                      <option value="available">Доступен</option>
                      <option value="maintenance">Обслуживание</option>
                      <option value="blocked">Заблокирован</option>
                    </select>
                  )}
                </div>
              ))}
              {['code', 'qrCode', 'lat', 'lng', 'battery'].map(field => (
                <Field
                  key={field}
                  label={{ code: 'Номер', qrCode: 'QR-код', lat: 'Широта', lng: 'Долгота', battery: 'Заряд, %' }[field]}
                  value={scooterForm[field]}
                  onChange={e => setScooterForm({ ...scooterForm, [field]: e.target.value })}
                />
              ))}
              <Button disabled={busy} onClick={() => act(() => api('/api/operator/scooters', { method: 'POST', body: JSON.stringify(scooterForm) }), 'Самокат добавлен')}>
                Добавить самокат
              </Button>
            </Card>
            <ZoneManager zones={operatorZones} act={act} busy={busy} api={api} Button={Button} Card={Card} Field={Field} />
            <Card title="Добавить блюдо">
              <select aria-label="Заведение" value={restaurantId} onChange={e => setRestaurantId(e.target.value)}>
                <option value="">Выберите заведение</option>
                {restaurants.map(x => <option value={x.id} key={x.id}>{x.name}</option>)}
              </select>
              {['name', 'category', 'price', 'description'].map(field => (
                <Field
                  key={field}
                  label={{ name: 'Название', category: 'Категория', price: 'Цена, ₸', description: 'Описание' }[field]}
                  value={menuForm[field]}
                  onChange={e => setMenuForm({ ...menuForm, [field]: e.target.value })}
                />
              ))}
              <Button disabled={!restaurantId || busy} onClick={() => act(() => api(`/api/operator/restaurants/${restaurantId}/menu`, { method: 'POST', body: JSON.stringify(menuForm) }), 'Блюдо добавлено')}>
                Добавить
              </Button>
            </Card>
            <Card title="Редактировать меню">
              <p className="muted">Выберите заведение в карточке добавления блюда.</p>
              {restaurant?.menu.map(item => (
                <div className="session-row" key={item.id}>
                  <span>{item.name}<small>{item.category} · {money(item.price)} · {item.is_available ? 'в наличии' : 'нет в наличии'}</small></span>
                  <Button variant="quiet" onClick={() => {
                    setEditingMenuId(item.id);
                    setMenuEditForm({
                      name: item.name,
                      description: item.description || '',
                      category: item.category,
                      price: item.price,
                      available: item.is_available,
                    });
                  }}>Изменить</Button>
                </div>
              ))}
              {!restaurant && <p className="empty">Заведение не выбрано.</p>}
              {editingMenuId && (
                <>
                  <h3>Параметры блюда</h3>
                  {['name', 'category', 'price', 'description'].map(field => (
                    <Field
                      key={field}
                      label={{ name: 'Название', category: 'Категория', price: 'Цена, ₸', description: 'Описание' }[field]}
                      value={menuEditForm[field]}
                      onChange={e => setMenuEditForm({ ...menuEditForm, [field]: e.target.value })}
                    />
                  ))}
                  <label className="field"><span>Наличие</span>
                    <select value={String(menuEditForm.available)} onChange={e => setMenuEditForm({ ...menuEditForm, available: e.target.value === 'true' })}>
                      <option value="true">В наличии</option>
                      <option value="false">Нет в наличии</option>
                    </select>
                  </label>
                  <Button disabled={busy} onClick={async () => {
                    const result = await act(() => api(`/api/operator/menu/${editingMenuId}`, { method: 'PATCH', body: JSON.stringify(menuEditForm) }), 'Блюдо обновлено');
                    if (result) setEditingMenuId('');
                  }}>Сохранить блюдо</Button>
                </>
              )}
            </Card>
            <TariffManager tariffs={operatorTariffs} act={act} busy={busy} api={api} serviceName={serviceName} date={date} Button={Button} Card={Card} Field={Field} />
          </>
        )}
        {admin && (
          <>
            <Card title="Показатели">
              <div className="period">
                <Field label="С" type="date" value={period.from} onChange={e => setPeriod({ ...period, from: e.target.value })} />
                <Field label="По" type="date" value={period.to} onChange={e => setPeriod({ ...period, to: e.target.value })} />
                <Button variant="quiet" onClick={async () => {
                  try {
                    const params = new URLSearchParams();
                    if (period.from) params.set('from_at', new Date(`${period.from}T00:00:00+05:00`).toISOString());
                    if (period.to) params.set('to_at', new Date(new Date(`${period.to}T00:00:00+05:00`).getTime() + 86400000).toISOString());
                    periodQuery.current = params.size ? `?${params}` : '';
                    setAnalytics(await api(`/api/admin/analytics${periodQuery.current}`));
                    setError('');
                  } catch (err) {
                    setError(err.message);
                  }
                }}>Применить</Button>
              </div>
              <div className="metrics">
                <div><span>Заказы</span><strong>{analytics?.orders ?? '—'}</strong></div>
                <div><span>Отмены</span><strong>{analytics?.cancellations ?? '—'}</strong></div>
                <div><span>Учебная выручка</span><strong>{money(analytics?.revenue)}</strong></div>
                <div><span>Среднее ожидание</span><strong>{analytics?.average_wait_minutes ?? '—'} мин</strong></div>
              </div>
              <p className="hint">Ожидание: от создания до принятия. Выручка: сумма успешных учебных оплат.</p>
            </Card>
            <Card title="География заказов">
              {heatmap.length ? (
                <Suspense fallback={<div className="panel-loading">Загружаем карту…</div>}>
                  <AdminHeatmap heatmap={heatmap} />
                </Suspense>
              ) : <p className="empty">Заказов с координатами пока нет.</p>}
            </Card>
            <Card title="Пользователи и роли">
              {users.map(person => (
                <div className="session-row" key={person.id}>
                  <span>{person.name}<small>{person.email} · {person.roles.join(', ')}</small></span>
                  <div className="role-actions">
                    <select
                      aria-label={`Изменить роль ${person.name}`}
                      defaultValue=""
                      onChange={e => {
                        const [role, enabled] = e.target.value.split(':');
                        if (role) act(() => api(`/api/admin/users/${person.id}/role`, { method: 'PATCH', body: JSON.stringify({ role, enabled: enabled === 'add' }) }), 'Роль обновлена');
                        e.target.value = '';
                      }}
                    >
                      <option value="">Роль…</option>
                      <option value="performer:add">Добавить исполнителя</option>
                      <option value="operator:add">Добавить оператора</option>
                      <option value="admin:add">Добавить администратора</option>
                      <option value="performer:remove">Убрать исполнителя</option>
                      <option value="operator:remove">Убрать оператора</option>
                      <option value="admin:remove">Убрать администратора</option>
                    </select>
                    <Button variant="quiet" onClick={async () => {
                      setAdminSessionUser(person.id);
                      await act(async () => setAdminSessions(await api(`/api/admin/users/${person.id}/sessions`)));
                    }}>Сессии</Button>
                  </div>
                </div>
              ))}
              {adminSessionUser && (
                <div>
                  <h2>Активные сессии</h2>
                  {adminSessions.length ? adminSessions.map(session => (
                    <div className="session-row" key={session.id}>
                      <span>{date(session.createdAt)}</span>
                      <Button variant="quiet" onClick={async () => {
                        const result = await act(() => api(`/api/admin/sessions/${session.id}`, { method: 'DELETE' }), 'Сессия завершена');
                        if (result) setAdminSessions(adminSessions.filter(x => x.id !== session.id));
                      }}>Завершить</Button>
                    </div>
                  )) : <p className="empty">Активных сессий нет.</p>}
                </div>
              )}
            </Card>
            <Card title="Журнал входов">
              {loginEvents.map((event, i) => (
                <div className="session-row" key={i}>
                  <span>{loginNames[event.action] || event.action}<small>{event.actor_email || (event.email_hash ? 'Хеш адреса: ' + event.email_hash.slice(0, 12) : 'Адрес не указан')}</small></span>
                  <small>{date(event.created_at)}</small>
                </div>
              ))}
            </Card>
            <Card title="Аудит">
              {audit.map((event, i) => (
                <div className="session-row" key={i}>
                  <span>{event.action}{event.actor_email && <small>{event.actor_email}</small>}</span>
                  <small>{date(event.created_at)}</small>
                </div>
              ))}
            </Card>
          </>
        )}
      </div>
    </main>
  );
}
