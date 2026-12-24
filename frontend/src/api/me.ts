import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { withIdentity } from '@/lib/identity';
import { expectSessionEnd } from '@/lib/leave';

import { apiDownload, apiGet, apiPost, ignoredSchema, listOf } from './client';

const meSchema = z.object({
  email: z.string(),
  is_email_verified: z.boolean(),
  password_changed_at: z.string().nullable(),
  only_strong_sign_in: z.boolean(),
  code_on_new_device: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;

export const ME_KEY = ['me'];

export function meQuery() {
  return queryOptions({
    queryKey: ME_KEY,
    queryFn: ({ signal }) => apiGet('/api/me', meSchema, signal),
  });
}

/** Envía un enlace al correo nuevo; cambia recién cuando se abre. */
export function requestEmailChange(email: string): Promise<unknown> {
  return withIdentity(() => apiPost('/api/me/email', { email }, ignoredSchema));
}

export function changePassword(password: string): Promise<unknown> {
  return withIdentity(() => apiPost('/api/me/password', { password }, ignoredSchema));
}

export type Protection = 'only_strong_sign_in' | 'code_on_new_device';

export function changeProtection(data: { name: Protection; on: boolean }): Promise<unknown> {
  return withIdentity(() => apiPost('/api/me/protection', data, ignoredSchema));
}

/** Un ZIP con todo lo de la cuenta, sin claves. */
export function exportData(): Promise<Blob> {
  return withIdentity(() => apiDownload('/api/me/export'));
}

/** Borra la cuenta y todo lo suyo. El servidor pide escribir el correo. */
export function deleteAccount(email: string): Promise<unknown> {
  return withIdentity(async () => {
    expectSessionEnd(true);
    try {
      return await apiPost('/api/me/delete', { email }, ignoredSchema);
    } catch (error) {
      expectSessionEnd(false);
      throw error;
    }
  });
}

const deviceSchema = z.object({
  id: z.string().nullable(),
  name: z.string(),
  address: z.string(),
  method: z.enum(['password', 'twitch', 'passkey', 'link', 'install']),
  created_at: z.string(),
  is_current: z.boolean(),
});
export type Device = z.infer<typeof deviceSchema>;

export const DEVICES_KEY = ['me', 'devices'];

export function devicesQuery() {
  return queryOptions({
    queryKey: DEVICES_KEY,
    queryFn: ({ signal }) =>
      apiGet('/api/me/devices', listOf(deviceSchema, 'los dispositivos'), signal),
  });
}

/** Cierra un dispositivo, que la próxima vez será uno nuevo. */
export function closeDevice(id: string): Promise<unknown> {
  return apiPost('/api/me/devices/close', { id }, ignoredSchema);
}

export function closeOtherDevices(): Promise<unknown> {
  return apiPost('/api/me/devices/close', {}, ignoredSchema);
}
