import os from 'node:os';
import QRCode from 'qrcode';
import type { LanInterface } from '../shared/types';

const VIRTUAL_KEYWORDS = ['vethernet', 'wsl', 'hyper-v', 'virtualbox', 'vmware', 'docker', 'loopback', 'bluetooth'];

function isTailscaleIp(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4) return false;
  return parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127;
}

function classifyInterface(name: string, address: string): { kind: LanInterface['kind']; priority: number; label: string } {
  const lower = name.toLowerCase();
  if (lower.includes('tailscale') || isTailscaleIp(address)) {
    return { kind: 'tailscale', priority: 2, label: `Tailscale (${address})` };
  }
  if (VIRTUAL_KEYWORDS.some((kw) => lower.includes(kw))) {
    return { kind: 'virtual', priority: 4, label: `${name} (${address})` };
  }
  if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan')) {
    return { kind: 'wifi', priority: 0, label: `Wi-Fi · ${name} (${address})` };
  }
  if (lower.includes('ethernet') || lower.includes('lan') || lower.includes('eth')) {
    return { kind: 'ethernet', priority: 1, label: `Mạng dây · ${name} (${address})` };
  }
  return { kind: 'other', priority: 3, label: `${name} (${address})` };
}

export function getLanAddresses(): LanInterface[] {
  const ifaces = os.networkInterfaces();
  const list: Array<LanInterface & { priority: number }> = [];

  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        const { kind, priority, label } = classifyInterface(name, entry.address);
        list.push({
          name,
          address: entry.address,
          kind,
          label,
          priority,
        });
      }
    }
  }

  list.sort((a, b) => a.priority - b.priority || a.address.localeCompare(b.address));
  return list.map(({ name, address, kind, label }) => ({ name, address, kind, label }));
}

export async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 260,
    margin: 2,
    color: {
      dark: '#1D2430',
      light: '#FFFFFF',
    },
  });
}
