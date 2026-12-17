import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const DeviceLocation = createContext(null);
const locationOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 };

export function LocationProvider({ children }) {
  const [location, setLocation] = useState({ status: 'idle', position: null });
  const watch = useRef(null);

  const stopWatching = useCallback(() => {
    const current = watch.current;
    watch.current = null;
    if (current?.id !== undefined) navigator.geolocation.clearWatch(current.id);
  }, []);

  const startWatching = useCallback(() => {
    if (watch.current) return;
    if (!navigator.geolocation) {
      setLocation({ status: 'unavailable', position: null });
      return;
    }

    const current = {};
    watch.current = current;
    setLocation({ status: 'locating', position: null });
    current.id = navigator.geolocation.watchPosition(({ coords }) => {
      if (watch.current !== current) return;
      const { latitude, longitude, accuracy } = coords;
      setLocation({ status: 'ready', position: { latitude, longitude, accuracy } });
    }, ({ code }) => {
      if (watch.current !== current) return;
      if (code === 1) stopWatching();
      setLocation({ status: code === 1 ? 'denied' : 'unavailable', position: null });
    }, locationOptions);
  }, [stopWatching]);

  const requestLocation = useCallback(() => {
    stopWatching();
    startWatching();
  }, [startWatching, stopWatching]);

  useEffect(() => {
    let active = true;
    let permission;

    function updatePermission() {
      if (permission.state === 'granted') startWatching();
      else {
        stopWatching();
        setLocation({ status: permission.state === 'denied' ? 'denied' : 'idle', position: null });
      }
    }

    // Browsers without a geolocation permission query can still start the watch from a button.
    navigator.permissions?.query({ name: 'geolocation' }).then((result) => {
      if (!active) return;
      permission = result;
      permission.addEventListener('change', updatePermission);
      if (permission.state !== 'prompt' || !watch.current) updatePermission();
    }).catch(() => {});

    return () => {
      active = false;
      permission?.removeEventListener('change', updatePermission);
      stopWatching();
    };
  }, [startWatching, stopWatching]);

  return <DeviceLocation.Provider value={{ ...location, requestLocation }}>{children}</DeviceLocation.Provider>;
}

export function useDeviceLocation() {
  return useContext(DeviceLocation);
}
