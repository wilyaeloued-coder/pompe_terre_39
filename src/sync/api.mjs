export async function callShipmentRpc(name, payload = {}) {
  const response = await fetch(`/api/rpc/${encodeURIComponent(name)}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `rpc_${response.status}`);
  return data;
}

export const activateDevice = payload => callShipmentRpc('shipment_activate_device', payload);
export const requireDevice = payload => callShipmentRpc('shipment_require_device', payload);
export const readShipmentSummary = payload => callShipmentRpc('shipment_summary', payload);
