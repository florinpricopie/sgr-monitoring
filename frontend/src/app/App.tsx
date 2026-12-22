import { useLocale } from '../shared/i18n';
import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useParams, useSearchParams } from 'react-router';
import { AdminPage, DeviceDetailPage, devicePath } from '../features/admin';
import { useDevices } from '../features/devices';
import { AppShell } from './AppShell';

const MapPage = lazy(async () => ({ default: (await import('../features/map')).MapPage }));

function DeviceList({ admin = false }: { admin?: boolean }) {
  const { t } = useLocale();
  const { state, retry } = useDevices();
  if (admin) return <AdminPage state={state} onRetry={retry} />;
  return (
    <Suspense fallback={<p role="status">{t('map.loading')}</p>}>
      <MapPage state={state} onRetry={retry} />
    </Suspense>
  );
}

function AdminRoute() {
  const [params] = useSearchParams();
  const id = params.get('device');
  return id ? <Navigate replace to={devicePath(id)} /> : <DeviceList admin />;
}

function DetailRoute() {
  const { id } = useParams();
  return id ? <DeviceDetailPage key={id} deviceId={id} /> : <Navigate replace to="/admin" />;
}

export function App() {
  const { t } = useLocale();
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DeviceList />} />
        <Route path="admin" element={<AdminRoute />} />
        <Route path="admin/devices/:id" element={<DetailRoute />} />
        <Route path="*" element={<p>{t('app.missing')}</p>} />
      </Route>
    </Routes>
  );
}
