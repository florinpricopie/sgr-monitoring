export function devicePath(id: string) {
  return `/admin/devices/${encodeURIComponent(id)}`;
}
