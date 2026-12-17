import { useEffect, useRef, useState } from 'react';
import { CircleMarker, MapContainer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { city } from '../shared/civic.js';
import { useApi } from './api.js';
import 'leaflet/dist/leaflet.css';

function LocalPin({ point, onPick }) {
  const map = useMap();
  useMapEvents({ click: (event) => {
    const { lat, lng } = event.latlng.wrap();
    onPick?.([lat, lng]);
  } });
  useEffect(() => {
    if (point && !map.getBounds().pad(-0.15).contains(point)) map.panTo(point);
  }, [map, point]);
  return point && <CircleMarker center={point} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#087257', fillOpacity: 1 }} />;
}

function LocalMap({ point, onPick }) {
  const showLandmarks = !point || (Math.abs(point[0] - city.center[0]) < 0.25 && Math.abs(point[1] - city.center[1]) < 0.25);
  return <div className="map-wrap">
    <MapContainer center={point || city.center} zoom={12} minZoom={2} maxZoom={18} scrollWheelZoom={false}
      className="civic-map local-map" attributionControl={false} aria-label="Offline report location map">
      {showLandmarks && Object.values(city.landmarks).map(({ name, coordinates }) => <CircleMarker key={name} center={coordinates} radius={3}
        interactive={false} pathOptions={{ color: '#557870', fillOpacity: 0.7, weight: 1 }}>
        <Tooltip permanent direction="top" className="landmark">{name}</Tooltip>
      </CircleMarker>)}
      <LocalPin point={point} onPick={onPick} />
    </MapContainer>
    <span className="map-caption">{showLandmarks ? city.name + ' · offline landmark map' : 'Offline map · pinned coordinates'}</span>
  </div>;
}

let mapsLoader;
function loadGoogleMaps(key) {
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google.maps);
  if (!mapsLoader) {
    mapsLoader = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      function finish(error) {
        clearTimeout(timeout);
        delete window.fixMyCityMapsReady;
        if (error) { script.remove(); reject(error); } else resolve(window.google.maps);
      }
      const timeout = setTimeout(() => finish(new Error('Maps request timed out.')), 8000);
      window.fixMyCityMapsReady = () => finish();
      script.onerror = () => finish(new Error('Google Maps could not load.'));
      script.async = true;
      script.src = 'https://maps.googleapis.com/maps/api/js?' + new URLSearchParams({
        key, v: 'weekly', loading: 'async', callback: 'fixMyCityMapsReady',
      });
      document.head.append(script);
    }).catch((error) => { mapsLoader = undefined; throw error; });
  }
  return mapsLoader;
}

function GoogleMap({ keyValue, mapId, point, onPick, onError }) {
  const mapElement = useRef(null);
  const context = useRef({ point, onPick, onError });
  context.current = { point, onPick, onError };
  const [instance, setInstance] = useState(null);
  const selectable = Boolean(onPick);

  useEffect(() => {
    let active = true;
    let listener;
    let marker;
    async function initialize() {
      const maps = await loadGoogleMaps(keyValue);
      const [{ Map }, { AdvancedMarkerElement }] = await Promise.all([maps.importLibrary('maps'), maps.importLibrary('marker')]);
      if (!active) return;
      const center = context.current.point || city.center;
      const map = new Map(mapElement.current, {
        center: { lat: center[0], lng: center[1] }, zoom: context.current.point ? 15 : 12, mapId,
        mapTypeControl: false, streetViewControl: false,
      });
      marker = new AdvancedMarkerElement();
      if (selectable) listener = map.addListener('click', (event) => {
        if (event.latLng) context.current.onPick?.([event.latLng.lat(), event.latLng.lng()]);
      });
      setInstance({ map, marker });
    }
    initialize().catch(() => { if (active) context.current.onError(); });
    return () => { active = false; listener?.remove(); if (marker) marker.map = null; };
  }, [keyValue, mapId, selectable]);

  useEffect(() => {
    if (!instance) return;
    instance.marker.map = point ? instance.map : null;
    if (point) {
      const position = { lat: point[0], lng: point[1] };
      instance.marker.position = position;
      if (!instance.map.getBounds()?.contains(position)) instance.map.panTo(position);
    }
  }, [instance, point]);
  return <div className="civic-map" ref={mapElement} aria-label="Google Maps complaint location" />;
}

export default function LocationMap({ point, onPick }) {
  const { data } = useApi('/config');
  const [fallback, setFallback] = useState(false);
  return data?.maps && !fallback
    ? <GoogleMap keyValue={data.maps.key} mapId={data.maps.mapId} point={point} onPick={onPick} onError={() => setFallback(true)} />
    : <LocalMap point={point} onPick={onPick} />;
}
