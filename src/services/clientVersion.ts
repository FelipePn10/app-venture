import { getVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';

let clientVersionPromise: Promise<string> | null = null;

export function getClientVersion(): Promise<string> {
  if (!clientVersionPromise) {
    // Fora do Tauri (navegador, tablet da fábrica) vai a versão do bundle: 'dev'
    // não é semver e o servidor com min_client respondia 426 em tudo, até no login.
    clientVersionPromise = isTauri() ? getVersion() : Promise.resolve(import.meta.env.DEV ? 'dev' : __APP_VERSION__);
  }
  return clientVersionPromise;
}
