import { useEffect, useState } from 'react';

type LocationPayload = {
    lat: number;
    lng: number;
    speed?: number;
    timestamp: string;
    driver: string;
    trip: string;
    phone?: string;
};

type StoredLocation = LocationPayload & {};

type StoredLocationWithID = StoredLocation & { id?: number };

const SERVER = import.meta.env.VITE_SERVER_URL || ''; // Can be empty for offline testing
const TOKEN = import.meta.env.VITE_SESSION_TOKEN || 'test-token';

// Get driverId, tripId, phone from query string
const searchParams = new URLSearchParams(window.location.search);
const DRIVER_ID = searchParams.get('driver') || 'unknown-driver';
const TRIP_ID = searchParams.get('trip') || 'unknown-trip';
const PHONE = searchParams.get('phone') || localStorage.getItem('driverPhone') || undefined;

export default function App() {
    const [status, setStatus] = useState('idle');
    const [lastSent, setLastSent] = useState('n/a');
    const [coords, setCoords] = useState<string>('—');
    const [timestamp, setTimestamp] = useState<string>('—');
    const [db, setDb] = useState<IDBDatabase | null>(null);
    let watchId: number | null = null;

    // IndexedDB setup
    useEffect(() => {
        const request = indexedDB.open('trackingDB', 1);

        request.onupgradeneeded = e => {
            const database = (e.target as IDBOpenDBRequest).result;
            if (!database.objectStoreNames.contains('locations')) {
                database.createObjectStore('locations', { keyPath: 'id', autoIncrement: true });
            }
        };

        request.onsuccess = e => {
            const database = (e.target as IDBOpenDBRequest).result;
            setDb(database);
            console.log('IndexedDB ready');
        };

        request.onerror = e =>
            console.error('IndexedDB error', (e.target as IDBOpenDBRequest)?.error);
    }, []);

    // Save offline location
    const saveOffline = (loc: LocationPayload) => {
        if (!db) return;
        const tx = db.transaction('locations', 'readwrite');
        const store = tx.objectStore('locations');
        store.add(loc as StoredLocation);
        console.log('Saved offline:', loc);
    };

    // Retry sending offline locations
    const retryOfflineLocations = async () => {
        if (!db) return;
        const tx = db.transaction('locations', 'readwrite');
        const store = tx.objectStore('locations');

        const allReq = store.getAll();
        allReq.onsuccess = async () => {
            const items = allReq.result as StoredLocationWithID[];
            for (const loc of items) {
                try {
                    if (!SERVER) continue;
                    const res = await fetch(`${SERVER}/drivers/${loc.driver}/trips/${loc.trip}/location`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${TOKEN}`,
                        },
                        body: JSON.stringify(loc),
                    });
                    if (!res.ok) throw new Error('Server error ' + res.status);
                    if (loc.id != null) store.delete(loc.id);
                    setLastSent(new Date().toLocaleString());
                } catch (err) {
                    console.warn('Retry failed:', err);
                }
            }
        };
    };

    // Send location
    const sendLocation = async (loc: LocationPayload) => {
        try {
            if (!SERVER) throw new Error('No server configured');
            const res = await fetch(`${SERVER}/drivers/${loc.driver}/trips/${loc.trip}/location`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${TOKEN}`,
                },
                body: JSON.stringify(loc),
            });
            if (!res.ok) throw new Error('Server error ' + res.status);
            setLastSent(new Date().toLocaleString());
            setStatus('sent');
        } catch (err) {
            console.warn('Offline, saving', err);
            setStatus('offline — queued');
            saveOffline(loc);
        }
    };

    // Start continuous tracking
    const startTracking = () => {
        if (!('geolocation' in navigator)) {
            alert('Geolocation not supported');
            return;
        }

        setStatus('tracking');

        watchId = navigator.geolocation.watchPosition(
            pos => {
                const payload: LocationPayload = {
                    lat: pos.coords.latitude,
                    lng: pos.coords.longitude,
                    speed: pos.coords.speed || 0,
                    timestamp: new Date().toISOString(),
                    driver: DRIVER_ID,
                    trip: TRIP_ID,
                    phone: PHONE,
                };
                setCoords(`${payload.lat.toFixed(6)}, ${payload.lng.toFixed(6)}`);
                setTimestamp(payload.timestamp);
                sendLocation(payload);
            },
            err => {
                console.error('GPS error:', err);
                setStatus('gps-error');
            },
            { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }
        );
    };

    const stopTracking = () => {
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        watchId = null;
        setStatus('stopped');
    };

    // Start tracking automatically when DB is ready
    useEffect(() => {
        if (!db) return;

        if (!navigator.geolocation) {
            alert('Geolocation not supported');
            return;
        }

        navigator.geolocation.getCurrentPosition(
            pos => {
                console.log('Initial position:', pos.coords.latitude, pos.coords.longitude);
                startTracking();
            },
            err => {
                console.error('Error getting initial position:', err);
                setStatus('gps-error');
            },
            { enableHighAccuracy: true }
        );
    }, [db]);

    // Retry offline locations when back online
    useEffect(() => {
        const handler = () => retryOfflineLocations();
        window.addEventListener('online', handler);
        return () => window.removeEventListener('online', handler);
    }, [db]);

    // Styles
    const containerStyle: React.CSSProperties = {
        maxWidth: 400,
        margin: '40px auto',
        padding: 20,
        fontFamily: 'system-ui, sans-serif',
        borderRadius: 12,
        backgroundColor: '#f9f9f9',
        boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
        textAlign: 'center',
    };

    const headingStyle: React.CSSProperties = { color: '#333', marginBottom: 20 };
    const infoStyle: React.CSSProperties = { marginBottom: 12, fontSize: 16 };
    const buttonStyle: React.CSSProperties = {
        padding: '10px 20px',
        margin: 5,
        borderRadius: 8,
        border: 'none',
        cursor: 'pointer',
        fontSize: 16,
    };
    const stopButtonStyle: React.CSSProperties = { ...buttonStyle, backgroundColor: '#f44336', color: 'white' };

    return (
        <div style={containerStyle}>
            <h1 style={headingStyle}>Driver Tracker System</h1>
            <p style={infoStyle}><strong>Driver ID:</strong> {DRIVER_ID}</p>
            <p style={infoStyle}><strong>Trip ID:</strong> {TRIP_ID}</p>
            <p style={infoStyle}><strong>Phone:</strong> {PHONE || '—'}</p>
            <p style={infoStyle}><strong>Status:</strong> {status}</p>
            <p style={infoStyle}><strong>Last sent:</strong> {lastSent}</p>
            <p style={infoStyle}><strong>Coords:</strong> {coords}</p>
            <p style={infoStyle}><strong>Timestamp:</strong> {timestamp}</p>
            <div>
                <button onClick={stopTracking} style={stopButtonStyle}>Stop Tracking</button>
            </div>
        </div>
    );
}
