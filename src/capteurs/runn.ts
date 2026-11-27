import { decoderTreadmillData } from './ftms';
import { decoderRscMesure } from './rsc';
import type { Ecouteur, MesureBrute, SourceTapis } from './types';

const FTMS = 0x1826;
const TREADMILL_DATA = 0x2acd;
const RSC = 0x1814;
const RSC_MESURE = 0x2a53;

export function bluetoothDisponible(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export class RunnSource implements SourceTapis {
  readonly nom = 'Runn';
  private appareil: BluetoothDevice | null = null;
  private caracteristique: BluetoothRemoteGATTCharacteristic | null = null;
  private readonly ecouteurs: Ecouteur[] = [];
  private readonly deconnexions: Array<() => void> = [];
  private arretVolontaire = false;
  private decoder: (dv: DataView) => MesureBrute | null = () => null;

  private readonly surValeur = (ev: Event) => {
    const valeur = (ev.target as BluetoothRemoteGATTCharacteristic).value;
    if (!valeur) return;
    try {
      const m = this.decoder(valeur);
      if (m) this.ecouteurs.forEach((e) => e(m));
    } catch {
      // trame invalide : ignorée
    }
  };

  async demarrer(): Promise<void> {
    if (!bluetoothDisponible()) {
      throw new Error('Ce navigateur ne gère pas le Bluetooth (utilise Chrome sur Android).');
    }
    this.appareil = await navigator.bluetooth.requestDevice({
      filters: [{ services: [FTMS] }, { services: [RSC] }, { namePrefix: 'RUNN' }],
      optionalServices: [FTMS, RSC],
    });
    this.appareil.addEventListener('gattserverdisconnected', () => {
      if (!this.arretVolontaire) this.deconnexions.forEach((f) => f());
    });
    await this.connecter();
  }

  async reconnecter(): Promise<void> {
    await this.connecter();
  }

  private async connecter(): Promise<void> {
    const gatt = this.appareil?.gatt;
    if (!gatt) throw new Error('Aucun appareil sélectionné.');
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const delai = new Promise<never>((_, rejeter) => {
      minuteur = setTimeout(() => rejeter(new Error('Délai de connexion dépassé.')), 10_000);
    });
    let serveur: BluetoothRemoteGATTServer;
    try {
      serveur = await Promise.race([gatt.connect(), delai]);
    } catch (e) {
      gatt.disconnect(); // une connexion tardive ne doit pas laisser le Runn connecté
      throw e;
    } finally {
      clearTimeout(minuteur);
    }
    if (this.arretVolontaire) {
      gatt.disconnect();
      return;
    }
    this.caracteristique?.removeEventListener('characteristicvaluechanged', this.surValeur);

    let car: BluetoothRemoteGATTCharacteristic;
    try {
      const service = await serveur.getPrimaryService(FTMS);
      car = await service.getCharacteristic(TREADMILL_DATA);
      this.decoder = (dv) => {
        const d = decoderTreadmillData(dv);
        return d.vitesseKmh === null
          ? null
          : { t: Date.now(), vitesseKmh: d.vitesseKmh, inclinaisonPct: d.inclinaisonPct };
      };
      car.addEventListener('characteristicvaluechanged', this.surValeur);
      await car.startNotifications();
    } catch (e) {
      if ((e as DOMException).name !== 'NotFoundError') throw e;
      const service = await serveur.getPrimaryService(RSC);
      car = await service.getCharacteristic(RSC_MESURE);
      this.decoder = (dv) => {
        const d = decoderRscMesure(dv);
        return d ? { t: Date.now(), vitesseKmh: d.vitesseKmh, inclinaisonPct: null } : null;
      };
      car.addEventListener('characteristicvaluechanged', this.surValeur);
      await car.startNotifications();
    }
    this.caracteristique = car;
    if (this.arretVolontaire) {
      gatt.disconnect();
      return;
    }
  }

  arreter(): void {
    this.arretVolontaire = true;
    this.appareil?.gatt?.disconnect();
  }

  surMesure(e: Ecouteur): void {
    this.ecouteurs.push(e);
  }

  surDeconnexion(e: () => void): void {
    this.deconnexions.push(e);
  }
}
