// Sérialisation JSON fidèle des documents Firestore (Timestamp, GeoPoint, références, octets) et retour.
// Les types sont conservés sous la forme { "__type": "...", ... } pour qu'une restauration reproduise l'original.
import { Timestamp, GeoPoint, DocumentReference } from 'firebase-admin/firestore'

export function encode(v) {
  if (v === null || v === undefined) return null
  if (v instanceof Timestamp) return { __type: 'timestamp', seconds: v.seconds, nanoseconds: v.nanoseconds }
  if (v instanceof GeoPoint) return { __type: 'geopoint', latitude: v.latitude, longitude: v.longitude }
  if (v instanceof DocumentReference) return { __type: 'reference', path: v.path }
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return { __type: 'bytes', base64: Buffer.from(v).toString('base64') }
  if (Array.isArray(v)) return v.map(encode)
  if (typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = encode(v[k]); return o }
  return v
}

export function decode(v, db) {
  if (v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map((x) => decode(x, db))
  switch (v.__type) {
    case 'timestamp': return new Timestamp(v.seconds, v.nanoseconds)
    case 'geopoint': return new GeoPoint(v.latitude, v.longitude)
    case 'reference': return db.doc(v.path)
    case 'bytes': return Buffer.from(v.base64, 'base64')
    default: { const o = {}; for (const k of Object.keys(v)) o[k] = decode(v[k], db); return o }
  }
}
