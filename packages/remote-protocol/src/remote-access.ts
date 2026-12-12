import { z } from 'zod';
import { CAPABILITIES, capabilitySchema } from './capabilities.js';

export const REMOTE_ACCESS_CHALLENGE_TTL_MS = 60_000;
const uuid = z
  .string()
  .uuid()
  .refine((value) => value === value.toLowerCase());
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const encoded = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+$/)
    .refine((value) => {
      const tail = alphabet.indexOf(value.charAt(value.length - 1));
      switch (value.length % 4) {
        case 0:
          return true;
        case 2:
          return (tail & 15) === 0;
        case 3:
          return (tail & 3) === 0;
        default:
          return false;
      }
    });
const nonce = encoded(43).refine((value) => value.length === 43);
const signature = encoded(86).refine((value) => value.length === 86);
const key = encoded(87).refine((value) => value.length === 87);
const at = z.number().int().positive().safe();
const capabilities = z
  .array(capabilitySchema)
  .min(1)
  .max(CAPABILITIES.length)
  .refine((items) => items.includes('view') && new Set(items).size === items.length);
const origin = z
  .string()
  .max(512)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        url.origin === value &&
        (url.protocol === 'https:' ||
          (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
      );
    } catch {
      return false;
    }
  });

export const remoteAccessFactorSchema = z
  .object({ credentialId: encoded(1364), spki: encoded(256) })
  .strict();
export type RemoteAccessFactor = z.infer<typeof remoteAccessFactorSchema>;
const scope = z
  .object({
    sessionId: uuid,
    hostId: uuid,
    peerId: uuid,
    hostKey: key,
    peerKey: key,
    gatewayOrigin: origin,
    mode: z.enum(['enroll', 'connect']),
    requested: capabilities,
    ceiling: capabilities,
  })
  .strict();
const distinct = (s: z.infer<typeof scope>) => s.hostId !== s.peerId && s.hostKey !== s.peerKey;
export const remoteAccessScopeSchema = scope.refine(distinct);
export type RemoteAccessScope = z.infer<typeof remoteAccessScopeSchema>;
export const remoteAccessChallengeSchema = scope
  .extend({
    version: z.literal(1),
    issuedAt: at,
    expiresAt: at,
    challenge: nonce,
    createChallenge: nonce.nullable(),
    factor: remoteAccessFactorSchema.nullable(),
    signature,
  })
  .strict()
  .refine(
    (c) =>
      distinct(c) &&
      c.expiresAt > c.issuedAt &&
      c.expiresAt - c.issuedAt <= REMOTE_ACCESS_CHALLENGE_TTL_MS &&
      (c.mode === 'enroll'
        ? c.factor === null && c.createChallenge !== null && c.createChallenge !== c.challenge
        : // connect con factor es Hello; sin factor, reconexión por sólo-clave del par.
          c.createChallenge === null),
  );
export type RemoteAccessChallenge = z.infer<typeof remoteAccessChallengeSchema>;
export const remoteAccessProofSchema = z
  .object({
    version: z.literal(1),
    sessionId: uuid,
    challenge: nonce,
    pairSignature: signature,
    // El factor Hello va sólo en el camino con biometría/PIN; en la reconexión por
    // sólo-clave está ausente y basta la firma del par sobre el reto.
    credentialId: encoded(1364).optional(),
    spki: encoded(256).optional(),
    assertion: z
      .object({
        credentialId: encoded(1364),
        clientDataJSON: encoded(8192),
        authenticatorData: encoded(64),
        signature: encoded(128),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((proof) =>
    proof.assertion === undefined
      ? proof.credentialId === undefined && proof.spki === undefined
      : proof.credentialId !== undefined &&
        proof.spki !== undefined &&
        proof.credentialId === proof.assertion.credentialId,
  );
export type RemoteAccessProof = z.infer<typeof remoteAccessProofSchema>;
