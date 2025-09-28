export interface LocationPayload {
    lat: number;
    lng: number;
    speed?: number;
    timestamp: string;
}

export interface StoredLocation extends LocationPayload {
    driverId: string;
    sessionToken: string;
}
