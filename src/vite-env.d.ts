interface ImportMetaEnv {
    readonly VITE_SERVER_URL: string;
    readonly VITE_DRIVER_ID: string;
    readonly VITE_SESSION_TOKEN: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
