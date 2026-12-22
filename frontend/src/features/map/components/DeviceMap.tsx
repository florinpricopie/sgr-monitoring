import { useLocale } from '../../../shared/i18n';
import { icon, latLngBounds } from 'leaflet';
import type { LatLngTuple, Marker as LeafletMarker } from 'leaflet';
import markerRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png';
import markerUrl from 'leaflet/dist/images/marker-icon.png';
import shadowUrl from 'leaflet/dist/images/marker-shadow.png';
import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap, ZoomControl } from 'react-leaflet';
import { DeviceStatus } from '../../devices';
import type { Device } from '../../devices';
import { DeviceReadingSummary } from './DeviceReadingSummary';
import styles from '../styles/MapPage.module.css';

const clujCenter: LatLngTuple = [46.7712, 23.6236];
const cityZoom = 13;

const deviceIcon = icon({
  iconUrl: markerUrl,
  iconRetinaUrl: markerRetinaUrl,
  shadowUrl,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function FitDevices({ devices }: { devices: Device[] }) {
  const map = useMap();
  const fitted = useRef(false);

  useEffect(() => {
    if (fitted.current || devices.length === 0) return;

    const bounds = latLngBounds(devices.map(({ latitude, longitude }) => [latitude, longitude]));
    map.fitBounds(bounds, { maxZoom: cityZoom, padding: [48, 48], animate: false });
    fitted.current = true;
  }, [devices, map]);

  return null;
}

const PopupDevice = createContext<{ device: Device; isReadingStale: boolean } | null>(null);

function DevicePopupContent() {
  const popup = useContext(PopupDevice);
  if (!popup) return null;
  const { device, isReadingStale } = popup;

  return (
    <div className={styles.popup}>
      <strong>{device.locationName}</strong>
      <span className={styles.deviceId}>{device.id}</span>
      <div className={styles.popupMode}>
        <DeviceStatus device={device} />
      </div>
      <DeviceReadingSummary reading={device.latestReading} isStale={isReadingStale} />
    </div>
  );
}

// Updating the context keeps the popup content current without triggering Leaflet's auto-pan.
const popupContent = <DevicePopupContent />;

function DeviceMarker({ device, isReadingStale, selected, onSelect, onDeselect }: {
  device: Device;
  isReadingStale: boolean;
  selected: boolean;
  onSelect: (id: string) => void;
  onDeselect: (id: string) => void;
}) {
  const marker = useRef<LeafletMarker>(null);
  const { latitude, longitude } = device;
  const position = useMemo<LatLngTuple>(() => [latitude, longitude], [latitude, longitude]);
  const popup = useMemo(() => ({ device, isReadingStale }), [device, isReadingStale]);

  useEffect(() => {
    if (selected) {
      marker.current?.openPopup();
    } else {
      marker.current?.closePopup();
    }
  }, [selected]);

  return (
    <PopupDevice value={popup}>
      <Marker
        ref={marker}
        position={position}
        icon={deviceIcon}
        alt={device.locationName}
        title={device.locationName}
        eventHandlers={{
          keydown: ({ originalEvent }) => {
            if (originalEvent.key !== ' ') return;

            originalEvent.preventDefault();
            marker.current?.openPopup();
          },
          popupopen: () => onSelect(device.id),
          popupclose: () => onDeselect(device.id),
        }}
      >
        <Popup minWidth={184} maxWidth={224}>{popupContent}</Popup>
      </Marker>
    </PopupDevice>
  );
}

export function DeviceMap({ devices, staleReadingIds, selectedId, onSelect, onDeselect }: {
  devices: Device[];
  staleReadingIds: ReadonlySet<string>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDeselect: (id: string) => void;
}) {
  const { t, language } = useLocale();
  return (
    <MapContainer
      className={styles.map}
      center={clujCenter}
      zoom={cityZoom}
      scrollWheelZoom={false}
      zoomControl={false}
    >
      <TileLayer
        attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />
      <ZoomControl key={language} zoomInTitle={t('map.zoomIn')} zoomOutTitle={t('map.zoomOut')} />
      <FitDevices devices={devices} />
      {devices.map((device) => (
        <DeviceMarker
          key={device.id}
          device={device}
          isReadingStale={staleReadingIds.has(device.id)}
          selected={device.id === selectedId}
          onSelect={onSelect}
          onDeselect={onDeselect}
        />
      ))}
    </MapContainer>
  );
}
